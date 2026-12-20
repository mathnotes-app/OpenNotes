import Foundation
import React
import UIKit
import LinkPresentation
import UniformTypeIdentifiers

// Give the share sheet metadata immediately, without asking Quick Look to
// render a potentially complex plan just to build the activity header.
private final class NotebookPDFItem: NSObject, UIActivityItemSource {
  let url: URL
  let title: String

  init(url: URL, title: String) {
    self.url = url
    self.title = title
  }

  func activityViewControllerPlaceholderItem(_ controller: UIActivityViewController) -> Any { url }

  func activityViewController(_ controller: UIActivityViewController,
                              itemForActivityType type: UIActivity.ActivityType?) -> Any? { url }

  func activityViewController(_ controller: UIActivityViewController,
                              dataTypeIdentifierForActivityType type: UIActivity.ActivityType?) -> String {
    UTType.pdf.identifier
  }

  func activityViewControllerLinkMetadata(_ controller: UIActivityViewController) -> LPLinkMetadata? {
    let metadata = LPLinkMetadata()
    metadata.title = title
    if let icon = UIImage(systemName: "doc.richtext") {
      metadata.iconProvider = NSItemProvider(object: icon)
    }
    return metadata
  }
}

@objc(PDFUtilsModule)
class PDFUtilsModule: NSObject {
  private static let pdfRenderQueue = DispatchQueue(label: "OpenNotes.pdf-render-copy", qos: .userInitiated)

  @objc static func requiresMainQueueSetup() -> Bool {
    return false
  }

  @objc
  func shareNotebookPdf(_ fileUri: String, title: String,
                        resolver: @escaping RCTPromiseResolveBlock,
                        rejecter: @escaping RCTPromiseRejectBlock) {
    let files = FileManager.default
    guard let url = URL(string: fileUri), url.isFileURL,
          url.resolvingSymlinksInPath().deletingLastPathComponent().path == files.temporaryDirectory.resolvingSymlinksInPath().path,
          url.lastPathComponent.hasPrefix("Notebook-"), url.pathExtension == "pdf",
          files.isReadableFile(atPath: url.path) else {
      rejecter("E_EXPORT_FILE", "Exported PDF is unavailable", nil)
      return
    }
    let named: (directory: URL, file: URL)
    do {
      named = try Self.namedShareCopy(of: url, title: title)
    } catch {
      rejecter("E_EXPORT_FILE", "Could not prepare the PDF for sharing", error)
      return
    }
    DispatchQueue.main.async {
      guard let presenter = RCTPresentedViewController(), presenter.view.window != nil,
            !presenter.isBeingDismissed, presenter.presentedViewController == nil else {
        try? files.removeItem(at: named.directory)
        rejecter("E_EXPORT_PRESENT", "Cannot present the PDF share sheet", nil)
        return
      }
      let item = NotebookPDFItem(url: named.file, title: title)
      let sheet = UIActivityViewController(activityItems: [item], applicationActivities: nil)
      if let popover = sheet.popoverPresentationController {
        popover.sourceView = presenter.view
        let bounds = presenter.view.safeAreaLayoutGuide.layoutFrame
        popover.sourceRect = CGRect(x: bounds.maxX - 24, y: bounds.minY + 22, width: 1, height: 1)
      }
      sheet.completionWithItemsHandler = { _, _, _, error in
        try? files.removeItem(at: named.directory)
        if let error {
          rejecter("E_EXPORT_SHARE", "Could not share the PDF", error)
        } else {
          resolver(nil)
        }
      }
      presenter.present(sheet, animated: true)
    }
  }

  /// "<Title>.pdf" for Save to Files and AirDrop, as a hard link (or copy) of
  /// the export in its own temporary directory. Names are sanitized again
  /// here: the title comes from note metadata.
  private static func namedShareCopy(of url: URL, title: String) throws -> (directory: URL, file: URL) {
    let files = FileManager.default
    var name = title.unicodeScalars.filter { scalar in
      !CharacterSet.controlCharacters.contains(scalar) && !"/\\:<>\"|?*".unicodeScalars.contains(scalar)
    }.map(String.init).joined()
    while name.hasPrefix(".") { name.removeFirst() }
    name = name.trimmingCharacters(in: .whitespaces)
    while name.utf8.count > 180 { name.removeLast() }
    if name.isEmpty { name = "Notebook" }
    let directory = files.temporaryDirectory.appendingPathComponent("share-\(UUID().uuidString)", isDirectory: true)
    try files.createDirectory(at: directory, withIntermediateDirectories: false)
    let file = directory.appendingPathComponent(name).appendingPathExtension("pdf")
    do {
      try files.linkItem(at: url, to: file)
    } catch {
      do {
        try files.copyItem(at: url, to: file)
      } catch {
        try? files.removeItem(at: directory)
        throw error
      }
    }
    return (directory, file)
  }

  private let progressLock = NSLock()
  private var completedPages: [String: Int] = [:]

  private func recordProgress(_ job: String, _ pages: Int?) {
    progressLock.lock()
    defer { progressLock.unlock() }
    completedPages[job] = pages
  }

  @objc
  func exportWriteProgress(_ job: String, resolver: RCTPromiseResolveBlock, rejecter: RCTPromiseRejectBlock) {
    progressLock.lock()
    let pages = completedPages[job] ?? 0
    progressLock.unlock()
    resolver(pages)
  }

  @objc
  func exportBookPages(_ fileUri: String, count: Int, indices: [NSNumber], replacements: String?, job: String,
                       resolver: @escaping RCTPromiseResolveBlock, rejecter: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      let files = FileManager.default
      let folder = files.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("pdfs")
      guard let source = URL(string: fileUri), source.isFileURL,
            source.resolvingSymlinksInPath().deletingLastPathComponent().path == folder.resolvingSymlinksInPath().path,
            source.pathExtension == "pdf" else {
        resolver(nil)
        return
      }
      var changes: URL?
      if let replacements {
        guard let url = URL(string: replacements), url.isFileURL,
              url.resolvingSymlinksInPath().deletingLastPathComponent().path == files.temporaryDirectory.resolvingSymlinksInPath().path,
              url.lastPathComponent.hasPrefix("Notebook-"), url.pathExtension == "pdf" else {
          rejecter("E_EXPORT_FILE", "Invalid replacement PDF", nil)
          return
        }
        changes = url
      }
      do {
        defer { self.recordProgress(job, nil) }
        let result = try PDFBookExport.make(source: source, count: count, indices: indices.map { $0.intValue },
                                            replacements: changes) { self.recordProgress(job, $0) }
        resolver(result?.absoluteString)
      } catch {
        rejecter("E_EXPORT_BOOK", "Could not assemble the annotated PDF.", error)
      }
    }
  }

  @objc
  func preparePdfForRendering(_ fileUri: String,
                              resolver: @escaping RCTPromiseResolveBlock,
                              rejecter: @escaping RCTPromiseRejectBlock) {
    Self.pdfRenderQueue.async {
      autoreleasepool {
        guard let source = Self.localFileURL(fileUri) else {
          rejecter("E_INVALID_PATH", "Invalid PDF file URL", nil)
          return
        }
        do {
          let caches = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask,
                                                   appropriateFor: nil, create: true)
          let directory = caches.appendingPathComponent("pdf-render-v1", isDirectory: true)
          let rendered = try PDFRenderCopy.url(for: source, cacheDirectory: directory)
          resolver(rendered == source ? fileUri : rendered.absoluteString)
        } catch {
          rejecter("E_PDF_RENDER_COPY", "Could not prepare the PDF annotations for rendering", error)
        }
      }
    }
  }

  @objc
  func readImageForThumbnail(_ fileUri: String,
                            resolver: @escaping RCTPromiseResolveBlock,
                            rejecter: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      autoreleasepool {
        guard let url = PDFUtilsModule.localFileURL(fileUri) else {
          rejecter("E_INVALID_PATH", "Invalid image file URL", nil)
          return
        }
        do {
          let data = try ImageThumbnailEncoder.pngData(at: url)
          resolver("data:image/png;base64," + data.base64EncodedString())
        } catch {
          rejecter("E_IMAGE_DECODE", "Could not decode image for thumbnail", error)
        }
      }
    }
  }

  /// A file URL for a file:// URI or a plain absolute path.
  private static func localFileURL(_ path: String) -> URL? {
    if path.hasPrefix("file://") {
      guard let url = URL(string: path), url.isFileURL else { return nil }
      return url
    }
    return URL(fileURLWithPath: path)
  }

  @objc
  func getPageCount(_ filePath: String,
                    resolver: @escaping RCTPromiseResolveBlock,
                    rejecter: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      guard let url = PDFUtilsModule.localFileURL(filePath) else {
        rejecter("E_INVALID_PATH", "Invalid file URL: \(filePath)", nil)
        return
      }

      guard FileManager.default.fileExists(atPath: url.path) else {
        rejecter("E_FILE_NOT_FOUND", "PDF file not found: \(url.path)", nil)
        return
      }

      guard let document = CGPDFDocument(url as CFURL) else {
        rejecter("E_INVALID_PDF", "Failed to parse PDF document", nil)
        return
      }
      guard document.isUnlocked else {
        rejecter("E_LOCKED_PDF", "Password-protected PDF", nil)
        return
      }
      guard document.numberOfPages > 0, document.page(at: 1) != nil else {
        rejecter("E_INVALID_PDF", "No readable pages", nil)
        return
      }
      resolver(document.numberOfPages)
    }
  }

  /// Media box size in points of every page, the box the canvas renders.
  @objc
  func getPageSizes(_ filePath: String,
                    resolver: @escaping RCTPromiseResolveBlock,
                    rejecter: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      guard let url = PDFUtilsModule.localFileURL(filePath) else {
        rejecter("E_INVALID_PATH", "Invalid file URL: \(filePath)", nil)
        return
      }
      guard let document = CGPDFDocument(url as CFURL) else {
        rejecter("E_INVALID_PDF", "Failed to parse PDF document", nil)
        return
      }
      guard document.isUnlocked else {
        rejecter("E_LOCKED_PDF", "Password-protected PDF", nil)
        return
      }
      guard document.numberOfPages > 0 else {
        rejecter("E_INVALID_PDF", "No readable pages", nil)
        return
      }
      var sizes: [[String: Double]] = []
      sizes.reserveCapacity(document.numberOfPages)
      for index in 1...document.numberOfPages {
        guard let page = document.page(at: index) else {
          rejecter("E_INVALID_PDF", "Page \(index) is unreadable", nil)
          return
        }
        let box = page.getBoxRect(.mediaBox)
        guard box.width.isFinite, box.height.isFinite, box.width > 0, box.height > 0 else {
          rejecter("E_INVALID_PDF", "Page \(index) has no usable media box", nil)
          return
        }
        sizes.append(["width": Double(box.width), "height": Double(box.height)])
      }
      resolver(sizes)
    }
  }

  @objc
  func copySecurityScopedFileToTmp(_ sourceUrl: String,
                                   resolver: @escaping RCTPromiseResolveBlock,
                                   rejecter: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      guard let url = URL(string: sourceUrl), url.isFileURL else {
        rejecter("E_INVALID_URL", "Invalid source URL: \(sourceUrl)", nil)
        return
      }

      let didStartAccess = url.startAccessingSecurityScopedResource()
      defer {
        if didStartAccess {
          url.stopAccessingSecurityScopedResource()
        }
      }

      let importDir = (NSTemporaryDirectory() as NSString).appendingPathComponent("pdf-import")
      do {
        try FileManager.default.createDirectory(
          atPath: importDir,
          withIntermediateDirectories: true,
          attributes: nil
        )
      } catch {
        rejecter("E_WRITE_FAILED", "Could not create import directory: \(error.localizedDescription)", error)
        return
      }

      let originalExt = (url.lastPathComponent as NSString).pathExtension
      let ext = originalExt.isEmpty ? "pdf" : originalExt
      let destPath = (importDir as NSString).appendingPathComponent("\(UUID().uuidString).\(ext)")

      do {
        let info = try url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
        guard info.isRegularFile == true, info.isSymbolicLink != true else {
          rejecter("E_INVALID_PDF", "Expected a PDF file", nil)
          return
        }
        try FileManager.default.copyItem(at: url, to: URL(fileURLWithPath: destPath))
      } catch {
        rejecter("E_WRITE_FAILED", "Could not write PDF copy: \(error.localizedDescription)", error)
        return
      }

      resolver(URL(fileURLWithPath: destPath).absoluteString)
    }
  }

  @objc
  func getPageCountFromBase64(_ base64Data: String,
                              resolver: @escaping RCTPromiseResolveBlock,
                              rejecter: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      var cleanBase64 = base64Data
      if let range = base64Data.range(of: "base64,") {
        cleanBase64 = String(base64Data[range.upperBound...])
      }

      guard let pdfData = Data(base64Encoded: cleanBase64, options: .ignoreUnknownCharacters) else {
        rejecter("E_DECODE_FAILED", "Failed to decode base64 PDF data", nil)
        return
      }

      guard let dataProvider = CGDataProvider(data: pdfData as CFData),
            let document = CGPDFDocument(dataProvider) else {
        rejecter("E_INVALID_PDF", "Failed to parse PDF document", nil)
        return
      }

      resolver(document.numberOfPages)
    }
  }

  /// Concatenates PDFs into one new file in tmp/pdf-export and resolves its
  /// file:// URI. Pages are streamed one at a time so memory stays flat no
  /// matter how many pages the inputs hold; page content is copied as-is.
  @objc
  func mergePdfFiles(_ fileUris: [String],
                     resolver: @escaping RCTPromiseResolveBlock,
                     rejecter: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      guard !fileUris.isEmpty else {
        rejecter("E_NO_INPUT", "No PDF files to merge", nil)
        return
      }

      var sourceUrls: [URL] = []
      for uri in fileUris {
        guard let url = PDFUtilsModule.localFileURL(uri) else {
          rejecter("E_INVALID_URL", "Invalid PDF file URL: \(uri)", nil)
          return
        }
        sourceUrls.append(url)
      }

      let exportDir = URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent("pdf-export")
      do {
        // Earlier exports have been shared already; don't let them pile up.
        try? FileManager.default.removeItem(at: exportDir)
        try FileManager.default.createDirectory(at: exportDir, withIntermediateDirectories: true)
      } catch {
        rejecter("E_WRITE_FAILED", "Could not create export directory: \(error.localizedDescription)", error)
        return
      }
      let destination = exportDir.appendingPathComponent("\(UUID().uuidString).pdf")

      guard let context = CGContext(destination as CFURL, mediaBox: nil, nil) else {
        rejecter("E_WRITE_FAILED", "Could not create merged PDF", nil)
        return
      }

      var failure: String?
      for url in sourceUrls {
        guard let document = CGPDFDocument(url as CFURL), document.numberOfPages > 0 else {
          failure = "Could not read \(url.lastPathComponent)"
          break
        }
        for pageNumber in 1...document.numberOfPages {
          autoreleasepool {
            guard let page = document.page(at: pageNumber) else { return }
            var mediaBox = page.getBoxRect(.mediaBox)
            context.beginPage(mediaBox: &mediaBox)
            context.drawPDFPage(page)
            context.endPage()
          }
        }
      }
      context.closePDF()

      if let failure {
        try? FileManager.default.removeItem(at: destination)
        rejecter("E_READ_FAILED", failure, nil)
        return
      }
      resolver(destination.absoluteString)
    }
  }
}
