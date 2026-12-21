import XCTest
import UIKit

/// Hiding annotations on an imported PDF shows the clean page, blocks drawing,
/// shows a way back, persists across relaunch, and never changes the ink.
/// Requires the simulator Files handoff (scripts/ci/prepare-pdf-picker-fixture.py)
/// and the seeded picker-fixture.pdf.
final class AnnotationVisibilityUITests: NotebookUITestCase {
  private func launch(pickFixture: Bool) -> XCUIApplication {
    NativeCanvasAudit.useRunLoopQuiescence()
    let app = XCUIApplication(bundleIdentifier: "com.builderpro.opennotes")
    app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    if pickFixture { app.launchEnvironment["OPENNOTES_PICK_TEST_PDF"] = "1" }
    launchPrepared(app)
    let dismiss = app.buttons["Not now"]
    if dismiss.waitForExistence(timeout: 2) { dismiss.tap() }
    let rating = app.buttons["Not Now"]
    if rating.waitForExistence(timeout: 2) { rating.tap() }
    return app
  }

  private func setAnnotationsVisible(_ app: XCUIApplication, _ visible: Bool) {
    tap(app, "editor-notebook-menu")
    let toggle = element(app, "notebook-show-annotations")
    XCTAssertTrue(toggle.waitForExistence(timeout: 8), "PDF notebooks offer the annotation toggle")
    if (toggle.value as? String == "1") != visible { toggle.tap() }
    XCTAssertEqual(toggle.value as? String, visible ? "1" : "0")
    tap(app, "notebook-menu-done")
  }

  private func waitFor(_ condition: @escaping () -> Bool, timeout: TimeInterval = 10) -> XCTWaiter.Result {
    let predicate = NSPredicate { _, _ in condition() }
    return XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: predicate, object: nil)], timeout: timeout)
  }

  /// Waits until `rect` stops changing between screenshots, so a baseline is
  /// never captured while the PDF page is still rendering at full resolution.
  private func settledScreenshot(_ app: XCUIApplication, rect: CGRect, timeout: TimeInterval = 20) -> UIImage {
    var previous = app.screenshot().image
    var stableSamples = 0
    let deadline = Date().addingTimeInterval(timeout)
    while Date() < deadline {
      Thread.sleep(forTimeInterval: 0.5)
      let next = app.screenshot().image
      stableSamples = changedInkPixels(previous, next, rect: rect) == 0 ? stableSamples + 1 : 0
      previous = next
      if stableSamples >= 3 { return next }
    }
    XCTFail("The page kept changing; no stable screenshot to compare against")
    return previous
  }

  private func attachImage(_ image: UIImage, _ name: String) {
    let attachment = XCTAttachment(image: image)
    attachment.name = name
    attachment.lifetime = .keepAlways
    add(attachment)
  }

  /// Waits for `condition` on fresh screenshots; on failure attaches the
  /// baseline and the last screenshot so the pixel difference can be inspected.
  private func assertScreen(_ app: XCUIApplication, baseline: UIImage, _ message: String,
    _ condition: @escaping (UIImage) -> Bool, file: StaticString = #filePath, line: UInt = #line) {
    let result = waitFor({ condition(app.screenshot().image) })
    if result != .completed {
      attachImage(baseline, "Baseline for: \(message)")
      attachImage(app.screenshot().image, "Screen for: \(message)")
    }
    XCTAssertEqual(result, .completed, message, file: file, line: line)
  }

  func testHideAnnotationsOnImportedPDF() {
    let app = launch(pickFixture: true)
    tap(app, "library-create")
    tap(app, "Import PDF, photo, text or Markdown")
    let viewport = element(app, "ink-viewport")
    XCTAssertTrue(viewport.waitForExistence(timeout: 20))
    XCTAssertEqual(waitFor({ contrastingInkPixels(app.screenshot().image) > 500 }, timeout: 20), .completed,
      "The imported PDF page must be visible")

    // Draw one stroke with the pen. Tapping the pen while it is already the
    // active tool opens its options popover, which would swallow the stroke.
    let enable = element(app, "Enable finger drawing")
    let disable = element(app, "Disable finger drawing")
    XCTAssertEqual(waitFor({ enable.exists || disable.exists }), .completed, "The finger drawing toggle must load")
    if enable.exists { enable.tap() }
    XCTAssertTrue(disable.waitForExistence(timeout: 8), "Finger drawing must be on to draw with the simulator")
    let pen = element(app, "tool-pen")
    XCTAssertTrue(pen.waitForExistence(timeout: 10))
    if !pen.isSelected { pen.tap() }
    XCTAssertTrue(pen.isSelected, "The pen must be the active tool")
    XCTAssertFalse(element(app, "tool-width-slider").exists, "No tool popover may cover the page")
    let inkRegion = CGRect(x: viewport.frame.minX + viewport.frame.width * 0.3,
                           y: viewport.frame.minY + viewport.frame.height * 0.50,
                           width: viewport.frame.width * 0.4, height: viewport.frame.height * 0.04)
    let blockedRegion = inkRegion.offsetBy(dx: 0, dy: viewport.frame.height * 0.12)
    let clean = settledScreenshot(app, rect: inkRegion.union(blockedRegion))
    viewport.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.52)).press(forDuration: 0.05,
      thenDragTo: viewport.coordinate(withNormalizedOffset: CGVector(dx: 0.7, dy: 0.52)),
      withVelocity: .slow, thenHoldForDuration: 0.1)
    assertScreen(app, baseline: clean, "The pen stroke must appear") { changedInkPixels(clean, $0, rect: inkRegion) > 20 }

    // Hide: the stroke disappears, the PDF stays, and the banner explains it.
    setAnnotationsVisible(app, false)
    let banner = element(app, "annotations-hidden-banner")
    XCTAssertTrue(banner.waitForExistence(timeout: 8), "Hidden annotations must show an indicator")
    assertScreen(app, baseline: clean, "Hidden annotations must leave the clean page") {
      changedInkPixels(clean, $0, rect: inkRegion) < 10
    }
    XCTAssertGreaterThan(contrastingInkPixels(app.screenshot().image), 500, "The PDF page must stay visible")
    XCTAssertFalse(element(app, "tool-pen").isHittable, "Tools are unavailable while annotations are hidden")
    attach(app, "Annotations hidden")

    // Drawing is off while hidden: a stroke elsewhere leaves no ink behind.
    viewport.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.64)).press(forDuration: 0.05,
      thenDragTo: viewport.coordinate(withNormalizedOffset: CGVector(dx: 0.7, dy: 0.64)),
      withVelocity: .slow, thenHoldForDuration: 0.1)

    // The setting persists for this notebook across a relaunch.
    tap(app, "editor-back")
    XCTAssertTrue(element(app, "library-create").waitForExistence(timeout: 15))
    let imported = app.descendants(matching: .any)
      .matching(NSPredicate(format: "identifier BEGINSWITH 'note-note-'")).firstMatch
    XCTAssertTrue(imported.waitForExistence(timeout: 10))
    let importedID = imported.identifier
    app.terminate()
    let relaunched = launch(pickFixture: false)
    tap(relaunched, importedID)
    XCTAssertTrue(element(relaunched, "ink-viewport").waitForExistence(timeout: 20))
    XCTAssertTrue(element(relaunched, "annotations-hidden-banner").waitForExistence(timeout: 10),
      "Hidden annotations must stay hidden after relaunch")

    // Show again from the banner: the first stroke is back, the blocked one never existed.
    tap(relaunched, "annotations-hidden-banner")
    XCTAssertTrue(element(relaunched, "annotations-hidden-banner").waitForNonExistence(timeout: 8))
    assertScreen(relaunched, baseline: clean, "Showing annotations must restore the saved stroke") {
      changedInkPixels(clean, $0, rect: inkRegion) > 20
    }
    let shown = settledScreenshot(relaunched, rect: blockedRegion)
    if changedInkPixels(clean, shown, rect: blockedRegion) >= 10 {
      attachImage(clean, "Baseline before the blocked stroke")
      attachImage(shown, "Page after showing annotations again")
    }
    XCTAssertLessThan(changedInkPixels(clean, shown, rect: blockedRegion), 10,
      "Drawing while annotations were hidden must not have created ink")
    XCTAssertTrue(element(relaunched, "tool-pen").isHittable, "Tools return with the annotations")
    attach(relaunched, "Annotations shown again")
  }
}
