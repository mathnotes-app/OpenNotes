import Foundation

/// Coordinated file operations on a mirror destination. Every path is relative
/// to the destination root and validated by PortableDestinations.resolve.
enum PortableFileOps {
  private static let files = FileManager.default

  static func identity(_ url: URL) throws -> [String: Any]? {
    let values: URLResourceValues
    do {
      values = try url.resourceValues(forKeys: [.fileSizeKey, .contentModificationDateKey, .isDirectoryKey, .isRegularFileKey])
    } catch {
      let failure = DestinationError.from(error)
      if failure == .missing { return nil }
      throw failure
    }
    if values.isDirectory == true { return ["size": -1, "modified": NSNull(), "directory": true] }
    let modified = values.contentModificationDate.map { ($0.timeIntervalSince1970 * 1000).rounded() }
    return ["size": values.fileSize ?? 0, "modified": modified.map { $0 as Any } ?? NSNull()]
  }

  private static func matches(_ url: URL, size: Int, modified: Double?) throws -> Bool {
    guard let current = try identity(url), current["directory"] == nil else { return false }
    guard current["size"] as? Int == size else { return false }
    guard let modified, let actual = current["modified"] as? Double else { return true }
    return actual == modified
  }

  private static func coordinate(writing url: URL, options: NSFileCoordinator.WritingOptions, _ body: (URL) throws -> Void) throws {
    var coordinationError: NSError?
    var failure: Error?
    NSFileCoordinator(filePresenter: nil).coordinate(writingItemAt: url, options: options, error: &coordinationError) { target in
      do { try body(target) } catch { failure = error }
    }
    if let coordinationError { throw DestinationError.from(coordinationError) }
    if let failure { throw DestinationError.from(failure) }
  }

  /// Creates missing parent directories and returns the ones it created, relative to root.
  private static func makeParents(_ root: URL, _ path: String) throws -> [String] {
    var created: [String] = []
    var current = root
    var relative: [String] = []
    if !files.fileExists(atPath: root.path) {
      try files.createDirectory(at: root, withIntermediateDirectories: true)
    }
    for part in path.split(separator: "/").dropLast() {
      current.appendPathComponent(String(part), isDirectory: true)
      relative.append(String(part))
      var isDirectory: ObjCBool = false
      if files.fileExists(atPath: current.path, isDirectory: &isDirectory) {
        guard isDirectory.boolValue else { throw DestinationError.exists }
        continue
      }
      try coordinate(writing: current, options: []) { target in
        try files.createDirectory(at: target, withIntermediateDirectories: false)
      }
      created.append(relative.joined(separator: "/"))
    }
    return created
  }

  static func write(root: URL, path: String, source: URL) throws -> [String: Any] {
    let target = try PortableDestinations.resolve(root, path)
    guard files.isReadableFile(atPath: source.path) else { throw DestinationError.invalid }
    let created = try makeParents(root, path)
    try coordinate(writing: target, options: .forReplacing) { url in
      if files.fileExists(atPath: url.path) {
        // Prefer an atomic replace; some providers have no replacement directory.
        let staging = (try? files.url(for: .itemReplacementDirectory, in: .userDomainMask, appropriateFor: url, create: true))
          ?? url.deletingLastPathComponent()
        let temporary = staging.appendingPathComponent(".opennotes-\(UUID().uuidString).pdf")
        defer {
          try? files.removeItem(at: temporary)
          if staging != url.deletingLastPathComponent() { try? files.removeItem(at: staging) }
        }
        try files.copyItem(at: source, to: temporary)
        _ = try files.replaceItemAt(url, withItemAt: temporary)
      } else {
        try files.copyItem(at: source, to: url)
      }
    }
    guard var result = try identity(target) else { throw DestinationError.io }
    result["createdDirectories"] = created
    return result
  }

  static func move(root: URL, from: String, to: String, size: Int, modified: Double?) throws -> [String: Any] {
    let source = try PortableDestinations.resolve(root, from)
    let target = try PortableDestinations.resolve(root, to)
    guard try matches(source, size: size, modified: modified) else { throw DestinationError.changed }
    let caseOnly = from.lowercased() == to.lowercased()
    if !caseOnly, files.fileExists(atPath: target.path) { throw DestinationError.exists }
    let created = try makeParents(root, to)
    var coordinationError: NSError?
    var failure: Error?
    let coordinator = NSFileCoordinator(filePresenter: nil)
    coordinator.coordinate(writingItemAt: source, options: .forMoving, writingItemAt: target, options: .forReplacing,
                           error: &coordinationError) { sourceURL, targetURL in
      do {
        if caseOnly {
          // Case-insensitive volumes treat the new name as an existing file.
          let interim = sourceURL.deletingLastPathComponent().appendingPathComponent(".opennotes-\(UUID().uuidString).pdf")
          try files.moveItem(at: sourceURL, to: interim)
          try files.moveItem(at: interim, to: targetURL)
        } else {
          try files.moveItem(at: sourceURL, to: targetURL)
        }
        coordinator.item(at: sourceURL, didMoveTo: targetURL)
      } catch { failure = error }
    }
    if let coordinationError { throw DestinationError.from(coordinationError) }
    if let failure { throw DestinationError.from(failure) }
    guard var result = try identity(target) else { throw DestinationError.io }
    result["createdDirectories"] = created
    return result
  }

  static func remove(root: URL, path: String, size: Int, modified: Double?) throws -> Bool {
    let target = try PortableDestinations.resolve(root, path)
    var removed = false
    try coordinate(writing: target, options: .forDeleting) { url in
      // Re-checked under coordination: never delete a file someone just changed.
      guard try matches(url, size: size, modified: modified) else { return }
      try files.removeItem(at: url)
      removed = true
    }
    return removed
  }

  static func removeEmptyDirectory(root: URL, path: String) throws -> Bool {
    let target = try PortableDestinations.resolve(root, path)
    var removed = false
    try coordinate(writing: target, options: .forDeleting) { url in
      var isDirectory: ObjCBool = false
      guard files.fileExists(atPath: url.path, isDirectory: &isDirectory), isDirectory.boolValue,
            try files.contentsOfDirectory(atPath: url.path).isEmpty else { return }
      try files.removeItem(at: url)
      removed = true
    }
    return removed
  }

  static func readText(root: URL, path: String) throws -> String? {
    let target = try PortableDestinations.resolve(root, path)
    guard files.fileExists(atPath: target.path) else { return nil }
    var text: String?
    var coordinationError: NSError?
    NSFileCoordinator(filePresenter: nil).coordinate(readingItemAt: target, options: [], error: &coordinationError) { url in
      if let data = try? Data(contentsOf: url), data.count <= 64 * 1024 { text = String(data: data, encoding: .utf8) }
    }
    if let coordinationError { throw DestinationError.from(coordinationError) }
    return text
  }

  static func writeText(root: URL, path: String, text: String) throws {
    let target = try PortableDestinations.resolve(root, path)
    _ = try makeParents(root, path)
    try coordinate(writing: target, options: .forReplacing) { url in
      try Data(text.utf8).write(to: url, options: .atomic)
    }
  }
}
