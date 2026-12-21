import Foundation
import PDFKit

/// Reads a PDF page's text layer with word boxes. Boxes are normalized to the
/// page's media box with a top-left origin and no /Rotate applied, matching
/// how the editor draws PDF backgrounds (MobileInkBackgroundView).
///
/// Indexing reads a PDF page after page, so the last document stays open
/// until it changes on disk, another PDF is read, or `release()` is called.
/// Not thread-safe: NoteSearchModule calls it only from its serial queue.
enum PDFTextExtractor {
  private static var open: (path: String, modified: Date?, document: PDFDocument)?

  static func release() {
    open = nil
  }

  private static func document(at url: URL) throws -> PDFDocument {
    let modified = (try? url.resourceValues(forKeys: [.contentModificationDateKey]))?.contentModificationDate
    if let open, open.path == url.path, open.modified == modified { return open.document }
    open = nil
    guard let document = PDFDocument(url: url) else { throw SearchNativeError.unreadable("The PDF could not be opened") }
    open = (url.path, modified, document)
    return document
  }

  static func pageWords(fileUri: String, pageNumber: Int) throws -> [String: Any] {
    guard let fileUrl = PDFUtilsModule.localFileURL(fileUri) else { throw SearchNativeError.unreadable("Only local PDFs can be read") }
    let document = try document(at: fileUrl)
    guard pageNumber >= 1, pageNumber <= document.pageCount, let page = document.page(at: pageNumber - 1) else {
      throw SearchNativeError.unreadable("PDF page \(pageNumber) does not exist")
    }
    let media = page.bounds(for: .mediaBox)
    guard media.width > 0, media.height > 0 else { throw SearchNativeError.unreadable("The PDF page has no size") }
    var words: [[String: Any]] = []
    if let text = page.string, !text.isEmpty {
      let string = text as NSString
      string.enumerateSubstrings(in: NSRange(location: 0, length: string.length), options: .byWords) { word, range, _, _ in
        guard let word, !word.isEmpty, let bounds = page.selection(for: range)?.bounds(for: page),
              bounds.width > 0, bounds.height > 0 else { return }
        words.append([
          "text": word,
          "x": (bounds.minX - media.minX) / media.width,
          "y": (media.maxY - bounds.maxY) / media.height,
          "width": bounds.width / media.width,
          "height": bounds.height / media.height,
        ])
      }
    }
    return ["width": media.width, "height": media.height, "words": words]
  }
}
