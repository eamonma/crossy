// The room's side of a rebus entry (design/solve/REBUS.md R17, R25 to R27), kept in one
// modifier so the solve screen's own body stays small. It speaks the entry as it changes, retires
// the first-time line on the first write, closes an open entry the moment the seat can no longer
// compose (the room completing or ending, a seat becoming a spectator), and offers Rebus as an
// action on the board for VoiceOver.

import SwiftUI

@available(iOS 17.0, macOS 14.0, *)
struct RebusRoomEffects: ViewModifier {
    let model: SelectionModel
    /// A host or solver in an ongoing room (R4).
    let canCompose: Bool

    func body(content: Content) -> some View {
        content
            .onChange(of: model.rebus) { old, new in speak(from: old, to: new) }
            // R9: the cap is shown and spoken; the lens plays the haptic and the shake.
            .onChange(of: model.rebusRefusals) { _, _ in
                Self.say(ClueSpeech.rebusFull, polite: false)
            }
            // R25: the first write on this device retires the first-time line for good.
            .onChange(of: model.rebusWrites) { _, _ in RebusHint.retire() }
            // R17: the room leaving the seat closes an open entry without writing.
            .onChange(of: canCompose) { _, composes in
                if !composes { model.closeRebus() }
            }
            // R27: Rebus is an action on the board, as it is on the clue slot.
            .accessibilityActions {
                if canCompose && !model.isRebusActive {
                    Button {
                        model.openRebus()
                    } label: {
                        Text(verbatim: ClueSpeech.rebusAction)
                    }
                }
            }
    }

    /// R26: opening speaks the entry, then the first-time line when it shows; each letter and
    /// each Backspace speaks the entry again, politely, never over the person's own key echo.
    private func speak(from old: RebusEntry?, to new: RebusEntry?) {
        guard let new else { return }
        if old?.cell != new.cell {
            for (index, line) in ClueSpeech.rebusOpening(
                letters: new.letters, hint: RebusHint.shows()
            ).enumerated() {
                Self.say(line, polite: index > 0)
            }
        } else if old?.letters != new.letters {
            Self.say(ClueSpeech.rebusValue(buffer: new.letters), polite: true)
        }
    }

    /// Posts a line for VoiceOver. A polite line queues behind whatever is speaking.
    private static func say(_ line: String, polite: Bool) {
        #if canImport(UIKit)
            var attributed = AttributedString(line)
            if polite { attributed.accessibilitySpeechAnnouncementPriority = .low }
            AccessibilityNotification.Announcement(attributed).post()
        #endif
    }
}
