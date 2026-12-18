import XCTest

/// Requires `python3 scripts/seed-github-star-prompt.py SIMULATOR_UUID` first:
/// it seeds an install that meets every star-prompt rule.
final class GithubStarPromptUITests: NotebookUITestCase {
  func testNotNowHidesTheStarCardAcrossRelaunch() {
    let app = XCUIApplication(bundleIdentifier: "com.builderpro.opennotes")
    app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    app.launch()

    let card = element(app, "github-star-card")
    XCTAssertTrue(card.waitForExistence(timeout: 20), "The seeded install must show the star card")
    XCTAssertTrue(app.staticTexts["A small favor?"].exists)
    XCTAssertTrue(element(app, "github-star-open").exists)
    XCTAssertTrue(element(app, "github-star-already").exists)
    attach(app, "github-star-card")

    tap(app, "github-star-not-now")
    XCTAssertTrue(card.waitForNonExistence(timeout: 10), "Not now must hide the card")
    // AsyncStorage persists on its own queue; give the snooze time to reach disk.
    XCTAssertFalse(card.waitForExistence(timeout: 3))

    app.terminate()
    app.launch()
    let settings = app.buttons["Settings"]
    XCTAssertTrue(settings.waitForExistence(timeout: 20), "The library must load after relaunch")
    XCTAssertFalse(card.waitForExistence(timeout: 8), "A snoozed card must stay hidden after relaunch")
    attach(app, "github-star-snoozed")

    settings.tap()
    XCTAssertTrue(element(app, "settings-github-star").waitForExistence(timeout: 10),
      "Settings must keep a permanent GitHub star row")
  }
}
