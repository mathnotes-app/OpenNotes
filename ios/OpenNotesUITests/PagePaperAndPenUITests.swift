import XCTest
import UIKit

/// Square sizes, per-page paper, the two and three finger undo and redo, and
/// the pen's Pressure switch. Every test creates its own uniquely titled note,
/// so no seeded fixtures are needed, and none exports a PDF.
final class PagePaperAndPenUITests: NotebookUITestCase {
  private func launchApp() -> XCUIApplication {
    NativeCanvasAudit.useRunLoopQuiescence()
    let app = XCUIApplication(bundleIdentifier: "com.builderpro.opennotes")
    app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    launchPrepared(app)
    for label in ["Not now", "Not Now"] {
      let button = app.buttons[label]
      if button.waitForExistence(timeout: 2) { button.tap() }
    }
    return app
  }

  private func uniqueTitle(_ prefix: String) -> String {
    "\(prefix) \(Int(Date().timeIntervalSince1970) % 100_000)"
  }

  @discardableResult
  private func createNote(_ app: XCUIApplication, title: String, paper: String, pageSize: String) -> XCUIElement {
    XCTAssertTrue(waitInLibrary(app, element(app, "library-create")))
    tap(app, "library-create")
    tap(app, "New Note")
    tap(app, "new-note-page-size-\(pageSize)")
    let field = element(app, "new-note-title")
    XCTAssertTrue(field.waitForExistence(timeout: 10))
    field.tap()
    typeReliably(field, title)
    tap(app, "paper-\(paper)")
    return waitForEditor(app)
  }

  private func waitForEditor(_ app: XCUIApplication) -> XCUIElement {
    let viewport = element(app, "ink-viewport")
    XCTAssertTrue(viewport.waitForExistence(timeout: 30))
    XCTAssertTrue(element(app, "tool-pen").waitForExistence(timeout: 20))
    return viewport
  }

  private func reopen(_ app: XCUIApplication, title: String) -> XCUIApplication {
    tap(app, "editor-back")
    XCTAssertTrue(waitInLibrary(app, element(app, "library-create")))
    app.terminate()
    let relaunched = launchApp()
    let card = relaunched.descendants(matching: .any).matching(
      NSPredicate(format: "identifier BEGINSWITH 'note-' AND NOT (identifier BEGINSWITH 'note-menu-') AND label CONTAINS %@", title)).firstMatch
    XCTAssertTrue(waitInLibrary(relaunched, card), "Missing library card for \(title)")
    for _ in 0..<6 where !card.isHittable { relaunched.swipeUp() }
    card.tap()
    _ = waitForEditor(relaunched)
    return relaunched
  }

  private func assertSquares(_ app: XCUIApplication, _ size: String, _ message: String) {
    withNoteMenu(app) {
      XCTAssertTrue(waitFor(NSPredicate(format: "selected == true"), element(app, "note-grid-spacing-\(size)")), message)
    }
  }

  func testNewGridNoteUsesFiveMillimeterSquaresAndKeepsAChosenSize() {
    let app = launchApp()
    let title = uniqueTitle("Grid paper")
    createNote(app, title: title, paper: "grid-standard", pageSize: "a4")
    attach(app, "A4 grid paper with 5 mm squares")
    withNoteMenu(app) {
      XCTAssertTrue(waitFor(NSPredicate(format: "selected == true"), element(app, "note-grid-spacing-5mm")),
        "A new A4 grid note must use 5 mm squares")
      XCTAssertFalse(element(app, "note-line-spacing-standard").exists, "Line spacing is for lined paper")
      tap(app, "note-grid-spacing-10mm")
      XCTAssertTrue(waitFor(NSPredicate(format: "selected == true"), element(app, "note-grid-spacing-10mm")))
    }
    attach(app, "A4 grid paper with 1 cm squares")

    let relaunched = reopen(app, title: title)

    assertSquares(relaunched, "10mm", "The chosen square size must survive a relaunch")
    tap(relaunched, "editor-back")
  }

  func testLetterGridNoteUsesQuarterInchSquares() {
    let app = launchApp()
    createNote(app, title: uniqueTitle("Letter grid"), paper: "graph-standard", pageSize: "letter")
    attach(app, "Letter graph paper with quarter inch squares")
    assertSquares(app, "quarter-inch", "A new US Letter graph note must use 1/4 inch squares")
    tap(app, "editor-back")
  }

  func testAddPageOffersOtherPaperAndAPlainTapRepeatsIt() {
    let app = launchApp()
    let title = uniqueTitle("Mixed paper")
    createNote(app, title: title, paper: "lined-narrow", pageSize: "a4")
    withNoteMenu(app) {
      XCTAssertFalse(element(app, "note-grid-spacing-5mm").exists, "A lined note has no squares to size")
    }

    tap(app, "Pages")
    tap(app, "page-sidebar-add-options")
    let lined = element(app, "add-page-lined")
    XCTAssertTrue(lined.waitForExistence(timeout: 10))
    XCTAssertTrue(lined.isSelected, "The sheet must mark the paper a plain tap would add")
    attach(app, "Add page paper choices")
    tap(app, "add-page-grid")
    XCTAssertTrue(element(app, "add-page-grid").waitForNonExistence(timeout: 10))
    waitForPage(app, 2)
    attach(app, "Grid page added to a lined note")
    assertSquares(app, "5mm", "A grid page in an A4 lined note must use 5 mm squares")

    // A plain tap adds the same paper with no extra step; a long press opens the choice.
    tap(app, "Pages")
    tap(app, "page-sidebar-add")
    XCTAssertFalse(element(app, "add-page-grid").exists, "A plain tap must not ask")
    waitForPage(app, 3)
    tap(app, "Pages")
    let add = element(app, "page-sidebar-add")
    XCTAssertTrue(add.waitForExistence(timeout: 10))
    add.press(forDuration: 0.8)
    let grid = element(app, "add-page-grid")
    XCTAssertTrue(grid.waitForExistence(timeout: 10), "A long press must open the paper choice")
    XCTAssertTrue(grid.isSelected, "The plain tap must have repeated the grid page")
    tap(app, "add-page-plain")
    waitForPage(app, 4)

    let relaunched = reopen(app, title: title)

    assertSquares(relaunched, "5mm", "Per-page paper must survive a relaunch")
    tap(relaunched, "editor-back")
  }

  func testTwoFingerDoubleTapUndoesAndThreeFingersRedo() {
    XCUIDevice.shared.orientation = .portrait
    let app = launchApp()
    let viewport = createNote(app, title: uniqueTitle("Finger undo"), paper: "plain-standard", pageSize: "letter")
    setFingerDrawing(app, true)
    let y = viewport.frame.minY + viewport.frame.height * 0.3
    let rect = CGRect(x: viewport.frame.midX - 60, y: y - 8, width: 120, height: 16)
    let center = CGPoint(x: viewport.frame.midX, y: viewport.frame.midY)
    func tapPage(_ taps: Int, fingers: Int) {
      let sent = expectation(description: "Deliver canvas touches")
      SendCanvasTaps(center, taps, fingers) { success, error in
        XCTAssertTrue(success, error?.localizedDescription ?? "Gesture delivery failed")
        sent.fulfill()
      }
      wait(for: [sent], timeout: 10)
    }
    // Nothing to undo yet: no error, no change.
    tapPage(2, fingers: 2)
    Thread.sleep(forTimeInterval: 1)
    XCTAssertFalse(app.alerts.firstMatch.exists, "With nothing to undo the gesture must do nothing")
    let blank = app.screenshot().image
    drag(app, from: CGPoint(x: viewport.frame.midX - 80, y: y), to: CGPoint(x: viewport.frame.midX + 80, y: y))
    XCTAssertGreaterThan(changedInkPixels(blank, app.screenshot().image, rect: rect), 20)

    // One two-finger tap and a pinch are not the gesture.
    tapPage(1, fingers: 2)
    Thread.sleep(forTimeInterval: 1)
    XCTAssertGreaterThan(changedInkPixels(blank, app.screenshot().image, rect: rect), 20, "A single two-finger tap must not undo")

    tapPage(2, fingers: 2)
    XCTAssertTrue(waitFor(NSPredicate { _, _ in
      changedInkPixels(blank, app.screenshot().image, rect: rect) < 20
    }, nil), "A two-finger double tap must undo the stroke and leave no marks")
    tapPage(2, fingers: 3)
    XCTAssertTrue(waitFor(NSPredicate { _, _ in
      changedInkPixels(blank, app.screenshot().image, rect: rect) > 20
    }, nil), "A three-finger double tap must redo it")

    setFingerDrawing(app, false)
    viewport.pinch(withScale: 1.6, velocity: 1)
    viewport.pinch(withScale: 0.5, velocity: -1)
    tap(app, "Undo")
    tap(app, "Redo")
    XCTAssertFalse(app.alerts.firstMatch.exists, "The pinches must have left the history alone")
    tap(app, "editor-back")
  }

  /// Turns the pen's Pressure switch on or off and leaves the popover closed.
  private func setPenPressure(_ app: XCUIApplication, _ on: Bool) {
    let pen = element(app, "tool-pen")
    XCTAssertTrue(pen.waitForExistence(timeout: 10))
    if !pen.isSelected { pen.tap() }
    pen.tap()
    let toggle = element(app, "pen-pressure")
    XCTAssertTrue(toggle.waitForExistence(timeout: 10), "The pen popover must offer Pressure")
    if (toggle.value as? String) != (on ? "1" : "0") { toggle.tap() }
    XCTAssertTrue(waitFor(NSPredicate(format: "value == %@", on ? "1" : "0"), toggle))
    attach(app, "Pen popover with Pressure \(on ? "on" : "off")")
    closePopover(app)
  }

  func testPenPressureSwitchDrawsAndSurvivesRelaunch() {
    let app = launchApp()
    let title = uniqueTitle("Even pen")
    let viewport = createNote(app, title: title, paper: "plain-standard", pageSize: "letter")
    // Tool settings are shared by every suite, so the switch always goes back on.
    addTeardownBlock { [unowned self] in
      let current = XCUIApplication(bundleIdentifier: "com.builderpro.opennotes")
      if self.element(current, "tool-pen").waitForExistence(timeout: 3) { self.setPenPressure(current, true) }
    }
    setPenPressure(app, false)
    setFingerDrawing(app, true)
    let y = viewport.frame.minY + viewport.frame.height * 0.3
    let rect = CGRect(x: viewport.frame.midX - 60, y: y - 8, width: 120, height: 16)
    let blank = app.screenshot().image
    drag(app, from: CGPoint(x: viewport.frame.midX - 80, y: y), to: CGPoint(x: viewport.frame.midX + 80, y: y))
    XCTAssertGreaterThan(changedInkPixels(blank, app.screenshot().image, rect: rect), 20, "The even pen must draw")
    attach(app, "Even pen stroke")

    let relaunched = reopen(app, title: title)

    XCTAssertGreaterThan(contrastingInkPixels(relaunched.screenshot().image, rect: rect), 20, "The even stroke must be saved")
    element(relaunched, "tool-pen").tap()
    XCTAssertTrue(waitFor(NSPredicate(format: "value == '0'"), element(relaunched, "pen-pressure")),
      "The pen must stay even after a relaunch")
    closePopover(relaunched)
  }
}
