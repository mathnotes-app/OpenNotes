import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

// Run the production queue and timeout logic with a stalled CloudDocs stand-in.
// The main thread stays blocked on a semaphore so any main-queue dependency fails.
const backup = readFileSync('ios/OpenNotes/ICloudBackupModule.swift', 'utf8');
const drive = readFileSync('ios/OpenNotes/ICloudDriveNotebooks.swift', 'utf8');
const worker = backup.slice(backup.indexOf('enum CloudMetadata {'));
if (backup.slice(0, backup.indexOf(worker)).includes('NSMetadataQuery()') ||
    drive.includes('NSMetadataQuery()') || worker.includes('disableUpdates(')) {
  throw new Error('Cloud queries must use the background metadata worker');
}
const code = `
import Foundation

final class FakeQuery: NSObject {
  var operationQueue: OperationQueue?
  var searchScopes: [String] = []
  var predicate: NSPredicate?
  var results: [Any] = []
  var stopped = false
  func start() -> Bool {
    precondition(!Thread.isMainThread && OperationQueue.current === operationQueue)
    if searchScopes == ["fail"] { return false }
    if searchScopes == ["finish"] {
      for _ in 0..<2 {
        NotificationCenter.default.post(name: .NSMetadataQueryDidFinishGathering, object: self)
      }
    }
    return true
  }
  func stop() {
    precondition(!Thread.isMainThread && OperationQueue.current === operationQueue && !stopped)
    stopped = true
    Thread.sleep(forTimeInterval: 0.05)
  }
}

${worker.replace('NSMetadataQuery()', 'FakeQuery()')}

for mode in ["finish", "timeout", "fail"] {
  let done = DispatchSemaphore(value: 0)
  CloudMetadata.gather(scopes: [mode], predicate: NSPredicate(value: true), timeout: 0.02) { items in
    precondition(!Thread.isMainThread && items.isEmpty)
    done.signal()
  }
  precondition(done.wait(timeout: .now() + 2) == .success)
  precondition(done.wait(timeout: .now() + 0.1) == .timedOut)
}
print("Cloud queries finish once off the main thread on notification, timeout and start failure")
`;
execFileSync('xcrun', ['swift', '-'], { input: code, stdio: ['pipe', 'inherit', 'inherit'] });
