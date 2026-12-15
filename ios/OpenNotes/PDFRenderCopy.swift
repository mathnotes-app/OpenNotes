import CryptoKit
import Foundation
import PDFKit

enum PDFRenderCopy {
  private static let unannotated: NSCache<NSString, NSNumber> = {
    let cache = NSCache<NSString, NSNumber>()
    cache.countLimit = 128
    return cache
  }()

  static func url(for source: URL, cacheDirectory: URL) throws -> URL {
    guard #available(iOS 16.0, macOS 13.0, *) else { return source }
    let files = FileManager.default
    let attributes = try files.attributesOfItem(atPath: source.path)
    let modified = (attributes[.modificationDate] as? Date)?.timeIntervalSinceReferenceDate ?? 0
    let key = "\(source.path)\n\(attributes[.systemFileNumber] ?? 0)\n\(attributes[.size] ?? 0)\n\(modified)"
    let digest = SHA256.hash(data: Data(key.utf8)).map { String(format: "%02x", $0) }.joined()
    let destination = cacheDirectory.appendingPathComponent(digest).appendingPathExtension("pdf")
    if files.fileExists(atPath: destination.path) { return destination }
    if unannotated.object(forKey: key as NSString) != nil { return source }

    guard let document = PDFDocument(url: source), !document.isLocked else { return source }
    var hasAnnotations = false
    for index in 0..<document.pageCount {
      guard let page = document.page(at: index) else { continue }
      for annotation in page.annotations {
        if annotation.shouldDisplay {
          hasAnnotations = true
        } else {
          // PDFKit also burns in print-only annotations unless they are removed.
          page.removeAnnotation(annotation)
        }
      }
    }
    guard hasAnnotations else {
      unannotated.setObject(true, forKey: key as NSString)
      return source
    }
    try files.createDirectory(at: cacheDirectory, withIntermediateDirectories: true)
    let temporary = cacheDirectory.appendingPathComponent(UUID().uuidString).appendingPathExtension("pdf")
    defer { try? files.removeItem(at: temporary) }
    guard document.write(to: temporary, withOptions: [.burnInAnnotationsOption: true]) else {
      throw CocoaError(.fileWriteUnknown)
    }
    try files.moveItem(at: temporary, to: destination)
    return destination
  }
}

// Keep long PDFs intact. Only pages that actually have OpenNotes layers need
// to travel through the ink renderer. Indices are zero-based in both calls.
enum PDFBookExport {
  static func make(source: URL, count: Int, indices: [Int], replacements: URL?,
                   progress: @escaping (Int) -> Void = { _ in }) throws -> URL? {
    guard let original = CGPDFDocument(source as CFURL), original.isUnlocked else {
      throw CocoaError(.fileReadCorruptFile)
    }
    // A deleted last page can still leave a sequential prefix. Never reattach it.
    guard original.numberOfPages == count, !original.isEncrypted else { return nil }
    guard count > 0, indices == Array(Set(indices)).sorted(),
          indices.allSatisfy({ (0..<count).contains($0) }) else {
      throw CocoaError(.fileReadCorruptFile)
    }
    let files = FileManager.default
    let output = files.temporaryDirectory.appendingPathComponent("Notebook-\(UUID().uuidString).pdf")
    if indices.isEmpty {
      try files.copyItem(at: source, to: output)
      return output
    }
    guard let book = PDFDocument(url: source), book.pageCount == count else {
      throw CocoaError(.fileReadCorruptFile)
    }
    let written: Bool
    let expected: Int
    if let replacements {
      guard let edits = PDFDocument(url: replacements), edits.pageCount == indices.count else {
        throw CocoaError(.fileReadCorruptFile)
      }
      for (offset, index) in indices.enumerated() {
        guard let page = edits.page(at: offset)?.copy() as? PDFPage else { throw CocoaError(.fileReadCorruptFile) }
        book.removePage(at: index)
        book.insert(page, at: index)
      }
      written = write(book, to: output, options: [:], progress: progress)
      expected = count
    } else {
      guard #available(iOS 16, macOS 13, *) else { return nil }
      let excerpt = PDFDocument()
      for index in indices {
        guard let page = book.page(at: index)?.copy() as? PDFPage else { throw CocoaError(.fileReadCorruptFile) }
        for annotation in page.annotations where !annotation.shouldDisplay {
          page.removeAnnotation(annotation)
        }
        excerpt.insert(page, at: excerpt.pageCount)
      }
      written = write(excerpt, to: output, options: [.burnInAnnotationsOption: true], progress: progress)
      expected = indices.count
    }
    guard written, CGPDFDocument(output as CFURL)?.numberOfPages == expected else {
      try? files.removeItem(at: output)
      throw CocoaError(.fileWriteUnknown)
    }
    return output
  }

  private static func write(_ document: PDFDocument, to output: URL, options: [PDFDocumentWriteOption: Any],
                            progress: @escaping (Int) -> Void) -> Bool {
    let center = NotificationCenter.default
    let observer = center.addObserver(forName: .PDFDocumentDidEndPageWrite, object: document, queue: nil) { note in
      if let page = note.userInfo?[PDFDocumentPageIndexKey] as? NSNumber { progress(page.intValue + 1) }
    }
    defer { center.removeObserver(observer) }
    return document.write(to: output, withOptions: options)
  }
}
