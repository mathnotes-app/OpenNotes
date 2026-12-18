import XCTest
import UIKit

/// Horizontal page swiping, writing on a swiped-to page and finger double-tap zoom.
final class PageSwipeUITests: NotebookUITestCase {
  private let noteID = "note-audit-cross-asset"
  private let imageID = "inserted-image-cross-image"

  private func launchLibrary() -> XCUIApplication {
    NativeCanvasAudit.useRunLoopQuiescence()
    let app = XCUIApplication(bundleIdentifier: "com.builderpro.opennotes")
    app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    launchPrepared(app)
    dismissPrompts(app)
    return app
  }

  /// The community invitation and the system rating prompt can cover the library after a launch.
  private func dismissPrompts(_ app: XCUIApplication) {
    for label in ["Not now", "Not Now"] {
      let button = app.buttons[label]
      if button.waitForExistence(timeout: 2) { button.tap() }
    }
  }

  private func setPageDirection(_ app: XCUIApplication, _ direction: String) {
    tap(app, "Settings")
    tap(app, "page-direction-\(direction)")
    tap(app, "Done")
  }

  private func openNote(_ app: XCUIApplication) -> XCUIElement {
    tap(app, noteID)
    let viewport = element(app, "ink-viewport")
    XCTAssertTrue(viewport.waitForExistence(timeout: 20))
    XCTAssertTrue(element(app, "tool-pen").waitForExistence(timeout: 20))
    let disable = element(app, "Disable finger drawing")
    if disable.exists { disable.tap() }
    return viewport
  }

  /// Drawing on the last page appends a blank page, so only the page number is fixed.
  private func waitForPage(_ app: XCUIApplication, _ page: Int,
    file: StaticString = #filePath, line: UInt = #line) {
    // The title button merges the note title and page position into one label.
    let position = app.descendants(matching: .any)
      .matching(NSPredicate(format: "label CONTAINS %@", "Page \(page) of ")).firstMatch
    XCTAssertTrue(position.waitForExistence(timeout: 10), "The header must report page \(page)",
      file: file, line: line)
  }

  private func swipe(_ viewport: XCUIElement, from: CGFloat, to: CGFloat) {
    viewport.coordinate(withNormalizedOffset: CGVector(dx: from, dy: 0.75)).press(forDuration: 0.02,
      thenDragTo: viewport.coordinate(withNormalizedOffset: CGVector(dx: to, dy: 0.75)),
      withVelocity: .fast, thenHoldForDuration: 0)
    // The page turn slides out, jumps and slides in (about 0.4 s).
    Thread.sleep(forTimeInterval: 0.8)
  }

  private func waitForImageWidth(_ image: XCUIElement, near expected: CGFloat, _ message: String) {
    let predicate = NSPredicate { _, _ in abs(image.frame.width - expected) <= expected * 0.08 }
    let result = XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: predicate, object: nil)], timeout: 5)
    XCTAssertEqual(result, .completed, "\(message): width \(image.frame.width), expected \(expected)")
  }

  func testHorizontalPageSwipeDrawingAndDoubleTapZoom() {
    let app = launchLibrary()
    setPageDirection(app, "horizontal")
    defer {
      if element(app, "editor-back").exists { element(app, "editor-back").tap() }
      setPageDirection(app, "vertical")
    }
    var viewport = openNote(app)
    waitForPage(app, 1)
    XCTAssertTrue(element(app, "ink-viewport-page-mask-bottom").exists,
      "Paged mode must mask the screen below the current page")

    // Swipe to the second page.
    swipe(viewport, from: 0.85, to: 0.15)
    waitForPage(app, 2)
    let image = element(app, imageID)
    XCTAssertTrue(image.waitForExistence(timeout: 10))
    let fitWidth = image.frame.width
    attach(app, "Second page after a horizontal swipe")

    // Write on the second page with a finger stroke.
    tap(app, "Enable finger drawing")
    // Tapping the active pen opens its options; switch tools to select it plainly.
    tap(app, "tool-highlighter")
    tap(app, "tool-pen")
    let strokeY = viewport.frame.minY + viewport.frame.height * 0.6
    let strokeStart = viewport.frame.minX + viewport.frame.width * 0.3
    let strokeEnd = viewport.frame.minX + viewport.frame.width * 0.6
    let origin = app.coordinate(withNormalizedOffset: .zero)
    let before = app.screenshot().image
    origin.withOffset(CGVector(dx: strokeStart, dy: strokeY)).press(forDuration: 0.05,
      thenDragTo: origin.withOffset(CGVector(dx: strokeEnd, dy: strokeY)),
      withVelocity: .slow, thenHoldForDuration: 0.1)
    let after = app.screenshot().image
    let strokeRect = CGRect(x: strokeStart + 20, y: strokeY - 8, width: strokeEnd - strokeStart - 40, height: 16)
    XCTAssertGreaterThan(changedInkPixels(before, after, rect: strokeRect), 20,
      "A stroke drawn on the swiped-to page must appear under the finger")
    waitForPage(app, 2)
    tap(app, "Disable finger drawing")

    // Double tap zooms in around the tap, and a second double tap returns to fit.
    viewport.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.85)).doubleTap()
    waitForImageWidth(image, near: fitWidth * 2, "Double tap at fit must zoom to twice the fit scale")
    waitForPage(app, 2)
    attach(app, "Double-tap zoom on the second page")
    viewport.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).doubleTap()
    waitForImageWidth(image, near: fitWidth, "Double tap while zoomed must return to fit")

    // Swipe back to the first page.
    swipe(viewport, from: 0.15, to: 0.85)
    waitForPage(app, 1)

    // The stroke is saved on the second page and survives a relaunch.
    tap(app, "editor-back")
    XCTAssertTrue(element(app, noteID).waitForExistence(timeout: 15))
    app.terminate()
    launchPrepared(app)
    dismissPrompts(app)
    viewport = openNote(app)
    waitForPage(app, 1)
    swipe(viewport, from: 0.85, to: 0.15)
    waitForPage(app, 2)
    let predicate = NSPredicate { _, _ in contrastingInkPixels(app.screenshot().image, rect: strokeRect) > 20 }
    let saved = XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: predicate, object: nil)], timeout: 10)
    attach(app, "Second-page stroke after relaunch")
    XCTAssertEqual(saved, .completed, "The second-page stroke must survive a full relaunch")

    // Erasing on the swiped-to page works and restores the shared fixture.
    tap(app, "Enable finger drawing")
    tap(app, "tool-eraser")
    origin.withOffset(CGVector(dx: strokeStart - 10, dy: strokeY)).press(forDuration: 0.05,
      thenDragTo: origin.withOffset(CGVector(dx: strokeEnd + 10, dy: strokeY)),
      withVelocity: .slow, thenHoldForDuration: 0.1)
    let erased = NSPredicate { _, _ in contrastingInkPixels(app.screenshot().image, rect: strokeRect) < 5 }
    XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: erased, object: nil)], timeout: 5),
      .completed, "The eraser must remove the stroke on the swiped-to page")
    tap(app, "tool-pen")
    tap(app, "Disable finger drawing")
  }
}
