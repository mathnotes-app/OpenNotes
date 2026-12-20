import Foundation
import React
import UIKit
import UniformTypeIdentifiers

/// React Native bridge for the PDF mirror destinations and library archives.
@objc(PortableFiles)
final class PortableFiles: NSObject, UIDocumentPickerDelegate {
  private let queue = DispatchQueue(label: "OpenNotes.PortableFiles", qos: .utility)
  private let archiveQueue = DispatchQueue(label: "OpenNotes.PortableFiles.archive", qos: .userInitiated)
  private var pickResolve: RCTPromiseResolveBlock?
  private var importPromise: (resolve: RCTPromiseResolveBlock, reject: RCTPromiseRejectBlock)?
  private var writers: [String: ZipWriter] = [:]
  private var cancelledJobs = Set<String>()
  private let lock = NSLock()

  @objc static func requiresMainQueueSetup() -> Bool { false }

  private func run(_ resolve: @escaping RCTPromiseResolveBlock, _ reject: @escaping RCTPromiseRejectBlock,
                   on target: DispatchQueue? = nil, _ work: @escaping () throws -> Any?) {
    (target ?? queue).async {
      do { resolve(try work()) } catch let error as ZipError {
        switch error {
        case .tooLarge: reject("E_ARCHIVE_TOO_LARGE", "The archive is too large", nil)
        case .cancelled: reject("E_CANCELLED", "Cancelled", nil)
        case .unsupported(let message): reject("E_ARCHIVE_UNSUPPORTED", message, nil)
        case .malformed(let message): reject("E_ARCHIVE_MALFORMED", message, nil)
        case .io(let message): reject("E_IO", message, nil)
        }
      } catch {
        let failure = DestinationError.from(error)
        reject(failure.code, "\(failure)", nil)
      }
    }
  }

  private func withRoot<T>(_ kind: String, _ folder: String, _ body: (URL) throws -> T) throws -> T {
    let root = try PortableDestinations.root(kind: kind, folder: folder)
    defer { root.release() }
    return try body(root.url)
  }

  // MARK: Folder picker

  @objc func pickFolder(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    #if targetEnvironment(simulator)
    if PortableDestinations.uiTestFolder != nil {
      PortableDestinations.forgetFolder()
      queue.async { resolve(PortableDestinations.pickedFolderInfo()) }
      return
    }
    #endif
    DispatchQueue.main.async {
      guard self.pickResolve == nil, self.importPromise == nil, let presenter = RCTPresentedViewController() else {
        reject("E_PICKER", "Cannot show the folder picker", nil)
        return
      }
      self.pickResolve = resolve
      let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.folder])
      picker.allowsMultipleSelection = false
      picker.delegate = self
      presenter.present(picker, animated: true)
    }
  }

  // MARK: Import picker

  /// Picks a library .zip or a .opennotes package as a copy, moved into
  /// Caches/portable-import/<uuid>/ so the caller can delete it afterwards.
  @objc func pickImport(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    #if targetEnvironment(simulator)
    // UI tests import a fixture the CI job placed in the app's tmp directory.
    // Simulator builds only, and only when OPENNOTES_UITEST_IMPORT names it.
    if let name = ProcessInfo.processInfo.environment["OPENNOTES_UITEST_IMPORT"],
       name.range(of: #"^[A-Za-z0-9_-]{1,64}\.(zip|opennotes)$"#, options: .regularExpression) != nil {
      let fixture = FileManager.default.temporaryDirectory.appendingPathComponent(name)
      let copy = FileManager.default.temporaryDirectory.appendingPathComponent("uitest-\(UUID().uuidString)-\(name)")
      do {
        try FileManager.default.copyItem(at: fixture, to: copy)
        receiveImport(copy, resolve, reject)
      } catch {
        reject("E_PICKER", "UI test import fixture is missing", error)
      }
      return
    }
    #endif
    DispatchQueue.main.async {
      guard self.pickResolve == nil, self.importPromise == nil, let presenter = RCTPresentedViewController() else {
        reject("E_PICKER", "Cannot show the file picker", nil)
        return
      }
      var types: [UTType] = [.zip]
      if let notebook = UTType("com.builderpro.opennotes.notebook") { types.append(notebook) }
      self.importPromise = (resolve, reject)
      let picker = UIDocumentPickerViewController(forOpeningContentTypes: types, asCopy: true)
      picker.allowsMultipleSelection = false
      picker.delegate = self
      presenter.present(picker, animated: true)
    }
  }

  private func receiveImport(_ url: URL, _ resolve: @escaping RCTPromiseResolveBlock, _ reject: @escaping RCTPromiseRejectBlock) {
    queue.async {
      do {
        let caches = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        let directory = caches.appendingPathComponent("portable-import", isDirectory: true)
          .appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let target = directory.appendingPathComponent(url.lastPathComponent)
        try FileManager.default.moveItem(at: url, to: target)
        let isPackage = (try? target.resourceValues(forKeys: [.isDirectoryKey]))?.isDirectory == true
        resolve(["uri": target.absoluteString, "directory": directory.absoluteString,
                 "name": url.lastPathComponent, "kind": isPackage ? "package" : "zip"])
      } catch {
        try? FileManager.default.removeItem(at: url)
        let failure = DestinationError.from(error)
        reject(failure.code, "\(failure)", nil)
      }
    }
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    if let promise = importPromise {
      importPromise = nil
      if let url = urls.first { receiveImport(url, promise.resolve, promise.reject) } else { promise.resolve(nil) }
      return
    }
    guard let resolve = pickResolve else { return }
    pickResolve = nil
    guard let url = urls.first else { resolve(nil); return }
    queue.async {
      let scoped = url.startAccessingSecurityScopedResource()
      defer { if scoped { url.stopAccessingSecurityScopedResource() } }
      do {
        try PortableDestinations.saveBookmark(for: url)
        resolve(PortableDestinations.pickedFolderInfo())
      } catch {
        resolve(["state": "permission"])
      }
    }
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    importPromise?.resolve(nil)
    importPromise = nil
    pickResolve?(nil)
    pickResolve = nil
  }

  @objc func folderInfo(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject) { PortableDestinations.pickedFolderInfo() }
  }

  @objc func forgetFolder(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject) { PortableDestinations.forgetFolder(); return nil }
  }

  @objc func driveInfo(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject) {
      guard let account = PortableDestinations.accountId() else { return ["state": "unavailable"] }
      return ["state": "ready", "id": account, "device": UIDevice.current.name]
    }
  }

  // MARK: Destination file operations

  @objc func stat(_ kind: String, folder: String, path: String,
                  resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject) { try self.withRoot(kind, folder) { try PortableFileOps.identity(PortableDestinations.resolve($0, path)) } }
  }

  @objc func writeFile(_ kind: String, folder: String, path: String, source: String,
                       resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject) {
      guard let url = URL(string: source), url.isFileURL else { throw DestinationError.invalid }
      return try self.withRoot(kind, folder) { try PortableFileOps.write(root: $0, path: path, source: url) }
    }
  }

  @objc func moveFile(_ kind: String, folder: String, from: String, to: String, size: NSNumber, modified: NSNumber,
                      resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject) {
      try self.withRoot(kind, folder) {
        try PortableFileOps.move(root: $0, from: from, to: to, size: size.intValue,
                                 modified: modified.doubleValue < 0 ? nil : modified.doubleValue)
      }
    }
  }

  @objc func removeFile(_ kind: String, folder: String, path: String, size: NSNumber, modified: NSNumber,
                        resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject) {
      try self.withRoot(kind, folder) {
        try PortableFileOps.remove(root: $0, path: path, size: size.intValue,
                                   modified: modified.doubleValue < 0 ? nil : modified.doubleValue)
      }
    }
  }

  @objc func removeEmptyDirectory(_ kind: String, folder: String, path: String,
                                  resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject) { try self.withRoot(kind, folder) { try PortableFileOps.removeEmptyDirectory(root: $0, path: path) } }
  }

  @objc func readText(_ kind: String, folder: String, path: String,
                      resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject) { try self.withRoot(kind, folder) { try PortableFileOps.readText(root: $0, path: path) } }
  }

  @objc func writeText(_ kind: String, folder: String, path: String, text: String,
                       resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject) { try self.withRoot(kind, folder) { try PortableFileOps.writeText(root: $0, path: path, text: text) } }
  }

  // MARK: Archives

  private func fileURL(_ uri: String) throws -> URL {
    guard let url = URL(string: uri), url.isFileURL else { throw DestinationError.invalid }
    return url
  }

  private func writer(_ id: String) throws -> ZipWriter {
    lock.lock(); defer { lock.unlock() }
    guard let writer = writers[id] else { throw ZipError.io("Unknown archive") }
    return writer
  }

  private func isCancelled(_ id: String) -> Bool {
    lock.lock(); defer { lock.unlock() }
    return cancelledJobs.contains(id)
  }

  @objc func zipCreate(_ uri: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject, on: archiveQueue) {
      let writer = try ZipWriter(url: try self.fileURL(uri))
      let id = UUID().uuidString
      self.lock.lock(); self.writers[id] = writer; self.lock.unlock()
      return id
    }
  }

  @objc func zipAddFile(_ id: String, name: String, source: String, compress: Bool,
                        resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject, on: archiveQueue) {
      try self.writer(id).add(name: name, source: try self.fileURL(source), compress: compress) { self.isCancelled(id) }
      return nil
    }
  }

  @objc func zipAddText(_ id: String, name: String, text: String,
                        resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject, on: archiveQueue) { try self.writer(id).add(name: name, data: Data(text.utf8)); return nil }
  }

  @objc func zipFinish(_ id: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject, on: archiveQueue) {
      let writer = try self.writer(id)
      defer { self.lock.lock(); self.writers[id] = nil; self.lock.unlock() }
      try writer.finish()
      return writer.url.absoluteString
    }
  }

  /// Marks the job cancelled immediately (an in-flight add stops at its next
  /// chunk), then deletes the partial archive once that add returns.
  @objc func zipCancel(_ id: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    lock.lock(); cancelledJobs.insert(id); lock.unlock()
    run(resolve, reject, on: archiveQueue) {
      self.lock.lock()
      let writer = self.writers.removeValue(forKey: id)
      self.cancelledJobs.remove(id)
      self.lock.unlock()
      writer?.abort()
      return nil
    }
  }

  @objc func zipList(_ uri: String, maxEntries: NSNumber,
                     resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject, on: archiveQueue) {
      let reader = try ZipReader(url: try self.fileURL(uri), maxEntries: maxEntries.intValue)
      return reader.entries.map { entry -> [String: Any] in
        ["name": entry.name, "size": Double(entry.size), "isDirectory": entry.isDirectory, "isSymlink": entry.isSymlink]
      }
    }
  }

  /// Extracts only the listed entries, each to a validated path under `root`.
  @objc func zipExtract(_ uri: String, root: String, items: [[String: String]], maxTotalBytes: NSNumber,
                        resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject, on: archiveQueue) {
      let destination = try self.fileURL(root)
      let reader = try ZipReader(url: try self.fileURL(uri), maxEntries: items.count + 1_000_000)
      let byName = Dictionary(reader.entries.map { ($0.name, $0) }, uniquingKeysWith: { first, _ in first })
      var budget = UInt64(max(0, maxTotalBytes.doubleValue))
      let declared = try items.reduce(UInt64(0)) { sum, item in
        guard let name = item["entry"], let entry = byName[name] else { throw ZipError.malformed("Missing entry") }
        return sum + entry.size
      }
      guard declared <= budget else { throw ZipError.tooLarge }
      if let free = try? destination.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey])
        .volumeAvailableCapacityForImportantUsage, declared + 50 * 1024 * 1024 > UInt64(max(0, free)) {
        throw DestinationError.full
      }
      for item in items {
        guard let name = item["entry"], let path = item["path"], let entry = byName[name],
              !entry.isDirectory, !entry.isSymlink else { throw ZipError.malformed("Invalid entry") }
        let target = try PortableDestinations.resolve(destination, path)
        try FileManager.default.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
        let written = try reader.extract(entry, to: target, limit: budget)
        budget -= written
      }
      return nil
    }
  }

  /// Copies a picked .opennotes package into `stage` after checking that it
  /// holds only regular package files (no links, folders or unknown names).
  @objc func stagePackage(_ source: String, stage: String, maxBytes: NSNumber,
                          resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject, on: archiveQueue) {
      let package = try self.fileURL(source)
      let destination = try self.fileURL(stage)
      let scoped = package.startAccessingSecurityScopedResource()
      defer { if scoped { package.stopAccessingSecurityScopedResource() } }
      let keys: [URLResourceKey] = [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey]
      let values = try package.resourceValues(forKeys: [.isDirectoryKey, .isSymbolicLinkKey])
      guard values.isDirectory == true, values.isSymbolicLink != true else { throw ZipError.malformed("Not a notebook package") }
      let allowed = #"^(manifest\.json|body\.json|source\.pdf|asset-[0-9]{1,6}\.[a-z0-9]{1,10}|voice-[0-9]{1,16}\.m4a)$"#
      var total: UInt64 = 0
      var copies: [(URL, URL)] = []
      for child in try FileManager.default.contentsOfDirectory(at: package, includingPropertiesForKeys: keys) {
        let name = child.lastPathComponent
        guard name.range(of: allowed, options: .regularExpression) != nil else { continue }
        let info = try child.resourceValues(forKeys: Set(keys))
        guard info.isRegularFile == true, info.isSymbolicLink != true else { throw ZipError.malformed("Invalid package file") }
        total += UInt64(info.fileSize ?? 0)
        guard total <= UInt64(max(0, maxBytes.doubleValue)) else { throw ZipError.tooLarge }
        copies.append((child, destination.appendingPathComponent(name)))
      }
      guard copies.contains(where: { $0.0.lastPathComponent == "manifest.json" }) else { throw ZipError.malformed("Missing manifest") }
      try FileManager.default.createDirectory(at: destination, withIntermediateDirectories: true)
      for (from, to) in copies { try FileManager.default.copyItem(at: from, to: to) }
      return nil
    }
  }

  @objc func freeBytes(_ uri: String, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(resolve, reject) {
      let values = try self.fileURL(uri).resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey])
      return Double(values.volumeAvailableCapacityForImportantUsage ?? 0)
    }
  }
}
