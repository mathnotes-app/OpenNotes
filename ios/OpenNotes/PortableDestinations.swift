import CryptoKit
import Foundation

/// Where the PDF mirror writes: a folder the user picked (any File Provider,
/// iCloud Drive or On My iPhone, kept through a bookmark), or a "PDFs" folder
/// inside OpenNotes' own iCloud Drive folder. All writes go through
/// NSFileCoordinator so File Providers and iCloud see consistent files.
enum DestinationError: Error {
  case none, missing, permission, full, unavailable, changed, exists, invalid, io
  var code: String {
    switch self {
    case .none: return "E_NONE"
    case .missing: return "E_MISSING"
    case .permission: return "E_PERMISSION"
    case .full: return "E_FULL"
    case .unavailable: return "E_UNAVAILABLE"
    case .changed: return "E_CHANGED"
    case .exists: return "E_EXISTS"
    case .invalid: return "E_INVALID"
    case .io: return "E_IO"
    }
  }

  static func from(_ error: Error) -> DestinationError {
    if let own = error as? DestinationError { return own }
    let ns = error as NSError
    if ns.domain == NSCocoaErrorDomain {
      switch ns.code {
      case NSFileWriteOutOfSpaceError: return .full
      case NSFileWriteNoPermissionError, NSFileReadNoPermissionError, NSFileWriteVolumeReadOnlyError: return .permission
      case NSFileNoSuchFileError, NSFileReadNoSuchFileError: return .missing
      case NSFileWriteFileExistsError: return .exists
      default: break
      }
    }
    if ns.domain == NSPOSIXErrorDomain {
      switch Int32(ns.code) {
      case ENOSPC, EDQUOT: return .full
      case EACCES, EPERM, EROFS: return .permission
      case ENOENT: return .missing
      default: break
      }
    }
    if let underlying = ns.userInfo[NSUnderlyingErrorKey] as? Error { return from(underlying) }
    return .io
  }
}

struct DestinationRoot {
  let url: URL
  let release: () -> Void
}

enum PortableDestinations {
  static let bookmarkKey = "OpenNotesPdfMirrorFolderBookmark"
  static let notebooksContainer = "iCloud.com.builderpro.opennotes.notebooks"
  private static let files = FileManager.default

  #if targetEnvironment(simulator)
  /// UI tests point the folder destination at a temporary directory instead of
  /// the system picker. Compiled into simulator builds only, so it never ships;
  /// active only when the UI test sets OPENNOTES_UITEST_PDF_FOLDER.
  static var uiTestFolder: URL? {
    guard let name = ProcessInfo.processInfo.environment["OPENNOTES_UITEST_PDF_FOLDER"],
          name.range(of: #"^[A-Za-z0-9_-]{1,64}$"#, options: .regularExpression) != nil else { return nil }
    return files.temporaryDirectory.appendingPathComponent(name, isDirectory: true)
  }
  #endif

  static func identifier(for url: URL) -> String {
    let digest = SHA256.hash(data: Data(url.standardizedFileURL.resolvingSymlinksInPath().path.utf8))
    return digest.prefix(12).map { String(format: "%02x", $0) }.joined()
  }

  static func saveBookmark(for url: URL) throws {
    let data = try url.bookmarkData(options: [], includingResourceValuesForKeys: nil, relativeTo: nil)
    UserDefaults.standard.set(data, forKey: bookmarkKey)
  }

  static func forgetFolder() {
    UserDefaults.standard.removeObject(forKey: bookmarkKey)
  }

  /// Resolves the picked folder and starts security-scoped access.
  static func pickedFolder() throws -> DestinationRoot {
    #if targetEnvironment(simulator)
    if let folder = uiTestFolder, UserDefaults.standard.data(forKey: bookmarkKey) == nil {
      try files.createDirectory(at: folder, withIntermediateDirectories: true)
      return DestinationRoot(url: folder, release: {})
    }
    #endif
    guard let data = UserDefaults.standard.data(forKey: bookmarkKey) else { throw DestinationError.none }
    var stale = false
    let url: URL
    do {
      url = try URL(resolvingBookmarkData: data, options: [], relativeTo: nil, bookmarkDataIsStale: &stale)
    } catch {
      // The folder was deleted, or its provider (for example a sync app) was removed.
      throw DestinationError.missing
    }
    let scoped = url.startAccessingSecurityScopedResource()
    let release = { if scoped { url.stopAccessingSecurityScopedResource() } }
    var isDirectory: ObjCBool = false
    guard files.fileExists(atPath: url.path, isDirectory: &isDirectory) else {
      release()
      throw scoped ? DestinationError.missing : DestinationError.permission
    }
    guard isDirectory.boolValue else { release(); throw DestinationError.missing }
    guard files.isWritableFile(atPath: url.path) || scoped else { release(); throw DestinationError.permission }
    if stale { try? saveBookmark(for: url) }
    return DestinationRoot(url: url, release: release)
  }

  static func pickedFolderInfo() -> [String: Any] {
    do {
      let root = try pickedFolder()
      defer { root.release() }
      return ["state": "ready", "id": identifier(for: root.url), "name": root.url.lastPathComponent]
    } catch let error as DestinationError {
      return ["state": error == .none ? "none" : error == .permission ? "permission" : "missing"]
    } catch {
      return ["state": "missing"]
    }
  }

  /// Hash of the signed-in iCloud account, or nil when iCloud Drive is off.
  static func accountId() -> String? {
    guard let token = files.ubiquityIdentityToken,
          let data = try? NSKeyedArchiver.archivedData(withRootObject: token, requiringSecureCoding: false) else { return nil }
    return SHA256.hash(data: data).prefix(12).map { String(format: "%02x", $0) }.joined()
  }

  /// "PDFs", or "PDFs (<device>)" when another device already owns "PDFs".
  static func validDriveFolderName(_ name: String) -> Bool {
    name.range(of: #"^PDFs( \([^/\\:\x00-\x1f]{1,80}\))?$"#, options: .regularExpression) != nil
  }

  static func driveRoot(folder: String) throws -> DestinationRoot {
    guard validDriveFolderName(folder) else { throw DestinationError.invalid }
    guard accountId() != nil,
          let container = files.url(forUbiquityContainerIdentifier: notebooksContainer) else { throw DestinationError.unavailable }
    let documents = container.appendingPathComponent("Documents", isDirectory: true)
    try files.createDirectory(at: documents, withIntermediateDirectories: true)
    return DestinationRoot(url: documents.appendingPathComponent(folder, isDirectory: true).resolvingSymlinksInPath(), release: {})
  }

  static func root(kind: String, folder: String) throws -> DestinationRoot {
    switch kind {
    case "folder": return try pickedFolder()
    case "icloud": return try driveRoot(folder: folder)
    default: throw DestinationError.invalid
    }
  }

  /// A path inside `root`, or `invalid` for anything that could escape it.
  static func resolve(_ root: URL, _ path: String) throws -> URL {
    let parts = path.split(separator: "/", omittingEmptySubsequences: false)
    guard !path.isEmpty, path.utf8.count <= 4096, !path.contains("\\"), !path.contains("\0"),
          parts.allSatisfy({ !$0.isEmpty && $0 != "." && $0 != ".." && $0.utf8.count <= 255 }) else {
      throw DestinationError.invalid
    }
    var url = root
    for part in parts { url.appendPathComponent(String(part)) }
    let base = root.standardizedFileURL.path
    guard url.standardizedFileURL.path.hasPrefix(base.hasSuffix("/") ? base : base + "/") else { throw DestinationError.invalid }
    return url
  }
}
