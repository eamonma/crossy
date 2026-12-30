// Being done with a clue somebody asked about (design/solve/ASKING.md A26): what is held between the press and
// the moment the server hears.

import CrossyCopy
import CrossyProtocol

enum AskDismissal {
    /// How long Undo stands.
    static let undoSeconds: Double = 8

    /// The newest ask about each clue, which is what the server is told.
    static func latest(_ asks: [ClueAsk]) -> [ClueName: String] {
        asks.reduce(into: [:]) { all, ask in
            let had = all[ask.clue].flatMap(WireTime.milliseconds) ?? .min
            if (WireTime.milliseconds(ask.askedAt) ?? .min) >= had { all[ask.clue] = ask.askedAt }
        }
    }
}

extension AskWords {
    /// What is said of what was dismissed.
    static func dismissed(_ clues: [ClueName]) -> String {
        guard clues.count == 1 else { return Copy.asking.dismiss.doneMany(count: clues.count) }
        return Copy.asking.dismiss.done(label: label(clues[0]))
    }
}
