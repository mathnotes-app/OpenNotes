import XCTest
import UIKit

/// Floating toolbar: pen presets, the voice record button, and re-docking
/// after rotation. Every test creates its own note, so no seeded fixtures are
/// required.
final class ToolbarUITests: NotebookUITestCase {
  private let presetChips = NSPredicate(
    format: "identifier BEGINSWITH 'preset-' AND NOT (identifier BEGINSWITH 'preset-menu') AND NOT (identifier BEGINSWITH 'preset-save')")

  override func tearDown() {
    XCUIDevice.shared.orientation = .portrait
    super.tearDown()
  }

  private func launchApp() -> XCUIApplication {
    let app = XCUIApplication(bundleIdentifier: "com.builderpro.opennotes")
    app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    launchPrepared(app)
    let dismiss = app.buttons["Not now"]
    if dismiss.waitForExistence(timeout: 2) { dismiss.tap() }
    return app
  }

  @discardableResult
  private func createNote(_ app: XCUIApplication) -> XCUIElement {
    tap(app, "library-create")
    tap(app, "New Note")
    tap(app, "paper-lined-narrow")
    let viewport = element(app, "ink-viewport")
    XCTAssertTrue(viewport.waitForExistence(timeout: 20))
    XCTAssertTrue(element(app, "tool-pen").waitForExistence(timeout: 20))
    return viewport
  }

  private func chips(_ app: XCUIApplication) -> XCUIElementQuery {
    app.buttons.matching(presetChips)
  }

  /// Preset rows in the open preset sheet; unlike toolbar buttons these include
  /// presets that did not fit in the toolbar.
  private func menuRows(_ app: XCUIApplication) -> XCUIElementQuery {
    app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'preset-menu-' AND identifier != 'preset-menu-done'"))
  }

  /// The size readout printed beside the "Size" caption in the tool settings card.
  private func sizeReadout(_ app: XCUIApplication) -> String {
    let caption = app.staticTexts.matching(NSPredicate(format: "label == %@", "Size")).firstMatch
    XCTAssertTrue(caption.waitForExistence(timeout: 10))
    let readout = app.staticTexts.allElementsBoundByIndex.first {
      abs($0.frame.midY - caption.frame.midY) < 4 && $0.frame.minX > caption.frame.maxX
    }
    XCTAssertNotNil(readout, "Missing size readout")
    return readout?.label ?? ""
  }

  /// Opens the active tool's settings, drags its width slider and returns the new size.
  private func setWidth(_ app: XCUIApplication, tool: String, to position: CGFloat) -> String {
    let button = element(app, tool)
    if !button.isSelected { button.tap() }
    button.tap()
    let slider = element(app, "tool-width-slider")
    XCTAssertTrue(slider.waitForExistence(timeout: 10))
    slider.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).press(forDuration: 0.05,
      thenDragTo: slider.coordinate(withNormalizedOffset: CGVector(dx: position, dy: 0.5)),
      withVelocity: .slow, thenHoldForDuration: 0.1)
    let value = sizeReadout(app)
    closePopover(app)
    return value
  }

  private func widthOfActiveTool(_ app: XCUIApplication, tool: String) -> String {
    tap(app, tool)
    let slider = element(app, "tool-width-slider")
    XCTAssertTrue(slider.waitForExistence(timeout: 10))
    let value = sizeReadout(app)
    closePopover(app)
    return value
  }

  private func removeAllPresets(_ app: XCUIApplication) {
    tap(app, "toolbar-presets")
    XCTAssertTrue(element(app, "preset-save").waitForExistence(timeout: 10))
    let trash = app.buttons.matching(NSPredicate(format: "label == 'Delete'"))
    while trash.firstMatch.exists {
      trash.firstMatch.tap()
      let confirm = app.alerts.buttons["Delete"]
      XCTAssertTrue(confirm.waitForExistence(timeout: 5))
      confirm.tap()
      _ = waitFor(NSPredicate(format: "exists == false"), confirm, timeout: 5)
    }
    tap(app, "preset-menu-done")
    XCTAssertTrue(waitFor(NSPredicate(format: "count == 0"), chips(app)))
  }

  private func saveCurrentPen(_ app: XCUIApplication) {
    tap(app, "toolbar-presets")
    let save = element(app, "preset-save")
    XCTAssertTrue(save.waitForExistence(timeout: 10))
    XCTAssertTrue(save.isEnabled, "Saving a new pen must be possible")
    let before = menuRows(app).count
    save.tap()
    XCTAssertTrue(waitFor(NSPredicate(format: "count == \(before + 1)"), menuRows(app)))
    tap(app, "preset-menu-done")
  }

  func testPenPresetRestoresExactPenAndSurvivesRelaunch() {
    let app = launchApp()
    createNote(app)
    removeAllPresets(app)

    let savedWidth = setWidth(app, tool: "tool-highlighter", to: 0.85)
    saveCurrentPen(app)
    let chip = chips(app).firstMatch
    XCTAssertTrue(chip.label.hasPrefix("Use preset Highlighter"), "Unexpected preset label \(chip.label)")
    XCTAssertTrue(chip.isSelected, "The preset matching the current pen must be highlighted")

    // Saving the identical pen again is refused with an explanation.
    tap(app, "toolbar-presets")
    XCTAssertFalse(element(app, "preset-save").isEnabled)
    XCTAssertTrue(element(app, "preset-save-note").label.hasPrefix("This pen is already saved as"))
    tap(app, "preset-menu-done")

    // Change the highlighter and switch tools; the preset must restore all three values.
    let changedWidth = setWidth(app, tool: "tool-highlighter", to: 0.15)
    XCTAssertNotEqual(changedWidth, savedWidth)
    XCTAssertFalse(chip.isSelected)
    tap(app, "tool-pen")
    chip.tap()
    XCTAssertTrue(waitFor(NSPredicate(format: "selected == true"), element(app, "tool-highlighter")))
    XCTAssertTrue(chip.isSelected)
    XCTAssertEqual(widthOfActiveTool(app, tool: "tool-highlighter"), savedWidth)

    // Rename from the long-press menu.
    chip.press(forDuration: 1.0)
    tap(app, "Rename")
    let field = app.textFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 8))
    typeReliably(field, "Lecture yellow")
    tap(app, "Save")
    let renamed = app.buttons["Use preset Lecture yellow"]
    XCTAssertTrue(renamed.waitForExistence(timeout: 10))
    attach(app, "Renamed pen preset")

    // Presets persist across launches.
    tap(app, "Library")
    let note = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH %@", "note-note-")).firstMatch
    XCTAssertTrue(note.waitForExistence(timeout: 20))
    let noteID = note.identifier
    app.terminate()
    launchPrepared(app)
    tap(app, noteID)
    XCTAssertTrue(element(app, "ink-viewport").waitForExistence(timeout: 20))
    let restored = app.buttons["Use preset Lecture yellow"]
    XCTAssertTrue(restored.waitForExistence(timeout: 15), "Presets must survive relaunch")

    // Delete from the long-press menu.
    restored.press(forDuration: 1.0)
    tap(app, "Delete")
    let confirm = app.alerts.buttons["Delete"]
    XCTAssertTrue(confirm.waitForExistence(timeout: 5))
    confirm.tap()
    XCTAssertTrue(waitFor(NSPredicate(format: "exists == false"), restored))
  }

  func testPenPresetLimitIsExplainedWhenFull() {
    let app = launchApp()
    createNote(app)
    removeAllPresets(app)

    for tool in ["tool-pen", "tool-highlighter", "tool-crayon", "tool-calligraphy"] {
      let thin = setWidth(app, tool: tool, to: 0.1)
      saveCurrentPen(app)
      let thick = setWidth(app, tool: tool, to: 0.9)
      XCTAssertNotEqual(thin, thick, "\(tool) width must change between presets")
      saveCurrentPen(app)
    }
    _ = setWidth(app, tool: "tool-pen", to: 0.5)
    let visible = chips(app).count
    XCTAssertGreaterThan(visible, 0)
    if visible < 8 {
      // Presets that do not fit in the toolbar stay reachable from the menu.
      XCTAssertTrue(app.staticTexts["+\(8 - visible)"].exists, "The presets button must show how many are hidden")
    }
    tap(app, "toolbar-presets")
    XCTAssertEqual(menuRows(app).count, 8)
    XCTAssertFalse(element(app, "preset-save").isEnabled, "A full list must not accept another preset")
    XCTAssertEqual(element(app, "preset-save-note").label, "You already have 8 presets. Delete one to save another.")
    attach(app, "Full preset list")
    tap(app, "preset-menu-done")
    removeAllPresets(app)
  }

  func testChiselHighlighterPresetRestoresItsTip() {
    let app = launchApp()
    let viewport = createNote(app)
    removeAllPresets(app)

    setHighlighterTip(app, "chisel")
    saveCurrentPen(app)
    let chip = chips(app).firstMatch
    XCTAssertTrue(chip.isSelected, "The chisel preset must match the current highlighter")
    setFingerDrawing(app, true)
    let y = viewport.frame.minY + viewport.frame.height * 0.4
    drag(app, from: CGPoint(x: viewport.frame.midX - 120, y: y), to: CGPoint(x: viewport.frame.midX + 120, y: y - 60))
    attach(app, "Chisel highlighter stroke")

    // The same color and size with a round tip is a different pen.
    setHighlighterTip(app, "round")
    XCTAssertTrue(waitFor(NSPredicate(format: "selected == false"), chip), "A round tip must not match the chisel preset")
    tap(app, "tool-pen")
    chip.tap()
    XCTAssertTrue(waitFor(NSPredicate(format: "selected == true"), element(app, "tool-highlighter")))
    XCTAssertTrue(chip.isSelected)
    element(app, "tool-highlighter").tap()
    XCTAssertTrue(waitFor(NSPredicate(format: "selected == true"), element(app, "highlighter-tip-chisel")),
      "Applying the preset must bring back the chisel tip")
    closePopover(app)
    setHighlighterTip(app, "round")
    removeAllPresets(app)
  }

  func testRecordButtonStartsAndStopsVoiceNote() {
    addUIInterruptionMonitor(withDescription: "Microphone permission") { alert in
      let allow = alert.buttons["Allow"]
      if allow.exists { allow.tap(); return true }
      return false
    }
    let app = launchApp()
    createNote(app)
    let record = element(app, "toolbar-record")
    XCTAssertEqual(record.label, "Record voice note")
    record.tap()
    app.tap() // Lets the interruption monitor handle a first-run permission alert.
    XCTAssertTrue(waitFor(NSPredicate(format: "label == 'Stop recording'"), record, timeout: 15))
    // The notebook menu shows the same recording.
    XCTAssertTrue(element(app, "Recording voice note").waitForExistence(timeout: 5))
    attach(app, "Recording from the toolbar")
    sleep(2)
    record.tap()
    XCTAssertTrue(waitFor(NSPredicate(format: "label == 'Record voice note'"), record, timeout: 15))
    tap(app, "Paper, pages and voice notes")
    let clips = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Play  '"))
    XCTAssertTrue(clips.firstMatch.waitForExistence(timeout: 10), "The toolbar recording must be saved to the notebook")

    // The notebook panel drives the same recorder.
    tap(app, "Record voice note")
    let stop = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Stop and save'")).firstMatch
    XCTAssertTrue(stop.waitForExistence(timeout: 10))
    sleep(1)
    stop.tap()
    XCTAssertTrue(waitFor(NSPredicate(format: "count == 2"), clips, timeout: 10), "The panel recording must be saved too")
    tap(app, "Done")
    XCTAssertEqual(record.label, "Record voice note")
  }

  private func assertDocked(_ app: XCUIApplication, edge: String, file: StaticString = #filePath, line: UInt = #line) {
    let toolbar = element(app, "floating-toolbar")
    let settled = NSPredicate { _, _ in
      // Re-read both frames on every poll: they move during the rotation animation.
      let bounds = app.frame
      let frame = toolbar.frame
      switch edge {
      case "right": return frame.height > frame.width && abs(bounds.maxX - frame.maxX - 12) < 4
      case "left": return frame.height > frame.width && abs(frame.minX - bounds.minX - 12) < 4
      default: return frame.width > frame.height && frame.minY < bounds.midY
      }
    }
    let ok = XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: settled, object: nil)], timeout: 8) == .completed
    attach(app, "Toolbar \(edge) in \(Int(app.frame.width))x\(Int(app.frame.height))")
    XCTAssertTrue(ok, "Toolbar \(toolbar.frame) is not docked \(edge) in \(app.frame)", file: file, line: line)
  }

  private func drag(_ app: XCUIApplication, toolbarTo point: CGVector) {
    let toolbar = element(app, "floating-toolbar")
    XCTAssertTrue(toolbar.waitForExistence(timeout: 10))
    // Grab the toolbar between the tools and the presets so no tool is pressed.
    let presets = element(app, "toolbar-presets")
    let grip = presets.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
    grip.press(forDuration: 0.2, thenDragTo: app.coordinate(withNormalizedOffset: point),
      withVelocity: .default, thenHoldForDuration: 0.2)
  }

  func testDockedToolbarRedocksToSameEdgeAfterRotation() {
    XCUIDevice.shared.orientation = .portrait
    let app = launchApp()
    createNote(app)
    assertDocked(app, edge: "top")

    drag(app, toolbarTo: CGVector(dx: 0.97, dy: 0.5))
    assertDocked(app, edge: "right")
    XCUIDevice.shared.orientation = .landscapeLeft
    assertDocked(app, edge: "right")
    XCUIDevice.shared.orientation = .portrait
    assertDocked(app, edge: "right")
    XCUIDevice.shared.orientation = .landscapeRight
    assertDocked(app, edge: "right")

    drag(app, toolbarTo: CGVector(dx: 0.03, dy: 0.5))
    assertDocked(app, edge: "left")
    XCUIDevice.shared.orientation = .portrait
    assertDocked(app, edge: "left")

    drag(app, toolbarTo: CGVector(dx: 0.5, dy: 0.12))
    assertDocked(app, edge: "top")
    XCUIDevice.shared.orientation = .landscapeLeft
    assertDocked(app, edge: "top")
  }
}
