import XCTest

/// Auto-save PDFs, "Export all notes (.zip)" and "Import notes". The folder
/// picker and the import picker are replaced by the simulator-only seams in
/// PortableDestinations/PortableFiles: OPENNOTES_UITEST_PDF_FOLDER names a
/// folder in the app's tmp directory, and OPENNOTES_UITEST_IMPORT a fixture the
/// CI job placed there (scripts/ci/make-library-fixture.py). The CI job checks
/// the saved PDFs on disk afterwards (scripts/ci/check-pdf-mirror.py).
final class PortabilityUITests: NotebookUITestCase {
  static let pdfFolder = "opennotes-uitest-pdfs"
  static let importFixture = "opennotes-uitest-library.zip"

  private func launchLibrary(importing fixture: String? = nil) -> XCUIApplication {
    NativeCanvasAudit.useRunLoopQuiescence()
    let app = XCUIApplication(bundleIdentifier: "com.builderpro.opennotes")
    app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    app.launchEnvironment["OPENNOTES_UITEST_PDF_FOLDER"] = Self.pdfFolder
    if let fixture { app.launchEnvironment["OPENNOTES_UITEST_IMPORT"] = fixture }
    app.launch()
    for label in ["Skip introduction", "Not now", "Not Now"] {
      let button = element(app, label)
      if button.waitForExistence(timeout: 2) { button.tap() }
    }
    XCTAssertTrue(element(app, "library-create").waitForExistence(timeout: 15))
    return app
  }

  /// Opens Settings and scrolls until `id` can be tapped.
  private func reveal(_ app: XCUIApplication, _ id: String) -> XCUIElement {
    if !element(app, "settings-scroll").exists { tap(app, "Settings") }
    let scroll = element(app, "settings-scroll")
    XCTAssertTrue(scroll.waitForExistence(timeout: 10))
    let item = element(app, id)
    // Scroll toward the row: rows above the visible area (for example after
    // status rows grew below them) need a swipe down, rows below a swipe up.
    for _ in 0..<12 where !(item.exists && item.isHittable) {
      if item.exists && item.frame.midY < scroll.frame.midY { scroll.swipeDown() } else { scroll.swipeUp() }
    }
    XCTAssertTrue(item.waitForExistence(timeout: 5) && item.isHittable, "Settings must show \(id)")
    return item
  }

  private func waitForLabel(_ item: XCUIElement, beginningWith prefix: String, timeout: TimeInterval) {
    let predicate = NSPredicate(format: "label BEGINSWITH %@", prefix)
    let result = XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: predicate, object: item)], timeout: timeout)
    XCTAssertEqual(result, .completed, "Expected \"\(prefix)…\", found \"\(item.label)\"")
  }

  private func acceptAlert(_ app: XCUIApplication, titled title: String, containing text: String, timeout: TimeInterval) {
    let alert = app.alerts[title]
    XCTAssertTrue(alert.waitForExistence(timeout: timeout), "Missing alert \(title)")
    let message = alert.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    XCTAssertTrue(message.exists, "Alert \(title) must say \"\(text)\"")
    attach(app, title)
    // The audit ignores animation idleness. Do not tap through the alert transition.
    Thread.sleep(forTimeInterval: 0.55)
    alert.buttons["OK"].tap()
    XCTAssertTrue(alert.waitForNonExistence(timeout: 10))
  }

  /**
   * Closes the share sheet without sharing. On iPad it is a popover, which
   * closes only from a tap outside it (the popover dismiss region); a
   * compact-width sheet has a Close button instead.
   */
  private func dismissShareSheet(_ app: XCUIApplication) {
    let sheet = element(app, "ShareSheet.RemoteContainerView")
    let outside = app.descendants(matching: .any)["PopoverDismissRegion"]
    let close = app.buttons["Close"]
    if outside.waitForExistence(timeout: 5) {
      outside.tap()
    } else {
      XCTAssertTrue(close.waitForExistence(timeout: 5), "The share sheet must offer a way to close it")
      close.tap()
    }
    XCTAssertTrue(sheet.waitForNonExistence(timeout: 15), "The share sheet must close")
  }

  func testAutoSavePdfsKeepsTheChosenFolderUpToDate() {
    let app = launchLibrary()
    let toggle = reveal(app, "pdf-autosave-switch")
    XCTAssertEqual(toggle.value as? String, "0", "Auto-save starts off")
    toggle.tap()
    XCTAssertTrue(waitFor(NSPredicate(format: "value == '1'"), toggle, timeout: 15), "Auto-save must turn on once a folder is chosen")
    XCTAssertTrue(element(app, "pdf-autosave-folder").waitForExistence(timeout: 15), "The chosen folder must be shown")
    let status = element(app, "pdf-autosave-status")
    XCTAssertTrue(status.waitForExistence(timeout: 15))
    // Every seeded notebook, including the 100- and 200-page fixtures, is rendered.
    waitForLabel(status, beginningWith: "Up to date", timeout: 1200)
    XCTAssertEqual(toggle.value as? String, "1", "Auto-save must stay on after the first save finishes")
    XCTAssertTrue(toggle.isEnabled, "The folder picker must release the switch")
    attach(app, "Auto-save PDFs up to date")

    // Nothing changed, so saving again does no work and stays up to date.
    tap(app, "pdf-autosave-save-now")
    waitForLabel(status, beginningWith: "Up to date", timeout: 120)

    // Turning it off keeps the PDFs (checked on disk by the CI job). The
    // switch flips at once; the bounded wait covers accessibility refresh.
    reveal(app, "pdf-autosave-switch").tap()
    XCTAssertTrue(waitFor(NSPredicate(format: "value == '0'"), toggle, timeout: 5),
      "Auto-save must turn off, found \(String(describing: toggle.value))")
    XCTAssertTrue(status.waitForNonExistence(timeout: 10), "Status is hidden while auto-save is off")
    tap(app, "settings-done")
  }

  func testExportAllNotesSharesOneZip() {
    let app = launchLibrary()
    reveal(app, "export-library").tap()
    XCTAssertTrue(element(app, "library-transfer-progress").waitForExistence(timeout: 15),
      "Export must show its progress")
    XCTAssertTrue(element(app, "ShareSheet.RemoteContainerView").waitForExistence(timeout: 1200),
      "Export must present the system share sheet")
    let named = app.descendants(matching: .any)
      .matching(NSPredicate(format: "label CONTAINS %@", "OpenNotes Library")).firstMatch
    XCTAssertTrue(named.waitForExistence(timeout: 60), "The shared file must be named after the library export")
    attach(app, "Library export share sheet")
    dismissShareSheet(app)
    acceptAlert(app, titled: "Export finished", containing: "were exported", timeout: 60)
    tap(app, "settings-done")
  }

  func testImportLibraryRestoresFoldersWithoutDuplicates() {
    let app = launchLibrary(importing: Self.importFixture)
    reveal(app, "import-library").tap()
    acceptAlert(app, titled: "Import finished", containing: "1 note was imported.", timeout: 120)

    // The same archive again changes nothing.
    reveal(app, "import-library").tap()
    acceptAlert(app, titled: "Import finished", containing: "1 note was already in your library.", timeout: 120)
    tap(app, "settings-done")

    tap(app, "folder-Smoke folder")
    tap(app, "note-smoke-imported-note")
    XCTAssertTrue(element(app, "ink-viewport").waitForExistence(timeout: 20), "The imported notebook must open")
    attach(app, "Imported notebook")
    tap(app, "editor-back")
  }
}
