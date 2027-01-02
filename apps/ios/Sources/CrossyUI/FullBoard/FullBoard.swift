// When somebody solving is told that the board is full and wrong (PROTOCOL.md section 6), as
// vectors/full-board/says.json pins it. Pure: it is given the room as it reads now, each time something happens.

import CrossyProtocol
import CrossyStore

struct FullBoardReading: Equatable {
    var status = GameStatus.ongoing
    /// Every square has a letter, with what this person has typed on top.
    var isFull = false
    /// Whether the last letter left the board full and wrong. Nil: none has come since a snapshot.
    var lastLetter: Bool?
    /// Something this person typed has not been taken by the room yet.
    var isWaiting = false
    var hasVote = false
    /// Squares that a check found wrong are marked.
    var hasMarks = false
}

enum FullBoard {
    case quiet, says
    /// It has been said of this full board, or has no need to be.
    case over

    func reading(_ now: FullBoardReading) -> FullBoard {
        guard now.status == .ongoing, now.isFull else { return .quiet }
        if now.hasVote || now.hasMarks || self == .over { return .over }
        // A full board that the game goes on with is wrong, unless a letter since has not said so.
        if now.lastLetter == false { return self == .says ? .over : .quiet }
        return self == .quiet && now.isWaiting ? .quiet : .says
    }
}

extension FullBoardReading {
    @MainActor
    init(_ store: GameStore, squares: Int) {
        self.init(
            status: store.status,
            // A square this person has just cleared is empty before the room says so.
            isFull: store.filledCount == squares && store.overlay.allSatisfy { store.renderValue($0.cell) != nil },
            lastLetter: store.lastLetterFullButWrong, isWaiting: !store.overlay.isEmpty,
            hasVote: store.checkVote != nil, hasMarks: !store.checkedWrong.isEmpty)
    }
}
