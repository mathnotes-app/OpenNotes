import XCTest

final class NotebookStallUITests: NotebookUITestCase {
  private let bundle = "com.builderpro.opennotes"

  /// Opens and closes the page sidebar over 100 dense pages, then types a page
  /// number in the go-to-page popover, the editor's page-number field since
  /// the sidebar's jump field was removed. Each tap is its own timing window.
  func testDensePagesAndKeyboardInteractionAudit() {
    let app = prepare()
    func timedTap(_ target: XCUIElement) {
      XCTAssertTrue(target.waitForExistence(timeout: 10), "Missing \(target)")
      let frame = target.frame
      let point = NativeCanvasAudit.point(app, CGPoint(x: frame.midX, y: frame.midY))
      NativeCanvasAudit.window(bundle: bundle) { point.tap() }
    }
    for _ in 0..<3 {
      timedTap(element(app, "editor-pages"))
      timedTap(element(app, "Close pages"))
      XCTAssertTrue(element(app, "Close pages").waitForNonExistence(timeout: 10))
      timedTap(element(app, "editor-page-indicator"))
      timedTap(element(app, "go-to-page-input"))
      timedTap(app.keys["1"].firstMatch)
      XCTAssertTrue(waitFor(NSPredicate(format: "value == '1'"), element(app, "go-to-page-input")))
      timedTap(element(app, "go-to-page-backdrop"))
      XCTAssertTrue(element(app, "go-to-page-popover").waitForNonExistence(timeout: 10))
      XCTAssertTrue(element(app, "ink-viewport").exists)
    }
    assertDenseInkVisible(app, context: "Repeated Pages and keyboard interactions")
    tap(app, "editor-back")
    XCTAssertTrue(element(app, "note-audit-performance-100-pages").waitForExistence(timeout: 15))
  }

  func testDensePanZoomInteractionAudit() {
    let app = prepare()
    NativeCanvasAudit.window(bundle: bundle) {
      for _ in 0..<3 {
        app.pinch(withScale: 2, velocity: 1)
        app.pinch(withScale: 0.5, velocity: -1)
        for _ in 0..<4 { app.swipeUp() }
        for _ in 0..<4 { app.swipeDown() }
      }
    }
    assertDenseInkVisible(app, context: "Repeated dense pan and zoom")
    tap(app, "editor-back")
    XCTAssertTrue(element(app, "note-audit-performance-100-pages").waitForExistence(timeout: 15))
  }

  func testDenseWritingDuringAutosaveInteractionAudit() {
    let app = prepare()
    tap(app, "Enable finger drawing")
    let bounds = element(app, "ink-viewport").frame
    let undoFrame = element(app, "Undo").frame
    let undoPoint = NativeCanvasAudit.point(app, CGPoint(x: undoFrame.midX, y: undoFrame.midY))
    NativeCanvasAudit.window(bundle: bundle) {
      for _ in 0..<3 {
        for row in 0..<6 {
          let y = bounds.minY + bounds.height * (0.3 + Double(row) * 0.08)
          let start = NativeCanvasAudit.point(app, CGPoint(x: bounds.minX + bounds.width * 0.25, y: y))
          let end = NativeCanvasAudit.point(app, CGPoint(x: bounds.minX + bounds.width * 0.75, y: y + bounds.height * 0.02))
          start.press(forDuration: 0.05, thenDragTo: end, withVelocity: .default, thenHoldForDuration: 0)
          Thread.sleep(forTimeInterval: 0.4)
        }
        for _ in 0..<6 { undoPoint.tap() }
      }
    }
    assertDenseInkVisible(app, context: "Drawing throughout repeated autosaves")
    tap(app, "editor-back")
    XCTAssertTrue(element(app, "note-audit-performance-100-pages").waitForExistence(timeout: 15))
  }
}
