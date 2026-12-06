// The room's hardware keyboard seam (design/solve/ACCESSIBILITY.md A8): a hidden UIKit
// responder holds first responder while the room takes keys and hands each press to the
// pure map (HardwareKeyMap). It reads UIKit's presses by HID usage rather than SwiftUI's
// onKeyPress, so Delete, Return and Escape are known by code on every layout, an
// unclaimed press provably goes back up the responder chain, and the room stays out of
// SwiftUI's focus system (which Full Keyboard Access and VoiceOver also drive). It is not
// a text input, so no software keyboard ever appears.
//
// A press the map does not claim (a Cmd chord, Enter outside the rebus field, an accented
// letter) goes to `super`, so the system, its menus and its shortcuts keep it. UIKit sends
// one press for a held key outside a text field, so the responder repeats the keys a
// solver holds (HardwareKey.repeatsWhenHeld) on the deck's own cadence (KeyRepeat, 17.6),
// and a held Delete takes the deck's held step: it never crosses into the previous word,
// and the repeat ends when the step has nothing left to do.
//
// First responder is claimed when the room starts taking keys (the deck arriving, a sheet
// closing, a vote resolving) and released when it stops, never fought for in between.

import SwiftUI

#if canImport(UIKit)
    import UIKit
#endif

@available(iOS 17.0, macOS 14.0, *)
struct HardwareKeyboardHost: ViewModifier {
    /// Whether the room takes keys now (seated, the board up, no sheet or vote on top).
    let isEnabled: Bool
    /// The room's open surfaces, for Escape and the rebus field.
    let context: HardwareKeyContext
    /// Performs an action; false hands the key back to the system.
    let perform: (HardwareKeyAction) -> Bool

    func body(content: Content) -> some View {
        #if canImport(UIKit)
            content.background(
                HardwareKeyResponder(isEnabled: isEnabled) { press, held in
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
    private struct HardwareKeyResponder: UIViewRepresentable {
        let isEnabled: Bool
        let handle: (HardwareKeyPress, Bool) -> Bool

        func makeUIView(context: Context) -> HardwareKeyResponderView {
            HardwareKeyResponderView()
        }

        func updateUIView(_ view: HardwareKeyResponderView, context: Context) {
            view.handle = handle
            view.isEnabled = isEnabled
        }
    }

    final class HardwareKeyResponderView: UIView {
        /// Performs a press; the flag marks a repeat of a key still held. False hands a
        /// fresh press back to the system, and ends a repeat.
        var handle: (HardwareKeyPress, Bool) -> Bool = { _, _ in false }
        var isEnabled = false {
            didSet { if isEnabled != oldValue { claimOrRelease() } }
        }

        /// The presses this view took at their beginning; their ends are its too.
        private var claimed: Set<ObjectIdentifier> = []
        private var repeating: Task<Void, Never>?

        override var canBecomeFirstResponder: Bool { isEnabled }

        override func didMoveToWindow() {
            super.didMoveToWindow()
            claimOrRelease()
        }

        private func claimOrRelease() {
            guard window != nil else { return }
            if isEnabled {
                // After the current update pass, so SwiftUI is not mid-layout.
                DispatchQueue.main.async { [weak self] in
                    guard let self, self.isEnabled, !self.isFirstResponder else { return }
                    self.becomeFirstResponder()
                }
            } else if isFirstResponder {
                stopRepeating()
                resignFirstResponder()
            }
        }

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
