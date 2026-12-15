import Foundation
import PDFKit
import CryptoKit

@main
struct PDFBookExportSmoke {
  static func main() throws {
    let source = URL(fileURLWithPath: CommandLine.arguments[1])
    let hash = try SHA256.hash(data: Data(contentsOf: source))
    let files = FileManager.default
    let start = Date()
    let copy = try PDFBookExport.make(source: source, count: 400, indices: [], replacements: nil)!
    defer { try? files.removeItem(at: copy) }
    let copyHash = try SHA256.hash(data: Data(contentsOf: copy))
    precondition(copyHash == hash && copy != source)
    print("Unedited copy and verification:", Date().timeIntervalSince(start))
    let shortened = try PDFBookExport.make(source: source, count: 399, indices: [], replacements: nil)
    precondition(shortened == nil, "Deleted pages must never return")
    let indices = [0, 201, 399]
    let now = Date()
    let excerpt = try PDFBookExport.make(source: source, count: 400, indices: indices, replacements: nil)!
    defer { try? files.removeItem(at: excerpt) }
    let changes = PDFDocument(url: excerpt)!
    precondition(changes.pageCount == indices.count)
    for i in indices.indices {
      let annotation = PDFAnnotation(bounds: CGRect(x: 30, y: 40, width: 40, height: 40), forType: .square, withProperties: nil)
      annotation.contents = "Edit \(i)"
      changes.page(at: i)!.addAnnotation(annotation)
    }
    let edited = excerpt.deletingLastPathComponent().appendingPathComponent(UUID().uuidString + ".pdf")
    defer { try? files.removeItem(at: edited) }
    precondition(changes.write(to: edited))
    var completed: [Int] = []
    let output = try PDFBookExport.make(source: source, count: 400, indices: indices, replacements: edited,
                                        progress: { completed.append($0) })!
    precondition(completed == Array(1...400), "Expected one completion per written page")
    defer { try? files.removeItem(at: output) }
    print("400-page assembly with three edits:", Date().timeIntervalSince(now))
    let result = PDFDocument(url: output)!
    let original = PDFDocument(url: source)!
    precondition(result.pageCount == 400)
    for i in 0..<400 {
      let page = result.page(at: i)!
      precondition(page.string == original.page(at: i)!.string)
      if let index = indices.firstIndex(of: i) {
        precondition(page.annotations.contains { $0.contents == "Edit \(index)" })
      } else {
        precondition(page.annotations.count == original.page(at: i)!.annotations.count)
      }
    }
    let finalHash = try SHA256.hash(data: Data(contentsOf: source))
    precondition(finalHash == hash)
  }
}
