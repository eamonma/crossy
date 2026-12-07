// The solver-titles display map (design/post-game/TITLES.md; PROTOCOL.md §12): the client
// half of the award ladder. Who won what is decided server-side by the engine's TITLE_LADDER
// (packages/engine/src/titles.ts), the one authority, so no reducer twin exists here; this map
// only picks each title's words from copy/titles.yaml (Copy.titles), the same catalog web and
// Android read, so the same room reads identically everywhere. The labels there are held to
// vectors/analysis/title-labels.json (TitleLabelsVectorTests). Each title's detail is one
// whole message fed by its rung's evidence: a count as the message's plural, the two
// whole-seconds rungs (the ice breaker's stall, the long hauler's span) as clock digits, and
// the two no-evidence rungs as a fixed line. The copy obeys the amended law: a title cites its
// own number and nothing else; no rate, no rank, no two people's numbers against each other.
//
// Forward compatibility is the whole shape: a client MUST ignore an unknown title key (§12, how
// the ladder grows without client lockstep), so `card(for:)` answers nil for a key it does not
// know and the section simply renders one fewer card. Evidence rides as a count or null (INV-6,
// never a letter); a rung whose expected number did not arrive degrades to the label alone
// rather than inventing copy.

import CrossyCopy

/// One render-ready title card: whose it is, what the title is called, and the claim
/// line that rides under the name.
public struct TitleCard: Equatable, Sendable {
    public let userId: String
    /// The title's display name (titles.<title>.label).
    public let label: String
    /// The evidence-woven claim (titles.<title>.detail), or nil when the rung cites a number
    /// the wire did not carry.
    public let detail: String?

    public init(userId: String, label: String, detail: String?) {
        self.userId = userId
        self.label = label
        self.detail = detail
    }
}

/// The pinned ladder's wire keys, in ladder rank order (the TITLES.md ladder table; exactly the
/// engine TITLE_LADDER's keys: v1's fifteen plus the D29 fast-follow's marathoner at rank 8).
/// An enum so `TitleLadder.card(for:)` switches over every title: a new rung is a compile error
/// there until it has its words.
public enum TitleKey: String, CaseIterable, Sendable {
    case saboteur
    case oneHitWonder = "one-hit-wonder"
    case iceBreaker = "ice-breaker"
    case bullseye
    case headliner
    case sprinter
    case meddler
    case marathoner
    case quickStarter = "quick-starter"
    case closer
    case specialist
    case longHauler = "long-hauler"
    case wanderer
    case scribbler
    case collector
    case workhorse
}

/// The display map, keyed by the wire's title keys.
public enum TitleLadder {
    /// The pinned keys in ladder rank order. The wire already orders titles by rank, so this
    /// list exists to pin the map's coverage, not to sort.
    public static let keys: [String] = TitleKey.allCases.map(\.rawValue)

    /// The sprinter's window in whole seconds: the engine's BURST_WINDOW_MS (30,000), the
    /// window its count was taken over. TitleLadderTests reads the engine's constant.
    static let sprinterWindowSeconds = 30

    /// The card for one wire title, or nil for an unknown key (skipped silently, PROTOCOL.md
    /// §12 forward compatibility). The one place a title and its evidence become words.
    public static func card(for title: RoomTitle) -> TitleCard? {
        guard let key = TitleKey(rawValue: title.key) else { return nil }
        let e = title.evidence
        let copy: (label: String, detail: String?)
        typealias T = Copy.titles
        switch key {
        case .saboteur:
            copy = (T.saboteur.label, e.map { T.saboteur.detail(count: $0) })
        case .oneHitWonder:
            // Evidence: none (the rung cites nothing); the line is the whole claim.
            copy = (T.oneHitWonder.label, T.oneHitWonder.detail)
        case .iceBreaker:
            // Evidence: the room's stall in whole seconds, read as clock digits. The D29
            // revisit re-based the stall onto within-sitting active time (TITLES.md), so the
            // silence is one the room actually sat through.
            copy = (T.iceBreaker.label, e.map { T.iceBreaker.detail(time: clock($0)) })
        case .bullseye:
            copy = (T.bullseye.label, e.map { T.bullseye.detail(count: $0) })
        case .headliner:
            // The marquee fallback never claims "theme", only the long answers (TITLES.md
            // marquee rule), so neither does the line.
            copy = (T.headliner.label, e.map { T.headliner.detail(count: $0) })
        case .sprinter:
            copy = (
                T.sprinter.label,
                e.map { T.sprinter.detail(count: $0, seconds: sprinterWindowSeconds) }
            )
        case .meddler:
            copy = (T.meddler.label, e.map { T.meddler.detail(count: $0) })
        case .marathoner:
            // Evidence: the room's sitting count, floored at 2 by the gate (the rung is silent
            // in a one-sitting room). Two reads "both", its own message (no exact-value
            // branches in the catalog).
            copy = (
                T.marathoner.label,
                e.map { $0 == 2 ? T.marathoner.detailBoth : T.marathoner.detail(count: $0) }
            )
        case .quickStarter:
            copy = (T.quickStarter.label, e.map { T.quickStarter.detail(count: $0) })
        case .closer:
            copy = (T.closer.label, e.map { T.closer.detail(count: $0) })
        case .specialist:
            copy = (T.specialist.label, e.map { T.specialist.detail(count: $0) })
        case .longHauler:
            // Evidence: the solver's span in whole seconds, read as clock digits.
            copy = (T.longHauler.label, e.map { T.longHauler.detail(time: clock($0)) })
        case .wanderer:
            // Evidence: none; the territory is the claim.
            copy = (T.wanderer.label, T.wanderer.detail)
        case .scribbler:
            // writes counts every event, clears included: letters put down, not kept.
            copy = (T.scribbler.label, e.map { T.scribbler.detail(count: $0) })
        case .collector:
            copy = (T.collector.label, e.map { T.collector.detail(count: $0) })
        case .workhorse:
            copy = (T.workhorse.label, e.map { T.workhorse.detail(count: $0) })
        }
        return TitleCard(userId: title.userId, label: copy.label, detail: copy.detail)
    }

    /// Whole seconds as the shared CrossyUI moment formatter (formatMSS in RoomAnalysis.swift):
    /// "M:SS", hours split out past sixty minutes ("1:01:40"), the same digits the Analysis
    /// header renders. Durations stay clock digits (copy-catalog.md §8, "Durations").
    private static func clock(_ totalSeconds: Int) -> String {
        CrossyUI.formatMSS(Double(totalSeconds))
    }
}
