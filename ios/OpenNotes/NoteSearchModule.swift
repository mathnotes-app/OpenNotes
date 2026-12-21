import Foundation
import React
import UIKit
import UniformTypeIdentifiers

/// Search indexing and copy support. Everything runs on the device: Vision and
/// PDFKit work offline, and nothing is sent or logged anywhere.
@objc(NoteSearchModule)
class NoteSearchModule: NSObject {
  /// One recognition at a time at utility priority, so indexing never
  /// competes with drawing and keeps the device cool.
  private static let workQueue = DispatchQueue(label: "OpenNotes.note-search", qos: .utility)
  /// An open PDF is closed after this long without a page being read.
  private static let pdfIdleSeconds: TimeInterval = 30
  /// Counts PDF reads, so only the latest one schedules the release.
  private static var pdfReads = 0

  @objc static func requiresMainQueueSetup() -> Bool { false }

  private func run(_ reject: @escaping RCTPromiseRejectBlock, code: String,
                   _ work: @escaping () throws -> Void) {
    Self.workQueue.async {
      autoreleasepool {
        do {
          try work()
        } catch {
          reject(code, error.localizedDescription, error)
        }
      }
    }
  }

  @objc func recognizerId(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(reject, code: "E_RECOGNIZER") { resolve(HandwritingRecognizer.recognizerId) }
  }

  @objc func recognizeImage(_ source: String, resolver resolve: @escaping RCTPromiseResolveBlock,
                            rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(reject, code: "E_RECOGNIZE") {
      let words = try HandwritingRecognizer.recognize(imageData: searchImageData(from: source))
      resolve(words.map(\.dictionary))
    }
  }

  @objc func pdfPageWords(_ fileUri: String, pageNumber: NSNumber, resolver resolve: @escaping RCTPromiseResolveBlock,
                          rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(reject, code: "E_PDF_TEXT") {
      defer { Self.releasePdfWhenIdle() }
      resolve(try PDFTextExtractor.pageWords(fileUri: fileUri, pageNumber: pageNumber.intValue))
    }
  }

  /// Runs on the work queue, like every PDFTextExtractor call.
  private static func releasePdfWhenIdle() {
    pdfReads += 1
    let read = pdfReads
    workQueue.asyncAfter(deadline: .now() + pdfIdleSeconds) {
      if read == pdfReads { PDFTextExtractor.release() }
    }
  }

  @objc func layoutTextWords(_ boxes: [[String: Any]], resolver resolve: @escaping RCTPromiseResolveBlock,
                             rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(reject, code: "E_TEXT_LAYOUT") {
      resolve(boxes.map { box -> [[String: Any]] in
        guard let text = box["text"] as? String, let fontSize = box["fontSize"] as? NSNumber,
              let width = box["width"] as? NSNumber else { return [] }
        return TextBoxWordLayout.words(text: text, fontSize: CGFloat(fontSize.doubleValue),
                                       width: CGFloat(width.doubleValue))
      })
    }
  }

  /// Keeps the rebuildable index out of iCloud and device backups.
  @objc func excludeFromBackup(_ path: String, resolver resolve: @escaping RCTPromiseResolveBlock,
                               rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(reject, code: "E_BACKUP_EXCLUDE") {
      guard var url = PDFUtilsModule.localFileURL(path) else { throw SearchNativeError.unreadable("Not a local path: \(path)") }
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try url.setResourceValues(values)
      resolve(nil)
    }
  }

  @objc func copyImage(_ source: String, resolver resolve: @escaping RCTPromiseResolveBlock,
                       rejecter reject: @escaping RCTPromiseRejectBlock) {
    run(reject, code: "E_COPY_IMAGE") {
      let data = try searchImageData(from: source)
      try checkSearchImageSize(data)
      guard data.starts(with: [0x89, 0x50, 0x4E, 0x47]) else { throw SearchNativeError.unreadable("Only PNG images can be copied") }
      DispatchQueue.main.async {
        // PNG keeps the exact pixels; apps that only accept images read it.
        UIPasteboard.general.setItems([[UTType.png.identifier: data]])
        resolve(nil)
      }
    }
  }

  @objc func copyText(_ text: String, resolver resolve: @escaping RCTPromiseResolveBlock,
                      rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      UIPasteboard.general.string = text
      resolve(nil)
    }
  }
}
