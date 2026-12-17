#if DEBUG
// PROTOTYPE, debug builds only. Glaze (the web prototype's node 1b.1.1, apps/web/src/demo/reveal/
// glaze.ts) on a phone: the deed's squares as porcelain tiles. The title is Anvil's, flat type, step
// for step; only the squares change. With the deed they lift out of the board in the replay's order
// as bisque, plain unglazed porcelain with no colour, and hang there through the beat. With the name,
// glaze runs over them in the person's colour in the flood's order, and each drops back flush as its
// glaze lands, all within 600 ms of the name. A card's tiles leave with it in its gap; at rest every
// earned square is a glazed tile again, so the board shows where each title came from. A shared title
// glazes each of its squares in all of its people's colours, in equal diagonal bands, so no one's
// share is larger. A room title lifts its squares in bisque and glazes no one.
//
// Reduce Motion: nothing lifts, turns or drops. The tiles crossfade in as bisque with the deed, then
// crossfade to glaze at the name.
//
// Pure: where each tile is and how it looks, from the reveal's clock. TitlesGlazeTiles.swift draws
// them.

import Foundation

enum TitlesGlaze {
    /// The drop back flush is over within this long of the name.
    static let dropBudget = 0.6
    /// How dark a square's socket is, with its tile lifted out of it: the veil over the board there.
    static let socket = 0.92

    /// The lift runs with the replay's order and pace.
    private static let lift = (step: 0.12, most: 0.9, rise: 0.34)
    /// The glaze runs with the flood's order, a little quicker than it.
    private static let glazeSweep = (step: 0.05, most: 0.3, rise: 0.16)
    /// Each tile drops this long after its glaze starts, over this long.
    private static let dropAt = 0.1
    private static let dropFor = 0.18
    /// Reduce Motion's crossfades.
    private static let crossIn = 0.45
    private static let crossGlaze = 0.3
    /// A room title's tiles settle back over the end of its card.
    private static let roomDown = 0.5

    struct Tile: Equatable, Sendable {
        let cell: Int
        /// The tile's own opacity: up over its socket with the deed, away in the gap.
        let opacity: Double
        /// How far up out of the board, 0 flush to 1 up. Drawn by transform alone.
        let lift: Double
        /// How far glazed, 0 bisque to 1 glazed.
        let glaze: Double
        /// Whose colours the glaze takes: one person's, or a shared title's in equal bands. Empty
        /// while bisque.
        let who: [String]
        /// A small hand-set turn while up, in degrees: the grid's own wobble.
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

    /// The order a card's squares go up in: the title's own, once each.
    private static func cellsOf(_ card: TitlesAnvil.Card) -> [Int] {
        var seen = Set<Int>()
        return card.cells.filter { seen.insert($0).inserted }
    }

    /// A drop under gravity: slow to leave, quick to land.
    private static func easeIn(_ x: Double) -> Double {
        let c = TitlesAnvil.clamp01(x)
        return c * c * c
    }

    /// Each square's place in a sweep's order: when it starts, seconds in.
    private static func starts(_ cells: [Int], step: Double, most: Double) -> [Int: Double] {
        let gap = cells.count <= 1 ? 0 : min(step, most / Double(cells.count - 1))
        var out: [Int: Double] = [:]
        for (i, c) in cells.enumerated() { out[c] = Double(i) * gap }
        return out
    }

    /// The tiles at rest: every earned square glazed, a square earned twice in the glaze it took last.
    private static func restTiles(seq: TitlesAnvil.Sequence, since: Double, reduced: Bool) -> [Tile] {
        var at: [Int: TitlesAnvil.Card] = [:]
        var order: [Int] = []
        for c in seq.cards where c.kind == .reveal {
            for cell in c.cells {
                if at[cell] == nil { order.append(cell) }
                at[cell] = c
            }
        }
        let show =
            reduced ? min(1, max(0, since / crossIn)) : TitlesAnvil.easeOut(min(1, since / 0.6))
        return order.map { cell in
            Tile(cell: cell, opacity: show, lift: 0, glaze: 1, who: at[cell]!.userIds, turn: 0)
        }
    }

    /// Every tile on the board now.
    static func tiles(
        seq: TitlesAnvil.Sequence, pos: TitlesAnvil.Position, t: Double, reduced: Bool
    ) -> [Tile] {
        if pos.phase == .rest { return restTiles(seq: seq, since: pos.since, reduced: reduced) }
        guard pos.phase != .lead, let card = pos.card, card.kind == .reveal || card.kind == .room
        else { return [] }
        let cells = cellsOf(card)
        if cells.isEmpty { return [] }
        let gapOut =
            pos.phase == .gap ? (reduced ? 0 : 1 - TitlesAnvil.easeOut(pos.progress * 1.4)) : 1

        if card.kind == .room {
            // Up in bisque with the card, back down before it goes; no one's colour.
            let since = t - card.start
            let len = card.end - card.start
            let up = TitlesAnvil.sweep(
                cells, since, reduced, step: lift.step, most: lift.most, rise: lift.rise)
            let down = reduced ? 0 : TitlesAnvil.easeInOut((since - (len - roomDown - 0.3)) / 0.3)
            return cells.map { cell in
                let u = up[cell] ?? 0
                let l = reduced ? 0 : u * (1 - down)
                return Tile(
                    cell: cell,
                    opacity: (reduced ? TitlesAnvil.fade(since, 0, crossIn, false) : min(1, u * 3)) * gapOut,
                    lift: l, glaze: 0, who: [], turn: reduced ? 0 : turnOf(cell) * l)
            }
        }

        // The reveal's landing: the name, or alone, the title.
        guard let deed = card.step(.deed), let landing = card.steps.last else { return [] }
        let sinceDeed = t - deed.start
        if sinceDeed < 0 { return [] }
        let sinceLand = t - landing.start
        let up = TitlesAnvil.sweep(
            cells, sinceDeed, false, step: lift.step, most: lift.most, rise: lift.rise)
        let glazeStart = starts(cells, step: glazeSweep.step, most: glazeSweep.most)
        let glazed = TitlesAnvil.sweep(
            cells, sinceLand, false, step: glazeSweep.step, most: glazeSweep.most,
            rise: glazeSweep.rise)
        return cells.map { cell in
            let g =
                sinceLand < 0
                ? 0 : reduced ? TitlesAnvil.fade(sinceLand, 0, crossGlaze, false) : (glazed[cell] ?? 0)
            let who = g > 0 ? card.userIds : []
            if reduced {
                return Tile(
                    cell: cell, opacity: TitlesAnvil.fade(sinceDeed, 0, crossIn, false) * gapOut,
                    lift: 0, glaze: g, who: who, turn: 0)
            }
            let u = up[cell] ?? 0
            let dropT = sinceLand < 0 ? 0 : (sinceLand - (glazeStart[cell] ?? 0) - dropAt) / dropFor
            let l = u * (1 - easeIn(dropT))
            return Tile(
                cell: cell, opacity: min(1, u * 3) * gapOut, lift: l, glaze: g, who: who,
                turn: turnOf(cell) * l)
        }
    }
}
#endif
