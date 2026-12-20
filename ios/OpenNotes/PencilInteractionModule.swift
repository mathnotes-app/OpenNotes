import Foundation
import React
import UIKit

/// Delivers Apple Pencil double-tap (Pencil 2 / Pro) and squeeze (Pencil Pro,
/// iOS 17.5+) to JavaScript together with the user's system-wide preferred
/// action, so the editor can follow Settings > Apple Pencil by default.
///
/// The interaction is installed on the key window while JavaScript listens.
/// Pencil interactions are not hit-tested: every enabled interaction in the
/// visible hierarchy is notified, so one window-level interaction serves all
/// editor panes. The editor no longer subscribes to the canvas view's own
/// double-tap event, so a tap is acted on exactly once.
@objc(PencilInteractionModule)
final class PencilInteractionModule: RCTEventEmitter, UIPencilInteractionDelegate {
  static let tapEvent = "pencilTap"
  static let squeezeEvent = "pencilSqueeze"
  static let longSqueezeEvent = "pencilLongSqueeze"
  /// Holding a squeeze this long fires a long squeeze. Matches LONG_SQUEEZE_MS in pencilActions.ts.
  static let longSqueezeDelay: TimeInterval = 0.5

  private var interaction: UIPencilInteraction?
  private weak var hostWindow: UIWindow?
  private var listening = false
  private var keyWindowObserver: NSObjectProtocol?
  private var longSqueezeTimer: Timer?
  private var squeezeHeldPastLong = false

  override static func requiresMainQueueSetup() -> Bool { true }

  override var methodQueue: DispatchQueue! { .main }

  override func supportedEvents() -> [String]! {
    [Self.tapEvent, Self.squeezeEvent, Self.longSqueezeEvent]
  }

  override func startObserving() {
    listening = true
    install()
    keyWindowObserver = NotificationCenter.default.addObserver(
      forName: UIWindow.didBecomeKeyNotification, object: nil, queue: .main
    ) { [weak self] _ in
      self?.install()
    }
  }

  override func stopObserving() {
    listening = false
    cancelLongSqueeze()
    if let observer = keyWindowObserver {
      NotificationCenter.default.removeObserver(observer)
      keyWindowObserver = nil
    }
    uninstall()
  }

  override func invalidate() {
    stopObserving()
    super.invalidate()
  }

  @objc(getPreferredActions:rejecter:)
  func getPreferredActions(_ resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    resolve([
      "tap": Self.preferredTapActionName(),
      "squeeze": Self.preferredSqueezeActionName(),
      "squeezeSupported": Self.squeezeSupported,
    ])
  }

  // MARK: - Installation

  private func keyWindow() -> UIWindow? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    let windows = scenes.flatMap { $0.windows }
    return windows.first { $0.isKeyWindow } ?? windows.first
  }

  private func install() {
    guard listening, let window = keyWindow() else { return }
    if hostWindow === window, interaction != nil { return }
    uninstall()
    let pencil = UIPencilInteraction()
    pencil.delegate = self
    window.addInteraction(pencil)
    interaction = pencil
    hostWindow = window
  }

  private func uninstall() {
    if let pencil = interaction {
      pencil.view?.removeInteraction(pencil)
    }
    interaction = nil
    hostWindow = nil
  }

  // MARK: - Delegate

  /// iOS 12.1 to 17.4. On 17.5+ `didReceiveTap` is the delivery path; returning
  /// here guarantees a tap can never be emitted twice (a toggle would undo itself).
  func pencilInteractionDidTap(_ interaction: UIPencilInteraction) {
    if #available(iOS 17.5, *) { return }
    emit(Self.tapEvent, preferred: Self.preferredTapActionName())
  }

  @available(iOS 17.5, *)
  func pencilInteraction(_ interaction: UIPencilInteraction, didReceiveTap tap: UIPencilInteraction.Tap) {
    emit(Self.tapEvent, preferred: Self.preferredTapActionName())
  }

  /// A squeeze starts a timer. Still held when it fires, the squeeze is a
  /// long squeeze and is reported at that moment; the release then carries
  /// heldPastLongSqueeze so JavaScript skips the short action when a long
  /// action is chosen. A quick release is a plain squeeze, as before. The
  /// 'system' palette preference is resolved in JavaScript for both.
  @available(iOS 17.5, *)
  func pencilInteraction(_ interaction: UIPencilInteraction, didReceiveSqueeze squeeze: UIPencilInteraction.Squeeze) {
    switch squeeze.phase {
    case .began:
      startLongSqueeze()
    case .ended:
      let heldPastLong = squeezeHeldPastLong
      cancelLongSqueeze()
      emit(Self.squeezeEvent, preferred: Self.preferredSqueezeActionName(), extra: ["heldPastLongSqueeze": heldPastLong])
    case .cancelled:
      cancelLongSqueeze()
    default:
      break
    }
  }

  private func startLongSqueeze() {
    cancelLongSqueeze()
    let timer = Timer(timeInterval: Self.longSqueezeDelay, repeats: false) { [weak self] _ in
      guard let self else { return }
      self.longSqueezeTimer = nil
      self.squeezeHeldPastLong = true
      self.emit(Self.longSqueezeEvent, preferred: Self.preferredSqueezeActionName())
    }
    RunLoop.main.add(timer, forMode: .common)
    longSqueezeTimer = timer
  }

  private func cancelLongSqueeze() {
    longSqueezeTimer?.invalidate()
    longSqueezeTimer = nil
    squeezeHeldPastLong = false
  }

  private func emit(_ name: String, preferred: String, extra: [String: Any] = [:]) {
    guard listening else { return }
    var body: [String: Any] = [
      "preferredAction": preferred,
      "timestamp": Date().timeIntervalSince1970 * 1000,
    ]
    body.merge(extra) { _, new in new }
    sendEvent(withName: name, body: body)
  }

  // MARK: - System preferences

  private static var squeezeSupported: Bool {
    if #available(iOS 17.5, *) { return true }
    return false
  }

  private static func preferredTapActionName() -> String {
    name(for: UIPencilInteraction.preferredTapAction)
  }

  private static func preferredSqueezeActionName() -> String {
    if #available(iOS 17.5, *) {
      return name(for: UIPencilInteraction.preferredSqueezeAction)
    }
    return "ignore"
  }

  private static func name(for action: UIPencilPreferredAction) -> String {
    switch action {
    case .ignore: return "ignore"
    case .switchEraser: return "switchEraser"
    case .switchPrevious: return "switchPrevious"
    case .showColorPalette: return "showColorPalette"
    default:
      break
    }
    if #available(iOS 16.0, *), action == .showInkAttributes { return "showInkAttributes" }
    if #available(iOS 17.5, *) {
      if action == .showContextualPalette { return "showContextualPalette" }
      if action == .runSystemShortcut { return "runSystemShortcut" }
    }
    return "unknown"
  }
}
