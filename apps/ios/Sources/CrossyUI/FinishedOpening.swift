// A finished game opens finished. What its board waits for, and what a room nobody has spoken for shows.
//
// The answers come in any order: whether the game is over (the first answer), everyone's names and colours
// (the first answer too, or from an older server the welcome), who typed what (the play log) and who was right first (the analysis). The board stands from
// the first and holds its letters back until it can draw them in the colours of whoever placed them, so they
// are never seen in plain ink first and never change colour. A room this phone saw being solved holds nothing
// back: its letters are on the board already.

import CrossyProtocol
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
    /// Everybody's name and colour came before the welcome (`saysWho`).
    var firstAnswerSaidWho = false

    /// The welcome has come: who is who, who is here, the letters and the time.
    private var isWelcomed: Bool { sync != .connecting }

    /// Everyone in the room has a name and a colour, and this phone knows which of them is its own.
    static func saysWho(_ people: [Participant], me: String?) -> Bool {
        people.contains { $0.userId == me }
            && people.allSatisfy { !$0.displayName.isEmpty && !$0.color.isEmpty }
    }

    /// What the endgame may draw with. The play brings its own letters, so who is who is all it waits for.
    var drawn: EndgameData {
        if isWelcomed { return data }
        if firstAnswerSaidWho, case .play = data { return data }
        return .loading
    }

    /// The finished board is up and its letters are not.
    var boardWaits: Bool {
        guard status == .completed, !sawSolve else { return false }
        guard isWelcomed else { return !surface.showsEndgame || drawn == .loading }
        guard surface.showsEndgame else { return analysisIsComing }
        switch data {
        case .loading: return true
        case .play: return false
        // Without the keystrokes the colours are the analysis's.
        case .list, .rest: return analysisIsComing
        }
    }

    /// The board and nothing of a solve: no clue, no keys, no cursor.
    var isBare: Bool { !isWelcomed && endingUnsaid || boardWaits }
}
