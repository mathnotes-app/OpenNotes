import XCTest
import UIKit

/// Full-width pages, paper color, Recently Deleted, page deletion, manual
/// pages with pull-to-add, and voice notes synced to ink.
/// Uses the `audit-enh-*` fixtures from scripts/seed-native-audit.py.
final class EnhancementsUITests: NotebookUITestCase {
  override func tearDown() {
    XCUIDevice.shared.orientation = .portrait
    super.tearDown()
  }

  private func launch() -> XCUIApplication {
    NativeCanvasAudit.useRunLoopQuiescence()
    let app = XCUIApplication(bundleIdentifier: "com.builderpro.opennotes")
    app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    launchPrepared(app)
    dismissPrompts(app)
    return app
  }

  /// The MathNotes community card and the system App Store rating prompt
  /// (shown once after a note is saved) both cover the library.
  private func dismissPrompts(_ app: XCUIApplication) {
    for label in ["Not now", "Not Now"] {
      let button = app.buttons[label]
      if button.waitForExistence(timeout: 2) { button.tap() }
    }
  }

  /// "Page N of M" is part of the editor title's accessibility label.
  private func pageIndicator(_ app: XCUIApplication, _ text: String) -> XCUIElement {
    app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
  }

  private func open(_ app: XCUIApplication, _ noteID: String) -> XCUIElement {
    tap(app, "note-\(noteID)")
    let viewport = element(app, "ink-viewport")
    XCTAssertTrue(viewport.waitForExistence(timeout: 20))
    XCTAssertTrue(element(app, "tool-pen").waitForExistence(timeout: 20))
    return viewport
  }

  private func setFingerDrawing(_ app: XCUIApplication, enabled: Bool) {
    let toggle = element(app, enabled ? "Enable finger drawing" : "Disable finger drawing")
    if toggle.exists { toggle.tap() }
    XCTAssertTrue(element(app, enabled ? "Disable finger drawing" : "Enable finger drawing").waitForExistence(timeout: 5))
  }

  private func waitFor(_ condition: @escaping () -> Bool, timeout: TimeInterval) -> Bool {
    let predicate = NSPredicate { _, _ in condition() }
    return XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: predicate, object: nil)], timeout: timeout) == .completed
  }

  /// Mean color (0–255 per channel) of a screen region given in points.
  private func meanColor(_ image: UIImage, rect: CGRect) -> (r: Double, g: Double, b: Double) {
    guard let source = image.cgImage else { return (0, 0, 0) }
    let width = source.width, height = source.height
    var pixels = [UInt8](repeating: 0, count: width * height * 4)
    return pixels.withUnsafeMutableBytes { bytes -> (r: Double, g: Double, b: Double) in
      guard let context = CGContext(data: bytes.baseAddress, width: width, height: height,
        bitsPerComponent: 8, bytesPerRow: width * 4, space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue)
      else { return (0, 0, 0) }
      context.draw(source, in: CGRect(x: 0, y: 0, width: width, height: height))
      let data = bytes.bindMemory(to: UInt8.self)
      let scale = CGFloat(width) / image.size.width
      let area = rect.applying(CGAffineTransform(scaleX: scale, y: scale))
        .intersection(CGRect(x: 0, y: 0, width: width, height: height))
      guard !area.isNull, !area.isEmpty else { return (0, 0, 0) }
      var r = 0, g = 0, b = 0, count = 0
      for y in Int(area.minY)..<Int(area.maxY) {
        for x in Int(area.minX)..<Int(area.maxX) {
          let i = (y * width + x) * 4
          r += Int(data[i]); g += Int(data[i + 1]); b += Int(data[i + 2])
          count += 1
        }
      }
      guard count > 0 else { return (0, 0, 0) }
      return (Double(r) / Double(count), Double(g) / Double(count), Double(b) / Double(count))
    }
  }

  /// Mean brightness (0–255) of a screen region given in points.
  private func brightness(_ image: UIImage, rect: CGRect) -> Double {
    let color = meanColor(image, rect: rect)
    return (color.r + color.g + color.b) / 3
  }

  func testPageFillsScreenWidthInBothOrientations() {
    XCUIDevice.shared.orientation = .landscapeLeft
    let app = launch()
    let viewport = open(app, "audit-enh-pages")
    let page = element(app, "continuous-document-input")
    XCTAssertTrue(page.waitForExistence(timeout: 10))
    // An unfitted 820pt page covers only ~60% of a 13-inch iPad in landscape.
    XCTAssertTrue(waitFor({ page.frame.width >= viewport.frame.width * 0.9 }, timeout: 10),
      "Landscape page width \(page.frame.width) should fill the \(viewport.frame.width)pt viewport")
    attach(app, "Page fills the width in landscape")
    XCUIDevice.shared.orientation = .portrait
    XCTAssertTrue(waitFor({ page.frame.width >= viewport.frame.width * 0.9 }, timeout: 10),
      "Portrait page width \(page.frame.width) should fill the \(viewport.frame.width)pt viewport")
    attach(app, "Page fills the width in portrait")
  }

  func testNewNoteOpensAtFullWidthInPortrait() {
    XCUIDevice.shared.orientation = .portrait
    let app = launch()
    let viewport = open(app, "audit-enh-single")
    let page = element(app, "continuous-document-input")
    XCTAssertTrue(page.waitForExistence(timeout: 10))
    XCTAssertTrue(waitFor({ page.frame.width >= viewport.frame.width * 0.9 }, timeout: 10),
      "A note opened in portrait should fill the width: \(page.frame.width) of \(viewport.frame.width)pt")
    attach(app, "Note opened in portrait fills the width")
  }

  func testWhitePaperInDarkApp() {
    let app = launch()
    tap(app, "Settings")
    tap(app, "appearance-dark")
    tap(app, "paper-light")
    tap(app, "Done")
    let viewport = open(app, "audit-enh-single")
    let paper = CGRect(x: viewport.frame.midX - 100, y: viewport.frame.minY + viewport.frame.height * 0.4,
                       width: 200, height: 120)
    XCTAssertTrue(waitFor({ self.brightness(app.screenshot().image, rect: paper) > 200 }, timeout: 10),
      "Paper should stay white while the app is dark")
    attach(app, "White paper in a dark app")
    tap(app, "editor-preferences")
    tap(app, "paper-match")
    tap(app, "Done")
    XCTAssertTrue(waitFor({ self.brightness(app.screenshot().image, rect: paper) < 80 }, timeout: 10),
      "Paper should follow the dark app when set to match")
    attach(app, "Dark paper matching the app")
    tap(app, "editor-preferences")
    tap(app, "appearance-system")
    tap(app, "Done")
  }

  func testDeletedNoteCanBeRestoredFromRecentlyDeleted() {
    let app = launch()
    tap(app, "note-menu-audit-enh-trash")
    tap(app, "Delete")
    XCTAssertTrue(waitFor({ !self.element(app, "note-audit-enh-trash").exists }, timeout: 10),
      "A deleted note should leave the library")
    app.buttons["Recently Deleted"].tap()
    XCTAssertTrue(element(app, "trashed-audit-enh-trash").waitForExistence(timeout: 10))
    attach(app, "Recently Deleted")
    tap(app, "note-menu-audit-enh-trash")
    tap(app, "Restore")
    XCTAssertTrue(waitFor({ !self.element(app, "trashed-audit-enh-trash").exists }, timeout: 10))
    // The back button's label is ", Library": an unlabeled chevron, then the text.
    let back = app.descendants(matching: .any).matching(NSPredicate(format: "label ENDSWITH %@", "Library")).firstMatch
    XCTAssertTrue(back.waitForExistence(timeout: 10))
    back.tap()
    XCTAssertTrue(element(app, "note-audit-enh-trash").waitForExistence(timeout: 10),
      "A restored note should be back in the library")
  }

  func testDeleteSinglePage() {
    let app = launch()
    _ = open(app, "audit-enh-pages")
    XCTAssertTrue(pageIndicator(app, "of 3").waitForExistence(timeout: 10))
    app.buttons["Pages"].tap()
    // Touch and hold a thumbnail.
    let second = element(app, "page-thumbnail-2")
    XCTAssertTrue(second.waitForExistence(timeout: 10))
    second.press(forDuration: 1.2)
    let alert = app.alerts["Delete page 2?"]
    XCTAssertTrue(alert.waitForExistence(timeout: 10))
    alert.buttons["Delete"].tap()
    XCTAssertTrue(pageIndicator(app, "of 2").waitForExistence(timeout: 15),
      "The note should have two pages after deleting one")
    attach(app, "Page deleted from a thumbnail")
    // The trash icon on a thumbnail deletes that page.
    if !element(app, "page-delete-1").waitForExistence(timeout: 3) { app.buttons["Pages"].tap() }
    tap(app, "page-delete-1")
    let next = app.alerts.firstMatch
    XCTAssertTrue(next.waitForExistence(timeout: 10))
    next.buttons["Delete"].tap()
    XCTAssertTrue(pageIndicator(app, "of 1").waitForExistence(timeout: 15),
      "The trash icon should delete its page")
    attach(app, "Page deleted with the trash icon")
    // The deletions are saved: they survive leaving and reopening the note.
    tap(app, "editor-back")
    _ = open(app, "audit-enh-pages")
    XCTAssertTrue(pageIndicator(app, "of 1").waitForExistence(timeout: 15))
  }

  func testWritingDoesNotAddPagesAndPullingAddsOne() {
    let app = launch()
    let viewport = open(app, "audit-enh-single")
    setFingerDrawing(app, enabled: true)
    viewport.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.5)).press(forDuration: 0.05,
      thenDragTo: viewport.coordinate(withNormalizedOffset: CGVector(dx: 0.7, dy: 0.55)),
      withVelocity: .slow, thenHoldForDuration: 0.1)
    // Pages are added manually by default: writing on the last page must not append one.
    sleep(2)
    XCTAssertFalse(element(app, "ink-page-boundary-1").exists, "Writing should not add a page")
    setFingerDrawing(app, enabled: false)
    let boundary = element(app, "ink-page-boundary-1")
    for _ in 0..<3 where !boundary.exists {
      viewport.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.85)).press(forDuration: 0.05,
        thenDragTo: viewport.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.15)),
        withVelocity: .slow, thenHoldForDuration: 0.05)
      _ = boundary.waitForExistence(timeout: 3)
    }
    XCTAssertTrue(boundary.exists, "Pulling past the last page should add a page")
    XCTAssertFalse(element(app, "ink-page-boundary-2").exists, "One pull should add exactly one page")
    attach(app, "Page added by pulling past the end")
  }

  func testVoiceNoteRevealsInkDuringPlayback() {
    let app = launch()
    let viewport = open(app, "audit-enh-single")
    setFingerDrawing(app, enabled: true)
    tap(app, "editor-record")
    XCTAssertTrue(element(app, "voice-recording-pill").waitForExistence(timeout: 15), "Recording should start")
    sleep(1)
    let start = viewport.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.3))
    let end = viewport.coordinate(withNormalizedOffset: CGVector(dx: 0.7, dy: 0.3))
    start.press(forDuration: 0.05, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.1)
    sleep(2)
    tap(app, "voice-stop")
    let openButton = element(app, "voice-notes-open")
    XCTAssertTrue(openButton.waitForExistence(timeout: 15), "The recording should be saved")
    let stroke = CGRect(x: viewport.frame.minX + viewport.frame.width * 0.35,
                        y: viewport.frame.minY + viewport.frame.height * 0.3 - 10,
                        width: viewport.frame.width * 0.3, height: 20)
    XCTAssertTrue(waitFor({ contrastingInkPixels(app.screenshot().image, rect: stroke, eitherDirection: true) > 40 }, timeout: 10),
      "The stroke should be visible before playback")
    // Any pen color works: ink is measured as contrast against the paper.
    // Opening the player puts the cursor at the start: ink written later is faded.
    // Tap by coordinate: the chip is replaced by the player, and an element tap
    // would retry on the vanished chip and land on Play.
    openButton.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
    XCTAssertTrue(element(app, "voice-player").waitForExistence(timeout: 10))
    XCTAssertTrue(waitFor({ contrastingInkPixels(app.screenshot().image, rect: stroke, eitherDirection: true) < 10 }, timeout: 10),
      "Ink written during the recording should be faded at the start of playback")
    attach(app, "Ink faded at the start of playback")
    tap(app, "voice-play")
    XCTAssertTrue(waitFor({ contrastingInkPixels(app.screenshot().image, rect: stroke, eitherDirection: true) > 40 }, timeout: 20),
      "Ink should reappear as playback reaches the moment it was written")
    attach(app, "Ink revealed during playback")
    // Tapping the ink with a finger plays from that moment.
    setFingerDrawing(app, enabled: false)
    let playButton = element(app, "voice-play")
    if playButton.label == "Pause" { playButton.tap() }
    viewport.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3)).tap()
    XCTAssertTrue(waitFor({ playButton.label == "Pause" }, timeout: 10), "Tapping ink should start playback")
    tap(app, "voice-close")
    // The recording survives leaving the note.
    tap(app, "editor-back")
    _ = open(app, "audit-enh-single")
    let reopened = element(app, "voice-notes-open")
    XCTAssertTrue(reopened.waitForExistence(timeout: 15))
    // Deleting the loaded recording while it plays closes the player without crashing.
    reopened.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
    XCTAssertTrue(element(app, "voice-player").waitForExistence(timeout: 10))
    tap(app, "voice-play")
    tap(app, "voice-delete")
    let confirm = app.alerts.firstMatch
    XCTAssertTrue(confirm.waitForExistence(timeout: 5), "Deleting should ask for confirmation")
    confirm.buttons["Delete"].tap()
    XCTAssertTrue(waitFor({ !self.element(app, "voice-player").exists }, timeout: 10), "The player should close")
    XCTAssertEqual(app.state, .runningForeground, "The app should keep running")
    XCTAssertFalse(element(app, "voice-notes-open").exists, "The deleted recording should be gone")
    tap(app, "editor-back")
    _ = open(app, "audit-enh-single")
    sleep(2)
    XCTAssertFalse(element(app, "voice-notes-open").exists, "The deletion should be saved")
  }

  func testBuiltInCover() {
    let app = launch()
    // Grid view puts the cover at a predictable place on the card.
    tap(app, "Settings")
    tap(app, "library-layout-grid")
    tap(app, "Done")
    let card = element(app, "note-audit-enh-single")
    // The upper middle of the cover: clear of the spine and of the forest cover's band.
    let coverRegion = { CGRect(x: card.frame.minX + card.frame.width * 0.35, y: card.frame.minY + card.frame.height * 0.2,
                               width: card.frame.width * 0.3, height: card.frame.height * 0.15) }
    // The forest cover is #2F5D50.
    let isForest = { () -> Bool in
      let c = self.meanColor(app.screenshot().image, rect: coverRegion())
      return abs(c.r - 47) < 20 && abs(c.g - 93) < 20 && abs(c.b - 80) < 20
    }
    tap(app, "note-menu-audit-enh-single")
    tap(app, "Choose cover")
    XCTAssertTrue(element(app, "cover-from-photos").waitForExistence(timeout: 10), "The cover picker should open")
    attach(app, "Cover picker")
    tap(app, "cover-option-forest")
    for _ in 0..<6 where !card.isHittable { app.swipeUp() }
    XCTAssertTrue(waitFor(isForest, timeout: 10), "The card should show the forest cover")
    attach(app, "Built-in cover on the card")
    // The cover is saved with the note.
    app.terminate()
    let relaunched = launch()
    for _ in 0..<6 where !card.isHittable { relaunched.swipeUp() }
    XCTAssertTrue(waitFor(isForest, timeout: 10), "The cover should survive a relaunch")
    tap(relaunched, "note-menu-audit-enh-single")
    tap(relaunched, "Remove cover")
    XCTAssertTrue(waitFor({ !isForest() }, timeout: 10), "Removing the cover should restore the page preview")
  }
}
