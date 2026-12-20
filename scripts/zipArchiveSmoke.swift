// Compiled with ios/OpenNotes/ZipArchive.swift by `npm run test:zip-native`.
// Proves byte-exact round trips, interoperability with the system zip tools
// and Python, and that hostile archives are refused.
import Foundation

var failures = 0
func check(_ condition: @autoclosure () -> Bool, _ message: String) {
  if condition() { print("ok - \(message)") } else { failures += 1; print("not ok - \(message)") }
}
func expectError(_ message: String, _ body: () throws -> Void, matching: (ZipError) -> Bool) {
  do { try body(); check(false, message + " (no error)") }
  catch let error as ZipError { check(matching(error), message + " (\(error))") }
  catch { check(false, message + " (\(error))") }
}
@discardableResult
func run(_ tool: String, _ arguments: [String], in directory: URL? = nil) -> Int32 {
  let process = Process()
  process.executableURL = URL(fileURLWithPath: tool)
  process.arguments = arguments
  if let directory { process.currentDirectoryURL = directory }
  process.standardOutput = FileHandle.nullDevice
  try! process.run()
  process.waitUntilExit()
  return process.terminationStatus
}

@main
struct ZipArchiveSmoke {
  static func main() {
    let files = FileManager.default
    let root = files.temporaryDirectory.appendingPathComponent("opennotes-zip-smoke-\(UUID().uuidString)")
    try! files.createDirectory(at: root, withIntermediateDirectories: true)
    defer { try? files.removeItem(at: root) }

    var random = SystemRandomNumberGenerator()
    let binary = Data((0..<(3 * 1024 * 1024 + 17)).map { _ in UInt8.random(in: 0...255, using: &random) })
    let json = Data(String(repeating: "{\"pages\":{\"0\":[1,2,3]}}", count: 50_000).utf8)
    let sources: [(String, Data, Bool)] = [
      ("OpenNotes Library/library.json", Data("{\"format\":\"opennotes-library\"}".utf8), true),
      ("OpenNotes Library/Notebooks/Física — 物理.opennotes/body.json", json, true),
      ("OpenNotes Library/Notebooks/Física — 物理.opennotes/source.pdf", binary, false),
      ("OpenNotes Library/PDF/Empty.pdf", Data(), false),
    ]

    // 1. Write, list and extract byte-for-byte.
    let archive = root.appendingPathComponent("library.zip")
    let writer = try! ZipWriter(url: archive)
    for (index, (name, data, compress)) in sources.enumerated() {
      let source = root.appendingPathComponent("source-\(index)")
      try! data.write(to: source)
      try! writer.add(name: name, source: source, compress: compress)
    }
    expectError("duplicate names are refused", { try writer.add(name: sources[0].0.uppercased(), data: Data()) }) {
      if case .malformed = $0 { return true } else { return false }
    }
    expectError("unsafe names are refused", { try writer.add(name: "../escape", data: Data()) }) {
      if case .malformed = $0 { return true } else { return false }
    }
    try! writer.finish()
    let reader = try! ZipReader(url: archive, maxEntries: 100)
    check(reader.entries.map(\.name) == sources.map(\.0), "entry names, order and UTF-8 survive")
    check(reader.entries[1].method == 8 && reader.entries[1].compressedSize < UInt64(json.count) / 10, "JSON is deflated")
    check(reader.entries[2].method == 0, "PDF bytes are stored")
    for (entry, source) in zip(reader.entries, sources) {
      let out = root.appendingPathComponent("out-\(UUID().uuidString)")
      let size = try! reader.extract(entry, to: out, limit: 1 << 30)
      check(size == UInt64(source.1.count) && (try! Data(contentsOf: out)) == source.1, "round trip \(entry.name)")
    }

    // 2. Interoperability with standard tools.
    check(run("/usr/bin/unzip", ["-tq", archive.path]) == 0, "unzip -t accepts the archive")
    let unpacked = root.appendingPathComponent("unpacked")
    check(run("/usr/bin/unzip", ["-q", archive.path, "-d", unpacked.path]) == 0, "unzip extracts it")
    check((try? Data(contentsOf: unpacked.appendingPathComponent(sources[2].0))) == binary, "unzip reproduces the stored PDF")
    check(run("/usr/bin/env", ["python3", "-I", "-c",
      "import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); sys.exit(z.testzip() is not None)", archive.path]) == 0,
      "Python zipfile validates every CRC")

    let toolDirectory = root.appendingPathComponent("tool")
    try! files.createDirectory(at: toolDirectory.appendingPathComponent("A.opennotes"), withIntermediateDirectories: true)
    try! json.write(to: toolDirectory.appendingPathComponent("A.opennotes/body.json"))
    try! binary.write(to: toolDirectory.appendingPathComponent("A.opennotes/source.pdf"))
    let toolArchive = root.appendingPathComponent("tool.zip")
    check(run("/usr/bin/zip", ["-qr", toolArchive.path, "A.opennotes"], in: toolDirectory) == 0, "system zip builds a fixture")
    let toolReader = try! ZipReader(url: toolArchive, maxEntries: 100)
    for entry in toolReader.entries where !entry.isDirectory {
      let out = root.appendingPathComponent("tool-\(UUID().uuidString)")
      _ = try! toolReader.extract(entry, to: out, limit: 1 << 30)
      let original = try! Data(contentsOf: toolDirectory.appendingPathComponent(entry.name))
      check((try! Data(contentsOf: out)) == original, "reads \(entry.name) written by system zip (method \(entry.method))")
    }

    // 3. ZIP64 records written by Python, and our own ZIP64 end record.
    let python64 = root.appendingPathComponent("python64.zip")
    check(run("/usr/bin/env", ["python3", "-I", "-c", """
    import sys, zipfile
    with zipfile.ZipFile(sys.argv[1], 'w', zipfile.ZIP_DEFLATED) as z:
        with z.open('big.opennotes/body.json', 'w', force_zip64=True) as f:
            f.write(b'x' * 100000)
    """, python64.path]) == 0, "Python writes a ZIP64 fixture")
    let reader64 = try! ZipReader(url: python64, maxEntries: 10)
    let out64 = root.appendingPathComponent("out64")
    check((try? reader64.extract(reader64.entries[0], to: out64, limit: 1 << 20)) == 100_000, "reads ZIP64 extra fields")

    let many = root.appendingPathComponent("many.zip")
    let manyWriter = try! ZipWriter(url: many)
    for index in 0..<70_000 { try! manyWriter.add(name: "n/\(index).txt", data: Data("\(index)".utf8)) }
    try! manyWriter.finish()
    let manyReader = try! ZipReader(url: many, maxEntries: 100_000)
    check(manyReader.entries.count == 70_000, "ZIP64 end record for more than 65535 entries")
    check(run("/usr/bin/env", ["python3", "-I", "-c",
      "import sys,zipfile; sys.exit(len(zipfile.ZipFile(sys.argv[1]).namelist()) != 70000)", many.path]) == 0,
      "Python reads our ZIP64 end record")
    expectError("entry count limit", { _ = try ZipReader(url: many, maxEntries: 1000) }) { $0 == .tooLarge }

    // 4. Hostile archives.
    let bombSource = root.appendingPathComponent("zeros")
    try! Data(count: 10 * 1024 * 1024).write(to: bombSource)
    let bomb = root.appendingPathComponent("bomb.zip")
    let bombWriter = try! ZipWriter(url: bomb)
    try! bombWriter.add(name: "x.opennotes/body.json", source: bombSource, compress: true)
    try! bombWriter.finish()
    var bombData = try! Data(contentsOf: bomb)
    let central = bombData.range(of: Data([0x50, 0x4b, 0x01, 0x02]))!.lowerBound
    bombData.replaceSubrange((central + 24)..<(central + 28), with: Data([0xE8, 0x03, 0, 0])) // declares 1000 bytes
    try! bombData.write(to: bomb)
    let bombReader = try! ZipReader(url: bomb, maxEntries: 10)
    let bombOut = root.appendingPathComponent("bomb-out")
    expectError("output beyond the declared size is cut off", { _ = try bombReader.extract(bombReader.entries[0], to: bombOut, limit: 1 << 30) }) { $0 == .tooLarge }
    check(!files.fileExists(atPath: bombOut.path), "a refused entry leaves no partial file")
    expectError("declared size above the caller's limit", { _ = try reader.extract(reader.entries[2], to: bombOut, limit: 1024) }) { $0 == .tooLarge }

    var corrupt = try! Data(contentsOf: archive)
    let crcAt = corrupt.range(of: Data([0x50, 0x4b, 0x01, 0x02]))!.lowerBound + 16
    corrupt[crcAt] ^= 0xFF
    let corruptURL = root.appendingPathComponent("corrupt.zip")
    try! corrupt.write(to: corruptURL)
    let corruptReader = try! ZipReader(url: corruptURL, maxEntries: 10)
    expectError("CRC mismatch is detected", { _ = try corruptReader.extract(corruptReader.entries[0], to: bombOut, limit: 1 << 20) }) {
      if case .malformed = $0 { return true } else { return false }
    }

    let truncated = root.appendingPathComponent("truncated.zip")
    try! (try! Data(contentsOf: archive)).prefix(4000).write(to: truncated)
    expectError("a truncated archive is refused", { _ = try ZipReader(url: truncated, maxEntries: 10) }) {
      if case .malformed = $0 { return true } else { return false }
    }
    let notZip = root.appendingPathComponent("not.zip")
    try! Data("%PDF-1.4 not an archive".utf8).write(to: notZip)
    expectError("a non-archive is refused", { _ = try ZipReader(url: notZip, maxEntries: 10) }) {
      if case .malformed = $0 { return true } else { return false }
    }

    print(failures == 0 ? "PASS" : "FAIL (\(failures))")
    exit(failures == 0 ? 0 : 1)
  }
}
