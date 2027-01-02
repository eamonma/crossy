// What the system knows that the letter keys go by: whether a hardware keyboard is attached, and whether VoiceOver is
// on. It passes both on as they come and decides nothing (LetterKeys.swift).

import Combine
import GameController
import SwiftUI

/// The system looks for a keyboard only once it has been asked, and answers a moment later (about 0.16 s on a
/// simulator). Asked as the app starts, it has its answer before there is a room to open, so no room opens with keys
/// and drops them.
public enum HardwareKeyboards {
    @MainActor public static func startLooking() { _ = isAttached }
    /// Evidence only (-noKeyboardAttached): a simulator may have this Mac's keyboard, and a walk that is about the letter keys
    /// is to find them there. A letter that is typed still comes from a keyboard.
    @MainActor public static var areUnseen = false
    @MainActor static var isAttached: Bool { !areUnseen && GCKeyboard.coalesced != nil }
}

@available(iOS 17.0, macOS 14.0, *)
struct LetterKeysFeed: ViewModifier {
    /// Off in a room whose keys always stand, which then asks the system nothing.
    let isOn: Bool
    let tell: (LetterKeys.Event) -> Void
    @Environment(\.accessibilityVoiceOverEnabled) private var hasVoiceOver

    func body(content: Content) -> some View {
        content
            .onChange(of: isOn, initial: true) { report(HardwareKeyboards.isAttached) }
            .onChange(of: hasVoiceOver, initial: true) { _, isOn in tell(.voiceOver(isOn: isOn)) }
            // Every keyboard attached is one to the system: the first is reported as it comes, and the last as it goes.
            .onReceive(notices(.GCKeyboardDidConnect)) { _ in report(!HardwareKeyboards.areUnseen) }
            .onReceive(notices(.GCKeyboardDidDisconnect)) { _ in report(false) }
    }

    private func report(_ isAttached: @autoclosure () -> Bool) {
        if isOn { tell(.keyboard(isAttached: isAttached())) }
    }

    private func notices(_ name: Notification.Name) -> some Publisher<Notification, Never> {
        NotificationCenter.default.publisher(for: name).receive(on: DispatchQueue.main)
    }
}
