import Foundation
import UIKit

/// Lays out text box content the way the engine draws it (system font, line
/// height 1.25 x font size, 8 pt inset, word wrap) and returns each word's box
/// relative to the text box origin, in points.
enum TextBoxWordLayout {
  static let inset: CGFloat = 8

  static func words(text: String, fontSize: CGFloat, width: CGFloat) -> [[String: Any]] {
    guard !text.isEmpty, fontSize > 0, fontSize.isFinite, width.isFinite else { return [] }
    let paragraph = NSMutableParagraphStyle()
    paragraph.minimumLineHeight = fontSize * 1.25
    paragraph.maximumLineHeight = fontSize * 1.25
    paragraph.lineBreakMode = .byWordWrapping
    let storage = NSTextStorage(string: text, attributes: [
      .font: UIFont.systemFont(ofSize: fontSize),
      .paragraphStyle: paragraph,
    ])
    let layout = NSLayoutManager()
    let container = NSTextContainer(size: CGSize(width: max(1, width - 2 * inset), height: .greatestFiniteMagnitude))
    container.lineFragmentPadding = 0
    layout.addTextContainer(container)
    storage.addLayoutManager(layout)
    layout.ensureLayout(for: container)

    let string = text as NSString
    var result: [[String: Any]] = []
    var location = 0
    let whitespace = CharacterSet.whitespacesAndNewlines
    while location < string.length {
      let rest = NSRange(location: location, length: string.length - location)
      let start = string.rangeOfCharacter(from: whitespace.inverted, options: [], range: rest)
      guard start.location != NSNotFound else { break }
      let tail = NSRange(location: start.location, length: string.length - start.location)
      let stop = string.rangeOfCharacter(from: whitespace, options: [], range: tail)
      let end = stop.location == NSNotFound ? string.length : stop.location
      let range = NSRange(location: start.location, length: end - start.location)
      let glyphs = layout.glyphRange(forCharacterRange: range, actualCharacterRange: nil)
      let rect = layout.boundingRect(forGlyphRange: glyphs, in: container)
      if rect.width > 0, rect.height > 0 {
        result.append([
          "text": string.substring(with: range),
          "x": rect.minX + inset,
          "y": rect.minY + inset,
          "width": rect.width,
          "height": rect.height,
        ])
      }
      location = end
    }
    return result
  }
}
