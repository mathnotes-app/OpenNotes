import XCTest
import UIKit

/// Page sizes, deleted-page recovery, switching back after erasing, locked
/// zoom and moving lasso-selected ink across a page boundary, or stopping it
/// at the page edge in Horizontal paging. Every test creates its own uniquely
/// titled note, so no seeded fixtures are needed.
/// The A4 test leaves its exported PDF in the app's temporary directory;
/// CI checks that file's page size with scripts/ci/check-export-page-size.py.
final class PaperAndTrashUITests: NotebookUITestCase {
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

  /// Creates a titled note on narrow lined paper, optionally choosing a page size first.
  @discardableResult
  private func createNote(_ app: XCUIApplication, title: String, pageSize: String? = nil) -> XCUIElement {
    tap(app, "library-create")
    tap(app, "New Note")
    if let pageSize {
      let option = element(app, "new-note-page-size-\(pageSize)")
      XCTAssertTrue(option.waitForExistence(timeout: 10))
      option.tap()
      XCTAssertTrue(waitFor(NSPredicate(format: "selected == true"), option), "\(pageSize) must be chosen")
    }
    let field = element(app, "new-note-title")
    XCTAssertTrue(field.waitForExistence(timeout: 10))
    field.tap()
    typeReliably(field, title)
    tap(app, "paper-lined-narrow")
    let viewport = element(app, "ink-viewport")
    XCTAssertTrue(viewport.waitForExistence(timeout: 30))
    XCTAssertTrue(element(app, "tool-pen").waitForExistence(timeout: 20))
    return viewport
  }

  private func openNote(_ app: XCUIApplication, title: String) -> XCUIElement {
    let card = app.descendants(matching: .any).matching(
      NSPredicate(format: "identifier BEGINSWITH 'note-' AND NOT (identifier BEGINSWITH 'note-menu-') AND label CONTAINS %@", title)).firstMatch
    XCTAssertTrue(card.waitForExistence(timeout: 15), "Missing library card for \(title)")
    for _ in 0..<6 where !card.isHittable { app.swipeUp() }
    card.tap()
    let viewport = element(app, "ink-viewport")
    XCTAssertTrue(viewport.waitForExistence(timeout: 30))
    XCTAssertTrue(element(app, "tool-pen").waitForExistence(timeout: 20))
    return viewport
  }

  private func addPage(_ app: XCUIApplication) {
    tap(app, "Pages")
    tap(app, "Add page")
    XCTAssertTrue(element(app, "Add page").waitForNonExistence(timeout: 20))
  }

  /// Scrolls (finger drawing must be off) until a page boundary sits near the middle of the viewport.
  private func centerBoundary(_ app: XCUIApplication, _ viewport: XCUIElement, _ index: Int) -> XCUIElement {
    let boundary = element(app, "ink-page-boundary-\(index)")
    XCTAssertTrue(boundary.waitForExistence(timeout: 10))
    for _ in 0..<8 {
      let offset = viewport.frame.midY - boundary.frame.midY
      if abs(offset) < viewport.frame.height * 0.15 { break }
      let margin = viewport.coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: 0.5))
      margin.press(forDuration: 0.1, thenDragTo: margin.withOffset(CGVector(dx: 0, dy: max(-300, min(300, offset)))),
        withVelocity: .slow, thenHoldForDuration: 0.5)
    }
    XCTAssertLessThan(abs(viewport.frame.midY - boundary.frame.midY), viewport.frame.height * 0.2,
      "Page boundary \(index) must be brought into view")
    return boundary
  }

  /// Height over width of one page as drawn, from the spacing of two page boundaries.
  private func pageAspect(_ app: XCUIApplication) -> CGFloat {
    let first = element(app, "ink-page-boundary-1")
    let second = element(app, "ink-page-boundary-2")
    XCTAssertTrue(first.waitForExistence(timeout: 10) && second.waitForExistence(timeout: 10))
    return (second.frame.midY - first.frame.midY) / first.frame.width
  }

  func testA4NoteKeepsItsShapeExportsA4AndCanChangeSize() {
    let app = launchApp()
    createNote(app, title: uniqueTitle("A4 paper"), pageSize: "a4")
    addPage(app)
    addPage(app)
    XCTAssertEqual(pageAspect(app), 1160.0 / 820.0, accuracy: 0.015, "An A4 note must draw A4-shaped pages")
    tap(app, "editor-notebook-menu")
    XCTAssertTrue(waitFor(NSPredicate(format: "selected == true"), element(app, "note-page-size-a4")),
      "The note menu must show the note's A4 page size")
    tap(app, "notebook-menu-done")

    // The CI job then checks this export's pages are exactly A4 (check-export-page-size.py).
    exportPDF(app)
    assertPDFShareSheet(app)
    attach(app, "A4 note export share sheet")
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.1, dy: 0.9)).tap()
    XCTAssertTrue(element(app, "ShareSheet.RemoteContainerView").waitForNonExistence(timeout: 15))

    // Growing never moves content, so Letter applies without a warning.
    tap(app, "editor-notebook-menu")
    tap(app, "note-page-size-letter")
    XCTAssertTrue(waitFor(NSPredicate(format: "selected == true"), element(app, "note-page-size-letter")))
    tap(app, "notebook-menu-done")
    XCTAssertEqual(pageAspect(app), 1061.0 / 820.0, accuracy: 0.015, "Switching to Letter must redraw Letter-shaped pages")
  }

  func testDeletedPageRestoresFromTrashWithItsInk() {
    let app = launchApp()
    let title = uniqueTitle("Trash page")
    let viewport = createNote(app, title: title)
    setFingerDrawing(app, true)
    let center = CGPoint(x: viewport.frame.midX, y: viewport.frame.minY + viewport.frame.height * 0.3)
    let rect = CGRect(x: center.x - 70, y: center.y - 8, width: 140, height: 16)
    let blank = app.screenshot().image
    drag(app, from: CGPoint(x: center.x - 80, y: center.y), to: CGPoint(x: center.x + 80, y: center.y))
    XCTAssertGreaterThan(changedInkPixels(blank, app.screenshot().image, rect: rect), 20)
    if !element(app, "ink-page-boundary-1").waitForExistence(timeout: 3) { addPage(app) }

    tap(app, "Pages")
    tap(app, "Delete page 1")
    confirmAlert(app, "Delete")
    XCTAssertLessThan(changedInkPixels(blank, app.screenshot().image, rect: rect), 20,
      "The deleted page's ink must leave the note")

    tap(app, "editor-back")
    tap(app, "Trash")
    XCTAssertTrue(element(app, "Page 1 of \(title)").waitForExistence(timeout: 10),
      "Trash must list the page with its note title and page number")
    tap(app, "trash-restore-page-\(title)-1")
    XCTAssertTrue(element(app, "trash-restore-page-\(title)-1").waitForNonExistence(timeout: 10))
    tap(app, "trash-done")

    _ = openNote(app, title: title)
    XCTAssertGreaterThan(changedInkPixels(blank, app.screenshot().image, rect: rect), 20,
      "The restored page must be back in its original place with its ink")
    attach(app, "Restored page")
    tap(app, "editor-back")
  }

  func testEraserReturnsToHighlighterWithItsTip() {
    let app = launchApp()
    let viewport = createNote(app, title: uniqueTitle("Eraser return"))
    // Turned off again before leaving the note; if the test stops early the
    // teardown block below does it instead.
    var restored = setEraserReturn(app, true)
    if !restored {
      // A teardown block runs even after a failed assertion stops the test,
      // which a Swift `defer` does not, so the preference never leaks into
      // later suites. The switch lives in the eraser popover, so it needs an
      // open note; the test leaves one open, or the block opens a new one.
      addTeardownBlock { [unowned self] in
        guard !restored else { return }
        let current = XCUIApplication(bundleIdentifier: "com.builderpro.opennotes")
        if current.state != .runningForeground { self.launchPrepared(current) }
        if !self.element(current, "tool-eraser").waitForExistence(timeout: 3) {
          self.createNote(current, title: self.uniqueTitle("Eraser restore"))
        }
        self.setEraserReturn(current, false)
      }
    }

    setFingerDrawing(app, true)
    setHighlighterTip(app, "chisel")

    let y = viewport.frame.minY + viewport.frame.height * 0.35
    let rect = CGRect(x: viewport.frame.midX - 70, y: y - 8, width: 140, height: 16)
    let blank = app.screenshot().image
    drag(app, from: CGPoint(x: viewport.frame.midX - 90, y: y), to: CGPoint(x: viewport.frame.midX + 90, y: y))
    let inked = app.screenshot().image
    XCTAssertGreaterThan(changedInkPixels(blank, inked, rect: rect), 20)

    tap(app, "tool-eraser")
    drag(app, from: CGPoint(x: viewport.frame.midX, y: y - 40), to: CGPoint(x: viewport.frame.midX, y: y + 40))
    XCTAssertGreaterThan(changedInkPixels(inked, app.screenshot().image, rect: rect), 20, "The eraser stroke must erase")
    let highlighter = element(app, "tool-highlighter")
    XCTAssertTrue(waitFor(NSPredicate(format: "selected == true"), highlighter),
      "After one eraser stroke the highlighter must be selected again")
    XCTAssertFalse(element(app, "tool-eraser").isSelected)
    highlighter.tap()
    XCTAssertTrue(waitFor(NSPredicate(format: "selected == true"), element(app, "highlighter-tip-chisel")),
      "The highlighter must come back with its chisel tip")
    closePopover(app)
    // Leave the shared highlighter round for other suites.
    setHighlighterTip(app, "round")
    if !restored {
      setEraserReturn(app, false)
      restored = true
    }
    tap(app, "editor-back")
  }

  func testZoomLockBlocksPinchAndDoubleTapButKeepsScrolling() {
    let app = launchApp()
    let title = uniqueTitle("Zoom lock")
    let viewport = createNote(app, title: title)
    addPage(app)
    setFingerDrawing(app, false)
    let boundary = element(app, "ink-page-boundary-1")
    XCTAssertTrue(boundary.waitForExistence(timeout: 10))
    let fitWidth = boundary.frame.width

    XCTAssertFalse(element(app, "editor-zoom-lock-chip").exists, "No lock chip while zoom is free")
    tap(app, "editor-notebook-menu")
    let lock = element(app, "notebook-zoom-lock")
    XCTAssertTrue(lock.waitForExistence(timeout: 10), "Zoom lock lives in the note menu")
    XCTAssertTrue(lock.label.hasPrefix("Lock zoom at "), "The switch must name the zoom it keeps, found \(lock.label)")
    lock.tap()
    XCTAssertTrue(waitFor(NSPredicate(format: "value == '1'"), lock))
    tap(app, "notebook-menu-done")
    let chip = element(app, "editor-zoom-lock-chip")
    XCTAssertTrue(waitFor(NSPredicate(format: "exists == true AND label BEGINSWITH 'Zoom locked at'"), chip),
      "A locked note must show the lock chip in the header")
    attach(app, "Zoom locked")

    viewport.pinch(withScale: 2.2, velocity: 1)
    Thread.sleep(forTimeInterval: 1)
    XCTAssertEqual(boundary.frame.width, fitWidth, accuracy: fitWidth * 0.02, "Pinch must not zoom while locked")
    viewport.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6)).doubleTap()
    Thread.sleep(forTimeInterval: 1)
    XCTAssertEqual(boundary.frame.width, fitWidth, accuracy: fitWidth * 0.02, "Double tap must not zoom while locked")
    let beforeScroll = boundary.frame.midY
    _ = centerBoundary(app, viewport, 1)
    XCTAssertNotEqual(boundary.frame.midY, beforeScroll, accuracy: 20, "Scrolling must still work while locked")

    tap(app, "editor-back")
    app.terminate()
    let relaunched = launchApp()
    let reopened = openNote(relaunched, title: title)
    let reopenedChip = element(relaunched, "editor-zoom-lock-chip")
    XCTAssertTrue(waitFor(NSPredicate(format: "exists == true AND label BEGINSWITH 'Zoom locked at'"), reopenedChip),
      "The note must reopen with its zoom locked")
    setFingerDrawing(relaunched, false)
    // Tapping the chip unlocks, and the note menu agrees.
    reopenedChip.tap()
    XCTAssertTrue(waitFor(NSPredicate(format: "exists == false"), reopenedChip))
    tap(relaunched, "editor-notebook-menu")
    XCTAssertTrue(waitFor(NSPredicate(format: "value == '0'"), element(relaunched, "notebook-zoom-lock")))
    tap(relaunched, "notebook-menu-done")
    let reopenedBoundary = element(relaunched, "ink-page-boundary-1")
    reopened.pinch(withScale: 2.2, velocity: 1)
    XCTAssertTrue(waitFor(NSPredicate { _, _ in reopenedBoundary.frame.width > fitWidth * 1.3 }, nil),
      "Pinch must zoom again once unlocked")
    tap(relaunched, "editor-back")
  }

  /// XCUITest only synthesizes straight drags. The engine's lasso also selects
  /// strokes its path crosses, so a straight lasso through the stroke selects it.
  func testLassoSelectionMovesInkOntoTheNextPageAsOneUndo() {
    let app = launchApp()
    let title = uniqueTitle("Lasso move")
    let viewport = createNote(app, title: title)
    addPage(app)
    setFingerDrawing(app, false)
    let y = centerBoundary(app, viewport, 1).frame.midY
    let x = viewport.frame.midX
    setFingerDrawing(app, true)
    // Tapping the tool already in use opens its settings popover, which can
    // cover the toolbar; select the pen only when another tool is active.
    let pen = element(app, "tool-pen")
    XCTAssertTrue(pen.waitForExistence(timeout: 10))
    if !pen.isSelected { pen.tap() }
    XCTAssertTrue(waitFor(NSPredicate(format: "selected == true"), pen), "The pen must be selected")
    XCTAssertFalse(element(app, "tool-width-slider").exists, "No tool popover may cover the page")

    let above = CGRect(x: x - 40, y: y - 210, width: 80, height: 100)
    let below = above.offsetBy(dx: 0, dy: 240)
    let blank = app.screenshot().image
    drag(app, from: CGPoint(x: x - 30, y: y - 200), to: CGPoint(x: x + 30, y: y - 120))
    XCTAssertGreaterThan(changedInkPixels(blank, app.screenshot().image, rect: above), 20)

    tap(app, "tool-select")
    drag(app, from: CGPoint(x: x - 80, y: y - 160), to: CGPoint(x: x + 80, y: y - 160))
    attach(app, "Lasso crossing the stroke")
    drag(app, from: CGPoint(x: x, y: y - 160), to: CGPoint(x: x, y: y + 80))
    attach(app, "Selection dragged onto the next page")
    tap(app, "tool-pen")
    let moved = app.screenshot().image
    attach(app, "Lasso selection moved across the page boundary")
    XCTAssertLessThan(changedInkPixels(blank, moved, rect: above), 20, "The ink must leave the first page")
    XCTAssertGreaterThan(changedInkPixels(blank, moved, rect: below), 20, "The ink must land on the second page")

    // History runs on a queue and the native canvas draws asynchronously.
    // Check both pages in one frame after a single tap, without retrying it.
    func assertMove(_ action: String, ink: CGRect, empty: CGRect) {
      tap(app, action)
      let rendered = waitFor(NSPredicate { _, _ in
        let frame = app.screenshot().image
        return changedInkPixels(blank, frame, rect: ink) > 20 &&
          changedInkPixels(blank, frame, rect: empty) < 20
      }, nil, timeout: 5)
      if !rendered { attach(app, "Cross-page lasso after \(action)") }
      XCTAssertTrue(rendered, "One \(action) must move the stroke without leaving a copy")
    }
    assertMove("Undo", ink: above, empty: below)
    assertMove("Redo", ink: below, empty: above)

    tap(app, "editor-back")
    app.terminate()
    let relaunched = launchApp()
    let reopened = openNote(relaunched, title: title)
    setFingerDrawing(relaunched, false)
    let reopenedY = centerBoundary(relaunched, reopened, 1).frame.midY
    XCTAssertGreaterThan(contrastingInkPixels(relaunched.screenshot().image,
      rect: CGRect(x: x - 40, y: reopenedY + 30, width: 80, height: 100)), 20,
      "The moved ink must be saved on the second page")
    tap(relaunched, "editor-back")
  }

  /// Scrolls the shown page up (finger drawing must be off) until its bottom
  /// edge, where the mask over the next page starts, is on screen with room
  /// for a finger below it, and returns that edge's screen y. Paging stops
  /// the page bottom just above the viewport bottom, so little room remains.
  private func revealPageBottom(_ app: XCUIApplication, _ viewport: XCUIElement) -> CGFloat {
    let mask = element(app, "ink-viewport-page-mask-bottom")
    XCTAssertTrue(mask.waitForExistence(timeout: 10), "Horizontal paging must mask the next page")
    let limit = viewport.frame.maxY - 12
    for _ in 0..<6 where mask.frame.minY > limit {
      // The right margin stays clear of the ink drawn mid-page.
      let start = viewport.coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: 0.7))
      start.press(forDuration: 0.1, thenDragTo: start.withOffset(CGVector(dx: 0, dy: -300)),
        withVelocity: .slow, thenHoldForDuration: 0.5)
    }
    let edge = mask.frame.minY
    XCTAssertLessThan(edge, limit, "The page bottom must be brought into view")
    return edge
  }

  /// The upper half of where the 80 pt tall test stroke rests once stopped at
  /// a page bottom edge. Ink that slid past the edge leaves this band empty.
  private func edgeRect(x: CGFloat, bottom: CGFloat) -> CGRect {
    CGRect(x: x - 40, y: bottom - 80, width: 80, height: 35)
  }

  /// In Horizontal (swipe) paging only one page shows. Dragging lasso-selected
  /// ink past the page's bottom edge must stop it at the edge, never slide it
  /// under the mask onto a page the user cannot see or off the document.
  func testHorizontalLassoDragStopsAtThePageEdge() {
    let app = launchApp()
    usePageDirection(app, "horizontal")
    let title = uniqueTitle("Lasso edge")
    // One page: past the last page the ink used to leave the document. Adding
    // a page in Horizontal paging would also turn to it.
    let viewport = createNote(app, title: title)
    setFingerDrawing(app, false)
    let bottom = revealPageBottom(app, viewport)
    let x = viewport.frame.midX
    setFingerDrawing(app, true)
    let pen = element(app, "tool-pen")
    if !pen.isSelected { pen.tap() }
    XCTAssertTrue(waitFor(NSPredicate(format: "selected == true"), pen), "The pen must be selected")

    let original = CGRect(x: x - 40, y: bottom - 210, width: 80, height: 100)
    let atEdge = edgeRect(x: x, bottom: bottom)
    let blank = app.screenshot().image
    drag(app, from: CGPoint(x: x - 30, y: bottom - 200), to: CGPoint(x: x + 30, y: bottom - 120))
    XCTAssertGreaterThan(changedInkPixels(blank, app.screenshot().image, rect: original), 20)

    tap(app, "tool-select")
    drag(app, from: CGPoint(x: x - 80, y: bottom - 160), to: CGPoint(x: x + 80, y: bottom - 160))
    attach(app, "Lasso crossing the stroke near the page bottom")
    // Grab the selection's center, 50 pt from its resize handles (28 pt hit
    // radius), so this moves rather than resizes. Unclamped, the ink would
    // travel about 46 pt past the edge while the finger stays on screen.
    drag(app, from: CGPoint(x: x, y: bottom - 160), to: CGPoint(x: x, y: bottom + 6))
    attach(app, "Selection dragged past the page bottom")
    tap(app, "tool-pen")
    let moved = app.screenshot().image
    attach(app, "Ink stopped at the page edge")
    XCTAssertLessThan(changedInkPixels(blank, moved, rect: original), 20, "The ink must leave its old place")
    XCTAssertGreaterThan(changedInkPixels(blank, moved, rect: atEdge), 20,
      "The ink must stop at the bottom edge of the shown page instead of sliding under the mask")
    waitForPage(app, 1)

    tap(app, "editor-back")
    app.terminate()
    let relaunched = launchApp()
    let reopened = openNote(relaunched, title: title)
    setFingerDrawing(relaunched, false)
    let reopenedBottom = revealPageBottom(relaunched, reopened)
    let saved = edgeRect(x: x, bottom: reopenedBottom)
    XCTAssertGreaterThan(contrastingInkPixels(relaunched.screenshot().image, rect: saved), 20,
      "The ink must be saved at the bottom of page 1")
  }
}
