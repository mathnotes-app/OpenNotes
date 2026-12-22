import XCTest
import UIKit

class NotebookUITestCase: XCTestCase {
  override func setUpWithError() throws { continueAfterFailure = false }

  func element(_ app: XCUIApplication, _ id: String) -> XCUIElement {
    app.descendants(matching: .any).matching(identifier: id).firstMatch
  }

  func tap(_ app: XCUIApplication, _ id: String) {
    let item = element(app, id)
    XCTAssertTrue(item.waitForExistence(timeout: 15), "Missing \(id)")
    if id.hasPrefix("note-") {
      for _ in 0..<6 {
        if item.isHittable { break }
        app.swipeUp()
      }
      XCTAssertTrue(item.isHittable, "Library note is offscreen: \(id)")
    }
    item.tap()
  }

  /// The audit skips animation-idle waits between synthesized events, so a
  /// multi-character string can arrive while the simulator keyboard is still
  /// settling. Wait for focus, then type one key at a time until each lands.
  func typeReliably(_ field: XCUIElement, _ text: String) {
    let focused = XCTNSPredicateExpectation(predicate: NSPredicate(format: "hasKeyboardFocus == true"), object: field)
    XCTAssertEqual(XCTWaiter.wait(for: [focused], timeout: 8), .completed,
      "Text field must take keyboard focus")
    for length in 1...text.count {
      let expected = String(text.prefix(length))
      field.typeText(String(expected.last!))
      let landed = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == %@", expected), object: field)
      XCTAssertEqual(XCTWaiter.wait(for: [landed], timeout: 5), .completed,
        "\"\(expected)\" must reach the text field, found \(String(describing: field.value))")
    }
  }

  func assertPDFShareSheet(_ app: XCUIApplication) {
    // The iOS share sheet is hosted in a separate process; its action list can
    // populate after the container becomes visible on a busy simulator.
    XCTAssertTrue(element(app, "ShareSheet.RemoteContainerView").waitForExistence(timeout: 30),
      "Export must present the system share sheet")
    XCTAssertTrue(element(app, "Copy").waitForExistence(timeout: 60),
      "The PDF share sheet must provide its actions")
  }

  /// Share opens a menu; Export PDF presents the share sheet once the menu has closed.
  func exportPDF(_ app: XCUIApplication) {
    tap(app, "editor-export")
    XCTAssertTrue(element(app, "export-menu-pages").waitForExistence(timeout: 10), "The share menu must offer Export pages")
    tap(app, "export-menu-pdf")
  }

  /// Opens the eraser's popover, sets "Return to pen" and returns its previous value.
  @discardableResult
  func setEraserReturn(_ app: XCUIApplication, _ on: Bool) -> Bool {
    let eraser = element(app, "tool-eraser")
    XCTAssertTrue(eraser.waitForExistence(timeout: 10))
    if !eraser.isSelected { eraser.tap() }
    eraser.tap()
    let toggle = element(app, "eraser-return-to-pen")
    XCTAssertTrue(toggle.waitForExistence(timeout: 10), "The eraser popover must offer Return to pen")
    let was = (toggle.value as? String) == "1"
    if was != on { toggle.tap() }
    XCTAssertTrue(waitFor(NSPredicate(format: "value == %@", on ? "1" : "0"), toggle))
    closePopover(app)
    XCTAssertTrue(waitFor(NSPredicate(format: "exists == false"), toggle))
    return was
  }

  /// Opens the note menu (•••), runs `body`, and closes it with Done.
  func withNoteMenu(_ app: XCUIApplication, _ body: () -> Void) {
    tap(app, "editor-notebook-menu")
    XCTAssertTrue(element(app, "notebook-menu-done").waitForExistence(timeout: 10))
    body()
    tap(app, "notebook-menu-done")
    XCTAssertTrue(element(app, "notebook-menu-done").waitForNonExistence(timeout: 10))
  }

  func launchPrepared(_ app: XCUIApplication) {
    app.launchEnvironment["MOBILE_INK_AUDIT"] = "1"
    app.launchEnvironment["MOBILE_INK_AUDIT_SCENARIO"] = name
    app.launch()
    let skip = element(app, "Skip introduction")
    if skip.waitForExistence(timeout: 2) { skip.tap() }
  }

  func prepare() -> XCUIApplication {
    NativeCanvasAudit.useRunLoopQuiescence()
    let app = XCUIApplication(bundleIdentifier: "com.builderpro.opennotes")
    app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    launchPrepared(app)
    let communityDismiss = app.buttons["Not now"]
    if communityDismiss.waitForExistence(timeout: 2) { communityDismiss.tap() }
    let skip = element(app, "Skip introduction")
    if skip.waitForExistence(timeout: 3) { skip.tap() }
    NativeCanvasAudit.startup(bundle: "com.builderpro.opennotes") {
      tap(app, "note-audit-performance-100-pages")
    }
    XCTAssertTrue(element(app, "ink-viewport").waitForExistence(timeout: 20))
    XCTAssertTrue(element(app, "tool-pen").waitForExistence(timeout: 20))
    let finger = element(app, "Disable finger drawing")
    if finger.exists { finger.tap() }
    assertDenseInkVisible(app, context: "OpenNotes full-page fixture")
    return app
  }

  /// Waits for something in the library, closing the community invitation or
  /// rating prompt whenever one covers it. The invitation can open on any return
  /// to the library or launch, and only after a moment, so one early check is not enough.
  func waitInLibrary(_ app: XCUIApplication, _ item: XCUIElement, timeout: TimeInterval = 20) -> Bool {
    let deadline = Date().addingTimeInterval(timeout)
    repeat {
      let prompt = ["Skip introduction", "Not now", "Not Now"].map { app.buttons[$0] }.first { $0.exists && $0.isHittable }
      if let prompt { prompt.tap() } else if item.waitForExistence(timeout: 1) { return true }
    } while Date() < deadline
    return false
  }

  func waitFor(_ predicate: NSPredicate, _ object: Any?, timeout: TimeInterval = 10) -> Bool {
    XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: predicate, object: object)], timeout: timeout) == .completed
  }

  func closePopover(_ app: XCUIApplication) {
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: 0.8)).tap()
    XCTAssertTrue(waitFor(NSPredicate(format: "exists == false"), element(app, "tool-width-slider")))
  }

  /// Opens the highlighter's settings and chooses a tip.
  func setHighlighterTip(_ app: XCUIApplication, _ tip: String) {
    let button = element(app, "tool-highlighter")
    if !button.isSelected { button.tap() }
    button.tap()
    let option = element(app, "highlighter-tip-\(tip)")
    XCTAssertTrue(option.waitForExistence(timeout: 10))
    option.tap()
    XCTAssertTrue(waitFor(NSPredicate(format: "selected == true"), option))
    closePopover(app)
  }

  /// Switches the app-wide page layout from the library's Settings sheet.
  func setPageDirection(_ app: XCUIApplication, _ direction: String) {
    tap(app, "Settings")
    tap(app, "page-direction-\(direction)")
    tap(app, "Done")
  }

  /// Switches the page layout and restores Vertical when the test ends.
  /// A teardown block runs even after a failed assertion stops the test,
  /// which a Swift `defer` does not, so the layout never leaks into later
  /// suites. It finds the app by bundle identifier, so a relaunch is fine.
  func usePageDirection(_ app: XCUIApplication, _ direction: String) {
    setPageDirection(app, direction)
    addTeardownBlock { [unowned self] in
      let current = XCUIApplication(bundleIdentifier: "com.builderpro.opennotes")
      if current.state != .runningForeground { self.launchPrepared(current) }
      for label in ["Not now", "Not Now"] where current.buttons[label].exists { current.buttons[label].tap() }
      let back = self.element(current, "editor-back")
      if back.exists { back.tap() }
      self.setPageDirection(current, "vertical")
    }
  }

  /// Drawing on the last page appends a blank page, so only the page number is fixed.
  func waitForPage(_ app: XCUIApplication, _ page: Int,
    file: StaticString = #filePath, line: UInt = #line) {
    // The title button merges the note title and page position into one label.
    let position = app.descendants(matching: .any)
      .matching(NSPredicate(format: "label CONTAINS %@", "Page \(page) of ")).firstMatch
    XCTAssertTrue(position.waitForExistence(timeout: 10), "The header must report page \(page)",
      file: file, line: line)
  }

  func setFingerDrawing(_ app: XCUIApplication, _ enabled: Bool) {
    let toggle = element(app, enabled ? "Enable finger drawing" : "Disable finger drawing")
    let done = element(app, enabled ? "Disable finger drawing" : "Enable finger drawing")
    if toggle.waitForExistence(timeout: 3) { toggle.tap() }
    XCTAssertTrue(done.waitForExistence(timeout: 10))
  }

  func drag(_ app: XCUIApplication, from: CGPoint, to: CGPoint) {
    let origin = app.coordinate(withNormalizedOffset: .zero)
    origin.withOffset(CGVector(dx: from.x, dy: from.y)).press(forDuration: 0.05,
      thenDragTo: origin.withOffset(CGVector(dx: to.x, dy: to.y)), withVelocity: .slow, thenHoldForDuration: 0.1)
  }

  func confirmAlert(_ app: XCUIApplication, _ label: String) {
    let button = app.alerts.buttons[label]
    XCTAssertTrue(button.waitForExistence(timeout: 8))
    // The audit ignores animation idleness. Do not tap through the alert transition.
    Thread.sleep(forTimeInterval: 0.55)
    button.tap()
    XCTAssertTrue(app.alerts.firstMatch.waitForNonExistence(timeout: 5))
  }

  func attach(_ app: XCUIApplication, _ name: String) {
    let screenshot = XCTAttachment(screenshot: app.screenshot())
    screenshot.name = name
    screenshot.lifetime = .keepAlways
    add(screenshot)
  }

  func measureInteractions(_ app: XCUIApplication, _ action: () -> Void) throws {
    guard #available(iOS 26.0, *) else { throw XCTSkip("Hitch metrics require iOS 26") }
    let options = XCTMeasureOptions()
    options.iterationCount = 3
    var metrics: [XCTMetric] = [XCTCPUMetric(application: app), XCTMemoryMetric(application: app)]
    #if compiler(>=6.2)
    metrics.append(XCTHitchMetric(application: app))
    #endif
    measure(metrics: metrics, options: options, block: action)
  }

}
