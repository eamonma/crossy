#if DEBUG
// PROTOTYPE, debug builds only. The titles reveal's Anvil (the web prototype's node 1b.1,
// apps/web/src/demo/reveal) on a phone: what the reveal stages and when, how the title lands and
// settles, and what light each square and face takes at a moment. Pure: a clock in, values out.
// TitlesAnvilStage.swift draws it.
//
// One title is a delayed reveal: the title, as the award's name; the deed, its squares replaying
// in neutral ink; a held beat; then the name in the person's colour. Nothing before the name says
// who. Every title gets the same steps (ENDGAME-SURFACE.md rule 19). Solo flips it: the name is
// never in doubt, so the title is the reveal, and it stays big.
//
// The anvil: the title falls big from above, overshoots a little and stops dead, and the board
// flinches once. It holds still at least a second, then settles into the caption band as the
// deed's squares light. Under Reduce Motion it is simply there, big, and crossfades into the band.

import CrossyCopy
import CrossyProtocol
import Foundation

enum TitlesAnvil {
    enum Timing {
        /// The last square lands this long into the scene's clock.
        static let land = 0.8
        /// The finish's bloom (0.35 s up, 2.4 s held, as the party TV's), then a dimmed hold.
        static let bloomUp = 0.35
        static let bloomHold = 2.4
        static let first = 0.8 + 2.75 + 1.5
        static let beat = 1.0
        static let laterBeat = 0.4
        static let name = 1.5
        static let gap = 0.4
        /// The finish's lines lift as the board steps back.
        static var finale: Double { land + bloomUp + bloomHold }
    }

    /// A line's reading time: 0.5 s plus its words at 2.8 a second, 1.6 to 4.5 s.
    static func readFor(_ text: String?) -> Double {
        EndgameClock.readTime(words: text.map(EndgameClock.words) ?? 0)
    }

    // MARK: - The sequence

    enum Step: Equatable, Sendable { case title, deed, beat, name }

    struct StepSpan: Equatable, Sendable {
        let step: Step
        let start: Double
        let end: Double
    }

    enum CardKind: Equatable, Sendable { case reveal, room, bows, closing }

    struct Card: Equatable, Sendable {
        let kind: CardKind
        /// Whom it names: one person, a shared credit's people, the bows, everyone.
        let userIds: [String]
        /// The squares it is about, in the order the title lists them.
        let cells: [Int]
        /// The award's name, the room title or the closing line; nil for the bows.
        let title: String?
        /// The evidence; the room title's detail.
        let deed: String?
        let atSeconds: Double?
        let shared: Bool
        let start: Double
        let end: Double
        let steps: [StepSpan]

        func step(_ s: Step) -> StepSpan? { steps.first { $0.step == s } }
    }

    struct Sequence: Equatable, Sendable {
        let cards: [Card]
        let restAt: Double
        let solo: Bool
        let beat: Double
    }

    /// A credit or a shared credit, as the reveal orders them.
    struct Titled: Equatable, Sendable {
        let userIds: [String]
        let cells: [Int]
        let atSeconds: Double
        let shared: Bool
        let name: EndgameSentence
        let detail: EndgameSentence
    }

    /// The credits and shared credits in replay order: by their moment; at one moment the shared
    /// credit first, then the room's member order (ENDGAME.md 5.9). Never by a count.
    static func replayOrder(_ titles: TitlesProto.Titles, members: [String]) -> [Titled] {
        func seat(_ id: String?) -> Int { id.flatMap { members.firstIndex(of: $0) } ?? members.count }
        let all =
            titles.credits.map {
                Titled(
                    userIds: [$0.userId], cells: $0.cells, atSeconds: $0.atSeconds, shared: false,
                    name: $0.name, detail: $0.detail)
            }
            + titles.shared.map {
                Titled(
                    userIds: $0.userIds, cells: $0.cells, atSeconds: $0.atSeconds, shared: true,
                    name: $0.name, detail: $0.detail)
            }
        return all.enumerated().sorted { a, b in
            if a.element.atSeconds != b.element.atSeconds { return a.element.atSeconds < b.element.atSeconds }
            if a.element.shared != b.element.shared { return a.element.shared }
            let sa = seat(a.element.userIds.first)
            let sb = seat(b.element.userIds.first)
            if sa != sb { return sa < sb }
            return a.offset < b.offset
        }.map(\.element)
    }

    /// The reveal's closing line from the catalog: the room's, or the solver's alone.
    static func closingLine(solo: Bool) -> String {
        solo ? Copy.endgame.reveal.closing.solo : Copy.endgame.reveal.closing.room
    }

    static func sequence(room: TitlesProto.Room, beat: Double) -> Sequence {
        sequence(
            room.titles, members: room.people.map(\.userId),
            nameOf: { id in room.person(id)?.name ?? id }, say: TitlesProtoWords.say, beat: beat)
    }

    static func sequence(
        _ titles: TitlesProto.Titles, members: [String], nameOf: (String) -> String,
        say: (EndgameSentence) -> String?, beat: Double,
        closing: (Bool) -> String = closingLine(solo:)
    ) -> Sequence {
        let solo = members.count == 1
        var cards: [Card] = []
        var t = Timing.first

        func push(
            _ kind: CardKind, _ userIds: [String], _ cells: [Int], _ title: String?,
            _ deed: String?, _ at: Double?, _ shared: Bool, steps lengths: [(Step, Double)]?,
            length: Double = 0
        ) {
            let start = t
            var steps: [StepSpan] = []
            if let lengths {
                for (step, len) in lengths {
                    steps.append(StepSpan(step: step, start: round(t), end: round(t + len)))
                    t += len
                }
            } else {
                t += length
            }
            cards.append(
                Card(
                    kind: kind, userIds: userIds, cells: cells, title: title, deed: deed,
                    atSeconds: at, shared: shared, start: round(start), end: round(t), steps: steps))
            t += Timing.gap
        }

        for title in replayOrder(titles, members: members) {
            let name = say(title.name)
            let deed = say(title.detail)
            let lengths: [(Step, Double)] =
                solo
                ? [(.deed, readFor(deed)), (.beat, beat), (.title, max(Timing.name, readFor(name)))]
                : [(.title, readFor(name)), (.deed, readFor(deed)), (.beat, beat), (.name, Timing.name)]
            push(
                .reveal, title.userIds, title.cells, name, deed, title.atSeconds, title.shared,
                steps: lengths)
        }
        if let room = titles.room {
            let name = say(room.name)
            let deed = say(room.detail)
            push(
                .room, [], room.cells, name, deed, room.atSeconds, false, steps: nil,
                length: readFor("\(name ?? "") \(deed ?? "")"))
        }
        if !titles.bows.isEmpty {
            let bows = titles.bows.sorted {
                (members.firstIndex(of: $0) ?? 0) < (members.firstIndex(of: $1) ?? 0)
            }
            push(
                .bows, bows, [], nil, nil, nil, false, steps: nil,
                length: readFor(([TitlesAnvilText.bows] + bows.map(nameOf)).joined(separator: " ")))
        }
        let last = closing(solo)
        push(
            .closing, members, [], last, nil, nil, false, steps: nil,
            length: readFor(solo ? last : ([last] + members.map(nameOf)).joined(separator: " ")) + 0.6)
        return Sequence(cards: cards, restAt: round(t), solo: solo, beat: beat)
    }

    // MARK: - Where the reveal is

    enum Phase: Equatable, Sendable { case lead, card, gap, rest }

    struct Position: Equatable, Sendable {
        let phase: Phase
        /// The card on screen, or fading in its gap; -1 before the first and at rest.
        let index: Int
        let card: Card?
        let step: Step?
        /// Seconds since the step began (the card, for an end card; the gap, in a gap).
        let since: Double
        /// How far through the step, 0 to 1.
        let progress: Double
    }

    static func position(_ seq: Sequence, at t: Double) -> Position {
        guard let first = seq.cards.first, t >= first.start else {
            return Position(
                phase: .lead, index: -1, card: nil, step: nil, since: t,
                progress: seq.cards.isEmpty ? 1 : clamp01(t / seq.cards[0].start))
        }
        if t >= seq.restAt {
            return Position(
                phase: .rest, index: -1, card: nil, step: nil, since: t - seq.restAt, progress: 1)
        }
        for i in seq.cards.indices.reversed() {
            let card = seq.cards[i]
            if t < card.start { continue }
            if t >= card.end {
                let to = i + 1 < seq.cards.count ? seq.cards[i + 1].start : seq.restAt
                return Position(
                    phase: .gap, index: i, card: card, step: card.steps.last?.step,
                    since: t - card.end, progress: clamp01((t - card.end) / max(to - card.end, 1e-6)))
            }
            guard let span = card.steps.first(where: { t >= $0.start && t < $0.end }) else {
                return Position(
                    phase: .card, index: i, card: card, step: nil, since: t - card.start,
                    progress: clamp01((t - card.start) / (card.end - card.start)))
            }
            return Position(
                phase: .card, index: i, card: card, step: span.step, since: t - span.start,
                progress: clamp01((t - span.start) / (span.end - span.start)))
        }
        return Position(phase: .lead, index: -1, card: nil, step: nil, since: t, progress: 0)
    }

    /// Where Next takes the clock from `t`: the next step, the next card, or the rest.
    static func next(_ seq: Sequence, after t: Double) -> Double {
        if t >= seq.restAt { return t }
        var marks: [Double] = []
        for card in seq.cards {
            marks.append(card.start)
            marks.append(contentsOf: card.steps.map(\.start))
        }
        marks.append(seq.restAt)
        return marks.first { $0 > t + 1e-6 } ?? seq.restAt
    }

    // MARK: - Scenes, for one phone

    /// The settings the web prototype stages that a phone is part of. The phone in a room with
    /// a TV is quiet while the TV stages (ENDGAME-SURFACE.md rule 17); remotely the phone is its
    /// own stage; later alone, the same with a shorter beat and no buzz; solo, the title is the
    /// reveal.
    enum Scene: String, CaseIterable, Identifiable, Sendable {
        case tv, remote, later, solo
        var id: String { rawValue }
        var label: String {
            switch self {
            case .tv: return "Room with a TV"
            case .remote: return "Together remotely"
            case .later: return "Later, alone"
            case .solo: return "Solo"
            }
        }
        var beat: Double { self == .later ? Timing.laterBeat : Timing.beat }
        /// Later there is nobody to keep it from; alone there never was.
        var buzz: Bool { self == .tv || self == .remote }
        /// The TV stages; the phone glances.
        var quiet: Bool { self == .tv }
    }

    struct ScreenView: Equatable, Sendable {
        let pos: Position
        /// The private buzz on this person's phone, in the beat before their name.
        let buzz: Bool
        /// This phone's owner is the one named: the screen takes their colour.
        let mine: Bool
    }

    static func view(_ scene: Scene, seq: Sequence, t: Double, owner: String) -> ScreenView {
        let pos = position(seq, at: t)
        let named = pos.card.map { $0.kind == .reveal && $0.userIds.contains(owner) } ?? false
        let landing: Step = seq.solo ? .title : .name
        return ScreenView(
            pos: pos,
            buzz: scene.buzz && pos.phase == .card && pos.step == .beat && named,
            mine: !seq.solo && named
                && ((pos.phase == .card && pos.step == landing) || pos.phase == .gap))
    }

    // MARK: - The anvil's pose

    /// The settle, big into the band, may take this long at most; the anvil's takes 0.55 s.
    static let settleBudget = 0.6
    static let settleFor = 0.55
    static let crossfade = 0.45
    /// When the title hits, seconds into its title step, and when it is still after.
    static let impact = 0.34
    static let stop = 0.16
    static var stillAt: Double { impact + stop }
    /// Where it falls from, in screen heights above, and how far it overshoots the floor.
    static let from = -0.9
    static let overshoot = 0.014
    /// The board's one flinch, in screen heights down.
    static let flinch = 0.011

    struct Pose: Equatable, Sendable {
        /// How big: 1 the big pose, 0 the band's own. Eased.
        var big: Double
        /// The title's own opacity, before the card's lines fade it.
        var opacity: Double
        /// The fall: an offset in screen heights, negative above.
        var drop: Double
        /// The squash at the hit.
        var sx: Double
        var sy: Double
        /// The board's flinch, in screen heights, down positive.
        var flinch: Double
        /// Reduce Motion's crossfade, 0 all big, 1 all band.
        var cross: Double

        static let band = Pose(big: 0, opacity: 1, drop: 0, sx: 1, sy: 1, flinch: 0, cross: 1)
    }

    /// When the settle starts, seconds after the card does: with the deed. Solo has no deed after
    /// its title (the title is the reveal), so it stays big.
    static func settleAt(_ card: Card, solo: Bool) -> Double? {
        guard !solo, let deed = card.step(.deed) else { return nil }
        return deed.start - card.start
    }

    /// A title's pose `since` seconds after its card began; its title step starts at `titleAt`
    /// and its settle at `settle` (nil: it stays big).
    static func pose(since: Double, titleAt: Double, settle: Double?, reduced: Bool) -> Pose {
        let s = since - titleAt
        let q = settle.map { since - $0 } ?? -1
        if reduced {
            let cross = q < 0 ? 0 : clamp01(q / crossfade)
            var p = Pose.band
            p.big = cross >= 1 ? 0 : 1
            p.opacity = s >= 0 ? 1 : 0
            p.cross = cross
            return p
        }
        if q >= settleFor { return .band }
        let settling = q >= 0
        let p = settling ? q / settleFor : 0
        let after = s - impact
        var drop = 0.0
        if s < 0 {
            drop = from
        } else if s < impact {
            drop = from * (1 - pow(s / impact, 2))
        } else {
            drop = overshoot * bump(after, over: stop, up: 0.05)
        }
        let squash = after > 0 ? bump(after, over: 0.12, up: 0.03) : 0
        return Pose(
            big: 1 - (settling ? easeInOut(p) : 0),
            opacity: s < 0 ? 0 : easeOut(s / 0.08),
            drop: drop,
            sx: 1 + 0.03 * squash,
            sy: 1 - 0.06 * squash,
            flinch: after > 0 ? flinch * bump(after, over: 0.26, up: 0.05) : 0,
            cross: 0)
    }

    // MARK: - The lines and the light

    struct Lines: Equatable, Sendable {
        /// How far each line has come in, 0 to 1, already faded in a gap.
        let title: Double
        let deed: Double
        let name: Double
        /// Through the beat, 0 to 1; 1 after it.
        let beat: Double
        /// The finish's own lines: up through the bloom, gone by the first title.
        let finish: Double
    }

    static func lines(seq: Sequence, pos: Position, t: Double, reduced: Bool) -> Lines {
        let finish: Double =
            t < Timing.land
            ? 0
            : reduced
                ? (t < Timing.finale + 0.6 ? 1 : 0)
                : min(easeOut((t - Timing.land) / 0.6), 1 - easeOut((t - Timing.finale) / 0.6))
        guard let card = pos.card else {
            return Lines(title: 0, deed: 0, name: 0, beat: 0, finish: finish)
        }
        let out = pos.phase == .gap ? (reduced ? 0 : 1 - easeOut(pos.progress * 1.4)) : 1
        let since = t - card.start
        if card.steps.isEmpty {
            let up = fade(since, 0, 0.5, reduced) * out
            return Lines(
                title: up, deed: fade(since, 0.15, 0.5, reduced) * out, name: up, beat: 1,
                finish: finish)
        }
        func at(_ s: Step) -> Double { (card.step(s)?.start ?? card.start) - card.start }
        let beatSpan = card.step(.beat)!
        let beat = clamp01((t - beatSpan.start) / (beatSpan.end - beatSpan.start))
        // The held beat: the words step back while the evidence stays lit, and come up with the name.
        let held = pos.step == .beat ? 1 - 0.45 * (reduced ? 1 : easeOut(beat * 2.5)) : 1
        return Lines(
            title: fade(since, at(.title), 0.55, reduced) * out * held,
            deed: fade(since, at(.deed), 0.45, reduced) * out * held,
            name: seq.solo ? out : fade(since, at(.name), 0.32, reduced) * out,
            beat: beat, finish: finish)
    }

    /// How far each face is lit in its person's colour, 0 to 1: dark and equal through every
    /// title until the name lights one; the end cards light whom they name; the rest lets go.
    static func faceLight(seq: Sequence, pos: Position, t: Double, reduced: Bool) -> (String) -> Double {
        let l = lines(seq: seq, pos: pos, t: t, reduced: reduced)
        return { id in
            guard pos.phase == .card || pos.phase == .gap, let card = pos.card else { return 0 }
            if card.kind == .reveal {
                return card.userIds.contains(id) ? (seq.solo ? l.title : l.name) : 0
            }
            return card.userIds.contains(id) ? l.name : card.kind == .room ? 0.35 * l.title : 0
        }
    }

    /// One square's light: a veil that steps it back, the deed's neutral light, a person's
    /// colour (by whose it is), and the finish's gold.
    struct Light: Equatable, Sendable {
        var veil: Double = 0
        var lit: Double = 0
        var who: String? = nil
        var tint: Double = 0
        var gold: Double = 0
        /// The last square, before it lands, shows no letter.
        var letter = true
    }

    /// The deed's replay: the squares light in the title's order, about a second for the run;
    /// the name's flood takes a third of a second. Reduce Motion lights them all at once.
    static func sweep(
        _ cells: [Int], _ since: Double, _ reduced: Bool, step: Double, most: Double, rise: Double
    ) -> [Int: Double] {
        let gap = cells.count <= 1 ? 0 : min(step, most / Double(cells.count - 1))
        var out: [Int: Double] = [:]
        for (i, cell) in cells.enumerated() {
            out[cell] = reduced ? (since >= 0 ? 1 : 0) : easeOut((since - Double(i) * gap) / rise)
        }
        return out
    }

    /// The board's light on every square, for a stage whose stepped-back squares sit at `dim`.
    static func light(
        seq: Sequence, room: TitlesProto.Room, pos: Position, t: Double, reduced: Bool, dim: Double,
        tiles: Tiles = .flat
    ) -> (Int) -> Light {
        let writer: (Int) -> String? = { cell in
            let i = room.owners.indices.contains(cell) ? room.owners[cell] : -1
            return room.people.indices.contains(i) ? room.people[i].userId : nil
        }
        let lastCell = room.filled.indices.max { room.filled[$0] < room.filled[$1] } ?? -1
        func base(_ cell: Int) -> Light { Light(letter: cell != lastCell || t >= Timing.land) }

        switch pos.phase {
        case .lead:
            // The finish: the last square lands, the board blooms gold, lifts, and steps back.
            let up = reduced ? (t >= Timing.land ? 1 : 0) : easeOut((t - Timing.land) / Timing.bloomUp)
            let lift = reduced ? (t >= Timing.finale ? 1 : 0) : easeOut((t - Timing.finale) / 0.6)
            let gold = t < Timing.land ? 0 : 0.36 * up * (1 - lift)
            let veil = reduced ? (t >= Timing.finale ? dim : 0) : dim * easeOut((t - Timing.finale) / 1.2)
            return { cell in
                var p = base(cell)
                p.gold = gold
                p.veil = veil
                if cell == lastCell, t >= Timing.land, !reduced { p.lit = max(0, 1 - (t - Timing.land) / 0.5) }
                return p
            }
        case .rest:
            // Place cards: the board at rest, each title's squares in its colour.
            let k = reduced ? 1 : easeOut(pos.since / 0.9)
            var titled: [Int: String] = [:]
            for c in seq.cards where c.kind == .reveal {
                for cell in c.cells {
                    let who = writer(cell)
                    titled[cell] = who.flatMap { c.userIds.contains($0) ? $0 : nil } ?? c.userIds.first
                }
            }
            let glaze = tiles == .glaze
            return { cell in
                var p = base(cell)
                // Under Glaze the earned squares are glazed tiles, so the board under them stays plain.
                if let who = titled[cell], !glaze {
                    p.who = who
                    p.tint = 0.55 * k
                    p.veil = dim * (1 - k)
                } else {
                    p.veil = dim * (1 - k) + 0.25 * k
                }
                return p
            }
        case .card, .gap:
            break
        }

        let card = pos.card!
        let since = t - card.start
        let gapOut = pos.phase == .gap ? (reduced ? 0 : 1 - easeOut(pos.progress * 1.4)) : 1
        switch card.kind {
        case .room:
            let up = fade(since, 0, 0.6, reduced) * gapOut
            let own = Set(card.cells)
            return { cell in
                var p = base(cell)
                // Under Glaze its squares rise as bisque tiles out of dark sockets, in no one's colour.
                if tiles == .glaze, own.contains(cell) {
                    p.veil = TitlesGlaze.socket
                    return p
                }
                if let who = writer(cell) {
                    p.who = who
                    p.tint = 0.4 * up
                }
                p.lit = own.contains(cell) ? 0.25 * up : 0
                p.veil = dim * (1 - up)
                return p
            }
        case .closing:
            let up = fade(since, 0, 0.6, reduced)
            let keep = pos.phase == .gap ? 1 - pos.progress * 0.2 : 1
            return { cell in
                var p = base(cell)
                if let who = writer(cell) {
                    p.who = who
                    p.tint = 0.45 * up * keep
                }
                p.veil = dim * (1 - up)
                return p
            }
        case .bows:
            return { cell in
                var p = base(cell)
                p.veil = dim
                return p
            }
        case .reveal:
            break
        }

        let deed = card.step(.deed)!
        let landing = card.steps.last!
        let own = Set(card.cells)
        let lit = sweep(card.cells, t - deed.start, reduced, step: 0.12, most: 0.9, rise: 0.22)
        let flooded = sweep(card.cells, t - landing.start, reduced, step: 0.05, most: 0.32, rise: 0.18)
        // A shared credit's squares flood in whoever of them wrote each one.
        let named = card.userIds
        func colourOf(_ cell: Int) -> String? {
            if let w = writer(cell), named.contains(w) { return w }
            return named.first
        }
        // The beat holds the board dim, the deed's squares lit.
        let deeper = pos.step == .beat && !reduced ? dim + (1 - dim) * 0.15 * pos.progress : dim
        return { cell in
            var p = base(cell)
            guard own.contains(cell) else {
                p.veil = pos.step == .beat ? deeper : dim
                return p
            }
            if tiles == .glaze {
                // The deed's squares are tiles (TitlesGlaze): the board under them is the socket each
                // rose out of, dark, with no light and no colour of its own.
                p.veil = t >= deed.start && pos.phase == .card ? TitlesGlaze.socket : dim
                return p
            }
            let l = (lit[cell] ?? 0) * gapOut
            if seq.solo {
                // Alone the name is never in doubt: the deed replays in the solver's colour.
                p.who = colourOf(cell)
                p.tint = l
                p.veil = dim * (1 - l)
                return p
            }
            let f = (t >= landing.start ? (flooded[cell] ?? 0) : 0) * gapOut
            let back = pos.phase == .gap ? dim * (1 - gapOut) : 0
            p.lit = l * (1 - f)
            p.who = f > 0 ? colourOf(cell) : nil
            p.tint = f
            p.veil = max(back, dim * (1 - l))
            return p
        }
    }

    // MARK: - Where the sound goes

    /// The visible cue labels: no sound plays, so each cue is named where it lands.
    static func cue(_ seq: Sequence, at t: Double, tiles: Tiles = .flat) -> String? {
        var label: String? = nil
        for card in seq.cards {
            if card.kind == .reveal, !seq.solo, let title = card.step(.title) {
                let hit = title.start + impact
                if t >= hit && t < hit + 0.6 { label = TitlesAnvilText.cueImpact }
            }
            if card.kind == .reveal, let landing = card.steps.last {
                if t >= landing.start - 0.95 && t < landing.start { label = TitlesAnvilText.cueRise }
                if t >= landing.start && t < landing.start + 0.9 {
                    // Glaze: the bell lands the name, then the porcelain click as the squares drop flush.
                    label =
                        tiles == .glaze && t >= landing.start + TitlesGlaze.dropBudget / 2
                        ? TitlesAnvilText.cueClick : TitlesAnvilText.cueLand
                }
            }
            if card.kind == .closing, t >= card.start && t < card.start + 1.2 {
                label = TitlesAnvilText.cueClose
            }
        }
        return label
    }

    // MARK: - The lab's choices

    /// How the deed's squares are drawn: Anvil's flat light on the board, or Glaze's porcelain tiles.
    enum Tiles: Equatable, Sendable { case flat, glaze }

    /// Read from the lab's launch arguments (each `-key value` lands in UserDefaults).
    struct Options: Equatable, Sendable {
        var scene: Scene
        /// The room's faces in a strip under the band; off unless asked for, as on the web.
        var faces: Bool
        /// The deed's squares: Glaze's porcelain tiles unless asked for Anvil's flat light. Approved,
        /// so on by default.
        var tiles: Tiles = .glaze

        static func read(_ d: UserDefaults = .standard) -> Options {
            Options(
                scene: d.string(forKey: "titlesScene").flatMap(Scene.init(rawValue:)) ?? .remote,
                faces: d.object(forKey: "titlesFaces") != nil && d.bool(forKey: "titlesFaces"),
                tiles: d.object(forKey: "titlesGlaze") == nil || d.bool(forKey: "titlesGlaze")
                    ? .glaze : .flat)
        }
    }

    // MARK: - Easing

    static func clamp01(_ x: Double) -> Double { min(1, max(0, x)) }
    static func easeOut(_ x: Double) -> Double { 1 - pow(1 - clamp01(x), 3) }
    static func easeInOut(_ x: Double) -> Double {
        let c = clamp01(x)
        return c < 0.5 ? 4 * c * c * c : 1 - pow(-2 * c + 2, 3) / 2
    }
    static func fade(_ since: Double, _ at: Double, _ over: Double, _ reduced: Bool) -> Double {
        reduced ? (since >= at ? 1 : 0) : easeOut((since - at) / over)
    }
    /// A single bump, 0 to 1 and back: up over `up`, down over the rest of `over`.
    static func bump(_ x: Double, over: Double, up: Double) -> Double {
        if x <= 0 || x >= over { return 0 }
        return x < up ? easeOut(x / up) : 1 - easeInOut((x - up) / (over - up))
    }
    private static func round(_ x: Double) -> Double { (x * 1e6).rounded() / 1e6 }
}

/// Prototype strings, not in the catalog.
enum TitlesAnvilText {
    static let bows = "Also in the room"
    static let onTV = "The titles are on the TV"
    static let buzz = "Buzz"
    static let haptic = "stands in for a haptic"
    static let next = "Next"
    static let cueImpact = "Cue: the title lands (no sound yet)"
    static let cueRise = "Cue: swell, rising into the name"
    static let cueLand = "Cue: bell, the name lands"
    static let cueClick = "Cue: porcelain click, the glazed squares drop back flush"
    static let cueClose = "Cue: bells, the closing line"
    static let silent = "Silent"
}
#endif
