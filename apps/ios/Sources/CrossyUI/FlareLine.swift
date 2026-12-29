// The line's words (design/solve/FLARE.md F11, F12, F18): who is here, the clue's short
// label and its text, what a tap does, and the one sentence VoiceOver says. Whole catalog
// messages with args, never joined fragments (docs/design/copy-catalog.md §8); the names
// join by common.list.

import CrossyCopy
import CrossyDesign

public struct FlareLine: Equatable, Sendable {
    /// "Mara is here", "Mara and Jun are here" (room.flare.here).
    public let here: String
    /// The clue's short label, "12A" (solve.clueTag).
    public let tag: String
    /// The clue's text, which the line cuts to fit one line.
    public let clue: String
    /// The line's action, as VoiceOver names it: room.flare.goTo or room.flare.back; nil when
    /// the called word is already the viewer's.
    public let actionLabel: String?
    public let action: FlareLineAction
    /// room.flare.announce: spoken once when the flare arrives, and again when it gains a name.
    public let announcement: String
    /// The callers' pucks, oldest first.
    public let callers: [Puck]

    public struct Puck: Equatable, Sendable {
        public let userId: String
        public let initial: String
        public let identity: IdentityColor
        public let avatarUrl: String?
    }

    /// `clues` names the way back ("Back to 3 Down"), the word the viewer left.
    public static func make(
        _ showing: FlareShowing, action: FlareLineAction, clues: ClueBook = .empty
    ) -> FlareLine {
        let names = showing.callers.map(\.name)
        let joined = CopyList.names(names)
        let word = showing.word
        let text = word.clue?.text ?? ""
        let label: String?
        switch action {
        case .go:
            label = Copy.room.flare.goTo(label: word.spokenName)
        case .back(let from):
            let left = clues.clue(at: from.cell, isAcross: from.isAcross)
            let name = left.map {
                Copy.solve.clueName(
                    number: $0.number, direction: CopyDirection(isAcross: $0.isAcross).rawValue)
            }
            label = Copy.room.flare.back(label: name ?? word.spokenName)
        case .none:
            label = nil
        }
        return FlareLine(
            here: Copy.room.flare.here(names: joined, count: names.count),
            tag: word.tag,
            clue: text,
            actionLabel: label,
            action: action,
            announcement: Copy.room.flare.announce(
                names: joined, count: names.count, label: word.spokenName, clue: text),
            callers: showing.callers.map {
                Puck(
                    userId: $0.userId, initial: $0.initial, identity: $0.identity,
                    avatarUrl: $0.avatarUrl)
            })
    }
}
