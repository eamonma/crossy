// The titles reveal after the last square (design/post-game/ENDGAME.md section 5.9): what it stages
// and when, how a title lands and settles, and how the deed's squares move. Pure: a clock in, values
// out. EndgameTitlesStage.swift draws it.
//
// One title is a delayed reveal: its name, as an award's; its line, the deed, as the deed's squares
// lift out of the board as plain bisque porcelain in the order they went in; a held beat, neutral;
// then the name of who it is, when the squares glaze in the person's colour and drop back flush.
// Nothing before the name says who: no colour on a tile, a name or a screen. Every title gets the same
// steps (ENDGAME-SURFACE.md rule 19), in the order the server sent them, the rarest last. Alone the
// name is never in doubt, so the reveal flips: the line, the beat, then the title, kept big. A moment
// that is the whole room's names nobody: its squares lift and glaze no one, no screen takes a colour
// or a buzz, and at its landing the whole cast stands. After the titles, the closing line naming
// everyone ("We solved it.", alone "You solved it."), then rest: the squares people earned stay
// glazed, and the room's moment leaves no bisque behind.
//
// The title lands like an anvil: it falls big from above, overshoots a little and stops dead, and the
// board flinches once. It holds still at least a second, then settles into the band under the board,
// in at most 600 ms, as the deed begins. Under Reduce Motion nothing drops, lifts, turns or flinches:
// the title is simply there big and crossfades into the band, and the squares crossfade to bisque,
// then to the glaze.
//
// Where a TV plays it, the phone stays quiet (ENDGAME-SURFACE.md rule 17) but for its owner's buzz in
// the beat before their name and their colour at it, and its board shows no one's colour until the
// reveal is at rest (ENDGAME.md ruling 50). Together remotely each phone is its own stage.
//
// At the finish it is a ceremony (owner ruling 2026-12-19, ENDGAME-SURFACE.md 2.8 rule 21): on every
// phone that saw the finish land, a stage or a quiet phone, nothing steps out of it or reaches past
// it until it has stepped away (`holdsRoom`). A room opened afterwards plays nothing by itself; Play
// again stages it from the top, quicker to the name, with no buzz, and a tap steps it on. A phone
// that catches up once the ceremony is over never starts it (`origin`). Sound is silent: the cue
// points where a sound would go are kept here (`cues`), and nothing plays them.

import CrossyCopy
import CrossyDesign
import Foundation

enum EndgameTitlesReveal {
    enum Timing {
        /// The board steps back over this long before the first title.
        static let veilIn = 0.9
        /// The first title starts this long into the reveal's clock.
        static let first = 1.4
        /// A live room's first title lands this long after its last square, as the party TV's
        /// does: the finish's bloom and a dimmed hold. Phones and the TV meet on it.
        static let afterFinish = 4.25
        static let beat = 1.0
        /// Played again, the same sequence, quicker to the name.
        static let againBeat = 0.4
        static let name = 1.5
        static let gap = 0.4
        /// The overlay goes, the endgame returns, over this long at rest.
        static let toRest = 0.7
    }

    /// A line's reading time: 0.5 s plus its words at 2.8 a second, 1.6 to 4.5 s.
    static func readFor(_ text: String?) -> Double {
        EndgameClock.readTime(words: text.map(EndgameClock.words) ?? 0)
    }

    /// The reveal's closing line from the catalog: the room's, or the solver's alone.
    static func closingLine(solo: Bool) -> String {
        solo ? Copy.endgame.reveal.closing.solo : Copy.endgame.reveal.closing.room
    }

    // MARK: - Whether and where it plays

    /// The reveal plays by itself only on a finish this phone saw land, for a room with titles,
    /// unless the room was opened to watch its replay. A room opened afterwards plays nothing.
    static func plays(titles: [EndgameTitleSaid], live: Bool, opening: RoomOpening?) -> Bool {
        !titles.isEmpty && live && opening != .replay
    }

    enum Scene: String, CaseIterable, Sendable {
        /// The room finished here with a TV paired: the TV stages, the phone stays quiet.
        case tv
        /// The room finished here, no TV: each phone is its own stage.
        case remote
        /// One solver: the title is the reveal.
        case solo
        /// Played again from the clue list: the same, with a shorter beat and no buzz.
        case again

        var beat: Double { self == .again ? Timing.againBeat : Timing.beat }
        /// Played again there is nobody to keep it from; alone there never was.
        var buzz: Bool { self == .tv || self == .remote }
        /// The TV stages; the phone glances.
        var quiet: Bool { self == .tv }
        /// The finish's ceremony: no tap steps it on, and it holds the room until it has stepped
        /// away. Play again is a person rewatching, so a tap steps it on.
        var ceremony: Bool { self != .again }
    }

    /// Whether the reveal holds the room now: the finish's ceremony, a stage or a quiet phone, from
    /// its start until it has stepped away (`scene` nil). Nothing behind it takes a touch, a swipe
    /// back or a screen reader's focus.
    static func holdsRoom(scene: Scene?) -> Bool {
        scene?.ceremony == true
    }

    /// Whether the endgame's own board shows no one's colour now (ENDGAME.md ruling 50): a quiet
    /// phone keeps its finished board plain until its reveal is at rest, so nothing on it says who
    /// before the TV names them. A stage covers the board itself; with no reveal, nothing changes.
    static func plainBoard(scene: Scene?, atRest: Bool) -> Bool {
        scene?.quiet == true && !atRest
    }

    /// Whether the room's bloom paints no one's colour now (ENDGAME.md ruling 52). `quietFinish` is
    /// decided once, as the finish lands: seen live with a TV in the room. Its settled wash stands
    /// under the endgame, so it stays plain until the reveal is at rest here; a room with no titles
    /// to say gets its colours back once the bloom has settled, never while it plays.
    static func plainBloom(quietFinish: Bool, atRest: Bool, noTitles: Bool, settled: Bool) -> Bool {
        guard quietFinish, !atRest else { return false }
        return !(noTitles && settled)
    }

    /// The scene of a finish, or nil for a room opened afterwards: it plays nothing by itself.
    static func scene(live: Bool, tv: Bool, solo: Bool) -> Scene? {
        guard live else { return nil }
        if solo { return .solo }
        return tv ? .tv : .remote
    }

    // MARK: - Watching them again (ENDGAME.md section 5.9)

    /// Played again from the clue list's titles: the same reveal from the top, staged on this phone
    /// whatever else is in the room, quicker to the name, with no buzz.
    static let againScene = Scene.again

    /// The titles at rest, at the head of the room's clue list: the control that plays them again,
    /// and each title as it played, its name, its line and who.
    struct Credits: Equatable, Sendable {
        struct Person: Equatable, Sendable {
            let id: String
            let name: String
            let color: CrossyDesign.RGBColor
        }

        struct Row: Equatable, Sendable {
            let name: String
            let line: String
            /// Who it names, in the order sent; nobody for the room's moment.
            let people: [Person]
        }

        let rows: [Row]
    }

    /// Whether a live finish's reveal is still to come: the endgame has not yet stood and decided
    /// whether the ceremony plays here. The titles stay out of the list meanwhile, so nothing says
    /// who before the reveal, and the quiet phone's bloom stays plain (ENDGAME.md ruling 52).
    static func waiting(live: Bool, decided: Bool) -> Bool { live && !decided }

    /// Nil while the reveal plays and for a room without titles, which then has no section and no
    /// control.
    static func credits(
        _ titles: [EndgameTitleSaid], running: Bool, name: (String) -> String,
        color: (String) -> CrossyDesign.RGBColor
    ) -> Credits? {
        guard !titles.isEmpty, !running else { return nil }
        return Credits(
            rows: titles.map { said in
                Credits.Row(
                    name: said.name, line: said.line,
                    people: said.title.userIds.map {
                        Credits.Person(id: $0, name: name($0), color: color($0))
                    })
            })
    }

    /// The wall time the reveal's clock starts at. A live room's first title lands AFTER_FINISH after
    /// the last square, as the TV's does, unless the endgame stands later than that allows. Nil when
    /// the finish's ceremony is already over by then (a phone that caught up late): it is the moment
    /// of finish, not a catch-up.
    static func origin(liveFinish: Double?, readyAt: Double, seq: Sequence) -> Double? {
        guard let liveFinish else { return readyAt }
        let scheduled = liveFinish + Timing.afterFinish - Timing.first
        if readyAt - scheduled >= seq.restAt + Timing.toRest { return nil }
        return max(scheduled, readyAt)
    }

    /// The finish the ceremony runs from, on the reference clock: the moment this phone heard the
    /// last square land, or, when it caught up with the finish from a snapshot (a reconnect), the
    /// server's finish time. Nil when the finish was never live here.
    static func finishClock(firedAt: Double?, heardLive: Bool, completedAt: String?) -> Double? {
        guard let firedAt else { return nil }
        guard !heardLive, let completedAt, let at = AmbientClock.parse(completedAt) else {
            return firedAt
        }
        return at.timeIntervalSinceReferenceDate
    }

    // MARK: - The sequence

    enum Step: Equatable, Sendable { case title, deed, beat, name }

    struct StepSpan: Equatable, Sendable {
        let step: Step
        let start: Double
        let end: Double
    }

    enum CardKind: Equatable, Sendable { case reveal, closing }

    struct Card: Equatable, Sendable {
        let kind: CardKind
        /// Whom it names: one person, two or more together, nobody for the room's moment; everyone
        /// for the closing line.
        let userIds: [String]
        /// The squares it is about, in the order the title lists them.
        let cells: [Int]
        /// The title's name, or the closing line.
        let title: String?
        /// The deed, the title's line.
        let deed: String?
        let start: Double
        let end: Double
        let steps: [StepSpan]

        func step(_ s: Step) -> StepSpan? { steps.first { $0.step == s } }
        /// Where the reveal lands: the name, or alone, the title.
        var landing: StepSpan? { steps.last }
    }

    struct Sequence: Equatable, Sendable {
        let cards: [Card]
        let restAt: Double
        let solo: Bool
        let beat: Double
    }

    /// Whom a reveal lands on: its people, or for the room's moment, the whole cast.
    static func named(_ card: Card, cast: [String]) -> [String] {
        card.userIds.isEmpty ? cast : card.userIds
    }

    /// The reveal of `titles` for a room whose `cast` is everyone who solved in it.
    static func sequence(
        _ titles: [EndgameTitleSaid], cast: [String], solo: Bool, beat: Double,
        nameOf: (String) -> String = { $0 }, closing: (Bool) -> String = closingLine(solo:)
    ) -> Sequence {
        var cards: [Card] = []
        var t = Timing.first
        for said in titles {
            let start = t
            let lengths: [(Step, Double)] =
                solo
                ? [(.deed, readFor(said.line)), (.beat, beat), (.title, max(Timing.name, readFor(said.name)))]
                : [(.title, readFor(said.name)), (.deed, readFor(said.line)), (.beat, beat), (.name, Timing.name)]
            var steps: [StepSpan] = []
            for (step, length) in lengths {
                steps.append(StepSpan(step: step, start: round(t), end: round(t + length)))
                t += length
            }
            cards.append(
                Card(
                    kind: .reveal, userIds: said.title.userIds, cells: said.title.cells,
                    title: said.name, deed: said.line, start: round(start), end: round(t), steps: steps))
            t += Timing.gap
        }
        let last = closing(solo)
        let start = t
        // The closing line and, in a room, everyone's name under it.
        t += readFor(solo ? last : ([last] + cast.map(nameOf)).joined(separator: " ")) + 0.6
        cards.append(
            Card(
                kind: .closing, userIds: cast, cells: [], title: last, deed: nil, start: round(start),
                end: round(t), steps: []))
        t += Timing.gap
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
        /// Seconds since the step began (the card, for the closing card; the gap, in a gap; the
        /// rest, at rest).
        let since: Double
        /// How far through the step, 0 to 1.
        let progress: Double
    }

    static func position(_ seq: Sequence, at t: Double) -> Position {
        guard let first = seq.cards.first, t >= first.start else {
            return Position(
                phase: .lead, index: -1, card: nil, step: nil, since: t,
                progress: clamp01(t / Timing.first))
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

    /// Where a tap takes the clock from `t`: the next step, the next card, or the rest.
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

    // MARK: - One phone

    struct ScreenView: Equatable, Sendable {
        let pos: Position
        /// The private buzz on this person's phone, in the beat before their name.
        let buzz: Bool
        /// This phone's owner is the one named: the screen takes their colour.
        let mine: Bool
    }

    static func view(_ scene: Scene, seq: Sequence, t: Double, owner: String?) -> ScreenView {
        let pos = position(seq, at: t)
        let named =
            pos.card.map { card in
                card.kind == .reveal && owner.map { card.userIds.contains($0) } == true
            } ?? false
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

    /// When the settle starts, seconds after the card does: with the deed. Alone the title comes
    /// after the deed, as the reveal, so it stays big.
    static func settleAt(_ card: Card, solo: Bool) -> Double? {
        guard !solo, let deed = card.step(.deed) else { return nil }
        return deed.start - card.start
    }

    /// A title's pose `since` seconds after its card began; its title step starts at `titleAt` and
    /// its settle at `settle` (nil: it stays big).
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

    // MARK: - The lines

    struct Lines: Equatable, Sendable {
        /// How far each line has come in, 0 to 1, already faded in a gap.
        let title: Double
        let deed: Double
        let name: Double
        /// Through the beat, 0 to 1; 1 after it.
        let beat: Double
    }

    static func lines(seq: Sequence, pos: Position, t: Double, reduced: Bool) -> Lines {
        guard let card = pos.card else { return Lines(title: 0, deed: 0, name: 0, beat: 0) }
        let out = pos.phase == .gap ? (reduced ? 0 : 1 - easeOut(pos.progress * 1.4)) : 1
        let since = t - card.start
        if card.steps.isEmpty {
            let up = fade(since, 0, 0.5, reduced) * out
            return Lines(title: up, deed: up, name: fade(since, 0.3, 0.5, reduced) * out, beat: 1)
        }
        func at(_ s: Step) -> Double { (card.step(s)?.start ?? card.start) - card.start }
        let beatSpan = card.step(.beat)!
        let beat = clamp01((t - beatSpan.start) / (beatSpan.end - beatSpan.start))
        // The held beat: the words step back while the evidence stays up, and come back with the name.
        let held = pos.step == .beat ? 1 - 0.45 * (reduced ? 1 : easeOut(beat * 2.5)) : 1
        return Lines(
            title: fade(since, at(.title), 0.55, reduced) * out * held,
            deed: fade(since, at(.deed), 0.45, reduced) * out * held,
            name: seq.solo ? 0 : fade(since, at(.name), 0.32, reduced) * out,
            beat: beat)
    }

    /// How far the reveal has stepped the board back and covered the page: up through the lead,
    /// down at rest.
    static func cover(seq: Sequence, pos: Position, reduced: Bool) -> Double {
        switch pos.phase {
        case .lead: return reduced ? 1 : easeOut(pos.since / Timing.veilIn)
        case .card, .gap: return 1
        case .rest: return reduced ? (pos.since < Timing.toRest / 2 ? 1 : 0) : 1 - easeInOut(pos.since / Timing.toRest)
        }
    }

    // MARK: - Glaze: the deed's squares as porcelain tiles

    /// The drop back flush is over within this long of the name.
    static let dropBudget = 0.6
    /// Where Gilt's swell would begin before the name.
    static let swell = 0.95

    private static let lift = (step: 0.12, most: 0.9, rise: 0.34)
    private static let glazeSweep = (step: 0.05, most: 0.3, rise: 0.16)
    /// Each tile drops this long after its glaze starts, over this long.
    private static let dropAt = 0.1
    private static let dropFor = 0.18
    /// Reduce Motion's crossfades.
    private static let crossIn = 0.45
    private static let crossGlaze = 0.3

    struct Tile: Equatable, Sendable {
        let cell: Int
        /// The tile's own opacity: up over its socket with the deed, away in the gap.
        let opacity: Double
        /// How far up out of the board, 0 flush to 1 up. Drawn by transform alone.
        let lift: Double
        /// How far glazed, 0 bisque to 1 glazed.
        let glaze: Double
        /// Whose colours the glaze takes: one person's, or a shared title's in equal bands. Empty
        /// while bisque, and for the room's moment.
        let who: [String]
        /// A small set turn while up, in degrees.
        let turn: Double
    }

    /// One band of a shared glaze, as a share of the tile's diagonal from its top left corner.
    struct Band: Equatable, Sendable {
        let from: Double
        let to: Double
    }

    /// Equal lengths of the diagonal, one per colour: a shared title's people, no share larger.
    static func bands(_ n: Int) -> [Band] {
        (0..<max(0, n)).map { Band(from: Double($0) / Double(n), to: Double($0 + 1) / Double(n)) }
    }

    /// A small turn per square, the same every time: at most a degree and a half either way.
    static func turnOf(_ cell: Int) -> Double {
        let x = sin(Double(cell) * 12.9898 + 4.1414) * 43758.5453
        return ((x - x.rounded(.down)) * 2 - 1) * 1.5
    }

    /// The squares people earned, at rest: each glazed in the colours of the title it took last,
    /// flush. No bisque at rest: the room's moment names nobody, so it rests no tile and takes no
    /// one's glaze away.
    static func resting(_ titles: [EndgameTitleSaid]) -> [Tile] {
        resting(titles.map { ($0.title.userIds, $0.title.cells) })
    }

    private static func resting(_ seq: Sequence) -> [Tile] {
        resting(seq.cards.filter { $0.kind == .reveal }.map { ($0.userIds, $0.cells) })
    }

    private static func resting(_ earned: [(who: [String], cells: [Int])]) -> [Tile] {
        var who: [Int: [String]] = [:]
        var order: [Int] = []
        for (people, cells) in earned where !people.isEmpty {
            for cell in cells {
                if who[cell] == nil { order.append(cell) }
                who[cell] = people
            }
        }
        return order.map { Tile(cell: $0, opacity: 1, lift: 0, glaze: 1, who: who[$0]!, turn: 0) }
    }

    /// Each square's start in a sweep's order, seconds in.
    private static func starts(_ cells: [Int], step: Double, most: Double) -> [Int: Double] {
        let gap = cells.count <= 1 ? 0 : min(step, most / Double(cells.count - 1))
        var out: [Int: Double] = [:]
        for (i, c) in cells.enumerated() { out[c] = Double(i) * gap }
        return out
    }

    /// A sweep across the squares in order: how far each has come, 0 to 1.
    private static func sweep(
        _ cells: [Int], _ since: Double, step: Double, most: Double, rise: Double
    ) -> [Int: Double] {
        starts(cells, step: step, most: most).mapValues { easeOut((since - $0) / rise) }
    }

    /// Every tile on the board now, while the reveal runs; at rest, the earned squares.
    static func tiles(seq: Sequence, pos: Position, t: Double, reduced: Bool) -> [Tile] {
        if pos.phase == .rest { return resting(seq) }
        guard pos.phase != .lead, let card = pos.card, card.kind == .reveal,
            let deed = card.step(.deed), let landing = card.landing
        else { return [] }
        var seen = Set<Int>()
        let cells = card.cells.filter { seen.insert($0).inserted }
        let sinceDeed = t - deed.start
        if cells.isEmpty || sinceDeed < 0 { return [] }
        let gapOut = pos.phase == .gap ? (reduced ? 0 : 1 - easeOut(pos.progress * 1.4)) : 1
        let sinceLand = t - landing.start
        let up = sweep(cells, sinceDeed, step: lift.step, most: lift.most, rise: lift.rise)
        let glazeStart = starts(cells, step: glazeSweep.step, most: glazeSweep.most)
        let glazed = sweep(
            cells, sinceLand, step: glazeSweep.step, most: glazeSweep.most, rise: glazeSweep.rise)
        return cells.map { cell in
            let g =
                sinceLand < 0
                ? 0 : reduced ? fade(sinceLand, 0, crossGlaze, false) : (glazed[cell] ?? 0)
            // The room's moment glazes no one: it lifts and drops back bisque.
            let who = g > 0 ? card.userIds : []
            if reduced {
                return Tile(
                    cell: cell, opacity: fade(sinceDeed, 0, crossIn, false) * gapOut, lift: 0,
                    glaze: g, who: who, turn: 0)
            }
            let u = up[cell] ?? 0
            let dropT = sinceLand < 0 ? 0 : (sinceLand - (glazeStart[cell] ?? 0) - dropAt) / dropFor
            let l = u * (1 - easeIn(dropT))
            return Tile(
                cell: cell, opacity: min(1, u * 3) * gapOut, lift: l, glaze: g, who: who,
                turn: turnOf(cell) * l)
        }
    }

    // MARK: - Where the sound goes

    /// Each place a sound would play. The reveal is silent: these are kept for the sound to come.
    struct Cue: Equatable, Sendable {
        enum Kind: Equatable, Sendable {
            /// The title hits.
            case impact
            /// A swell rising into the name.
            case rise
            /// A bell: the name lands.
            case land
            /// A porcelain click: the tiles drop flush.
            case click
            /// Bells: the closing line.
            case close
        }

        let kind: Kind
        let at: Double
    }

    static func cues(_ seq: Sequence) -> [Cue] {
        var out: [Cue] = []
        for card in seq.cards {
            switch card.kind {
            case .reveal:
                if let title = card.step(.title) { out.append(Cue(kind: .impact, at: title.start + impact)) }
                if let landing = card.landing {
                    out.append(Cue(kind: .rise, at: landing.start - swell))
                    out.append(Cue(kind: .land, at: landing.start))
                    out.append(Cue(kind: .click, at: landing.start + dropBudget / 2))
                }
            case .closing:
                out.append(Cue(kind: .close, at: card.start))
            }
        }
        return out.sorted { $0.at < $1.at }
    }

    // MARK: - Easing

    static func clamp01(_ x: Double) -> Double { min(1, max(0, x)) }
    static func easeOut(_ x: Double) -> Double { 1 - pow(1 - clamp01(x), 3) }
    static func easeIn(_ x: Double) -> Double {
        let c = clamp01(x)
        return c * c * c
    }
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
