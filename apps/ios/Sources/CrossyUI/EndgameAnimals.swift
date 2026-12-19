// The titles' porcelain animals (owner ruling 2026-12-19, design/post-game/ENDGAME.md 5.9), one for
// each of the 28 kinds, rendered once in Blender (docs/design/titles/animals/fable) and shipped as
// stills in Resources/Animals.xcassets (scripts/animals/catalog.sh): per kind its bisque, where the
// glaze lies (mask), how deep it runs (shade), its satin (sheen), its shadow, and the thrown sheet,
// 30 bisque frames of a tile pulled up into the figure on a wheel. The ink-dot eyes only.
//
// What each wears: one person's title their colour; a shared title every named person's, in equal
// bands across the figure, each run a little into the next; the room's moment everyone's; the veto
// no one's, bisque. The arrival is Thrown: the deed's last tile is pulled up into the animal,
// turning, and at the name the glaze runs down it. A title with no squares brings its own spare
// tile, in the caption band beside its name. At rest each animal stands at four fifths size on the
// free black square nearest its deed (nearest the middle for a title with no squares), never over a
// letter; with no black square free, on a shelf under the board.
//
// The Marquee (the titles after the finish, ruling of the same day) bills them rarest first: the
// reveal plays the rarest last, so the Marquee reads it back to front. On a phone, the lead and
// "+N" for the rest.
//
// Pure, but for `EndgameAnimalStills`, which reads the catalog.

import CrossyProtocol
import Foundation
import ImageIO

#if canImport(UIKit)
    import UIKit
#elseif canImport(AppKit)
    import AppKit
#endif

enum EndgameAnimals {
    enum Wears: String, Sendable { case one, shared, room, nobody }

    struct Kind: Equatable, Sendable {
        let animal: String
        let wears: Wears
        /// Whether its title has squares to throw it from; one without brings a spare tile.
        let squares: Bool
        /// Where the glaze lies across the still, as fractions of its width: the span its bands are
        /// cut over.
        let glazed: ClosedRange<Double>
    }

    /// The stills of one kind, and the catalog's name for each: `<kind>-<part>`.
    enum Part: String, CaseIterable, Sendable { case bisque, mask, shade, sheen, shadow, thrown }

    /// A still is 1.6 squares across, centred on the square; the figure's foot is here in it.
    static let frame = 1.6
    static let foot = (x: 0.5, y: 0.6554)
    static let thrown = (frames: 30, columns: 6, rows: 5, px: 256)
    /// How low in its square a figure's foot stands: on stage, and at rest, smaller and lower so it
    /// stays inside the black square it stands on.
    static let sit = 0.12
    static let restSit = 0.3
    static let restScale = 0.8

    /// The manifest of the render (manifest.json), by kind.
    static let kinds: [String: Kind] = [
        "sprinter": Kind(animal: "hare", wears: .one, squares: true, glazed: 0.237...0.7904),
        "headliner": Kind(animal: "peacock", wears: .one, squares: true, glazed: 0.25...0.7878),
        "ice-breaker": Kind(animal: "penguin", wears: .one, squares: true, glazed: 0.2839...0.7292),
        "can-opener": Kind(animal: "crab", wears: .one, squares: true, glazed: 0.2148...0.776),
        "saboteur": Kind(animal: "cat", wears: .one, squares: true, glazed: 0.3477...0.6445),
        "proofreader": Kind(animal: "owl", wears: .one, squares: true, glazed: 0.3216...0.6888),
        "referee": Kind(animal: "zebra", wears: .one, squares: true, glazed: 0.2565...0.7318),
        "house-sitter": Kind(animal: "hen", wears: .one, squares: true, glazed: 0.2708...0.7331),
        "bloodhound": Kind(animal: "hound", wears: .one, squares: true, glazed: 0.2604...0.7305),
        "closer": Kind(animal: "tortoise", wears: .one, squares: true, glazed: 0.375...0.7083),
        "safecracker": Kind(animal: "squirrel", wears: .one, squares: true, glazed: 0.293...0.7292),
        "cavalry": Kind(animal: "horse", wears: .one, squares: true, glazed: 0.2708...0.7266),
        "seesaw": Kind(animal: "dachshund", wears: .shared, squares: true, glazed: 0.2148...0.7839),
        "pillow-fight": Kind(animal: "goose", wears: .shared, squares: true, glazed: 0.3216...0.7461),
        "jinx": Kind(animal: "parrot", wears: .shared, squares: true, glazed: 0.3555...0.6419),
        "potluck": Kind(animal: "pelican", wears: .shared, squares: true, glazed: 0.2396...0.7878),
        "hinge": Kind(animal: "butterfly", wears: .one, squares: true, glazed: 0.2214...0.763),
        "dominoes": Kind(animal: "ladybird", wears: .one, squares: true, glazed: 0.2565...0.793),
        "all-hands": Kind(animal: "octopus", wears: .room, squares: true, glazed: 0.2109...0.7878),
        "hunt": Kind(animal: "pig", wears: .room, squares: true, glazed: 0.2383...0.7565),
        "second-wind": Kind(animal: "whale", wears: .room, squares: true, glazed: 0.25...0.7917),
        "slow-cooker": Kind(animal: "snail", wears: .room, squares: false, glazed: 0.388...0.7266),
        "blitz": Kind(animal: "roadrunner", wears: .room, squares: false, glazed: 0.2266...0.7734),
        "rush-hour": Kind(animal: "bee", wears: .room, squares: true, glazed: 0.2305...0.7214),
        "wave": Kind(animal: "caterpillar", wears: .room, squares: true, glazed: 0.2122...0.7826),
        "slow-burn": Kind(animal: "camel", wears: .room, squares: false, glazed: 0.2305...0.7682),
        "full-house": Kind(animal: "chicks", wears: .room, squares: false, glazed: 0.2305...0.7682),
        "veto": Kind(animal: "ram", wears: .nobody, squares: false, glazed: 0.2435...0.7331),
    ]

    // MARK: - What each wears

    /// Whose colours an animal is glazed in: the people its title names, in their order; the room's
    /// moment everyone's; the veto no one's.
    static func wears(kind: String?, userIds: [String], cast: [String]) -> [String] {
        if let kind, kinds[kind]?.wears == .nobody { return [] }
        return userIds.isEmpty ? cast : userIds
    }

    static func wears(_ title: EndgameTitle, cast: [String]) -> [String] {
        wears(kind: title.kind, userIds: title.userIds, cast: cast)
    }

    /// How much of each band's colour lies at `x` across the glazed span (0 its left edge, 1 its
    /// right): equal bands, each run a little into the next over `soft` of the span, as two dips do.
    static func bandWeights(at x: Double, count: Int, soft: Double = 0.07) -> [Double] {
        guard count > 1 else { return count == 1 ? [1] : [] }
        func edge(_ at: Double) -> Double { min(1, max(0, (x - at) / soft + 0.5)) }
        return (0..<count).map { i in
            let lo = i == 0 ? 1 : edge(Double(i) / Double(count))
            let hi = i == count - 1 ? 0 : edge(Double(i + 1) / Double(count))
            return lo - hi
        }
    }

    // MARK: - Where each rests

    enum Spot: Hashable, Sendable {
        /// A black square on the board.
        case block(Int)
        /// A place on the shelf under the board, left to right.
        case shelf(Int)
    }

    /// Where each title's animal stands at rest (vectors/endgame/titles/rest-spots.json), in the
    /// order the titles played: nil for a title of a kind with no animal here, which takes nothing.
    /// Every title with squares first, in order, aiming at its deed's last square; then every title
    /// with none, aiming at the board's middle. Each takes the nearest free black square, centre to
    /// centre, a tie going to the lower square; with none free, the next place on the shelf.
    static func rest(deeds: [[Int]?], cols: Int, rows: Int, blocks: Set<Int>) -> [Spot?] {
        let width = max(1, cols)
        var free = blocks.sorted()
        var shelf = 0
        var out = [Spot?](repeating: nil, count: deeds.count)
        // Centres in doubled square units, so they stay whole: the middle is (cols, rows).
        func centre(_ c: Int) -> (Int, Int) { (2 * (c % width) + 1, 2 * (c / width) + 1) }
        let passes = [
            deeds.indices.filter { deeds[$0].map { !$0.isEmpty } == true },
            deeds.indices.filter { deeds[$0]?.isEmpty == true },
        ]
        for i in passes.joined() {
            let aim = deeds[i]!.last.map(centre) ?? (cols, rows)
            func far(_ b: Int) -> Int {
                let (x, y) = centre(b)
                return (x - aim.0) * (x - aim.0) + (y - aim.1) * (y - aim.1)
            }
            if let best = free.min(by: { (far($0), $0) < (far($1), $1) }) {
                free.removeAll { $0 == best }
                out[i] = .block(best)
            } else {
                out[i] = .shelf(shelf)
                shelf += 1
            }
        }
        return out
    }

    /// A title's animal at rest: which title (its index in the order they played), where it stands
    /// and whose colours it wears.
    struct Resting: Equatable, Sendable {
        let index: Int
        let kind: String
        let spot: Spot
        let wears: [String]

        func draw(opacity: Double) -> EndgameAnimalDraw {
            EndgameAnimalDraw(
                kind: kind, place: .rest(spot), wears: wears, glaze: 1, frame: nil, shadow: 1,
                opacity: opacity)
        }
    }

    /// Every animal at rest, for the titles in the order they played. A title of a kind this build
    /// has no animal for stands nowhere and takes no square.
    static func resting(_ said: [EndgameTitleSaid], board: EndgameFiring.Board, cast: [String]) -> [Resting] {
        let spots = rest(
            deeds: said.map { kinds[$0.title.kind] == nil ? nil : $0.title.cells }, cols: board.cols,
            rows: board.rows, blocks: board.blocks)
        return zip(said.indices, spots).compactMap { i, spot in
            spot.map {
                Resting(index: i, kind: said[i].title.kind, spot: $0, wears: wears(said[i].title, cast: cast))
            }
        }
    }

    // MARK: - The Marquee

    /// The titles as the Marquee bills them, as indices into the order they played: rarest first.
    static func marquee(count: Int) -> [Int] { Array((0..<max(0, count)).reversed()) }

    /// On a phone: the lead title, and the rest behind "+N".
    static func marqueeOnPhone(count: Int) -> (lead: Int?, more: [Int]) {
        let order = marquee(count: count)
        return (order.first, Array(order.dropFirst()))
    }

    // MARK: - The arrival

    /// After the deed's last tile has lifted, the animal is thrown from it over this long.
    static let riseAfter = 0.3
    static let riseFor = 0.95
    /// The tile goes as the animal comes, over this share of the throw.
    static let tileGoes = 0.3
    /// At the name the glaze runs down it over this long, and it settles once.
    static let pour = 0.42
    static let landAt = 0.3

    /// The squares of a card, each once, in the order the title lists them.
    private static func cells(_ card: EndgameTitlesReveal.Card) -> [Int] {
        var seen = Set<Int>()
        return card.cells.filter { seen.insert($0).inserted }
    }

    /// The share of the last start in a sweep of `n` squares, as the reveal paces its lift and glaze.
    private static func last(_ n: Int, step: Double, most: Double) -> Double {
        n <= 1 ? 0 : Double(n - 1) * min(step, most / Double(n - 1))
    }

    private static func riseAt(_ card: EndgameTitlesReveal.Card) -> Double? {
        guard let deed = card.step(.deed) else { return nil }
        return deed.start + last(cells(card).count, step: 0.12, most: 0.9) + riseAfter
    }

    private static func pourAt(_ card: EndgameTitlesReveal.Card) -> Double? {
        guard let landing = card.landing else { return nil }
        return landing.start + last(cells(card).count, step: 0.05, most: 0.3)
    }

    /// The deed's last tile as its animal comes: which square, and how much of its tile is left.
    static func tileOut(_ card: EndgameTitlesReveal.Card, t: Double, reduced: Bool) -> (cell: Int?, amount: Double) {
        guard let kind = card.titleKind, kinds[kind] != nil, let on = cells(card).last,
            let at = riseAt(card)
        else { return (nil, 1) }
        if reduced {
            guard let deed = card.step(.deed) else { return (on, 1) }
            return (on, 1 - EndgameTitlesReveal.fade(t - deed.start, 0, 0.45, false))
        }
        let r = (t - at) / riseFor
        return (on, r <= 0 ? 1 : 1 - EndgameTitlesReveal.easeOut(r / tileGoes))
    }

    /// An animal on the stage at a moment.
    struct Pose: Equatable, Sendable {
        let kind: String
        /// The square it stands on; nil for a title with no squares, on its spare tile in the band.
        let cell: Int?
        /// A thrown frame, 0 to 29, while it comes up; nil once it stands.
        let frame: Int?
        /// How far the glaze has run down it, 0 bisque to 1.
        let glaze: Double
        let shadow: Double
        let opacity: Double
        /// Its one settle at the name, about its foot.
        let sx: Double
        let sy: Double
    }

    /// The card's animal now, or nil before it is thrown and for a kind with no animal.
    static func onStage(
        _ card: EndgameTitlesReveal.Card, pos: EndgameTitlesReveal.Position, t: Double, reduced: Bool
    ) -> Pose? {
        guard card.kind == .reveal, let kind = card.titleKind, kinds[kind] != nil,
            let deed = card.step(.deed), let at = riseAt(card), let pourAt = pourAt(card)
        else { return nil }
        let squares = !cells(card).isEmpty
        let rise = squares ? at : deed.start + riseAfter
        let gone = pos.phase == .gap ? (reduced ? 0 : 1 - EndgameTitlesReveal.easeOut(pos.progress * 1.4)) : 1
        let on = squares ? cells(card).last : nil
        if reduced {
            let up = EndgameTitlesReveal.fade(t - deed.start, 0, 0.45, false)
            guard up > 0 else { return nil }
            let g = t < pourAt ? 0 : EndgameTitlesReveal.fade(t - pourAt, 0, 0.3, false)
            return Pose(
                kind: kind, cell: on, frame: nil, glaze: g, shadow: 1, opacity: up * gone, sx: 1, sy: 1)
        }
        let r = (t - rise) / riseFor
        guard r > 0 else { return nil }
        let frame = r < 1 ? min(thrown.frames - 1, Int(r * Double(thrown.frames - 1) + 0.5)) : nil
        let glaze = min(1, max(0, (t - pourAt) / pour))
        let land = EndgameTitlesReveal.bump(t - pourAt - landAt, over: 0.24, up: 0.06)
        return Pose(
            kind: kind, cell: on, frame: frame, glaze: glaze, shadow: EndgameTitlesReveal.easeOut(r),
            opacity: gone, sx: 1 + 0.03 * land, sy: 1 - 0.05 * land)
    }

    /// The spare tile a title with no squares brings to the band: how far up and how much of it is
    /// left as the animal is thrown from it. Nil for a title with squares.
    static func spare(
        _ card: EndgameTitlesReveal.Card, pos: EndgameTitlesReveal.Position, t: Double, reduced: Bool
    ) -> (lift: Double, opacity: Double)? {
        guard card.kind == .reveal, let kind = card.titleKind, kinds[kind] != nil,
            cells(card).isEmpty, let deed = card.step(.deed)
        else { return nil }
        let q = t - deed.start
        guard q > 0 else { return nil }
        let gone = pos.phase == .gap ? (reduced ? 0 : 1 - EndgameTitlesReveal.easeOut(pos.progress * 1.4)) : 1
        if reduced {
            return (0, (1 - EndgameTitlesReveal.fade(q, 0, 0.45, false)) * gone)
        }
        let up = EndgameTitlesReveal.easeOut(q / EndgameFiring.rise)
        let r = (q - riseAfter) / riseFor
        let left = r > 0 ? 1 - EndgameTitlesReveal.easeOut(r / tileGoes) : 1
        return (up, min(1, up * 3) * left * gone)
    }

    /// How far an animal at rest has come in as a fired wave passes its spot, `since` the wave
    /// started.
    static func arriving(
        _ spot: Spot, board: EndgameFiring.Board, since: Double, spread: Double, reduced: Bool
    ) -> Double {
        let cell: Int
        switch spot {
        case .block(let b): cell = b
        case .shelf(let i): cell = (board.rows - 1) * board.cols + min(i, board.cols - 1)
        }
        let local = since - EndgameFiring.delay(cell, board, spread: spread, reduced: reduced)
        return EndgameTitlesReveal.fade(local, EndgameFiring.glazeAt, 0.3, reduced)
    }
}

// MARK: - The stills

/// Each kind's stills, decoded once from the catalog on first use. A thrown sheet is cut into its
/// 30 frames.
final class EndgameAnimalStills: @unchecked Sendable {
    static let shared = EndgameAnimalStills()

    struct Stills {
        let bisque: CGImage
        let mask: CGImage
        let shade: CGImage
        let sheen: CGImage
        let shadow: CGImage
    }

    private let lock = NSLock()
    private var stills: [String: Stills] = [:]
    private var frames: [String: [CGImage]] = [:]
    private var missing: Set<String> = []

    func stills(_ kind: String) -> Stills? {
        lock.lock()
        defer { lock.unlock() }
        if let s = stills[kind] { return s }
        guard !missing.contains(kind), EndgameAnimals.kinds[kind] != nil,
            let bisque = Self.image(kind, .bisque), let mask = Self.image(kind, .mask),
            let shade = Self.image(kind, .shade), let sheen = Self.image(kind, .sheen),
            let shadow = Self.image(kind, .shadow)
        else {
            missing.insert(kind)
            return nil
        }
        let s = Stills(bisque: bisque, mask: mask, shade: shade, sheen: sheen, shadow: shadow)
        stills[kind] = s
        return s
    }

    func frame(_ kind: String, _ index: Int) -> CGImage? {
        lock.lock()
        defer { lock.unlock() }
        if frames[kind] == nil, let sheet = Self.image(kind, .thrown) {
            let t = EndgameAnimals.thrown
            let side = sheet.width / t.columns
            frames[kind] = (0..<t.frames).compactMap { i in
                sheet.cropping(
                    to: CGRect(x: (i % t.columns) * side, y: (i / t.columns) * side, width: side, height: side))
            }
        }
        guard let all = frames[kind], all.indices.contains(index) else { return nil }
        return all[index]
    }

    private static func image(_ kind: String, _ part: EndgameAnimals.Part) -> CGImage? {
        guard let data = data("\(kind)-\(part.rawValue)"),
            let source = CGImageSourceCreateWithData(data as CFData, nil)
        else { return nil }
        return CGImageSourceCreateImageAtIndex(
            source, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary)
    }

    /// A data set from the compiled catalog, or, where the catalog is not compiled (a SwiftPM test
    /// host), the file the data set holds.
    private static func data(_ name: String) -> Data? {
        #if canImport(UIKit) || canImport(AppKit)
            if let asset = NSDataAsset(name: name, bundle: .module) { return asset.data }
        #endif
        if let url = Bundle.module.url(
            forResource: name, withExtension: "webp", subdirectory: "Animals.xcassets/\(name).dataset")
        {
            return try? Data(contentsOf: url)
        }
        return nil
    }
}
