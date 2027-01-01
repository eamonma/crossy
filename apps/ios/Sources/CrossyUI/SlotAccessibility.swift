// The clue slot as VoiceOver's hub (design/solve/ACCESSIBILITY.md, "VoiceOver: a way to
// solve"). The slot is adjustable: swipe up for the next clue, down for the previous, the
// verb keys' own steps. Its name is "Clue"; its value is the word (ClueSpeech.slotValue),
// so an adjust speaks the new word. Double tap still opens the clue list, and three
// custom actions switch direction, start a rebus, or open the list. The room supplies the
// value and the acts; every string comes from ClueSpeech.

import SwiftUI

/// What the slot says and does for VoiceOver, supplied by the room.
public struct SlotAccessibility {
    /// The slot's value: the word, the rebus entry, or "No word here." (ClueSpeech).
    public var value: String
    public var isAcross: Bool
    public var onNext: () -> Void
    public var onPrevious: () -> Void
    public var onSwitchDirection: () -> Void
    public var onRebus: () -> Void

    public init(
        value: String, isAcross: Bool, onNext: @escaping () -> Void,
        onPrevious: @escaping () -> Void, onSwitchDirection: @escaping () -> Void,
        onRebus: @escaping () -> Void
    ) {
        self.value = value
        self.isAcross = isAcross
        self.onNext = onNext
        self.onPrevious = onPrevious
        self.onSwitchDirection = onSwitchDirection
        self.onRebus = onRebus
    }
}

/// The slot's accessibility, applied to the slot's own button in ClueChrome.
struct SlotAccessibilityModifier: ViewModifier {
    let slot: SlotAccessibility?
    let listOpen: Bool
    /// Nil where the lists are in sight already, and the clue opens nothing.
    let toggleList: (() -> Void)?

    func body(content: Content) -> some View {
        content
            .accessibilityLabel(Text(verbatim: ClueSpeech.slotLabel))
            .accessibilityValue(Text(verbatim: slot?.value ?? ClueSpeech.noWord))
            .accessibilityHint(Text(verbatim: toggleList == nil ? "" : ClueSpeech.slotHint(listOpen: listOpen)))
            .accessibilityInputLabels(ClueSpeech.slotInputLabels.map { Text(verbatim: $0) })
            .accessibilityAdjustableAction { direction in
                switch direction {
                case .increment: slot?.onNext()
                case .decrement: slot?.onPrevious()
                @unknown default: break
                }
            }
            .accessibilityAction(
                named: Text(
                    verbatim: ClueSpeech.switchDirectionAction(isAcross: slot?.isAcross ?? true))
            ) { slot?.onSwitchDirection() }
            .accessibilityAction(named: Text(verbatim: ClueSpeech.rebusAction)) {
                slot?.onRebus()
            }
            .accessibilityActions {
                if let toggleList {
                    Button(action: toggleList) { Text(verbatim: ClueSpeech.clueListAction) }
                }
            }
    }
}

/// VoiceOver's magic tap (a two-finger double tap) speaks a line, the current word, from
/// anywhere in the room. iOS only; the macOS test host compiles it away.
struct MagicTapReads: ViewModifier {
    let line: () -> String

    func body(content: Content) -> some View {
        #if os(iOS)
            content.accessibilityAction(.magicTap) {
                AccessibilityNotification.Announcement(line()).post()
            }
        #else
            content
        #endif
    }
}
