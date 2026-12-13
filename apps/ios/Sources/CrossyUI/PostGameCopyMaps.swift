// The completed room's copy maps: which catalog message each post-game state reads. The words
// live in copy/completion.yaml, copy/share.yaml and room.clock.solved in copy/room.yaml, and
// arrive through the generated `Copy` accessors (docs/design/copy-catalog.md); only the choosing
// lives here, tested in PostGameCopyMapsTests.

import CrossyCopy

/// The `company` select of completion.solved and room.clock.solved: solo when exactly one
/// person solved squares, together otherwise and while that is not known (the lexicon's word).
public enum CopyCompany: String, CaseIterable, Sendable {
    case solo
    case together

    /// Who solved squares, from the best fact in hand. Once the analysis lands, its
    /// first-correct owners (`RoomAnalysis.solverCount`): the people whose squares color the
    /// board. Before that, the frozen stats' `participantCount`, the distinct users with an
    /// accepted mutation (PROTOCOL.md §4: writers, never mere members or spectators); owners
    /// are a subset of writers, so one writer means one solver. Neither known reads together.
    public init(solverCount: Int?, participantCount: Int?) {
        if let solverCount {
            self = solverCount == 1 ? .solo : .together
        } else {
            self = participantCount == 1 ? .solo : .together
        }
    }
}

/// The share card's choosing: the share menu row's spoken words in each phase.
public enum PostGameCopy {
    /// The Share card row's spoken label in each phase: the failure says what failed.
    @available(iOS 17.0, macOS 14.0, *)
    static func shareCardSpokenLabel(_ phase: ShareCardModel.Phase) -> String {
        switch phase {
        case .idle: return Copy.share.card.action
        case .busy: return Copy.share.card.preparing
        case .failed: return Copy.share.card.failed
        }
    }
}
