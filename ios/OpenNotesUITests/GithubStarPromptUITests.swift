import XCTest

/// Requires `python3 scripts/seed-github-star-prompt.py SIMULATOR_UUID` first:
/// it seeds an install that meets every star-prompt rule and whose shared
/// library promo slot belongs to the star card.
final class GithubStarPromptUITests: NotebookUITestCase {
  func testCloseEndsTheStarRequestForGood() {
    let app = XCUIApplication(bundleIdentifier: "com.builderpro.opennotes")
    app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    app.launch()

    let card = element(app, "github-star-card")
    XCTAssertTrue(card.waitForExistence(timeout: 20), "The seeded install must show the star card")
    XCTAssertTrue(app.staticTexts["A small favor?"].exists)
    XCTAssertTrue(element(app, "github-star-open").exists, "The card offers Star on GitHub")
    XCTAssertTrue(element(app, "github-star-dismiss").exists, "The card offers a close button")
    XCTAssertFalse(element(app, "mathnotes-card").exists, "The two library cards share one slot")
    attach(app, "github-star-card")

    tap(app, "github-star-dismiss")
    XCTAssertTrue(card.waitForNonExistence(timeout: 10), "Closing must hide the card")
    // AsyncStorage persists on its own queue; give the answer time to reach disk.
    XCTAssertFalse(card.waitForExistence(timeout: 3))

    app.terminate()
    app.launch()
    let settings = app.buttons["Settings"]
    XCTAssertTrue(settings.waitForExistence(timeout: 20), "The library must load after relaunch")
    XCTAssertFalse(card.waitForExistence(timeout: 8), "A closed card must never come back")
    XCTAssertFalse(element(app, "mathnotes-card").exists, "Closing the star card must not hand the slot to MathNotes")
    attach(app, "github-star-closed")

    settings.tap()
    let scroll = element(app, "settings-scroll")
    XCTAssertTrue(scroll.waitForExistence(timeout: 10))
    let source = element(app, "settings-source")
    for _ in 0..<12 where !(source.exists && source.isHittable) { scroll.swipeUp() }
    XCTAssertTrue(source.exists, "Settings must reach the About section")
    XCTAssertFalse(element(app, "settings-github-star").exists,
      "Settings no longer carries a GitHub star row; the heart sheet keeps it")
  }
}
