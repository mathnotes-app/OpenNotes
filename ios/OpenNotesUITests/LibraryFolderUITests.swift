import XCTest
import UIKit

/// Nested folders: create inside a folder, navigate in and out with the
/// breadcrumb and back button, move notes and folders across levels (with the
/// move picker refusing a folder's own subtree), survive a relaunch, and send a
/// whole subtree to Trash and back. Requires the seeded `audit-pdf-detail` note.
final class LibraryFolderUITests: NotebookUITestCase {
  private func launchLibrary() -> XCUIApplication {
    NativeCanvasAudit.useRunLoopQuiescence()
    let app = XCUIApplication(bundleIdentifier: "com.builderpro.opennotes")
    app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    launchPrepared(app)
    let dismiss = app.buttons["Not now"]
    if dismiss.waitForExistence(timeout: 2) { dismiss.tap() }
    let rating = app.buttons["Not Now"]
    if rating.waitForExistence(timeout: 2) { rating.tap() }
    XCTAssertTrue(element(app, "library-create").waitForExistence(timeout: 15))
    return app
  }

  /// Columns (the iPad default) lists folders as a sidebar tree; grid opens
  /// each folder as its own screen with a breadcrumb.
  private func isColumnsLayout(_ app: XCUIApplication) -> Bool {
    element(app, "Unfiled").exists
  }

  private func useLayout(_ app: XCUIApplication, _ layout: String) {
    tap(app, "Settings")
    tap(app, "library-layout-\(layout)")
    tap(app, "Done")
    XCTAssertTrue(element(app, "library-create").waitForExistence(timeout: 10))
    let columns = element(app, "Unfiled")
    XCTAssertTrue(layout == "columns" ? columns.waitForExistence(timeout: 8) : columns.waitForNonExistence(timeout: 8),
      "The library must switch to the \(layout) layout")
  }

  private func createFolder(_ app: XCUIApplication, named name: String) {
    tap(app, "library-create")
    tap(app, "New Folder")
    let field = app.textFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 8))
    // The dialog focuses its field itself. Tapping an already focused field
    // opens the AutoFill callout, which swallows the following keystrokes.
    let focused = XCTNSPredicateExpectation(predicate: NSPredicate(format: "hasKeyboardFocus == true"), object: field)
    XCTAssertEqual(XCTWaiter.wait(for: [focused], timeout: 8), .completed, "The folder name field must take focus")
    // The audit skips the idle wait between synthesized events, so a whole
    // string arrives while the keyboard is still settling after its first
    // key. Type one key at a time and wait for each to land.
    for length in 1...name.count {
      let typed = String(name.prefix(length))
      field.typeText(String(typed.last!))
      let landed = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == %@", typed), object: field)
      XCTAssertEqual(XCTWaiter.wait(for: [landed], timeout: 5), .completed, "\"\(typed)\" must reach the folder name field")
    }
    tap(app, "Create")
    XCTAssertTrue(element(app, "folder-\(name)").waitForExistence(timeout: 10), "Folder \(name) must appear")
  }

  private func openFolderMenu(_ app: XCUIApplication, _ name: String) {
    let card = element(app, "folder-\(name)")
    XCTAssertTrue(card.waitForExistence(timeout: 10))
    card.press(forDuration: 0.8)
  }

  private func confirmAlert(_ app: XCUIApplication, _ label: String) {
    let button = app.alerts.buttons[label]
    XCTAssertTrue(button.waitForExistence(timeout: 8))
    // The audit ignores animation idleness. Do not tap through the alert transition.
    Thread.sleep(forTimeInterval: 0.55)
    button.tap()
    XCTAssertTrue(app.alerts.firstMatch.waitForNonExistence(timeout: 5))
  }

  private func waitForTitle(_ app: XCUIApplication, _ title: String) {
    XCTAssertTrue(app.staticTexts[title].waitForExistence(timeout: 10), "Expected to be inside \(title)")
  }

  func testNestedFoldersCreateNavigateMoveTrashAndRestore() {
    let suffix = String(Int(Date().timeIntervalSince1970) % 100_000)
    let parent = "Parent \(suffix)"
    let child = "Child \(suffix)"
    let app = launchLibrary()
    let startedInColumns = isColumnsLayout(app)
    if startedInColumns { useLayout(app, "grid") }

    // Create Parent at the root and Child inside it.
    createFolder(app, named: parent)
    tap(app, "folder-\(parent)")
    waitForTitle(app, parent)
    XCTAssertTrue(element(app, "breadcrumb-root").exists, "Folder screens show the path back to the library")
    createFolder(app, named: child)

    // Into Child, then back out with the breadcrumb.
    tap(app, "folder-\(child)")
    waitForTitle(app, child)
    let parentCrumb = app.links[parent]
    XCTAssertTrue(parentCrumb.waitForExistence(timeout: 8), "The breadcrumb must list the parent folder")
    attach(app, "Nested folder breadcrumb")
    parentCrumb.tap()
    waitForTitle(app, parent)
    XCTAssertTrue(element(app, "folder-\(child)").waitForExistence(timeout: 8))

    // Back from Parent lands on the library root, where Child is not listed.
    tap(app, "Library")
    XCTAssertTrue(element(app, "folder-\(parent)").waitForExistence(timeout: 10))
    XCTAssertFalse(element(app, "folder-\(child)").exists, "Subfolders are not shown at the root")

    // Move a root note into Child through the nested picker.
    tap(app, "note-menu-audit-pdf-detail")
    tap(app, "Move to Folder")
    let childRow = element(app, "folder-picker-\(child)")
    XCTAssertTrue(childRow.waitForExistence(timeout: 8), "The picker must list nested folders")
    childRow.tap()
    XCTAssertTrue(element(app, "note-audit-pdf-detail").waitForNonExistence(timeout: 10))

    // The hierarchy and the moved note survive a full relaunch.
    app.terminate()
    _ = launchLibrary()
    tap(app, "folder-\(parent)")
    tap(app, "folder-\(child)")
    waitForTitle(app, child)
    XCTAssertTrue(element(app, "note-audit-pdf-detail").waitForExistence(timeout: 10),
      "A note moved into a nested folder must stay there after relaunch")

    // The columns layout shows the same tree in its sidebar, nested under Parent.
    tap(app, "breadcrumb-root")
    XCTAssertTrue(element(app, "folder-\(parent)").waitForExistence(timeout: 10))
    useLayout(app, "columns")
    let sidebarParent = element(app, "sidebar-folder-\(parent)")
    let sidebarChild = element(app, "sidebar-folder-\(child)")
    XCTAssertTrue(sidebarParent.waitForExistence(timeout: 10))
    XCTAssertTrue(sidebarChild.waitForExistence(timeout: 10), "The sidebar must list nested folders")
    XCTAssertGreaterThan(sidebarChild.frame.minY, sidebarParent.frame.minY, "A subfolder is listed under its parent")
    sidebarChild.tap()
    XCTAssertTrue(element(app, "note-audit-pdf-detail").waitForExistence(timeout: 10),
      "Selecting the nested folder in the sidebar lists its notes")
    sidebarParent.tap()
    XCTAssertTrue(element(app, "note-audit-pdf-detail").waitForNonExistence(timeout: 10),
      "The parent lists only its own notes")
    attach(app, "Nested folders in the sidebar")
    useLayout(app, "grid")
    tap(app, "folder-\(parent)")
    waitForTitle(app, parent)

    // A folder cannot move into itself or its own subfolder.
    tap(app, "breadcrumb-root")
    openFolderMenu(app, parent)
    tap(app, "Move to Folder")
    let selfRow = element(app, "folder-picker-\(parent)")
    let descendantRow = element(app, "folder-picker-\(child)")
    XCTAssertTrue(descendantRow.waitForExistence(timeout: 8))
    XCTAssertFalse(selfRow.isEnabled, "A folder is not a valid destination for itself")
    XCTAssertFalse(descendantRow.isEnabled, "A folder's subfolder is not a valid destination")
    attach(app, "Folder move picker")
    tap(app, "folder-picker-root")

    // Move Child up to the root, then back into Parent.
    tap(app, "folder-\(parent)")
    openFolderMenu(app, child)
    tap(app, "Move to Folder")
    tap(app, "folder-picker-root")
    XCTAssertTrue(element(app, "folder-\(child)").waitForNonExistence(timeout: 10))
    tap(app, "breadcrumb-root")
    XCTAssertTrue(element(app, "folder-\(child)").waitForExistence(timeout: 10), "Child moved to the root")
    openFolderMenu(app, child)
    tap(app, "Move to Folder")
    tap(app, "folder-picker-\(parent)")
    XCTAssertTrue(element(app, "folder-\(child)").waitForNonExistence(timeout: 10))

    // Return the seeded note to the root so other tests find it.
    tap(app, "folder-\(parent)")
    tap(app, "folder-\(child)")
    tap(app, "note-menu-audit-pdf-detail")
    tap(app, "Move to Root")
    XCTAssertTrue(element(app, "note-audit-pdf-detail").waitForNonExistence(timeout: 10))
    tap(app, "breadcrumb-root")
    XCTAssertTrue(element(app, "note-audit-pdf-detail").waitForExistence(timeout: 10))

    // Trash the whole subtree as one entry, then restore it in place.
    openFolderMenu(app, parent)
    tap(app, "Delete folder and contents")
    confirmAlert(app, "Delete All")
    XCTAssertTrue(element(app, "folder-\(parent)").waitForNonExistence(timeout: 10))
    tap(app, "Trash")
    XCTAssertTrue(app.staticTexts["1 folder"].waitForExistence(timeout: 8), "Trash lists the subtree under its folder")
    attach(app, "Trashed folder subtree")
    tap(app, "trash-restore-\(parent)")
    tap(app, "Done")
    tap(app, "folder-\(parent)")
    XCTAssertTrue(element(app, "folder-\(child)").waitForExistence(timeout: 10), "Restore brings back the nested folder")

    // Clean up: trash and permanently delete the test folders.
    tap(app, "breadcrumb-root")
    openFolderMenu(app, parent)
    tap(app, "Delete folder and contents")
    confirmAlert(app, "Delete All")
    tap(app, "Trash")
    tap(app, "trash-delete-\(parent)")
    confirmAlert(app, "Delete")
    XCTAssertTrue(element(app, "trash-restore-\(parent)").waitForNonExistence(timeout: 8))
    tap(app, "Done")
    if startedInColumns { useLayout(app, "columns") }
  }
}
