import Foundation
import zlib

/// Minimal, streaming ZIP (APPNOTE 6.3) reader and writer for library export
/// and import. Stored and Deflate entries, UTF-8 names, ZIP64 when sizes or
/// offsets need it. Archives to import are untrusted: every size and offset is
/// bounds-checked, output is capped, CRCs are verified, and encrypted or
/// unknown entries are refused. Pure Foundation + zlib so it compiles in the
/// command-line smoke test (scripts/zipArchiveSmoke.swift).
enum ZipError: Error, Equatable {
  case malformed(String)
  case unsupported(String)
  case tooLarge
  case cancelled
  case io(String)
}

struct ZipEntry {
  let name: String
  let method: UInt16
  let flags: UInt16
  let crc: UInt32
  let compressedSize: UInt64
  let size: UInt64
  let localHeaderOffset: UInt64
  let isDirectory: Bool
  let isSymlink: Bool
}

private let chunkSize = 256 * 1024
private let max32: UInt64 = 0xFFFF_FFFF

private extension Data {
  mutating func le16(_ value: UInt16) { Swift.withUnsafeBytes(of: value.littleEndian) { append(contentsOf: $0) } }
  mutating func le32(_ value: UInt32) { Swift.withUnsafeBytes(of: value.littleEndian) { append(contentsOf: $0) } }
  mutating func le64(_ value: UInt64) { Swift.withUnsafeBytes(of: value.littleEndian) { append(contentsOf: $0) } }
  func u16(_ at: Int) -> UInt16 { UInt16(self[startIndex + at]) | UInt16(self[startIndex + at + 1]) << 8 }
  func u32(_ at: Int) -> UInt32 { UInt32(u16(at)) | UInt32(u16(at + 2)) << 16 }
  func u64(_ at: Int) -> UInt64 { UInt64(u32(at)) | UInt64(u32(at + 4)) << 32 }
}

private func crc(_ previous: UInt32, _ data: Data) -> UInt32 {
  data.withUnsafeBytes { raw in
    UInt32(crc32(uLong(previous), raw.bindMemory(to: Bytef.self).baseAddress, uInt(raw.count)))
  }
}

private func dosDateTime(_ date: Date) -> (time: UInt16, date: UInt16) {
  let parts = Calendar(identifier: .gregorian).dateComponents(in: TimeZone.current, from: date)
  // Each step is typed on its own: one combined expression times out the Swift type checker.
  let year: Int = max(1980, min(2107, parts.year ?? 1980))
  let hour: Int = parts.hour ?? 0
  let minute: Int = parts.minute ?? 0
  let second: Int = parts.second ?? 0
  let month: Int = parts.month ?? 1
  let dayOfMonth: Int = parts.day ?? 1
  let time: Int = (hour << 11) | (minute << 5) | (second / 2)
  let day: Int = ((year - 1980) << 9) | (month << 5) | dayOfMonth
  return (UInt16(truncatingIfNeeded: time), UInt16(truncatingIfNeeded: day))
}

// MARK: - Writer

final class ZipWriter {
  private struct Written { let name: Data; let method: UInt16; let crc: UInt32; let compressed: UInt64; let size: UInt64; let offset: UInt64 }
  private let handle: FileHandle
  let url: URL
  private var entries: [Written] = []
  private var names = Set<String>()
  private var offset: UInt64 = 0
  private let stamp = dosDateTime(Date())
  private var finished = false

  init(url: URL) throws {
    guard FileManager.default.createFile(atPath: url.path, contents: nil) else { throw ZipError.io("Cannot create archive") }
    self.url = url
    handle = try FileHandle(forWritingTo: url)
  }

  private func write(_ data: Data) throws {
    try handle.write(contentsOf: data)
    offset += UInt64(data.count)
  }

  private func header(name: Data, method: UInt16, zip64: Bool) -> Data {
    var data = Data()
    data.le32(0x0403_4b50)
    data.le16(zip64 ? 45 : 20)
    data.le16(0x0800)
    data.le16(method)
    data.le16(stamp.time)
    data.le16(stamp.date)
    data.le32(0)
    data.le32(zip64 ? UInt32(max32) : 0)
    data.le32(zip64 ? UInt32(max32) : 0)
    data.le16(UInt16(name.count))
    data.le16(zip64 ? 20 : 0)
    data.append(name)
    if zip64 { data.le16(1); data.le16(16); data.le64(0); data.le64(0) }
    return data
  }

  private func validName(_ name: String) throws -> Data {
    let parts = name.split(separator: "/", omittingEmptySubsequences: false)
    guard !name.isEmpty, !name.hasPrefix("/"), !name.contains("\\"), !name.contains("\0"),
          parts.allSatisfy({ !$0.isEmpty && $0 != "." && $0 != ".." }),
          let data = name.data(using: .utf8), data.count <= 0xFFFF,
          names.insert(name.lowercased()).inserted else { throw ZipError.malformed("Invalid entry name") }
    return data
  }

  /// Streams `source` into the archive. Deflate is used only below 1 GiB, so
  /// a compressed size can never pass the 32-bit limit unannounced.
  func add(name: String, source: URL, compress: Bool, isCancelled: () -> Bool = { false }) throws {
    let nameData = try validName(name)
    let input = try FileHandle(forReadingFrom: source)
    defer { try? input.close() }
    let total = try input.seekToEnd()
    try input.seek(toOffset: 0)
    let deflate = compress && total < 1 << 30
    let zip64 = total >= max32
    let start = offset
    try write(header(name: nameData, method: deflate ? 8 : 0, zip64: zip64))
    var checksum: UInt32 = 0
    var written: UInt64 = 0
    var stream = z_stream()
    if deflate {
      guard deflateInit2_(&stream, Z_DEFAULT_COMPRESSION, Z_DEFLATED, -MAX_WBITS, 8, Z_DEFAULT_STRATEGY,
                          ZLIB_VERSION, Int32(MemoryLayout<z_stream>.size)) == Z_OK else { throw ZipError.io("deflate") }
    }
    defer { if deflate { deflateEnd(&stream) } }
    var read: UInt64 = 0
    while true {
      if isCancelled() { throw ZipError.cancelled }
      let chunk = try input.read(upToCount: chunkSize) ?? Data()
      read += UInt64(chunk.count)
      checksum = crc(checksum, chunk)
      let last = chunk.isEmpty
      if deflate {
        written += try pump(&stream, chunk, flush: last ? Z_FINISH : Z_NO_FLUSH)
      } else if !chunk.isEmpty {
        try write(chunk)
        written += UInt64(chunk.count)
      }
      if last { break }
    }
    guard read == total else { throw ZipError.io("The file changed while it was archived") }
    try patch(at: start, crc: checksum, compressed: written, size: read, zip64: zip64, nameLength: nameData.count)
    entries.append(Written(name: nameData, method: deflate ? 8 : 0, crc: checksum, compressed: written, size: read, offset: start))
  }

  func add(name: String, data: Data) throws {
    let temporary = FileManager.default.temporaryDirectory.appendingPathComponent("zip-\(UUID().uuidString)")
    try data.write(to: temporary)
    defer { try? FileManager.default.removeItem(at: temporary) }
    try add(name: name, source: temporary, compress: true)
  }

  private func pump(_ stream: inout z_stream, _ input: Data, flush: Int32) throws -> UInt64 {
    var produced: UInt64 = 0
    var source = input
    var output = Data(count: chunkSize)
    try source.withUnsafeMutableBytes { (inRaw: UnsafeMutableRawBufferPointer) in
      stream.next_in = inRaw.bindMemory(to: Bytef.self).baseAddress
      stream.avail_in = uInt(inRaw.count)
      repeat {
        let (status, count): (Int32, Int) = output.withUnsafeMutableBytes { outRaw in
          stream.next_out = outRaw.bindMemory(to: Bytef.self).baseAddress
          stream.avail_out = uInt(chunkSize)
          let status = zlib.deflate(&stream, flush)
          return (status, chunkSize - Int(stream.avail_out))
        }
        guard status != Z_STREAM_ERROR else { throw ZipError.io("deflate") }
        if count > 0 { try write(output.prefix(count)); produced += UInt64(count) }
        if flush == Z_FINISH && status == Z_STREAM_END { break }
        if flush != Z_FINISH && stream.avail_out != 0 { break }
      } while true
    }
    return produced
  }

  private func patch(at start: UInt64, crc: UInt32, compressed: UInt64, size: UInt64, zip64: Bool, nameLength: Int) throws {
    var fields = Data()
    fields.le32(crc)
    if zip64 {
      try handle.seek(toOffset: start + 14)
      try handle.write(contentsOf: fields)
      var sizes = Data()
      sizes.le64(size)
      sizes.le64(compressed)
      try handle.seek(toOffset: start + 30 + UInt64(nameLength) + 4)
      try handle.write(contentsOf: sizes)
    } else {
      fields.le32(UInt32(compressed))
      fields.le32(UInt32(size))
      try handle.seek(toOffset: start + 14)
      try handle.write(contentsOf: fields)
    }
    try handle.seekToEnd()
  }

  func finish() throws {
    guard !finished else { return }
    let directoryStart = offset
    for entry in entries {
      var extra = Data()
      if entry.size >= max32 { extra.le64(entry.size) }
      if entry.compressed >= max32 { extra.le64(entry.compressed) }
      if entry.offset >= max32 { extra.le64(entry.offset) }
      var data = Data()
      data.le32(0x0201_4b50)
      data.le16(3 << 8 | 45)
      data.le16(extra.isEmpty ? 20 : 45)
      data.le16(0x0800)
      data.le16(entry.method)
      data.le16(stamp.time)
      data.le16(stamp.date)
      data.le32(entry.crc)
      data.le32(UInt32(min(entry.compressed, max32)))
      data.le32(UInt32(min(entry.size, max32)))
      data.le16(UInt16(entry.name.count))
      data.le16(extra.isEmpty ? 0 : UInt16(extra.count + 4))
      data.le16(0)
      data.le16(0)
      data.le16(0)
      data.le32(UInt32(0o100644) << 16)
      data.le32(UInt32(min(entry.offset, max32)))
      data.append(entry.name)
      if !extra.isEmpty { data.le16(1); data.le16(UInt16(extra.count)); data.append(extra) }
      try write(data)
    }
    let directorySize = offset - directoryStart
    let count = UInt64(entries.count)
    if count >= 0xFFFF || directorySize >= max32 || directoryStart >= max32 {
      let recordOffset = offset
      var record = Data()
      record.le32(0x0606_4b50)
      record.le64(44)
      record.le16(3 << 8 | 45)
      record.le16(45)
      record.le32(0)
      record.le32(0)
      record.le64(count)
      record.le64(count)
      record.le64(directorySize)
      record.le64(directoryStart)
      record.le32(0x0706_4b50)
      record.le32(0)
      record.le64(recordOffset)
      record.le32(1)
      try write(record)
    }
    var end = Data()
    end.le32(0x0605_4b50)
    end.le16(0)
    end.le16(0)
    end.le16(UInt16(min(count, 0xFFFF)))
    end.le16(UInt16(min(count, 0xFFFF)))
    end.le32(UInt32(min(directorySize, max32)))
    end.le32(UInt32(min(directoryStart, max32)))
    end.le16(0)
    try write(end)
    try handle.synchronize()
    try handle.close()
    finished = true
  }

  func abort() {
    try? handle.close()
    try? FileManager.default.removeItem(at: url)
    finished = true
  }
}

// MARK: - Reader

final class ZipReader {
  let entries: [ZipEntry]
  private let handle: FileHandle
  private let fileSize: UInt64

  init(url: URL, maxEntries: Int) throws {
    handle = try FileHandle(forReadingFrom: url)
    fileSize = try handle.seekToEnd()
    entries = try ZipReader.readDirectory(handle, fileSize: fileSize, maxEntries: maxEntries)
  }

  deinit { try? handle.close() }

  private static func read(_ handle: FileHandle, at offset: UInt64, count: Int, fileSize: UInt64) throws -> Data {
    guard count >= 0, offset <= fileSize, UInt64(count) <= fileSize - offset else { throw ZipError.malformed("Truncated archive") }
    try handle.seek(toOffset: offset)
    let data = try handle.read(upToCount: count) ?? Data()
    guard data.count == count else { throw ZipError.malformed("Truncated archive") }
    return data
  }

  private static func readDirectory(_ handle: FileHandle, fileSize: UInt64, maxEntries: Int) throws -> [ZipEntry] {
    guard fileSize >= 22 else { throw ZipError.malformed("Not a ZIP archive") }
    let tailLength = Int(min(fileSize, 22 + 0xFFFF))
    let tail = try read(handle, at: fileSize - UInt64(tailLength), count: tailLength, fileSize: fileSize)
    var endAt: Int?
    var index = tail.count - 22
    while index >= 0 {
      if tail.u32(index) == 0x0605_4b50 { endAt = index; break }
      index -= 1
    }
    guard let end = endAt else { throw ZipError.malformed("Not a ZIP archive") }
    guard tail.u16(end + 4) == 0, tail.u16(end + 6) == 0 else { throw ZipError.unsupported("Split archives are not supported") }
    var count = UInt64(tail.u16(end + 10))
    var directorySize = UInt64(tail.u32(end + 12))
    var directoryStart = UInt64(tail.u32(end + 16))
    let endOffset = fileSize - UInt64(tailLength) + UInt64(end)
    if endOffset >= 20 {
      let locator = try read(handle, at: endOffset - 20, count: 20, fileSize: fileSize)
      if locator.u32(0) == 0x0706_4b50 {
        let record = try read(handle, at: locator.u64(8), count: 56, fileSize: fileSize)
        guard record.u32(0) == 0x0606_4b50 else { throw ZipError.malformed("Invalid ZIP64 record") }
        count = record.u64(32)
        directorySize = record.u64(40)
        directoryStart = record.u64(48)
      }
    }
    guard count <= UInt64(maxEntries) else { throw ZipError.tooLarge }
    guard directoryStart <= fileSize, directorySize <= fileSize - directoryStart,
          directorySize <= 512 * 1024 * 1024 else { throw ZipError.malformed("Invalid central directory") }
    let directory = try read(handle, at: directoryStart, count: Int(directorySize), fileSize: fileSize)
    var entries: [ZipEntry] = []
    var at = 0
    for _ in 0..<count {
      guard at + 46 <= directory.count, directory.u32(at) == 0x0201_4b50 else { throw ZipError.malformed("Invalid central directory") }
      let madeBy = directory.u16(at + 4)
      let flags = directory.u16(at + 8)
      let method = directory.u16(at + 10)
      let crc = directory.u32(at + 16)
      var compressed = UInt64(directory.u32(at + 20))
      var size = UInt64(directory.u32(at + 24))
      let nameLength = Int(directory.u16(at + 28))
      let extraLength = Int(directory.u16(at + 30))
      let commentLength = Int(directory.u16(at + 32))
      let external = directory.u32(at + 38)
      var local = UInt64(directory.u32(at + 42))
      let next = at + 46 + nameLength + extraLength + commentLength
      guard next <= directory.count else { throw ZipError.malformed("Invalid central directory") }
      let nameData = directory.subdata(in: (directory.startIndex + at + 46)..<(directory.startIndex + at + 46 + nameLength))
      var extra = directory.subdata(in: (directory.startIndex + at + 46 + nameLength)..<(directory.startIndex + at + 46 + nameLength + extraLength))
      while extra.count >= 4 {
        let id = extra.u16(0)
        let length = Int(extra.u16(2))
        guard 4 + length <= extra.count else { break }
        if id == 1 {
          var field = extra.subdata(in: (extra.startIndex + 4)..<(extra.startIndex + 4 + length))
          func take() throws -> UInt64 {
            guard field.count >= 8 else { throw ZipError.malformed("Invalid ZIP64 field") }
            let value = field.u64(0)
            field = field.dropFirst(8)
            return value
          }
          if size == max32 { size = try take() }
          if compressed == max32 { compressed = try take() }
          if local == max32 { local = try take() }
        }
        extra = extra.dropFirst(4 + length)
      }
      let name = String(data: nameData, encoding: .utf8) ?? String(data: nameData, encoding: .isoLatin1) ?? ""
      let unixMode = (external >> 16) & 0o170000
      entries.append(ZipEntry(
        name: name, method: method, flags: flags, crc: crc, compressedSize: compressed, size: size,
        localHeaderOffset: local, isDirectory: name.hasSuffix("/") || unixMode == 0o040000,
        isSymlink: madeBy >> 8 == 3 && unixMode == 0o120000))
      at = next
    }
    return entries
  }

  /// Writes the entry to `destination`, refusing more than `limit` bytes.
  func extract(_ entry: ZipEntry, to destination: URL, limit: UInt64, isCancelled: () -> Bool = { false }) throws -> UInt64 {
    guard entry.flags & 0x1 == 0 else { throw ZipError.unsupported("Encrypted archives are not supported") }
    guard entry.method == 0 || entry.method == 8 else { throw ZipError.unsupported("Unsupported compression") }
    guard entry.size <= limit else { throw ZipError.tooLarge }
    let header = try ZipReader.read(handle, at: entry.localHeaderOffset, count: 30, fileSize: fileSize)
    guard header.u32(0) == 0x0403_4b50 else { throw ZipError.malformed("Invalid entry header") }
    let dataStart = entry.localHeaderOffset + 30 + UInt64(header.u16(26)) + UInt64(header.u16(28))
    guard dataStart <= fileSize, entry.compressedSize <= fileSize - dataStart else { throw ZipError.malformed("Truncated archive") }
    guard FileManager.default.createFile(atPath: destination.path, contents: nil) else { throw ZipError.io("Cannot create file") }
    let output = try FileHandle(forWritingTo: destination)
    var completed = false
    defer {
      try? output.close()
      if !completed { try? FileManager.default.removeItem(at: destination) }
    }
    try handle.seek(toOffset: dataStart)
    var remaining = entry.compressedSize
    var produced: UInt64 = 0
    var checksum: UInt32 = 0
    func emit(_ data: Data) throws {
      produced += UInt64(data.count)
      // A declared size is a promise; a "bomb" breaks it and is cut off here.
      guard produced <= entry.size, produced <= limit else { throw ZipError.tooLarge }
      checksum = crc(checksum, data)
      try output.write(contentsOf: data)
    }
    if entry.method == 0 {
      guard entry.compressedSize == entry.size else { throw ZipError.malformed("Invalid stored entry") }
      while remaining > 0 {
        if isCancelled() { throw ZipError.cancelled }
        let chunk = try handle.read(upToCount: Int(min(remaining, UInt64(chunkSize)))) ?? Data()
        guard !chunk.isEmpty else { throw ZipError.malformed("Truncated archive") }
        remaining -= UInt64(chunk.count)
        try emit(chunk)
      }
    } else {
      var stream = z_stream()
      guard inflateInit2_(&stream, -MAX_WBITS, ZLIB_VERSION, Int32(MemoryLayout<z_stream>.size)) == Z_OK else {
        throw ZipError.io("inflate")
      }
      defer { inflateEnd(&stream) }
      var ended = false
      var buffer = Data(count: chunkSize)
      while !ended {
        if isCancelled() { throw ZipError.cancelled }
        guard remaining > 0 else { throw ZipError.malformed("Truncated compressed data") }
        var chunk = try handle.read(upToCount: Int(min(remaining, UInt64(chunkSize)))) ?? Data()
        guard !chunk.isEmpty else { throw ZipError.malformed("Truncated archive") }
        remaining -= UInt64(chunk.count)
        try chunk.withUnsafeMutableBytes { (inRaw: UnsafeMutableRawBufferPointer) in
          stream.next_in = inRaw.bindMemory(to: Bytef.self).baseAddress
          stream.avail_in = uInt(inRaw.count)
          // Keep inflating while input remains or the last call filled the
          // output buffer (zlib may still hold pending output).
          var full = false
          while (stream.avail_in > 0 || full) && !ended {
            let (status, count): (Int32, Int) = buffer.withUnsafeMutableBytes { outRaw in
              stream.next_out = outRaw.bindMemory(to: Bytef.self).baseAddress
              stream.avail_out = uInt(chunkSize)
              let status = inflate(&stream, Z_NO_FLUSH)
              return (status, chunkSize - Int(stream.avail_out))
            }
            if status == Z_BUF_ERROR && count == 0 { break }
            guard status == Z_OK || status == Z_STREAM_END else { throw ZipError.malformed("Corrupt compressed data") }
            if count > 0 { try emit(buffer.prefix(count)) }
            full = count == chunkSize
            if status == Z_STREAM_END { ended = true }
          }
        }
      }
    }
    guard produced == entry.size, checksum == entry.crc else { throw ZipError.malformed("Checksum mismatch") }
    try output.synchronize()
    completed = true
    return produced
  }
}
