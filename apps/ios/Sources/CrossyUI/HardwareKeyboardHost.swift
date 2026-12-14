// The room's one first responder (design/solve/ACCESSIBILITY.md A8; apps/ios/DESIGN.md
// §4, the deck as the keyboard). A hidden UIKit responder holds first responder while the
// room wants it and does two jobs with it:
//
//   Hardware keys. It hands each press to the pure map (HardwareKeyMap). It reads UIKit's
//   presses by HID usage rather than SwiftUI's onKeyPress, so Delete, Return and Escape
//   are known by code on every layout, an unclaimed press provably goes back up the
//   responder chain, and the room stays out of SwiftUI's focus system (which Full
//   Keyboard Access and VoiceOver also drive).
//
//   The deck's claim on the keyboard (DeckClaim). While the deck stands, the responder's
//   `inputView` is an empty, clear, touch-transparent view of the deck's height. The
//   system treats that frame as the keyboard's (it posts the keyboard notifications for
//   it, the keyboard layout guide reports it, and Picture in Picture and FaceTime rest
//   above it), while the deck itself keeps drawing in the room beneath, in the same
//   SwiftUI hierarchy as the board. Nothing of the deck lives in the keyboard's window,
//   so nothing of its motion had to be rebuilt there.
//
// One responder, because first responder is one thing: two views wanting it would trade
// it back and forth, and the keyboard's frame would flicker with every trade.
//
// A press the map does not claim (a Cmd chord, Enter outside the rebus field, an accented
// letter) goes to `super`, so the system, its menus and its shortcuts keep it. UIKit sends
// one press for a held key outside a text field, so the responder repeats the keys a
// solver holds (HardwareKey.repeatsWhenHeld) on the deck's own cadence (KeyRepeat, 17.6),
// and a held Delete takes the deck's held step: it never crosses into the previous word,
// and the repeat ends when the step has nothing left to do.
//
// First responder follows DeckClaim.step: claimed when the room wants it and the way is
// clear, released the moment the room starts to leave the screen, never fought for.

import SwiftUI

#if canImport(UIKit)
    import UIKit
#endif

@available(iOS 17.0, macOS 14.0, *)
struct HardwareKeyboardHost: ViewModifier {
    /// What the room wants of the system: nothing, the keys, or the keys and the deck's
    /// frame as the keyboard's (DeckClaim.resolve).
    let claim: DeckClaim
    /// Whether the room takes keys now (seated, the board up, no sheet or vote on top).
    let isEnabled: Bool
    /// The room's open surfaces, for Escape and the rebus field.
    let context: HardwareKeyContext
    /// Performs an action; false hands the key back to the system.
    let perform: (HardwareKeyAction) -> Bool

    func body(content: Content) -> some View {
        #if canImport(UIKit)
            content.background(
                RoomResponder(claim: claim) { press, held in
                    guard isEnabled,
                        let action = HardwareKeyMap.action(for: press, in: context, held: held)
                    else { return false }
                    return perform(action)
                }
                .frame(width: 1, height: 1)
                .allowsHitTesting(false)
                .accessibilityHidden(true))
        #else
            content
        #endif
    }
}

#if canImport(UIKit)
    private struct RoomResponder: UIViewControllerRepresentable {
        let claim: DeckClaim
        let handle: (HardwareKeyPress, Bool) -> Bool

        func makeUIViewController(context: Context) -> RoomResponderController {
            RoomResponderController()
        }

        func updateUIViewController(_ controller: RoomResponderController, context: Context) {
            controller.responder.handle = handle
            controller.wanted = claim
        }
    }

    /// Drives the responder off the view controller's appearance, because that is the one
    /// signal that fires the instant a pop begins (the edge swipe included) and again if
    /// the swipe is cancelled. Every signal runs the same idempotent step.
    final class RoomResponderController: UIViewController {
        let responder = HardwareKeyResponderView()
        var wanted: DeckClaim = .none {
            didSet { if wanted != oldValue { scheduleSync() } }
        }

        private var onScreen = false
        private var syncScheduled = false
        private var heartbeat: Timer?
        private var keyObserver: (any NSObjectProtocol)?
        private var activeObserver: (any NSObjectProtocol)?

        override func loadView() { view = responder }

        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            onScreen = true
            sync()
            startWatching()
        }

        override func viewWillDisappear(_ animated: Bool) {
            super.viewWillDisappear(animated)
            onScreen = false
            stopWatching()
            sync()
        }

        /// After the current update pass, so SwiftUI is not mid-layout.
        private func scheduleSync() {
            guard !syncScheduled else { return }
            syncScheduled = true
            DispatchQueue.main.async { [weak self] in
                self?.syncScheduled = false
                self?.sync()
            }
        }

        /// The system can take first responder away without telling the room (a
        /// presentation, the app leaving the foreground) and a claim can fail while the
        /// window is not key yet (a cold launch, a deep link's push). The window turning
        /// key and a slow heartbeat both re-run the step, which claims again only when the
        /// way is clear.
        private func startWatching() {
            stopWatching()
            keyObserver = NotificationCenter.default.addObserver(
                forName: UIWindow.didBecomeKeyNotification, object: nil, queue: .main
            ) { [weak self] _ in
                MainActor.assumeIsolated { self?.sync() }
            }
            // Back from the background or a locked screen, the system does not always put
            // a custom input view back up for a first responder it kept. Forget what was
            // published, so the step hands the frame over again.
            activeObserver = NotificationCenter.default.addObserver(
                forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
            ) { [weak self] _ in
                MainActor.assumeIsolated {
                    self?.responder.forgetPublished()
                    self?.sync()
                }
            }
            heartbeat = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) {
                [weak self] _ in
                MainActor.assumeIsolated { self?.sync() }
            }
        }

        private func stopWatching() {
            heartbeat?.invalidate()
            heartbeat = nil
            if let keyObserver { NotificationCenter.default.removeObserver(keyObserver) }
            keyObserver = nil
            if let activeObserver { NotificationCenter.default.removeObserver(activeObserver) }
            activeObserver = nil
        }

        /// The room's window is key and the room is the top of its presentation stack.
        private var canClaim: Bool {
            guard let window = view.window, window.isKeyWindow,
                var top = window.rootViewController
            else { return false }
            while let presented = top.presentedViewController { top = presented }
            return view.isDescendant(of: top.view)
        }

        /// The fail-safe (DeckClaimGuard): once the keyboard's window has twice refused to
        /// stand clear of the deck, the room keeps the keys and publishes no frame for as
        /// long as it stands, which is the room before the claim existed.
        private var claimGuard = DeckClaimGuard()

        private func sync() {
            let wanted = claimGuard.grant(self.wanted)
            responder.wantsResponder = onScreen && wanted != .none
            let host = DeckClaimHost(
                onScreen: onScreen, canClaim: canClaim,
                isFirstResponder: responder.isFirstResponder,
                publishedHeight: responder.publishedHeight)
            switch DeckClaim.step(wanted: wanted, host: host) {
            case .hold:
                break
            case .claim:
                responder.claim(height: wanted.height)
            case .release:
                responder.release()
            case .reload:
                responder.reload(height: wanted.height)
            }
            guard !claimGuard.refused else { return }
            let clear = responder.claimStandsClear
            if claimGuard.observe(standsClear: clear) {
                // Refused: step again, now for the keys alone, so the input view leaves.
                sync()
            } else if !clear {
                // Read again soon instead of waiting out the heartbeat: a deck that is
                // deaf must not stay deaf.
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) { [weak self] in
                    MainActor.assumeIsolated { self?.sync() }
                }
            }
        }
    }

    /// The deck's frame as the system sees it: empty, clear and deaf, so the deck drawn in
    /// the room beneath shows through and takes its own touches.
    final class DeckClaimInputView: UIInputView {
        var height: CGFloat {
            didSet { heightConstraint.constant = height }
        }

        private lazy var heightConstraint: NSLayoutConstraint = {
            let constraint = heightAnchor.constraint(equalToConstant: height)
            // Just under required, so the system's own sizing pass never conflicts.
            constraint.priority = UILayoutPriority(999)
            return constraint
        }()

        init(height: CGFloat) {
            self.height = height
            super.init(
                frame: CGRect(x: 0, y: 0, width: 0, height: height), inputViewStyle: .default)
            // Self-sizing: the height is the room's, not the system keyboard's.
            allowsSelfSizing = true
            translatesAutoresizingMaskIntoConstraints = false
            heightConstraint.isActive = true
            backgroundColor = .clear
            isOpaque = false
            isUserInteractionEnabled = false
            accessibilityElementsHidden = true
        }

        @available(*, unavailable)
        required init?(coder: NSCoder) { fatalError("no coder") }

        /// Never the touch's view: every touch over the claim belongs to the room beneath.
        override func point(inside point: CGPoint, with event: UIEvent?) -> Bool { false }

        // MARK: Standing clear

        /// One of the system's own views the claim has put aside, and how it stood before.
        private struct SetAside {
            weak var view: UIView?
            let wasHidden: Bool
            let alpha: CGFloat
            let wasInteractive: Bool
        }

        private var setAside: [SetAside] = []

        /// Whether the claim stands clear: nothing of the system's draws over the deck and
        /// a touch anywhere over the claim reaches the room beneath.
        ///
        /// The keyboard's window does not leave an input view alone. It lays a backdrop
        /// behind it (a pane of glass on iOS 26 and later, which the system can bring
        /// forward well after the keyboard is up), and the backdrop and the host view
        /// around it take the touches an empty input view declines. So the claim hides its
        /// siblings in the system's host view, turns user interaction off on whichever of
        /// its ancestors still answers the window's hit-test over it, and puts every one
        /// of them back as it was when it leaves.
        ///
        /// Nothing here names a private class. The siblings are whatever shares the
        /// claim's superview; the ancestors are whatever the window's own hit-test returns.
        /// So the touch half is the truth for the next finger, not a reading of a private
        /// hierarchy: false means the window still takes a touch, or answers with a view
        /// this code does not understand, and the caller must drop the claim
        /// (DeckClaimGuard).
        func standsClear() -> Bool {
            guard let window, let host = superview, bounds.height > 0 else { return true }
            if DeckClaimEvidence.readsClosed { return false }
            for sibling in host.subviews where sibling !== self {
                guard !sibling.isHidden, sibling.alpha > 0 else { continue }
                putAside(sibling) {
                    $0.isHidden = true
                    $0.alpha = 0
                }
            }
            // The edges as well as the middle: a bar along one side must not pass.
            let inset = bounds.insetBy(dx: 8, dy: 8)
            let probes = [
                CGPoint(x: inset.midX, y: inset.midY),
                CGPoint(x: inset.minX, y: inset.minY), CGPoint(x: inset.maxX, y: inset.minY),
                CGPoint(x: inset.minX, y: inset.maxY), CGPoint(x: inset.maxX, y: inset.maxY),
                CGPoint(x: inset.midX, y: inset.minY), CGPoint(x: inset.midX, y: inset.maxY),
            ]
            for probe in probes.map({ convert($0, to: window) }) {
                // At most the claim's few ancestors stand between it and its window.
                for _ in 0..<4 {
                    guard let hit = window.hitTest(probe, with: nil) else { break }
                    // Only ever an ancestor of the claim, short of the window itself.
                    guard hit !== window, hit !== self, isDescendant(of: hit),
                        hit.isUserInteractionEnabled
                    else { return false }
                    putAside(hit) { $0.isUserInteractionEnabled = false }
                }
                if window.hitTest(probe, with: nil) != nil { return false }
            }
            return true
        }

        private func putAside(_ view: UIView, _ change: (UIView) -> Void) {
            if !setAside.contains(where: { $0.view === view }) {
                setAside.append(
                    SetAside(
                        view: view, wasHidden: view.isHidden, alpha: view.alpha,
                        wasInteractive: view.isUserInteractionEnabled))
            }
            change(view)
        }

        /// Hand the system's views back as they were: the next keyboard in this window is
        /// the system's own.
        private func restore() {
            for entry in setAside {
                guard let view = entry.view else { continue }
                view.isHidden = entry.wasHidden
                view.alpha = entry.alpha
                view.isUserInteractionEnabled = entry.wasInteractive
            }
            setAside.removeAll()
        }

        override func layoutSubviews() {
            super.layoutSubviews()
            _ = standsClear()
        }

        override func willMove(toSuperview newSuperview: UIView?) {
            super.willMove(toSuperview: newSuperview)
            if newSuperview !== superview { restore() }
        }

        override func willMove(toWindow newWindow: UIWindow?) {
            super.willMove(toWindow: newWindow)
            if newWindow !== window { restore() }
        }
    }

    final class HardwareKeyResponderView: UIView {
        /// Performs a press; the flag marks a repeat of a key still held. False hands a
        /// fresh press back to the system, and ends a repeat.
        var handle: (HardwareKeyPress, Bool) -> Bool = { _, _ in false }

        /// The presses this view took at their beginning; their ends are its too.
        private var claimed: Set<ObjectIdentifier> = []
        private var repeating: Task<Void, Never>?

        // MARK: The claim

        private var claimView: DeckClaimInputView?
        /// The height the system was last handed with first responder; nil for none.
        private(set) var publishedHeight: CGFloat?

        /// Drop the record of what was published, so the next step hands the frame to the
        /// system again (DeckClaim.step reloads a stale frame).
        func forgetPublished() { publishedHeight = nil }

        /// Whether the room wants first responder at all. The system restores a first
        /// responder on its own after a presentation; it may only restore a wanted one.
        var wantsResponder = false

        override var canBecomeFirstResponder: Bool { wantsResponder }
        override var inputView: UIView? { claimView }

        /// Whether the standing claim is invisible and lets touches through to the room
        /// (true with no claim).
        var claimStandsClear: Bool {
            guard isFirstResponder, let claimView else { return true }
            return claimView.standsClear()
        }

        func claim(height: CGFloat?) {
            setClaimView(height: height)
            _ = becomeFirstResponder()
        }

        func reload(height: CGFloat?) {
            setClaimView(height: height)
            reloadInputViews()
            publishedHeight = height
        }

        /// Without animation: the claim is invisible, and whatever lies under the room
        /// (the list a pop reveals) must never lay out against a keyboard on its way out.
        func release() {
            stopRepeating()
            UIView.performWithoutAnimation { _ = resignFirstResponder() }
        }

        /// Also the system's own way in (it restores the first responder after a
        /// presentation leaves), so what was published is recorded here.
        override func becomeFirstResponder() -> Bool {
            let became = super.becomeFirstResponder()
            if became { publishedHeight = claimView?.height }
            return became
        }

        override func resignFirstResponder() -> Bool {
            let resigned = super.resignFirstResponder()
            if resigned {
                publishedHeight = nil
                stopRepeating()
            }
            return resigned
        }

        private func setClaimView(height: CGFloat?) {
            guard let height else {
                claimView = nil
                return
            }
            if let claimView {
                claimView.height = height
            } else {
                claimView = DeckClaimInputView(height: height)
            }
        }

        // MARK: Presses

        override func pressesBegan(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
            var passed = Set<UIPress>()
            for press in presses {
                guard let key = press.key else {
                    passed.insert(press)
                    continue
                }
                let hardware = Self.hardwarePress(key)
                guard handle(hardware, false) else {
                    passed.insert(press)
                    continue
                }
                claimed.insert(ObjectIdentifier(press))
                // A second key stops a repeat, as it does on the deck (17.6).
                stopRepeating()
                if hardware.key.repeatsWhenHeld { startRepeating(hardware) }
            }
            if !passed.isEmpty { super.pressesBegan(passed, with: event) }
        }

        override func pressesChanged(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
            let passed = presses.filter { !claimed.contains(ObjectIdentifier($0)) }
            if !passed.isEmpty { super.pressesChanged(passed, with: event) }
        }

        override func pressesEnded(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
            let passed = release(presses)
            if !passed.isEmpty { super.pressesEnded(passed, with: event) }
        }

        override func pressesCancelled(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
            let passed = release(presses)
            if !passed.isEmpty { super.pressesCancelled(passed, with: event) }
        }

        /// Ends the claimed presses (and any repeat) and returns the rest for `super`.
        private func release(_ presses: Set<UIPress>) -> Set<UIPress> {
            var passed = Set<UIPress>()
            for press in presses {
                if claimed.remove(ObjectIdentifier(press)) != nil {
                    stopRepeating()
                } else {
                    passed.insert(press)
                }
            }
            return passed
        }

        private func startRepeating(_ press: HardwareKeyPress) {
            stopRepeating()
            repeating = Task { @MainActor [weak self] in
                try? await Task.sleep(for: .seconds(KeyRepeat.delay))
                while !Task.isCancelled, let self, self.handle(press, true) {
                    try? await Task.sleep(for: .seconds(KeyRepeat.interval))
                }
            }
        }

        private func stopRepeating() {
            repeating?.cancel()
            repeating = nil
        }

        static func hardwarePress(_ key: UIKey) -> HardwareKeyPress {
            let flags = key.modifierFlags
            return HardwareKeyPress(
                hidUsage: key.keyCode.rawValue, characters: key.characters,
                shift: flags.contains(.shift), command: flags.contains(.command),
                control: flags.contains(.control), option: flags.contains(.alternate))
        }
    }
#endif
