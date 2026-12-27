// A finished game opens finished. What its board waits for, and what a room nobody has spoken for shows.
//
// The answers come in any order: whether the game is over (the first answer), everyone's names and colours
// (the welcome), who typed what (the play log) and who was right first (the analysis). The board stands from
// the first and holds its letters back until it can draw them in the colours of whoever placed them, so they
// are never seen in plain ink first and never change colour. A room this phone saw being solved holds nothing
// back: its letters are on the board already.

import CrossyStore

struct FinishedOpening: Equatable {
    let status: RoomStatus
    let sync: SyncState
    /// This phone has seen the room being solved (CompletionModel.sawSolve).
    let sawSolve: Bool
    /// The first answer did not say whether the game is over.
    var endingUnsaid = false
    let surface: PostGameSurface
    let data: EndgameData
    /// The analysis can still answer: it is wired, and has not come or given up.
    let analysisIsComing: Bool

    /// Everyone's names and colours come with the welcome.
    private var isKnown: Bool { sync != .connecting }

    /// What the endgame may draw with.
    var drawn: EndgameData { isKnown ? data : .loading }

    /// The finished board is up and its letters are not.
    var boardWaits: Bool {
        guard status == .completed, !sawSolve else { return false }
        guard isKnown else { return true }
        guard surface.showsEndgame else { return analysisIsComing }
        switch data {
        case .loading: return true
        case .play: return false
        // Without the keystrokes the colours are the analysis's.
        case .list, .rest: return analysisIsComing
        }
    }

    /// The board and nothing of a solve: no clue, no keys, no cursor.
    var isBare: Bool { !isKnown && endingUnsaid || boardWaits }
}
