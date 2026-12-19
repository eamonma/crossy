// Fired late (owner ruling 2026-12-19, design/post-game/ENDGAME.md 5.9): the finished board as kiln
// tiles. At the finish the board turns to bisque, unglazed porcelain, in one wave from the top left;
// on a quiet phone that is its plain state until the TV's reveal is over, in place of the grey bloom.
// Through the reveal each title glazes its own squares at its name (EndgameTitlesReveal's Glaze) and
// they stay glazed; under the closing line the rest of the board glazes in one wave, in each solver's
// colour thinned over the white body, then lets go, and the board rests on the flat mosaic with the
// titles' squares kept glazed. Never a fully glazed board at rest: that reads as coloured grid tiles.
//
// Pure: a clock in, tiles out. EndgameKilnCanvas draws them, the whole board in one Canvas. The
// numbers are the web prototype's (the porcelain board's "Fired late"): a 1.05 s spread corner to
// corner with 130 ms of jitter, the tile's rise, glaze and drop, the closing wave's dip.
//
// Reduce Motion: no wave and no lift. Every square crossfades at once, to bisque, then to its glaze.

import CrossyProtocol
import Foundation

enum EndgameFiring {
    /// The board's shape: what a wave crosses.
    struct Board: Equatable, Sendable {
        let cols: Int
        let rows: Int
        let blocks: Set<Int>

        var count: Int { cols * rows }

        init(cols: Int, rows: Int, blocks: Set<Int>) {
            self.cols = max(1, cols)
            self.rows = max(1, rows)
            self.blocks = blocks
        }

        init(_ puzzle: GridPuzzle) {
            self.init(cols: puzzle.cols, rows: puzzle.rows, blocks: puzzle.blocks)
        }
    }

    /// What a tile is glazed in.
    enum Coat: Hashable, Sendable {
        /// A title's people, one colour or several in equal bands.
        case people([String])
        /// The square's solver, thinned over the white body (the closing wave); nil for a square
        /// nobody is known to have solved, a clear glaze.
        case thin(String?)
        /// A block: Crosstopher's ink.
        case ink
    }

    struct Tile: Equatable, Sendable {
        let cell: Int
        let opacity: Double
        /// How far up out of the board, 0 flush to 1 up.
        let lift: Double
        /// How far glazed, 0 bisque to 1.
        let glaze: Double
        /// Nil: bisque.
        let coat: Coat?
        /// A small set turn while up, in degrees.
        let turn: Double
    }

    // MARK: - Numbers

    /// The last letter lands, then this long before the wave starts.
    static let start = 0.2
    /// The wave's spread across the board, corner to corner, and each square's jitter on it.
    static let spread = 1.05
    static let jitter = 0.13
    /// A tile in a wave: up, glazed at the top, back down flush.
    static let rise = 0.34
    static let glazeAt = 0.36
    static let glazeFor = 0.22
    static let dropAt = 0.46
    static let dropFor = 0.24
    /// A bisque tile hangs for less: nothing happens at the top.
    static let bisqueDropAt = 0.3
    /// The glaze waves lift only this far: a dip, not a rise.
    static let dip = 0.45
    /// The closing wave starts this long into the closing line, a little quicker than the finish's.
    static let closingAfter = 0.15
    static let closingSpread = 0.8
    /// Glazed, a square holds this long, then lets go to the flat mosaic over `letGo`.
    static let hold = 0.35
    static let letGo = 0.45
    /// Reduce Motion's crossfades.
    static let crossfade = 0.3
    /// The board stepped back under the stage, and the socket a lifted tile leaves.
    static let dim = 0.84
    static let socket = 0.92

    /// The last tile of a wave is flush this long after the wave starts.
    static func waveLength(_ spread: Double) -> Double { spread + jitter + dropAt + dropFor }

    /// The last square of a fired wave has let go this long after it starts.
    static func firedLength(_ spread: Double) -> Double { waveLength(spread) + hold + letGo }

    /// When a square's tile starts in a wave from the top left, seconds after the wave starts.
    /// Under Reduce Motion every square starts at once.
    static func delay(_ cell: Int, _ board: Board, spread: Double, reduced: Bool) -> Double {
        guard !reduced else { return 0 }
        let col = cell % board.cols
        let row = cell / board.cols
        return Double(col + row) / Double(board.cols + board.rows) * spread + hash(cell) * jitter
    }

    private static func hash(_ cell: Int) -> Double {
        let x = sin(Double(cell) * 78.233 + 1.7) * 43758.5453
        return x - x.rounded(.down)
    }

    // MARK: - One tile in a wave

    /// One square's tile `local` seconds after the wave reached it. `to` nil keeps it bisque;
    /// `present` is a tile already there, flush, that does not fade in.
    private static func wave(
        _ cell: Int, _ local: Double, peak: Double, to: Coat?, present: Bool, reduced: Bool
    ) -> Tile {
        if local <= 0 {
            return Tile(cell: cell, opacity: present ? 1 : 0, lift: 0, glaze: 0, coat: nil, turn: 0)
        }
        if reduced {
            let inn = present ? 1 : clamp01(local / crossfade)
            guard let to else {
                return Tile(cell: cell, opacity: inn, lift: 0, glaze: 0, coat: nil, turn: 0)
            }
            let at = present ? 0 : crossfade
            return Tile(
                cell: cell, opacity: inn, lift: 0, glaze: clamp01((local - at) / crossfade), coat: to,
                turn: 0)
        }
        let u = R.easeOut(local / rise)
        let down = to == nil ? bisqueDropAt : dropAt
        let lift = peak * u * (1 - R.easeIn((local - down) / dropFor))
        let opacity = present ? 1 : min(1, u * 3)
        let turn = R.turnOf(cell) * lift
        guard let to else {
            return Tile(cell: cell, opacity: opacity, lift: lift, glaze: 0, coat: nil, turn: turn)
        }
        return Tile(
            cell: cell, opacity: opacity, lift: lift, glaze: R.easeOut((local - glazeAt) / glazeFor),
            coat: to, turn: turn)
    }

    // MARK: - The finish

    /// The finish, `since` seconds after the last letter landed: every square comes up bisque and
    /// drops back flush, the blocks glazed in ink. Once it has passed, the board holds as clay.
    static func finish(board: Board, since: Double, reduced: Bool) -> [Tile] {
        (0..<board.count).map { cell in
            wave(
                cell, since - start - delay(cell, board, spread: spread, reduced: reduced), peak: 1,
                to: board.blocks.contains(cell) ? .ink : nil, present: false, reduced: reduced)
        }
    }

    /// Whether the finish's wave is still moving `since` seconds after the last letter landed.
    static func finishing(since: Double) -> Bool { since < start + waveLength(spread) }

    // MARK: - Firing the rest

    /// The squares the titles rest glazed, each in its people's colours, a square earned twice in
    /// the glaze it took last. The room's moment rests none (ruling 51).
    static func glazes(_ titles: [EndgameTitleSaid]) -> [Int: [String]] {
        var out: [Int: [String]] = [:]
        for tile in R.resting(titles) { out[tile.cell] = tile.who }
        return out
    }

    /// The rest of the board glazing in one wave, `since` seconds after it starts, then letting go
    /// to the flat mosaic. `landed` squares are glazed already and sit still; `glazes` are where
    /// each square rests glazed (a title's); every other square glazes in its solver's thin colour
    /// and lets go.
    static func fired(
        board: Board, since: Double, spread: Double, landed: [Int: [String]], glazes: [Int: [String]],
        owner: [Int: String], reduced: Bool
    ) -> [Tile] {
        let letAt = (reduced ? crossfade : dropAt + dropFor) + hold
        return (0..<board.count).map { cell in
            if let who = landed[cell] {
                return Tile(cell: cell, opacity: 1, lift: 0, glaze: 1, coat: .people(who), turn: 0)
            }
            let local = since - delay(cell, board, spread: spread, reduced: reduced)
            let keeps = glazes[cell]
            let tile: Tile
            if board.blocks.contains(cell) {
                tile = Tile(cell: cell, opacity: 1, lift: 0, glaze: 1, coat: .ink, turn: 0)
            } else {
                tile = wave(
                    cell, local, peak: dip, to: keeps.map(Coat.people) ?? .thin(owner[cell]),
                    present: true, reduced: reduced)
            }
            guard keeps == nil else { return tile }
            let gone = reduced ? clamp01((local - letAt) / letGo) : R.easeInOut((local - letAt) / letGo)
            return Tile(
                cell: tile.cell, opacity: tile.opacity * (1 - gone), lift: tile.lift, glaze: tile.glaze,
                coat: tile.coat, turn: tile.turn)
        }
    }

    /// When a quiet phone's board fires, on its own clock: never before the finish's wave has
    /// passed.
    static func fireTime(_ fireAt: Double) -> Double { max(fireAt, start + waveLength(spread)) }

    /// A board this phone does not stage (a quiet phone, or a room with no titles to say), `since`
    /// seconds after the last letter landed: bisque from the finish until `fireAt` (nil: not yet),
    /// then fired into its rest.
    static func quiet(
        board: Board, since: Double, fireAt: Double?, glazes: [Int: [String]], owner: [Int: String],
        reduced: Bool
    ) -> [Tile] {
        guard let fireAt, since >= fireTime(fireAt) else {
            return finish(board: board, since: since, reduced: reduced)
        }
        return fired(
            board: board, since: since - fireTime(fireAt), spread: spread, landed: [:], glazes: glazes,
            owner: owner, reduced: reduced)
    }

    /// Whether a quiet board has fired and let go: only the titles' tiles are left, as at rest.
    static func over(since: Double, fireAt: Double?, spread: Double) -> Bool {
        guard let fireAt else { return false }
        return since >= fireTime(fireAt) + firedLength(spread)
    }

    /// Whether the room's own board blooms in no one's colour now: from a finish this phone saw
    /// land, with the endgame on it, until the kiln has fired and let go. The bisque covers the
    /// board, and a colour under it would show between the tiles and ahead of the wave.
    static func plainBloom(live: Bool, endgame: Bool, released: Bool) -> Bool {
        live && endgame && !released
    }

    // MARK: - On a staging phone

    /// The stage's board at `t` on the reveal's clock: the finish's wave if it is still moving
    /// (`finishAt` the last letter on this clock; nil for Play again, bisque from the start), the
    /// clay with each landed title glazed and the card's own squares lifted over it, then under the
    /// closing line the rest fired.
    static func staging(
        board: Board, seq: R.Sequence, pos: R.Position, t: Double, finishAt: Double?,
        owner: [Int: String], reduced: Bool
    ) -> [Tile] {
        let reveals = seq.cards.filter { $0.kind == .reveal }
        let all = resting(reveals)
        if let closing = seq.cards.first(where: { $0.kind == .closing }),
            t >= closing.start + closingAfter
        {
            return fired(
                board: board, since: t - closing.start - closingAfter, spread: spread * closingSpread,
                landed: all, glazes: all, owner: owner, reduced: reduced)
        }
        if pos.phase == .rest { return clay(board, landed: all, lifted: []) }
        if let finishAt, finishing(since: t - finishAt) {
            return finish(board: board, since: t - finishAt, reduced: reduced)
        }
        let landed = resting(
            reveals.filter { card in
                guard let i = seq.cards.firstIndex(of: card) else { return false }
                return i < pos.index || (i == pos.index && pos.phase == .gap)
            })
        guard pos.phase == .card, let card = pos.card, card.kind == .reveal, let deed = card.step(.deed),
            t >= deed.start
        else { return clay(board, landed: landed, lifted: []) }
        let lifted = Set(card.cells)
        let out = EndgameAnimals.tileOut(card, t: t, reduced: reduced)
        let up = R.tiles(seq: seq, pos: pos, t: t, reduced: reduced).map { tile in
            // The deed's last tile is the animal's clay: it goes as the animal comes.
            let k = tile.cell == out.cell ? out.amount : 1
            return Tile(
                cell: tile.cell, opacity: tile.opacity * k, lift: tile.lift,
                glaze: k < 1 ? 0 : tile.glaze, coat: tile.who.isEmpty ? nil : .people(tile.who),
                turn: tile.turn)
        }
        return clay(board, landed: landed, lifted: lifted) + up.sorted { $0.lift < $1.lift }
    }

    /// The clay board: every square flush, a landed title's squares glazed in its people's colours,
    /// the blocks in ink, the rest bisque; `lifted` squares are left to the card's own tiles.
    private static func clay(_ board: Board, landed: [Int: [String]], lifted: Set<Int>) -> [Tile] {
        (0..<board.count).compactMap { cell in
            guard !lifted.contains(cell) else { return nil }
            let coat: Coat? =
                landed[cell].map(Coat.people) ?? (board.blocks.contains(cell) ? .ink : nil)
            return Tile(cell: cell, opacity: 1, lift: 0, glaze: coat == nil ? 0 : 1, coat: coat, turn: 0)
        }
    }

    private static func resting(_ cards: [R.Card]) -> [Int: [String]] {
        var out: [Int: [String]] = [:]
        for card in cards where !card.userIds.isEmpty {
            for cell in card.cells { out[cell] = card.userIds }
        }
        return out
    }

    // MARK: - The board's light

    /// How far the stage steps the board back: the whole board, and the sockets of a card's own
    /// squares while its tiles are up. Under the closing line the board comes back up, so its
    /// wave is seen.
    struct Light: Equatable, Sendable {
        let board: Double
        let socket: Double
        let own: Set<Int>
        static let none = Light(board: 0, socket: 0, own: [])
    }

    static func veil(seq: R.Sequence, pos: R.Position, t: Double, reduced: Bool) -> Light {
        switch pos.phase {
        case .lead: return Light(board: dim, socket: dim, own: [])
        case .rest: return .none
        case .card, .gap: break
        }
        guard let card = pos.card else { return .none }
        if card.kind == .closing {
            let up = R.fade(t - card.start, 0, 0.6, reduced)
            return Light(board: dim * (1 - up), socket: 0, own: [])
        }
        let deeper = pos.step == .beat && !reduced ? dim + (1 - dim) * 0.15 * pos.progress : dim
        let gone = pos.phase == .gap ? (reduced ? 0 : 1 - R.easeOut(pos.progress * 1.4)) : 1
        let socket: Double
        if pos.phase == .gap {
            socket = dim + (Self.socket - dim) * gone
        } else if let deed = card.step(.deed), t >= deed.start {
            socket = Self.socket
        } else {
            socket = deeper
        }
        return Light(board: deeper, socket: socket, own: Set(card.cells))
    }

    typealias R = EndgameTitlesReveal

    private static func clamp01(_ x: Double) -> Double { min(1, max(0, x)) }
}
