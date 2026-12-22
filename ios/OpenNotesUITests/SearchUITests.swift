import XCTest
import UIKit

/// Library search, in-note find and lasso "Copy as Text" against the fixtures
/// from scripts/seed-search-audit.py: handwritten HELLO WORLD on page 1 and
/// HOLDER on page 3, text boxes mentioning photosynthesis on pages 2 and 3,
/// and a PDF whose text layer says "Chlorophyll absorbs sunlight". Every
/// result depends on the on-device indexer having read the notes after launch.
final class SearchUITests: NotebookUITestCase {
  private func launch() -> XCUIApplication {
    NativeCanvasAudit.useRunLoopQuiescence()
    let app = XCUIApplication(bundleIdentifier: "com.builderpro.opennotes")
    app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    launchPrepared(app)
    let dismiss = app.buttons["Not now"]
    if dismiss.waitForExistence(timeout: 2) { dismiss.tap() }
    let rating = app.buttons["Not Now"]
    if rating.waitForExistence(timeout: 2) { rating.tap() }
    return app
  }

  private func waitForValue(_ item: XCUIElement, _ expected: String, timeout: TimeInterval = 10,
    file: StaticString = #filePath, line: UInt = #line) {
    let matches = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label == %@", expected), object: item)
    XCTAssertEqual(XCTWaiter.wait(for: [matches], timeout: timeout), .completed,
      "Expected \"\(expected)\", found \"\(item.label)\"", file: file, line: line)
  }

  /// Types a new library query and waits until `resultID` appears, which
  /// happens once indexing has reached that note. Returns the wait in seconds.
  @discardableResult
  private func searchLibrary(_ app: XCUIApplication, _ query: String, expecting resultID: String,
    timeout: TimeInterval = 180) -> TimeInterval {
    let clear = element(app, "library-search-clear")
    if clear.exists { clear.tap() }
    let field = element(app, "library-search-field")
    XCTAssertTrue(field.waitForExistence(timeout: 15), "The library shows a search field")
    field.tap()
    typeReliably(field, query)
    let start = ProcessInfo.processInfo.systemUptime
    XCTAssertTrue(element(app, resultID).waitForExistence(timeout: timeout),
      "\"\(query)\" must find \(resultID) once the notes are indexed")
    return ProcessInfo.processInfo.systemUptime - start
  }

  func testLibrarySearchFindsTypedHandwrittenAndPDFText() {
    let app = launch()
    let launchStart = ProcessInfo.processInfo.systemUptime
    searchLibrary(app, "photosynthesis", expecting: "search-result-audit-search-page-2")
    XCTAssertTrue(element(app, "search-result-audit-search-page-3").exists,
      "Each page with a match gets its own result row")
    let typedSeconds = ProcessInfo.processInfo.systemUptime - launchStart
    searchLibrary(app, "hello world", expecting: "search-result-audit-search-page-1")
    let handwritingSeconds = ProcessInfo.processInfo.systemUptime - launchStart
    searchLibrary(app, "chlorophyll", expecting: "search-result-audit-search-pdf-page-1")
    print("Search fixtures indexed after launch: text boxes \(typedSeconds) s, handwriting \(handwritingSeconds) s, " +
      "PDF \(ProcessInfo.processInfo.systemUptime - launchStart) s")
    attach(app, "Library search results")

    // A query with no match says so instead of showing stale rows.
    let clear = element(app, "library-search-clear")
    clear.tap()
    let field = element(app, "library-search-field")
    field.tap()
    typeReliably(field, "zzqxj")
    XCTAssertTrue(element(app, "library-search-empty").waitForExistence(timeout: 10))
    clear.tap()
    XCTAssertFalse(element(app, "library-search-results").exists, "Clearing the query restores the library")
  }

  func testResultOpensNoteAtPageWithFindAndHighlights() {
    let app = launch()
    searchLibrary(app, "photosynthesis", expecting: "search-result-audit-search-page-3")
    tap(app, "search-result-audit-search-page-3")
    XCTAssertTrue(element(app, "ink-viewport").waitForExistence(timeout: 25))

    let status = element(app, "note-find-status")
    XCTAssertTrue(status.waitForExistence(timeout: 15), "Opening a result shows the find bar")
    XCTAssertEqual(element(app, "note-find-field").value as? String, "photosynthesis")
    waitForValue(status, "2 of 2")
    let highlight = element(app, "search-highlight-current")
    XCTAssertTrue(highlight.waitForExistence(timeout: 10), "The current match is highlighted")
    XCTAssertTrue(app.frame.intersects(highlight.frame), "The note opens with the match on screen")
    attach(app, "Opened at page 3 match")

    tap(app, "note-find-previous")
    waitForValue(status, "1 of 2")
    let previous = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
      highlight.exists && app.frame.intersects(highlight.frame)
    }, object: nil)
    XCTAssertEqual(XCTWaiter.wait(for: [previous], timeout: 10), .completed,
      "Moving to the page 2 match scrolls it into view")
    tap(app, "note-find-next")
    waitForValue(status, "2 of 2")
    tap(app, "note-find-next")
    waitForValue(status, "1 of 2", timeout: 5)

    tap(app, "note-find-close")
    XCTAssertFalse(element(app, "search-highlight-current").waitForExistence(timeout: 2),
      "Closing find removes the highlights")
  }

  func testFindHandwritingThenCopySelectionAsText() {
    copyHandwritingAsText(query: "hello world", page: 1, findWord: "world", expected: "world")
  }

  /// Page 3 sits below the first screen, so the canvas is scrolled: selection
  /// bounds must still be document points for the actions to sit on the ink.
  func testCopyHandwritingAsTextBelowTheFirstScreen() {
    copyHandwritingAsText(query: "holder", page: 3, findWord: "holder", expected: "holder")
  }

  /// Opens the handwriting fixture at `page` from its library result, finds
  /// `findWord`, lassoes that word, copies it as text and pastes it into find.
  private func copyHandwritingAsText(query: String, page: Int, findWord: String, expected: String,
    file: StaticString = #filePath, line: UInt = #line) {
    let app = launch()
    // Open the note from its result: the note card may sit off screen
    // behind the keyboard among the other audit notes.
    let resultID = "search-result-audit-search-page-\(page)"
    searchLibrary(app, query, expecting: resultID)
    tap(app, resultID)
    let viewport = element(app, "ink-viewport")
    XCTAssertTrue(viewport.waitForExistence(timeout: 25), file: file, line: line)
    // The result opened find with its phrase; closing clears it for a new query.
    let field = element(app, "note-find-field")
    tap(app, "note-find-close")
    XCTAssertTrue(field.waitForNonExistence(timeout: 10), "Closing Find removes the previous query field")

    tap(app, "editor-search")
    XCTAssertTrue(field.waitForExistence(timeout: 10), file: file, line: line)
    typeReliably(field, findWord)
    let status = element(app, "note-find-status")
    waitForValue(status, "1 of 1", timeout: 20, file: file, line: line)
    let highlight = element(app, "search-highlight-current")
    XCTAssertTrue(highlight.waitForExistence(timeout: 10), "Handwritten words are highlighted", file: file, line: line)
    let found = highlight.frame
    XCTAssertGreaterThan(found.width, 40, "The highlight covers the handwritten word", file: file, line: line)
    XCTAssertTrue(viewport.frame.contains(CGPoint(x: found.midX, y: found.midY)),
      "Find scrolls the word on screen", file: file, line: line)
    // Closing find removes its bar and the canvas moves up with the layout,
    // so the word is re-anchored to the viewport once that settles.
    let offset = CGVector(dx: found.minX - viewport.frame.minX, dy: found.minY - viewport.frame.minY)
    tap(app, "note-find-close")
    XCTAssertTrue(field.waitForNonExistence(timeout: 10), "Find closes", file: file, line: line)
    let settled = settledFrame(viewport)
    let word = CGRect(x: settled.minX + offset.dx, y: settled.minY + offset.dy,
      width: found.width, height: found.height)

    // A select-tool drag through the middle of the word selects every stroke
    // it passes near. It starts just left of the word, clear of the tool rail
    // that floats over the left edge of the canvas.
    let enableFinger = element(app, "Enable finger drawing")
    if enableFinger.exists { enableFinger.tap() }
    tap(app, "tool-select")
    let origin = app.coordinate(withNormalizedOffset: .zero)
    origin.withOffset(CGVector(dx: word.minX - 12, dy: word.midY)).press(forDuration: 0.1,
      thenDragTo: origin.withOffset(CGVector(dx: word.maxX + 12, dy: word.midY)),
      withVelocity: .slow, thenHoldForDuration: 0.2)
    let bar = element(app, "selection-action-bar")
    XCTAssertTrue(bar.waitForExistence(timeout: 10), "A lasso selection shows the selection actions", file: file, line: line)
    attach(app, "Selection actions on page \(page)")
    // The bar sits just above or below the selection, never a scroll offset away.
    XCTAssertLessThan(abs(bar.frame.midY - word.midY), word.height + bar.frame.height + 60,
      "Selection actions sit next to the selected ink, bar \(bar.frame), word \(word)", file: file, line: line)
    tap(app, "selection-copy-text")
    let copied = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", "Copied as text")).firstMatch
    XCTAssertTrue(copied.waitForExistence(timeout: 30), "Copy as Text reports success", file: file, line: line)

    // Paste into the find field: the clipboard holds the recognized words.
    tap(app, "editor-search")
    XCTAssertTrue(field.waitForExistence(timeout: 10), file: file, line: line)
    field.press(forDuration: 1.2)
    let paste = app.menuItems["Paste"]
    XCTAssertTrue(paste.waitForExistence(timeout: 8), "The text field offers Paste", file: file, line: line)
    paste.tap()
    let pasted = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
      (field.value as? String)?.lowercased().contains(expected) == true
    }, object: nil)
    XCTAssertEqual(XCTWaiter.wait(for: [pasted], timeout: 8), .completed,
      "Copied text must contain \(expected), found \(String(describing: field.value))", file: file, line: line)
    waitForValue(status, "1 of 1", timeout: 10, file: file, line: line)
    tap(app, "note-find-close")
  }

  /// The element's frame once two reads a quarter second apart agree, so a
  /// layout animation has finished before coordinates are derived from it.
  private func settledFrame(_ element: XCUIElement) -> CGRect {
    var previous = element.frame
    for _ in 0..<12 {
      Thread.sleep(forTimeInterval: 0.25)
      let current = element.frame
      if current == previous { return current }
      previous = current
    }
    return previous
  }
}
