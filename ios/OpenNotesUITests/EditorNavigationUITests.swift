import XCTest

/// Note tabs, go-to-page, the sectioned Settings sheet and split-view page fit on iPad.
final class EditorNavigationUITests: NotebookUITestCase {
  private func launchLibrary() -> XCUIApplication {
    NativeCanvasAudit.useRunLoopQuiescence()
    let app = XCUIApplication(bundleIdentifier: "com.builderpro.opennotes")
    app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    launchPrepared(app)
    let dismiss = app.buttons["Not now"]
    if dismiss.waitForExistence(timeout: 2) { dismiss.tap() }
    return app
  }

  private func wait(_ element: XCUIElement, _ format: String, _ args: [Any] = [], timeout: TimeInterval = 15) -> Bool {
    let expectation = XCTNSPredicateExpectation(predicate: NSPredicate(format: format, argumentArray: args), object: element)
    return XCTWaiter.wait(for: [expectation], timeout: timeout) == .completed
  }

  private func waitUntil(timeout: TimeInterval, _ condition: @escaping () -> Bool) -> Bool {
    let predicate = NSPredicate { _, _ in condition() }
    return XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: predicate, object: nil)], timeout: timeout) == .completed
  }

  private func readyCanvas(_ app: XCUIApplication) -> XCUIElement {
    let viewport = element(app, "ink-viewport")
    XCTAssertTrue(viewport.waitForExistence(timeout: 30), "The note canvas must mount")
    XCTAssertTrue(element(app, "tool-pen").waitForExistence(timeout: 20))
    let finger = element(app, "Enable finger drawing")
    if finger.exists { finger.tap() }
    let pen = element(app, "tool-pen")
    if !pen.isSelected { pen.tap() }
    return viewport
  }

  private func band(_ viewport: XCUIElement, y: CGFloat) -> CGRect {
    CGRect(x: viewport.frame.minX + viewport.frame.width * 0.3, y: viewport.frame.minY + viewport.frame.height * (y - 0.02),
           width: viewport.frame.width * 0.4, height: viewport.frame.height * 0.04)
  }

  private func drawLine(_ viewport: XCUIElement, y: CGFloat) {
    let start = viewport.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: y))
    let end = viewport.coordinate(withNormalizedOffset: CGVector(dx: 0.7, dy: y))
    start.press(forDuration: 0.05, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.1)
  }

  private func pageIndicatorShows(_ app: XCUIApplication, page: Int, of count: Int) -> Bool {
    wait(element(app, "editor-page-indicator"), "label BEGINSWITH %@", ["Page \(page) of \(count)."], timeout: 20)
  }

  func testTabsSwitchBetweenNotesAndKeepInk() {
    let app = launchLibrary()
    tap(app, "note-audit-tabs-first")
    var viewport = readyCanvas(app)
    let firstBand = band(viewport, y: 0.40)
    let secondBand = band(viewport, y: 0.62)
    let blank = app.screenshot().image
    drawLine(viewport, y: 0.40)
    XCTAssertTrue(waitUntil(timeout: 10) { changedInkPixels(blank, app.screenshot().image, rect: firstBand) > 10 },
      "Ink must appear in the first note")

    tap(app, "Library")
    tap(app, "note-audit-tabs-second")
    viewport = readyCanvas(app)
    XCTAssertTrue(element(app, "note-tab-audit-tabs-first").waitForExistence(timeout: 10),
      "Opening a second note keeps the first note's tab")
    XCTAssertLessThan(changedInkPixels(blank, app.screenshot().image, rect: firstBand), 10,
      "The second note must not show the first note's ink")
    drawLine(viewport, y: 0.62)
    XCTAssertTrue(waitUntil(timeout: 10) { changedInkPixels(blank, app.screenshot().image, rect: secondBand) > 10 },
      "Ink must appear in the second note")

    tap(app, "note-tab-audit-tabs-first")
    XCTAssertTrue(wait(element(app, "note-tab-audit-tabs-first"), "selected == true"))
    _ = readyCanvas(app)
    XCTAssertTrue(waitUntil(timeout: 15) { changedInkPixels(blank, app.screenshot().image, rect: firstBand) > 10 },
      "The first note's ink must survive switching tabs")
    XCTAssertLessThan(changedInkPixels(blank, app.screenshot().image, rect: secondBand), 10)
    attach(app, "First note after switching tabs")

    tap(app, "note-tab-audit-tabs-second")
    XCTAssertTrue(wait(element(app, "note-tab-audit-tabs-second"), "selected == true"))
    _ = readyCanvas(app)
    XCTAssertTrue(waitUntil(timeout: 15) { changedInkPixels(blank, app.screenshot().image, rect: secondBand) > 10 },
      "The second note's ink must survive switching tabs")
    XCTAssertLessThan(changedInkPixels(blank, app.screenshot().image, rect: firstBand), 10)

    // Tabs persist across launches and can be closed.
    app.terminate()
    launchPrepared(app)
    tap(app, "note-audit-tabs-first")
    _ = readyCanvas(app)
    XCTAssertTrue(element(app, "note-tab-audit-tabs-second").waitForExistence(timeout: 10), "Tabs must persist across launches")
    tap(app, "note-tab-close-audit-tabs-second")
    XCTAssertTrue(wait(element(app, "note-tab-audit-tabs-second"), "exists == false"), "A closed tab leaves the strip")
    XCTAssertTrue(element(app, "note-tab-audit-tabs-first").isSelected)
    tap(app, "Library")
    XCTAssertTrue(element(app, "note-audit-tabs-first").waitForExistence(timeout: 20))
  }

  func testGoToPageNumberAndScrub() {
    let app = launchLibrary()
    tap(app, "note-audit-performance-100-pages")
    _ = readyCanvas(app)
    XCTAssertTrue(pageIndicatorShows(app, page: 1, of: 100))

    tap(app, "editor-page-indicator")
    let input = element(app, "go-to-page-input")
    XCTAssertTrue(input.waitForExistence(timeout: 10))
    input.tap()
    let submit = element(app, "go-to-page-submit")
    XCTAssertTrue(wait(submit, "enabled == false"), "An empty entry cannot be submitted")
    typeReliably(input, "500")
    XCTAssertTrue(wait(submit, "enabled == false"), "Pages past the end cannot be submitted")
    input.typeText(XCUIKeyboardKey.return.rawValue)
    XCTAssertFalse(wait(element(app, "go-to-page-popover"), "exists == false", timeout: 3),
      "Return with an out-of-range page must not jump or close the popover")
    XCTAssertEqual(input.value as? String, "500", "Return with an out-of-range page keeps the entry for correction")
    input.typeText(XCUIKeyboardKey.delete.rawValue)
    XCTAssertTrue(wait(input, "value == '50'"), "First delete must leave 50, found \(String(describing: input.value))")
    input.typeText(XCUIKeyboardKey.delete.rawValue)
    XCTAssertTrue(wait(input, "value == '5'"), "Second delete must leave 5, found \(String(describing: input.value))")
    input.typeText(XCUIKeyboardKey.delete.rawValue)
    XCTAssertTrue(wait(submit, "enabled == false"), "A cleared entry cannot be submitted")
    typeReliably(input, "57")
    XCTAssertTrue(wait(submit, "enabled == true"), "An in-range page can be submitted")
    tap(app, "go-to-page-submit")
    XCTAssertTrue(pageIndicatorShows(app, page: 57, of: 100), "Typing a page number jumps to it")

    // The popover has no First and Last buttons; the ends are typed like any other page.
    XCTAssertFalse(element(app, "go-to-last-page").exists)
    XCTAssertFalse(element(app, "go-to-first-page").exists)
    for page in [100, 1] {
      tap(app, "editor-page-indicator")
      let entry = element(app, "go-to-page-input")
      XCTAssertTrue(entry.waitForExistence(timeout: 10))
      entry.tap()
      typeReliably(entry, String(page))
      entry.typeText(XCUIKeyboardKey.return.rawValue)
      XCTAssertTrue(pageIndicatorShows(app, page: page, of: 100), "Typing \(page) jumps to it")
    }

    tap(app, "editor-page-indicator")
    let scrubber = element(app, "page-scrubber")
    XCTAssertTrue(scrubber.waitForExistence(timeout: 10))
    scrubber.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.5)).press(forDuration: 0.05,
      thenDragTo: scrubber.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)), withVelocity: .slow, thenHoldForDuration: 0.2)
    XCTAssertFalse(element(app, "page-scrubber-label").label.hasPrefix("Page 1 of"), "Scrubbing moves through pages")
    tap(app, "go-to-page-backdrop")
    XCTAssertTrue(wait(element(app, "go-to-page-popover"), "exists == false"))
    let indicator = element(app, "editor-page-indicator")
    XCTAssertTrue(waitUntil(timeout: 15) {
      let label = indicator.label
      return label.hasPrefix("Page ") && !label.hasPrefix("Page 1 of") && !label.hasPrefix("Page 100 of")
    }, "Scrubbing leaves the note on a middle page, found \(indicator.label)")
    attach(app, "After scrubbing pages")
  }

  func testSettingsSectionsRoundTrip() {
    let app = launchLibrary()
    tap(app, "Settings")
    for section in ["writing", "pages", "library", "about"] {
      XCTAssertTrue(element(app, "settings-section-\(section)").waitForExistence(timeout: 10), "Missing \(section) section")
    }
    XCTAssertFalse(element(app, "settings-app-version").label.isEmpty, "About shows the app version")
    let awake = element(app, "keep-screen-awake")
    if (awake.value as? String) != "1" { awake.tap() }
    let confirm = element(app, "confirm-trash")
    if (confirm.value as? String) != "0" { confirm.tap() }
    tap(app, "default-paper-lined-narrow")
    XCTAssertTrue(element(app, "default-paper-lined-narrow").isSelected)
    tap(app, "Done")

    app.terminate()
    launchPrepared(app)
    tap(app, "Settings")
    XCTAssertEqual(element(app, "keep-screen-awake").value as? String, "1")
    XCTAssertEqual(element(app, "confirm-trash").value as? String, "0")
    XCTAssertTrue(element(app, "default-paper-lined-narrow").isSelected, "Default paper must survive relaunch")
    tap(app, "Done")

    // The default paper is offered first and Return creates a note with it.
    tap(app, "library-create")
    tap(app, "New Note")
    let narrow = element(app, "paper-lined-narrow")
    XCTAssertTrue(narrow.waitForExistence(timeout: 10))
    XCTAssertTrue(narrow.label.hasSuffix("Default"), "The default paper is marked")
    let title = app.textFields.firstMatch
    XCTAssertTrue(title.waitForExistence(timeout: 10))
    title.tap()
    typeReliably(title, "Default paper note")
    title.typeText("\n")
    XCTAssertTrue(element(app, "ink-viewport").waitForExistence(timeout: 30))
    tap(app, "editor-notebook-menu")
    XCTAssertTrue(wait(element(app, "note-line-spacing-narrow"), "selected == true"), "Return creates a note with the default paper")
    // Settings opened from the note menu reflect the same stored values.
    tap(app, "notebook-open-settings")
    XCTAssertTrue(element(app, "settings-done").waitForExistence(timeout: 10))
    XCTAssertEqual(element(app, "keep-screen-awake").value as? String, "1")

    // Restore the defaults other suites rely on.
    element(app, "keep-screen-awake").tap()
    element(app, "confirm-trash").tap()
    tap(app, "default-paper-ask")
    XCTAssertEqual(element(app, "confirm-trash").value as? String, "1")
    tap(app, "Done")
    tap(app, "Library")
  }

  /// A page at fit must keep filling the pane when only the pane's width
  /// changes. Split view opened in portrait and rotated to landscape keeps the
  /// first pane narrower than the page (fit scale 1) without a rotation-sized
  /// width change; closing the second note then widens that pane by width alone.
  func testPageRefitsToThePaneWidthWhenSplitViewCloses() {
    XCUIDevice.shared.orientation = .portrait
    // Unlike defer, a teardown block also runs after a failed assertion.
    addTeardownBlock { XCUIDevice.shared.orientation = .portrait }
    let app = launchLibrary()
    tap(app, "note-audit-split-primary")
    tap(app, "editor-open-split")
    tap(app, "split-note-audit-split-secondary")
    let canvases = app.descendants(matching: .any).matching(identifier: "ink-viewport")
    XCTAssertTrue(waitUntil(timeout: 30) { canvases.count == 2 }, "Split view must show two notes")

    XCUIDevice.shared.orientation = .landscapeLeft
    XCTAssertTrue(waitUntil(timeout: 10) { app.frame.width > app.frame.height }, "The iPad must rotate to landscape")
    let pages = app.descendants(matching: .any).matching(identifier: "continuous-document-input")
    /// Width of the left pane and of the page whose left edge lies inside it.
    func leftPaneWidths() -> (pane: CGFloat, page: CGFloat)? {
      guard let pane = canvases.allElementsBoundByIndex.map(\.frame).min(by: { $0.minX < $1.minX }),
            let page = pages.allElementsBoundByIndex.map(\.frame)
              .first(where: { $0.minX >= pane.minX - 2 && $0.minX < pane.maxX }) else { return nil }
      return (pane.width, page.width)
    }
    XCTAssertTrue(waitUntil(timeout: 10) {
      guard let widths = leftPaneWidths() else { return false }
      return widths.pane < widths.page * 0.95
    }, "Precondition: the split pane must be narrower than the page")
    attach(app, "Split view in landscape before closing the second note")

    tap(app, "Close second note")
    XCTAssertTrue(waitUntil(timeout: 15) { canvases.count == 1 }, "Closing must leave one note")
    let viewport = element(app, "ink-viewport")
    let page = element(app, "continuous-document-input")
    let fills = waitUntil(timeout: 10) {
      guard page.exists else { return false }
      let paneWidth = viewport.frame.width
      return abs(page.frame.width - paneWidth) <= paneWidth * 0.03
    }
    attach(app, "Full-width note after closing split view")
    XCTAssertTrue(fills, "The page must refit to the full pane width: page \(page.frame.width), pane \(viewport.frame.width)")
    tap(app, "editor-back")
  }
}
