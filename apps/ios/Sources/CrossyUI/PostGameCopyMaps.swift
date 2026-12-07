// The completed room's copy maps: which catalog message each post-game state reads. The words
// live in copy/completion.yaml, copy/analysis.yaml, copy/titles.yaml, copy/share.yaml and
// room.clock.solved in copy/room.yaml, and arrive through the generated `Copy` accessors
// (docs/design/copy-catalog.md); only the choosing lives here, tested in
// PostGameCopyMapsTests. The titles' map is TitleLadder.card(for:).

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

/// What the momentum ribbon draws, and so what its caption and spoken label say: a shape with
/// the room's longest pause marked, a shape alone, or the flat line of a short solve.
public enum RibbonReading: CaseIterable, Sendable {
    case pause
    case plain
    case flat

    /// The ribbon marks the pause only over a shape (MomentumRibbon's `marked`).
    public init(momentum: RoomMomentum, turningPoint: RoomTurningPoint?) {
        if !momentum.hasSignal {
            self = .flat
        } else {
            self = turningPoint == nil ? .plain : .pause
        }
    }

    /// The line under the ribbon: it names the shaded pause only when one is drawn.
    public var caption: String {
        switch self {
        case .pause: return Copy.analysis.momentum.captionPause
        case .plain, .flat: return Copy.analysis.momentum.caption
        }
    }

    /// The ribbon's spoken label, describing the picture it draws.
    public var speech: String {
        switch self {
        case .pause: return Copy.analysis.momentum.speech.pause
        case .plain: return Copy.analysis.momentum.speech.plain
        case .flat: return Copy.analysis.momentum.speech.flat
        }
    }
}

/// The analysis panel's choosing: the legend's caption and hints, a titled solver's name, and
/// the Share card button's words.
public enum PostGameCopy {
    /// Who the board is narrowed to: nobody, the person themself, or another solver by name.
    public enum LegendIsolation: Equatable, Sendable {
        case none
        case own
        case other(name: String)

        init(isolated: (isSelf: Bool, name: String)?) {
            guard let isolated else {
                self = .none
                return
            }
            self = isolated.isSelf ? .own : .other(name: isolated.name)
        }
    }

    /// The legend's one caption: what the squares mean; once the chips can isolate, what a tap
    /// does; then who is isolated. Isolation exists only on tappable chips.
    public static func legendCaption(tappable: Bool, isolation: LegendIsolation) -> String {
        guard tappable else { return Copy.analysis.legend.caption }
        switch isolation {
        case .none: return Copy.analysis.legend.captionTappable
        case .own: return Copy.analysis.legend.isolatedSelf
        case let .other(name): return Copy.analysis.legend.isolated(name: name)
        }
    }

    /// A legend chip's spoken hint: what activating it does.
    public static func legendHint(isIsolated: Bool, isSelf: Bool) -> String {
        if isIsolated { return Copy.analysis.legend.hint.everyone }
        return isSelf ? Copy.analysis.legend.hint.own : Copy.analysis.legend.hint.other
    }

    /// A titled solver's name: You, their roster name, or the stand-in for someone who has
    /// left (a titled solver can outlive their roster row).
    public static func solverName(
        userId: String, selfUserId: String?, names: [String: String]
    ) -> String {
        if userId == selfUserId { return Copy.room.you }
        return names[userId] ?? Copy.analysis.unknownSolver
    }

    /// The Share card button's visible word in each phase.
    @available(iOS 17.0, macOS 14.0, *)
    static func shareCardLabel(_ phase: ShareCardModel.Phase) -> String {
        switch phase {
        case .idle: return Copy.share.card.action
        case .busy: return Copy.share.card.preparing
        case .failed: return Copy.share.card.retry
        }
    }

    /// The Share card button's spoken label in each phase: the failure says what failed.
    @available(iOS 17.0, macOS 14.0, *)
    static func shareCardSpokenLabel(_ phase: ShareCardModel.Phase) -> String {
        switch phase {
        case .idle: return Copy.share.card.action
        case .busy: return Copy.share.card.preparing
        case .failed: return Copy.share.card.failed
        }
    }
}
