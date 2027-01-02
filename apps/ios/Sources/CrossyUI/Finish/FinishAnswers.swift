// What a finished room is drawn with: the log of it and what was said of it (EndgameRoutes.swift), and who was right
// first (RoomAnalysis.swift). Each is asked for once the room is completed, and never before (INV-6).

import CrossyProtocol
import CrossyStore
import Foundation
import Observation

@MainActor
@Observable
final class FinishAnswers {
    /// One attempt at who was right first, where there is a way to ask.
    typealias Analysis = () async -> RoomAnalysis?

    /// What the two reads added up to; loading until both answer.
    private(set) var data: EndgameData = .loading
    /// The titles the picks route carried (ENDGAME.md section 5.9); none before titles.
    private(set) var titles: [EndgameTitle] = []
    /// What everyone was like, beside the picks (PERSONALITIES.md); none from an older server.
    private(set) var personalities: [EndgamePersonality] = []
    /// Who was right first in each square.
    let analysis = AnalysisModel()
    @ObservationIgnored private var reads: Task<Void, Never>?
    @ObservationIgnored private let store: GameStore

    init(store: GameStore) { self.store = store }

    /// Ask for whatever a completed room has not asked for yet. They go out with the first word that the room is over,
    /// which may be before its socket's; a welcome that says otherwise puts the two reads back.
    func ask(_ endgame: EndgameSource?, analysis fetch: Analysis?) {
        let isCompleted = store.status == .completed
        if isCompleted, let fetch { analysis.load(fetch) }
        guard isCompleted, let endgame else {
            guard let reads else { return }
            reads.cancel()
            self.reads = nil
            data = .loading
            return
        }
        guard reads == nil else { return }
        reads = Task { @MainActor in
            let load = await endgame.loadTitled()
            guard !Task.isCancelled else { return }
            titles = load.titles
            personalities = load.personalities
            data = load.data
        }
    }

    // MARK: What the room reads

    /// The finished board as the room holds it, and before the welcome as the play log leaves it: the same.
    func letters(on puzzle: GridPuzzle) -> [Int: String] {
        if store.sync == .connecting, case .play(let keystrokes, _) = data {
            return keystrokes.events.reduce(into: [:]) { $0[$1.cell] = $1.value }
        }
        var letters: [Int: String] = [:]
        for cell in 0..<puzzle.cellCount {
            if let value = store.renderValue(cell) { letters[cell] = value }
        }
        return letters
    }

    /// Whose each square is, as the analysis says it. Nil until it lands.
    var owners: [Int: String]? { analysis.bundle?.owners }

    /// Whose each square is can still be said: there is a way to ask, and it has not answered or given up.
    func areOwnersToCome(by fetch: Analysis?) -> Bool {
        fetch != nil && (analysis.phase == .idle || analysis.phase == .loading)
    }

    /// The squares somebody was first right in, as the board is painted.
    func squares(of userId: String) -> Set<Int> {
        Set((EndgameModel.firstRight(data) ?? owners ?? [:]).filter { $0.value == userId }.keys)
    }

    /// Who solved the room, for the solved words (completion.solved over the analysis,
    /// room.clock.solved on the sealed pill): the analysis's first-correct owners once the
    /// bundle lands, the frozen stats' writers before it (CopyCompany pins the rule).
    var company: CopyCompany {
        CopyCompany(solverCount: analysis.bundle?.solverCount, participantCount: store.stats?.participantCount)
    }
}
