import Foundation
import ImageIO
import UIKit
import Vision

/// A recognized word with a box normalized to the image: origin top left,
/// every coordinate in 0...1.
struct RecognizedWord {
  let text: String
  let box: CGRect

  var dictionary: [String: Any] {
    ["text": text, "x": box.minX, "y": box.minY, "width": box.width, "height": box.height]
  }
}

enum SearchNativeError: LocalizedError {
  case unreadable(String)

  var errorDescription: String? {
    switch self {
    case .unreadable(let reason): return reason
    }
  }
}

/// Larger than any page render (about 8 MP) or selection image (at most
/// 4096 x 4096); anything bigger is refused before it is decoded.
let searchImageMaxPixels = 40_000_000

/// Checks an encoded image's size from its header, without decoding it.
func checkSearchImageSize(_ data: Data) throws {
  guard let source = CGImageSourceCreateWithData(data as CFData, nil),
        let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
        let width = properties[kCGImagePropertyPixelWidth] as? Int,
        let height = properties[kCGImagePropertyPixelHeight] as? Int, width > 0, height > 0 else {
    throw SearchNativeError.unreadable("The image could not be decoded")
  }
  guard width * height <= searchImageMaxPixels else {
    throw SearchNativeError.unreadable("The image is too large (\(width) x \(height))")
  }
}

/// Loads a PNG or JPEG from a data URI, a file URI or an absolute path.
func searchImageData(from source: String) throws -> Data {
  if source.hasPrefix("data:") {
    guard let comma = source.firstIndex(of: ","),
          let data = Data(base64Encoded: String(source[source.index(after: comma)...])) else {
      throw SearchNativeError.unreadable("The image data URI is malformed")
    }
    return data
  }
  guard let fileUrl = PDFUtilsModule.localFileURL(source) else { throw SearchNativeError.unreadable("Only local images can be recognized") }
  do {
    return try Data(contentsOf: fileUrl)
  } catch {
    throw SearchNativeError.unreadable("The image file could not be read: \(error.localizedDescription)")
  }
}

/// On-device text recognition with Vision. Nothing leaves the device: Vision
/// runs its models locally and needs no network access.
enum HandwritingRecognizer {
  /// Languages in the user's order of preference that Vision can read,
  /// starting with the first one only plus English: Vision rejects some
  /// combinations of scripts in a single request.
  static func languages(for request: VNRecognizeTextRequest) -> [String] {
    let supported = (try? request.supportedRecognitionLanguages()) ?? ["en-US"]
    let preferred = Locale.preferredLanguages.compactMap { match(language: $0, in: supported) }
    var result: [String] = []
    if let first = preferred.first { result.append(first) }
    if !result.contains(where: { $0.hasPrefix("en") }), supported.contains("en-US") { result.append("en-US") }
    return result.isEmpty ? ["en-US"] : result
  }

  private static func match(language: String, in supported: [String]) -> String? {
    if supported.contains(language) { return language }
    let base = language.split(separator: "-").first.map(String.init) ?? language
    // zh-Hant-TW -> zh-Hant, ja-JP -> ja-JP, fr-CA -> fr-FR.
    if base == "zh" {
      let script = language.contains("Hant") || language.hasSuffix("TW") || language.hasSuffix("HK") ? "zh-Hant" : "zh-Hans"
      return supported.contains(script) ? script : nil
    }
    return supported.first { $0 == base || $0.hasPrefix(base + "-") }
  }

  static func makeRequest() -> VNRecognizeTextRequest {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = true
    request.recognitionLanguages = languages(for: request)
    return request
  }

  /// Changes whenever results could differ: a new Vision revision after an OS
  /// update or a different language setting. The index rebuilds on change.
  static var recognizerId: String {
    let request = makeRequest()
    return "vision.\(request.revision).\(request.recognitionLanguages.joined(separator: ","))"
  }

  static func recognize(imageData: Data) throws -> [RecognizedWord] {
    try checkSearchImageSize(imageData)
    guard let decoded = UIImage(data: imageData), let image = opaqueImage(decoded) else {
      throw SearchNativeError.unreadable("The image could not be decoded")
    }
    let request = makeRequest()
    let handler = VNImageRequestHandler(cgImage: image, options: [:])
    do {
      try handler.perform([request])
    } catch {
      // A language Vision lists but cannot combine falls back to English.
      guard request.recognitionLanguages != ["en-US"] else { throw error }
      request.recognitionLanguages = ["en-US"]
      try handler.perform([request])
    }
    return (request.results ?? []).flatMap(words(in:))
  }

  /// Recognition reads dark ink on a light page: flatten transparency onto white.
  private static func opaqueImage(_ image: UIImage) -> CGImage? {
    guard let cgImage = image.cgImage else { return nil }
    switch cgImage.alphaInfo {
    case .none, .noneSkipFirst, .noneSkipLast: return cgImage
    default: break
    }
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = true
    let size = CGSize(width: cgImage.width, height: cgImage.height)
    return UIGraphicsImageRenderer(size: size, format: format).image { context in
      UIColor.white.setFill()
      context.fill(CGRect(origin: .zero, size: size))
      UIImage(cgImage: cgImage).draw(in: CGRect(origin: .zero, size: size))
    }.cgImage
  }

  private static func words(in observation: VNRecognizedTextObservation) -> [RecognizedWord] {
    guard let candidate = observation.topCandidates(1).first else { return [] }
    let text = candidate.string
    var result: [RecognizedWord] = []
    var index = text.startIndex
    while index < text.endIndex {
      guard let start = text[index...].firstIndex(where: { !$0.isWhitespace }) else { break }
      let end = text[start...].firstIndex(where: { $0.isWhitespace }) ?? text.endIndex
      let range = start..<end
      // Vision boxes are normalized with a bottom-left origin.
      let box = (try? candidate.boundingBox(for: range))?.boundingBox ?? observation.boundingBox
      result.append(RecognizedWord(text: String(text[range]),
        box: CGRect(x: box.minX, y: 1 - box.maxY, width: box.width, height: box.height)))
      index = end
    }
    return result
  }
}
