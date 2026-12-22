import XCTest
import UIKit

/// Floating toolbar: pen presets (saved from the tool popover, shown on the
/// iPad toolbar once one exists), the header record button, and re-docking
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

  /// Preset chips inside the open tool popover, excluding its Save chip.
  private func popoverChips(_ app: XCUIApplication) -> XCUIElementQuery {
    app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'popover-preset-' AND identifier != 'popover-preset-save'"))
  }

  /// Opens the settings popover of the tool that is already selected, or selects it and opens it.
  private func openPopover(_ app: XCUIApplication, tool: String) {
    let button = element(app, tool)
    XCTAssertTrue(button.waitForExistence(timeout: 10))
    if !button.isSelected { button.tap() }
    button.tap()
    XCTAssertTrue(element(app, "tool-width-slider").waitForExistence(timeout: 10))
  }

  /// The toolbar only shows the preset strip once a preset exists; with none
  /// there is nothing to remove.
  private func removeAllPresets(_ app: XCUIApplication) {
    let strip = element(app, "toolbar-presets")
    guard strip.waitForExistence(timeout: 3) else { return }
    strip.tap()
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
    XCTAssertTrue(waitFor(NSPredicate(format: "exists == false"), strip),
      "The preset strip must leave the toolbar once the last preset is deleted")
  }

  /// Saves the active pen from the Save chip in its settings popover.
  private func saveCurrentPen(_ app: XCUIApplication, tool: String) {
    openPopover(app, tool: tool)
    let save = element(app, "popover-preset-save")
    XCTAssertTrue(save.waitForExistence(timeout: 10), "The pen popover must offer Save")
    let before = popoverChips(app).count
    save.tap()
    XCTAssertTrue(waitFor(NSPredicate(format: "count == \(before + 1)"), popoverChips(app)),
      "Saving from the popover must add a preset chip")
    closePopover(app)
  }

  func testPenPresetRestoresExactPenAndSurvivesRelaunch() {
    let app = launchApp()
    createNote(app)
    removeAllPresets(app)

    XCTAssertFalse(element(app, "toolbar-presets").exists, "With no presets the toolbar shows no preset strip")
    let savedWidth = setWidth(app, tool: "tool-highlighter", to: 0.85)
    saveCurrentPen(app, tool: "tool-highlighter")
    XCTAssertTrue(element(app, "toolbar-presets").waitForExistence(timeout: 10),
      "On iPad the preset strip joins the toolbar once a preset exists")
    let chip = chips(app).firstMatch
    XCTAssertTrue(chip.label.hasPrefix("Use preset Highlighter"), "Unexpected preset label \(chip.label)")
    XCTAssertTrue(chip.isSelected, "The preset matching the current pen must be highlighted")

    // Saving the identical pen again is refused with an explanation, from the menu and from the popover.
    tap(app, "toolbar-presets")
    XCTAssertFalse(element(app, "preset-save").isEnabled)
    XCTAssertTrue(element(app, "preset-save-note").label.hasPrefix("This pen is already saved as"))
    tap(app, "preset-menu-done")
    openPopover(app, tool: "tool-highlighter")
    tap(app, "popover-preset-save")
    let duplicate = app.alerts.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'This pen is already saved as'")).firstMatch
    XCTAssertTrue(duplicate.waitForExistence(timeout: 8))
    confirmAlert(app, "OK")
    XCTAssertEqual(popoverChips(app).count, 1)
    closePopover(app)

    // A chip in the popover applies its preset and closes the popover.
    tap(app, "tool-pen")
    openPopover(app, tool: "tool-pen")
    let popoverChip = popoverChips(app).firstMatch
    XCTAssertTrue(popoverChip.label.hasPrefix("Use preset Highlighter"))
    popoverChip.tap()
    XCTAssertTrue(waitFor(NSPredicate(format: "exists == false"), element(app, "tool-width-slider")))
    XCTAssertTrue(waitFor(NSPredicate(format: "selected == true"), element(app, "tool-highlighter")))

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
      saveCurrentPen(app, tool: tool)
      let thick = setWidth(app, tool: tool, to: 0.9)
      XCTAssertNotEqual(thin, thick, "\(tool) width must change between presets")
      saveCurrentPen(app, tool: tool)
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
    // The popover's Save chip explains the limit too.
    openPopover(app, tool: "tool-pen")
    tap(app, "popover-preset-save")
    XCTAssertTrue(app.alerts.staticTexts["You already have 8 presets. Delete one to save another."].waitForExistence(timeout: 8))
    confirmAlert(app, "OK")
    closePopover(app)
    removeAllPresets(app)
  }

  func testChiselHighlighterPresetRestoresItsTip() {
    let app = launchApp()
    let viewport = createNote(app)
    removeAllPresets(app)

    setHighlighterTip(app, "chisel")
    saveCurrentPen(app, tool: "tool-highlighter")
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
    let record = element(app, "editor-record")
    XCTAssertTrue(record.waitForExistence(timeout: 10), "The microphone lives in the editor header")
    XCTAssertEqual(record.label, "Record voice note")
    XCTAssertFalse(element(app, "toolbar-record").exists, "The toolbar no longer carries a record button")
    // A note without recordings has no Recordings section in its menu.
    tap(app, "editor-notebook-menu")
    XCTAssertTrue(element(app, "notebook-open-settings").waitForExistence(timeout: 10))
    XCTAssertFalse(element(app, "notebook-section-recordings").exists)
    tap(app, "notebook-menu-done")
    XCTAssertTrue(waitFor(NSPredicate(format: "exists == false"), element(app, "notebook-open-settings")))

    for take in 1...2 {
      record.tap()
      if take == 1 { app.tap() } // Lets the interruption monitor handle a first-run permission alert.
      XCTAssertTrue(waitFor(NSPredicate(format: "label == 'Stop recording'"), record, timeout: 15))
      attach(app, "Recording \(take) from the header")
      sleep(2)
      record.tap()
      XCTAssertTrue(waitFor(NSPredicate(format: "label == 'Record voice note'"), record, timeout: 15))
    }

    tap(app, "editor-notebook-menu")
    XCTAssertTrue(element(app, "notebook-section-recordings").waitForExistence(timeout: 10),
      "Saved recordings must appear in the note menu")
    let plays = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'recording-play-'"))
    XCTAssertTrue(waitFor(NSPredicate(format: "count == 2"), plays, timeout: 10), "Both header recordings must be saved")
    tap(app, "recording-delete-0")
    confirmAlert(app, "Delete")
    XCTAssertTrue(waitFor(NSPredicate(format: "count == 1"), plays, timeout: 10))
    tap(app, "notebook-menu-done")
    XCTAssertEqual(record.label, "Record voice note")
  }

  private func assertDocked(_ app: XCUIApplication, edge: String, expectedTop: CGFloat? = nil,
    file: StaticString = #filePath, line: UInt = #line) {
    let toolbar = element(app, "floating-toolbar")
    // A cold keyboard can make one accessibility snapshot take most of the
    // wait. Evaluate each returned frame before deciding whether to poll again.
    let deadline = ProcessInfo.processInfo.systemUptime + 8
    var bounds: CGRect
    var frame: CGRect
    var docked: Bool
    repeat {
      bounds = app.frame
      frame = toolbar.frame
      switch edge {
      case "right": docked = frame.height > frame.width && abs(bounds.maxX - frame.maxX - 12) < 4
      case "left": docked = frame.height > frame.width && abs(frame.minX - bounds.minX - 12) < 4
      default:
        docked = frame.width > frame.height && frame.minY < bounds.midY
        if let expectedTop { docked = docked && abs(frame.minY - expectedTop) < 4 }
      }
      if docked { break }
      Thread.sleep(forTimeInterval: 0.1)
    } while ProcessInfo.processInfo.systemUptime < deadline
    attach(app, "Toolbar \(edge) in \(Int(bounds.width))x\(Int(bounds.height))")
    XCTAssertTrue(docked, "Toolbar \(frame) is not docked \(edge) in \(bounds)", file: file, line: line)
  }

  /// Runs on an iPhone simulator only (its own CI step). The 1.4.0 toolbar
  /// added a record button and the preset strip, which pushed it off the top
  /// edge of 393pt phones into a side rail; it must dock at the top again with
  /// every control on screen. Launched without the audit environment so no
  /// timing report from a cold phone simulator enters the iPad render budgets.
  func testPhoneToolbarDocksAtTopWithEveryControlVisible() {
    XCTAssertEqual(UIDevice.current.userInterfaceIdiom, .phone, "This test must run on an iPhone simulator")
    XCUIDevice.shared.orientation = .portrait
    let app = XCUIApplication(bundleIdentifier: "com.builderpro.opennotes")
    app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    app.launch()
    XCTAssertTrue(waitInLibrary(app, element(app, "library-create"), timeout: 30))
    createNote(app)
    assertDocked(app, edge: "top")

    let bar = element(app, "floating-toolbar").frame
    XCTAssertGreaterThanOrEqual(bar.minX, app.frame.minX + 8, "The toolbar must not run off the left edge")
    XCTAssertLessThanOrEqual(bar.maxX, app.frame.maxX - 8, "The toolbar must not run off the right edge")
    for tool in ["pen", "highlighter", "crayon", "calligraphy", "eraser", "select", "text", "insert"] {
      let button = element(app, "tool-\(tool)")
      XCTAssertTrue(button.isHittable, "tool-\(tool) must be reachable on the phone toolbar")
      XCTAssertTrue(bar.contains(CGPoint(x: button.frame.midX, y: button.frame.midY)), "tool-\(tool) must sit inside the toolbar")
    }
    for label in ["Undo", "Redo"] {
      let button = app.buttons[label]
      XCTAssertTrue(button.exists && bar.contains(CGPoint(x: button.frame.midX, y: button.frame.midY)), "\(label) must be on the toolbar")
    }
    XCTAssertFalse(element(app, "toolbar-presets").exists, "Phones keep presets in the tool popover")
    XCTAssertFalse(element(app, "toolbar-record").exists, "Recording lives in the header")
    let headerIDs = ["editor-search", "editor-record", "editor-pages", "editor-export", "editor-notebook-menu"]
    for id in headerIDs {
      XCTAssertTrue(element(app, id).isHittable, "\(id) must be reachable in the phone header")
    }
    let headerX = headerIDs.map { element(app, $0).frame.midX }
    XCTAssertEqual(headerX, headerX.sorted(), "Header order must be search, mic, pages, share, then the note menu")

    // Find docks below the header; the toolbar moves below the find bar and stays on top.
    tap(app, "editor-search")
    dismissKeyboardIntroduction(app)
    assertDocked(app, edge: "top")
    let findField = element(app, "note-find-field")
    XCTAssertTrue(findField.waitForExistence(timeout: 10))
    XCTAssertGreaterThanOrEqual(element(app, "floating-toolbar").frame.minY, findField.frame.maxY,
      "The toolbar must sit below the find bar")
    attach(app, "Phone toolbar below the find bar")
    tap(app, "note-find-close")
    let closed = findField.waitForNonExistence(timeout: 10)
    if !closed {
      attach(app, "Find still open after Close")
      let tree = XCTAttachment(string: app.debugDescription)
      tree.name = "Hierarchy with find still open"
      tree.lifetime = .keepAlways
      add(tree)
    }
    XCTAssertTrue(closed, "Close must dismiss the find bar on iPhone")
    assertDocked(app, edge: "top", expectedTop: bar.minY)

    // Presets are saved from the pen's popover on phones.
    openPopover(app, tool: "tool-pen")
    XCTAssertTrue(element(app, "popover-preset-save").waitForExistence(timeout: 10))
    attach(app, "Phone pen popover with presets")
    closePopover(app)
  }

  /// The first keyboard on a fresh iPhone simulator opens the system
  /// slide-to-type tip over the bottom half of the screen. CI marks it seen
  /// before launch; this covers local simulators that have never shown it.
  private func dismissKeyboardIntroduction(_ app: XCUIApplication) {
    let tip = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Speed up your typing'")).firstMatch
    guard tip.waitForExistence(timeout: 3) else { return }
    let proceed = app.buttons["Continue"]
    XCTAssertTrue(proceed.waitForExistence(timeout: 5), "The slide-to-type tip must offer Continue")
    proceed.tap()
    XCTAssertTrue(tip.waitForNonExistence(timeout: 5), "The slide-to-type tip must close")
  }

  private func drag(_ app: XCUIApplication, toolbarTo point: CGVector) {
    let toolbar = element(app, "floating-toolbar")
    XCTAssertTrue(toolbar.waitForExistence(timeout: 10))
    // Grab the divider between the tools and the finger-drawing button so no
    // button is pressed; a new note has no preset strip.
    let lastTool = element(app, "tool-insert").frame
    let finger = app.buttons.matching(NSPredicate(format: "label ENDSWITH 'finger drawing'")).firstMatch.frame
    let origin = app.coordinate(withNormalizedOffset: .zero)
    let grip = origin.withOffset(CGVector(dx: (lastTool.midX + finger.midX) / 2, dy: (lastTool.midY + finger.midY) / 2))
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
