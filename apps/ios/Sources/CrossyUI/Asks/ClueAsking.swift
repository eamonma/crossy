// Opening a clue's menu by name (design/solve/ASKING.md A5), for VoiceOver, Switch Control and Voice Control: a
// custom action on the clue bar and on each row of the clue list. It opens the same choices, moves no cursor
// and sends nothing.

import CrossyCopy
import Foundation
import SwiftUI

@MainActor
struct ClueAsking {
    let isOffered: (ClueEntry) -> Bool
    let onAsk: (ClueEntry) -> Void
}

/// A clue's menu, asked for. The id tells one asking from the next.
struct AskMenuRequest: Equatable {
    let id = UUID()
    let menu: AskMenu
}

struct AsksByName: ViewModifier {
    let clue: ClueEntry?
    let asking: ClueAsking?

    func body(content: Content) -> some View {
        content.accessibilityActions {
            if let clue, let asking, asking.isOffered(clue) {
                Button(Copy.asking.menu.ask(label: clue.spokenName)) { asking.onAsk(clue) }
            }
        }
    }
}
