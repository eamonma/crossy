// Synthetic rooms for the endgame surface: invented people, repo-shaped puzzles, seeded play, in
// the shapes the two routes send (GET /games/{id}/keystrokes and /picks). They feed the pacing
// tests and the review lab (-endgameLab), and stand in for a backend there. A port of the web's
// apps/web/src/demo/endgameFixtures.ts, same seeds and same simulator.
//
// Everything in this file is fixture, never product. The product derives nothing: which keystroke
// finished a word, which moments matter and which sentences apply all arrive from the server
// (design/post-game/ENDGAME.md). Here there is no server, so this file plays its part with a small
// simulator, a projection to the keystrokes shape and a handful of hand-rolled picks whose facts
// are counted from the simulated log. None of it is the picker, and none of its numbers are the
// picker's. The answers below are synthetic grids written for this file, not a solution read from
// anywhere (INV-6 is a property of the live wire).

import CrossyProtocol
import Foundation

/// A word of the grid, as the room's clue book holds it.
public struct EndgameWord: Sendable, Equatable {
    public let clue: EndgameClue
    public let cells: [Int]
    /// Clue prose, when the puzzle carries it.
    public let text: String?

    public init(clue: EndgameClue, cells: [Int], text: String? = nil) {
        self.clue = clue
        self.cells = cells
        self.text = text
    }
}

/// A person in a room, as the roster holds them.
public struct EndgameMember: Sendable, Equatable {
    public let userId: String
    public let name: String
    /// The wire colour, `#RRGGBB`.
    public let wireColor: String

    public init(userId: String, name: String, wireColor: String) {
        self.userId = userId
        self.name = name
        self.wireColor = wireColor
    }
}

public struct EndgameFixture: Sendable {
    public let key: String
    /// What this room is for, shown in the lab.
    public let note: String
    public let name: String
    public let puzzle: GridPuzzle
    public let words: [EndgameWord]
    public let members: [EndgameMember]
    public let keystrokes: EndgameKeystrokes
    public let picks: [EndgamePick]
    /// The finished board's letters, as the game view holds them.
    public let letters: [Int: String]
    /// The wall clock's span from the first keystroke to the last, in seconds: the solve clock's
    /// duration plus every sitting gap it collapses (D29). What the server's `solveTimeSeconds`
    /// measures, for a demo room's stats.
    public let wallSeconds: Double
    /// The sittings the keystrokes fall into (D29), what the server's `sittingCount` counts.
    public let sittingCount: Int
    /// The titles the picks route carries for it (EndgameTitleFixtures); none for most rooms.
    public internal(set) var titles: [EndgameTitle] = []
    /// What everyone was like, as the route carries it (PersonalityFixtures); none where one person
    /// placed every square.
    public internal(set) var personalities: [EndgamePersonality] = []
}

public enum EndgameFixtures {
    /// Every room, built once.
    public static let all: [EndgameFixture] = build().map { room in
        var titled = room
        titled.titles = EndgameTitleFixtures.titles(for: room)
        titled.personalities = PersonalityFixtures.people(for: room)
        return titled
    }

    public static func room(_ key: String) -> EndgameFixture {
        all.first { $0.key == key } ?? all[0]
    }

    /// A room as a server sent it, for the lab's `-endgameWire`: the two routes' bodies read by
    /// the real decoders (`EndgameWire`), on the puzzle of the fixture room `base` names. The file
    /// is `{ "base", "name", "members": [{ "userId", "name", "wireColor" }], "keystrokes",
    /// "picks" }`, the last two exactly the routes' bodies. Nil when any part does not read.
    public static func wired(_ data: Data) -> EndgameFixture? {
        guard let file = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
            let base = file["base"] as? String, let from = all.first(where: { $0.key == base }),
            let rawMembers = file["members"] as? [[String: String]],
            let rawKeys = file["keystrokes"], let rawPicks = file["picks"],
            let keyData = try? JSONSerialization.data(withJSONObject: rawKeys),
            let pickData = try? JSONSerialization.data(withJSONObject: rawPicks),
            let keystrokes = EndgameWire.readKeystrokes(keyData),
            let picks = EndgameWire.readPicks(pickData)
        else { return nil }
        var letters: [Int: String] = [:]
        for e in keystrokes.events { letters[e.cell] = e.value }
        return EndgameFixture(
            key: "wire", note: "A room read from the wire", name: file["name"] as? String ?? from.name,
            puzzle: from.puzzle, words: from.words,
            members: rawMembers.compactMap { m in
                guard let id = m["userId"], let name = m["name"], let color = m["wireColor"]
                else { return nil }
                return EndgameMember(userId: id, name: name, wireColor: color)
            },
            keystrokes: keystrokes, picks: picks, letters: letters,
            wallSeconds: keystrokes.durationSeconds, sittingCount: 1)
    }

    // MARK: - Grids

    struct Solved {
        let puzzle: GridPuzzle
        let across: [EndgameWord]
        let down: [EndgameWord]
        /// Cell to answer. A rebus square holds more than one character.
        var answers: [Int: String]
    }

    /// A grid from row strings: `#` is a block, anything else is that square's answer.
    static func fromRows(_ rows: [String], texts: [String: String] = [:]) -> Solved {
        let cols = rows.first?.count ?? 0
        var blocks = Set<Int>()
        var answers: [Int: String] = [:]
        for (r, row) in rows.enumerated() {
            for (c, ch) in row.enumerated() {
                let cell = r * cols + c
                if ch == "#" { blocks.insert(cell) } else { answers[cell] = String(ch) }
            }
        }
        let height = rows.count
        var numbers: [Int: Int] = [:]
        var across: [EndgameWord] = []
        var down: [EndgameWord] = []
        var n = 0
        for r in 0..<height {
            for c in 0..<cols {
                let i = r * cols + c
                if blocks.contains(i) { continue }
                let startsAcross =
                    (c == 0 || blocks.contains(i - 1)) && c + 1 < cols && !blocks.contains(i + 1)
                let startsDown =
                    (r == 0 || blocks.contains(i - cols)) && r + 1 < height
                    && !blocks.contains(i + cols)
                if !startsAcross && !startsDown { continue }
                n += 1
                numbers[i] = n
                if startsAcross {
                    var cells: [Int] = []
                    var cc = c
                    var ii = i
                    while cc < cols && !blocks.contains(ii) {
                        cells.append(ii)
                        cc += 1
                        ii += 1
                    }
                    across.append(
                        EndgameWord(
                            clue: EndgameClue(number: n, direction: .across), cells: cells,
                            text: texts["\(n)A"]))
                }
                if startsDown {
                    var cells: [Int] = []
                    var rr = r
                    var ii = i
                    while rr < height && !blocks.contains(ii) {
                        cells.append(ii)
                        rr += 1
                        ii += cols
                    }
                    down.append(
                        EndgameWord(
                            clue: EndgameClue(number: n, direction: .down), cells: cells,
                            text: texts["\(n)D"]))
                }
            }
        }
        let puzzle = GridPuzzle(
            rows: height, cols: cols, blocks: blocks, circles: [], numbers: numbers)
        return Solved(puzzle: puzzle, across: across, down: down, answers: answers)
    }

    /// The 5 by 5 starter, the one repo puzzle with real clue text.
    static let starter5 = fromRows(
        ["#DASH", "FORCE", "ANGEL", "SOUND", "TREE#"],
        texts: [
            "1A": "Sprint", "5A": "May the ___ be with you", "6A": "Winged figure",
            "7A": "Noise", "8A": "Oak or pine", "1D": "Blood ___", "2D": "Bicker",
            "3D": "Part of a play", "4D": "Grasped", "5D": "Speedy",
        ])

    /// Clue prose for the mosaic board, so a word's view has a clue to set as its title: every
    /// word carries one, and among them the worst a real puzzle sends, two clues of over 120
    /// characters, a blank, straight quotes, a cross-reference and one word. The downs' answers
    /// are noise, so their clues only read like clues. Fixture prose, written for this file.
    static let mosaicClues: [String: String] = [
        "1A": "Flat-topped hill of the Southwest",
        "5A": "\"The final frontier,\" per Captain Kirk",
        "10A": "What embers do after the fire dies down",
        "14A": "Halo-like air about a person",
        "15A": "Brief flash of light",
        "16A": "Sign gas",
        "17A": "Nymph who could only repeat what others said",
        "18A": "Charles and Ray, of molded plywood fame",
        "19A": "Weaver's frame",
        "20A": "Charged particle",
        "21A": "Spheres in a planetarium",
        "22A": "Shade tree on a village green",
        "24A": "Veto",
        "25A":
            "Enormous system of stars, gas, dust and dark matter, all bound together by gravity, "
            + "such as Andromeda or our own Milky Way",
        "26A": "Path around the sun",
        "28A": "Half of a famous design duo, without its last letter",
        "31A": "See 17-Across",
        "32A": "Cloud where stars are born",
        "33A": "What a balloon holds",
        "34A": "Twinkler in a nursery rhyme",
        "35A": "Visitor with a tail",
        "36A": "Skyward",
        "37A": "It waxes and wanes",
        "38A": "Choral club",
        "39A": "Greek letter after lambda",
        "41A": "___ module (Apollo lander)",
        "43A": "Solo in an opera",
        "44A": "Something precious",
        "45A": "Carl Sagan series of 1980",
        "46A": "Sol",
        "47A": "Moon, in Latin",
        "48A": "Move without effort",
        "49A": "Shooting star",
        "51A": "\"I see!\"",
        "52A": "Curve of a rainbow",
        "54A": "October birthstone",
        "55A": "It may be tranquil on the moon",
        "58A": "Butte's bigger cousin",
        "60A": "Of the ear",
        "62A": "Soft light",
        "63A": "Glow before a migraine, maybe",
        "64A": "Plateaus",
        "65A": "Bright tube in a diner window",
        "66A": "Canyon reply",
        "67A": "Group of judges, or a flat board",
        "68A": "Appear large and close",
        "1D": "Old monogram on a steamer trunk",
        "2D": "Prefix for a European-American alliance",
        "3D": "Initials on a vintage observatory chart",
        "4D": "Sound of wonder, stretched out",
        "5D":
            "Molded plywood lounge chair whose designers also made a short film that zooms out "
            + "from a picnic blanket by powers of ten to the edge of the known universe and back "
            + "again, as a run of letters",
        "6D": "Moon map's label, in a made-up script",
        "7D": "Code name for a 1960s lunar mapping probe, as stamped on its crate",
        "8D": "Cosmic acronym in a lab notebook",
        "9D": "Observatory call sign",
        "10D": "Catalog number for a faint galaxy",
        "11D": "Lion in the night sky",
        "12D": "What a planetarium dome says when the lights go out, roughly",
        "13D": "Radio telescope's designation",
        "21D": "See 25-Across",
        "23D": "Long vowel sound from a crowd watching fireworks",
        "25D": "Brand on a space-age kitchen clock",
        "27D": "Part of a star chart's legend",
        "28D": "Water, to Pierre",
        "29D": "Mission patch lettering, scrambled",
        "30D": "Title before a surname, briefly",
        "32D": "Reference code on a stellar spectrum",
        "34D": "Sounds of a crowd at a launch",
        "37D": "Model number of a Panton chair in a catalog",
        "38D": "Serial on a lunar rover's wheel",
        "40D": "Thurman of film",
        "42D": "Abbreviation on a ship's log",
        "43D": "Label on a rocket stage",
        "44D": "Goo, in a comic",
        "45D": "Part number on an Eames shell chair",
        "47D": "Left and right, briefly",
        "50D": "Oil, in a recipe shorthand",
        "53D": "Base for a night under the stars",
        "55D": "Code on a sleeper car ticket",
        "56D": "Owl's call, written out",
        "57D": "Awning maker's abbreviation",
        "59D": "Sir, in a short note",
        "61D": "Union of European astronomers, for short",
        "62D": "Network letters on a science channel",
    ]

    /// The ratified 15 by 15 mosaic board, with one square promoted to a rebus entry.
    static let rebusCell = 49
    static let mosaic15: Solved = {
        var solved = fromRows(
            [
                "MESA#SPACE#GLOW", "AURA#GLEAM#NEON", "ECHO#EAMES#LOOM", "ION#ORBS#ELM#NO",
                "###GALAXY#ORBIT", "EAME#OWL#NEBULA", "AIR#STAR#COMET#", "UP#MOON#GLEE#MU",
                "#LUNAR#ARIA#GEM", "COSMOS#SUN#LUNA", "GLIDE#METEOR###", "AH#ARC#OPAL#SEA",
                "MESA#AURAL#GLOW", "AURA#MESAS#NEON", "ECHO#PANEL#LOOM",
            ], texts: mosaicClues)
        if let letter = solved.answers[rebusCell] { solved.answers[rebusCell] = letter + "RB" }
        return solved
    }()

    /// A synthetic 21 by 21, the 441-square worst case: eleven authored rows and their rotation,
    /// filled across from a small word bank. Its downs are noise.
    static let grid21: Solved = {
        let top = [
            "....#.....#....#.....", "....#.....#....#.....", ".........#.....#.....",
            "...#....#......#.....", "###....#.....#.......", ".....#....#....###...",
            "....#.....#.....#....", "...#.....#....#......", "......#....#.....#...",
            "....#....#.......#...", "...#.....#.#.....#...",
        ]
        let bank: [Int: [String]] = [
            3: "SUN ORB ARC SKY RAY GAS ION DOT POD JET HUB ERA".split(separator: " ").map(String.init),
            4: "MOON STAR MARS NOVA HALO RING DUSK DAWN BEAM CONE DOME TILE GRID FORM LINE TONE WAVE ZOOM DISC LAMP GLOW CORE AXIS APEX FLUX NEON ATOM LENS"
                .split(separator: " ").map(String.init),
            5: "ORBIT COMET VENUS PLUTO SOLAR LUNAR SPACE CHAIR EAMES CURVE SHELL MOULD GLASS STEEL PANEL PRISM LIGHT SHADE SHAPE COLOR TEMPO PULSE RADAR LASER ROBOT PROBE ALIEN QUARK"
                .split(separator: " ").map(String.init),
            6: "PLANET ROCKET SATURN PANTON MODULE COSMOS".split(separator: " ").map(String.init),
            7: "JUPITER MERCURY CAPSULE ECLIPSE".split(separator: " ").map(String.init),
            9: "SATELLITE SPACESHIP".split(separator: " ").map(String.init),
        ]
        let pattern = top + top.prefix(10).reversed().map { String($0.reversed()) }
        var used: [Int: Int] = [:]
        let filled = pattern.map { row -> String in
            var out = ""
            var run = 0
            func flush() {
                guard run > 0 else { return }
                if let words = bank[run] {
                    let n = used[run] ?? 0
                    used[run] = n + 1
                    out += words[n % words.count]
                } else {
                    out += String(repeating: "X", count: run)
                }
                run = 0
            }
            for ch in row {
                if ch == "." { run += 1 } else {
                    flush()
                    out.append(ch)
                }
            }
            flush()
            return out
        }
        return fromRows(filled)
    }()

    // MARK: - The simulator

    struct Player {
        let name: String
        /// Mean seconds of thinking before a word.
        let pace: Double
        /// Chance a word goes in with a wrong letter.
        let slip: Double
        /// Chance a wrong guess also types over letters already standing in the word.
        let stomp: Double
        /// Where on the grid this person tends to work, as fractions of height and width.
        let home: (Double, Double)
        var joinAfter: Double = 0
        /// Types a rebus square in full instead of its first letter.
        var rebus = false
    }

    struct Spec {
        let seed: UInt32
        let solved: Solved
        let players: [Player]
        /// Everyone stops typing for `seconds` once the board is `atFill` full.
        var pauses: [(atFill: Double, seconds: Double)] = []
        var eraseRate = 0.15
        var fixRate = 0.3
    }

    /// One keystroke as the session logs it: `seq` order, wall-clock milliseconds.
    struct Raw {
        let cell: Int
        let userId: String
        let value: String?
        let at: Double
    }

    /// mulberry32, bit for bit the web fixture's generator.
    struct Mulberry32 {
        var state: UInt32
        mutating func next() -> Double {
            state = state &+ 0x6D2B_79F5
            var t = state
            t = (t ^ (t >> 15)) &* (t | 1)
            t ^= t &+ ((t ^ (t >> 7)) &* (t | 61))
            return Double(t ^ (t >> 14)) / 4_294_967_296
        }
    }

    static let letters = Array("ETAOINSRHLDCUMPG").map(String.init)
    static func userId(_ index: Int) -> String { "fixture-user-\(index + 1)" }

    /// The engine comparator, restated for the fixture's own synthetic answers: ASCII
    /// uppercase, the whole answer or its first character.
    static func matches(_ solution: String, _ value: String) -> Bool {
        let s = solution.uppercased()
        let v = value.uppercased()
        return v == s || (!v.isEmpty && v == String(s.prefix(1)))
    }

    struct Key {
        let cell: Int
        let value: String?
        /// Milliseconds after the previous keystroke of this plan.
        let gap: Double
    }

    /// A seeded room. Each person is an agent with a queue of planned keystrokes, and the loop
    /// always applies the earliest keystroke in the room, so a plan made a minute ago can land on
    /// a board that has since changed. Deterministic: no clock, no system randomness.
    static func simulate(_ spec: Spec) -> [Raw] {
        var rng = Mulberry32(state: spec.seed)
        func roll() -> Double { rng.next() }
        func between(_ lo: Double, _ hi: Double) -> Double { lo + (hi - lo) * roll() }
        func choose<T>(_ list: [T]) -> T { list[Int(roll() * Double(list.count))] }
        let puzzle = spec.solved.puzzle
        let answers = spec.solved.answers
        func answer(_ cell: Int) -> String { answers[cell]! }
        let playable = answers.keys.sorted()
        let slots = (spec.solved.across + spec.solved.down).map(\.cells)
        var slotsOf: [Int: [[Int]]] = [:]
        for slot in slots { for c in slot { slotsOf[c, default: []].append(slot) } }

        var board: [Int: String] = [:]
        func right(_ cell: Int) -> Bool {
            guard let v = board[cell] else { return false }
            return matches(answer(cell), v)
        }
        func fill() -> Double {
            Double(playable.filter(right).count) / Double(playable.count)
        }
        var out: [Raw] = []
        func write(_ cell: Int, _ who: Int, _ value: String?, _ at: Double) {
            out.append(Raw(cell: cell, userId: userId(who), value: value, at: at))
            if let value { board[cell] = value } else { board[cell] = nil }
        }

        struct Agent {
            var next: Double
            var plan: [Key]
        }
        var agents = spec.players.map { p in
            Agent(next: p.joinAfter * 1000 + between(600, 5000), plan: [])
        }
        var pauses = spec.pauses.sorted { $0.atFill < $1.atFill }

        func keyGap() -> Double {
            roll() < 0.08 ? between(900, 2400) : between(130, 520)
        }
        func wrongLetter(_ cell: Int) -> String {
            var l = choose(letters)
            while l == String(answer(cell).prefix(1)) { l = choose(letters) }
            return l
        }
        func typed(_ cell: Int, _ who: Int) -> String {
            spec.players[who].rebus ? answer(cell) : String(answer(cell).prefix(1))
        }
        func near(_ who: Int, _ cell: Int) -> Double {
            let (hr, hc) = spec.players[who].home
            let r = Double(cell / puzzle.cols) / Double(puzzle.rows)
            let c = Double(cell % puzzle.cols) / Double(puzzle.cols)
            return exp(-(abs(r - hr) + abs(c - hc)) * 3.2)
        }
        func weighted<T>(_ items: [T], _ weight: (T) -> Double) -> T {
            let ws = items.map(weight)
            var left = roll() * ws.reduce(0, +)
            for (i, w) in ws.enumerated() {
                left -= w
                if left <= 0 { return items[i] }
            }
            return items[items.count - 1]
        }

        /// What the agent does next: a think time and the keystrokes that follow it.
        func decide(_ who: Int) -> (think: Double, keys: [Key])? {
            let p = spec.players[who]
            let open = slots.filter { s in s.contains { board[$0] == nil } }
            let gridFull = open.isEmpty
            let wrong = playable.filter { board[$0] != nil && !right($0) }
            let noticing = gridFull || open.count < 4 ? 1 : spec.fixRate

            if !wrong.isEmpty && roll() < noticing {
                let cell = weighted(wrong) { near(who, $0) }
                let slot = choose(slotsOf[cell] ?? [[cell]])
                if !gridFull && roll() < spec.eraseRate && slot.count >= 3 {
                    // Erase the word back to front, then write it again.
                    var keys = slot.filter { board[$0] != nil }.reversed().map {
                        Key(cell: $0, value: nil, gap: between(90, 170))
                    }
                    for (n, c) in slot.enumerated() {
                        keys.append(
                            Key(
                                cell: c, value: typed(c, who),
                                gap: n == 0 ? between(1400, 4200) : keyGap()))
                    }
                    return (between(4, 14) * 1000, keys)
                }
                return (
                    (gridFull ? between(2, 9) : between(5, 30)) * 1000,
                    [Key(cell: cell, value: typed(cell, who), gap: 0)]
                )
            }
            if gridFull { return nil }

            let slot = weighted(open) { s in
                let have = Double(s.filter { board[$0] != nil }.count) / Double(s.count)
                return near(who, s[s.count / 2]) * (0.35 + have * 2)
            }
            let have = Double(slot.filter { board[$0] != nil }.count) / Double(slot.count)
            let think = p.pace * (0.25 + roll() * 1.9) * (1.25 - have * 0.8) * 1000
            let empty = slot.filter { board[$0] == nil }
            let slips = roll() < p.slip * (1.15 - have * 0.6)
            var wrongAt = Set<Int>()
            if slips && !empty.isEmpty {
                wrongAt.insert(choose(empty))
                if empty.count > 3 && roll() < 0.35 { wrongAt.insert(choose(empty)) }
            }
            var keys: [Key] = []
            for c in slot {
                let standing = board[c] != nil
                // A wrong guess can run straight over letters already standing in the word.
                let over = slips && standing && roll() < p.stomp
                if standing && !over { continue }
                keys.append(
                    Key(
                        cell: c,
                        value: wrongAt.contains(c) || over ? wrongLetter(c) : typed(c, who),
                        gap: keys.isEmpty ? 0 : keyGap()))
            }
            return keys.isEmpty ? nil : (think, keys)
        }

        var now = 0.0
        for _ in 0..<80000 {
            if playable.allSatisfy(right) { break }
            if let pause = pauses.first, fill() >= pause.atFill {
                pauses.removeFirst()
                for i in agents.indices {
                    agents[i].plan = []
                    agents[i].next = now + pause.seconds * 1000 + between(0, 9000)
                }
                // One person breaks the silence on the mark; the rest follow.
                let breaker = Int(roll() * Double(agents.count))
                agents[breaker].next = now + pause.seconds * 1000
                continue
            }
            var who = 0
            for (i, a) in agents.enumerated() where a.next < agents[who].next { who = i }
            now = agents[who].next
            if agents[who].plan.isEmpty {
                if let d = decide(who) {
                    agents[who].plan = d.keys
                    agents[who].next = now + d.think
                } else {
                    agents[who].next = now + between(2500, 9000)
                }
                continue
            }
            let key = agents[who].plan.removeFirst()
            let standing = board[key.cell]
            // The cursor skips a square someone else has just filled with the same letter, half
            // the time.
            let same = standing != nil && standing == key.value
            if !(same && roll() < 0.5) && !(key.value == nil && standing == nil) {
                write(key.cell, who, key.value, now.rounded())
            }
            if let upcoming = agents[who].plan.first {
                agents[who].next = now + upcoming.gap
            } else {
                agents[who].next = now + between(300, 1500)
            }
        }
        return out
    }

    /// The sitting seam of DESIGN.md D29, restated for the fixture: a wall-clock gap this long
    /// between consecutive keystrokes collapses to nothing on the solve clock.
    static let sittingGapMs = 1_800_000.0

    /// The keystrokes route's projection, restated for fixtures: the solve clock from the idle
    /// collapse, `correct` from the comparator, `first` for a square's first correct entry, and
    /// one row for the first keystroke at which a word stood complete. The server's `playLog` is
    /// the law for all of this (vectors/endgame/play-log.json); the device has no such code.
    static func project(_ raw: [Raw], _ solved: Solved) -> EndgameKeystrokes {
        var active: [Double] = []
        var shift = 0.0
        for (i, e) in raw.enumerated() {
            if i > 0, e.at - raw[i - 1].at >= sittingGapMs { shift += e.at - raw[i - 1].at }
            active.append(e.at - shift)
        }
        let t0 = active.first ?? 0
        let words = solved.across + solved.down
        var wordsAt: [Int: [Int]] = [:]
        for (w, word) in words.enumerated() { for c in word.cells { wordsAt[c, default: []].append(w) } }

        var standsRight = Set<Int>()
        var owned = Set<Int>()
        var finished = Set<Int>()
        var events: [EndgameKeystroke] = []
        var rows: [EndgameFinishedRow] = []
        var clock = 0.0
        for (i, e) in raw.enumerated() {
            clock = max(clock, (active[i] - t0) / 1000)
            let correct = e.value.map { v in solved.answers[e.cell].map { matches($0, v) } ?? false }
                ?? false
            let first = correct && !owned.contains(e.cell)
            if first { owned.insert(e.cell) }
            if correct { standsRight.insert(e.cell) } else { standsRight.remove(e.cell) }
            events.append(
                EndgameKeystroke(
                    cell: e.cell, userId: e.userId, value: e.value, atSeconds: clock,
                    correct: correct, first: first))
            let done = (wordsAt[e.cell] ?? []).filter { w in
                !finished.contains(w) && words[w].cells.allSatisfy(standsRight.contains)
            }
            if !done.isEmpty {
                for w in done { finished.insert(w) }
                rows.append(EndgameFinishedRow(event: i, clues: done.map { words[$0].clue }))
            }
        }
        return EndgameKeystrokes(durationSeconds: clock, events: events, rows: rows)
    }

    // MARK: - Picks, by hand

    enum Middle { case silence, wrongLetter, writtenOver, run, check, sittingBreak }

    private static func user(_ id: String) -> EndgameJSON { .object(["user": .string(id)]) }
    private static func clue(_ c: EndgameClue) -> EndgameJSON {
        .object([
            "clue": .object([
                "number": .number(Double(c.number)), "direction": .string(c.direction.rawValue),
            ])
        ])
    }
    private static func duration(_ s: Double) -> EndgameJSON { .object(["duration": .number(s)]) }
    private static func time(_ s: Double) -> EndgameJSON { .object(["time": .number(s)]) }
    private static func count(_ n: Int) -> EndgameJSON { .object(["count": .number(Double(n))]) }
    private static func number(_ n: Int) -> EndgameJSON { .object(["number": .number(Double(n))]) }

    /// A few picks counted from a simulated log, in the wire's shape. They exist so the surface
    /// has sentences of every value type to draw; they are not the picker, apply none of its
    /// thresholds, and prove nothing about it.
    static func handPicks(
        _ raw: [Raw], _ log: EndgameKeystrokes, _ solved: Solved, _ want: [Middle]
    ) -> [EndgamePick] {
        let events = log.events
        func wordOf(_ cell: Int) -> EndgameClue? {
            (solved.across.first { $0.cells.contains(cell) }
                ?? solved.down.first { $0.cells.contains(cell) })?.clue
        }
        var picks: [EndgamePick] = []
        func add(
            _ slot: String, _ kind: String, _ at: Double, _ from: Double, _ cells: [Int],
            _ sentences: [EndgameSentence]
        ) {
            picks.append(
                EndgamePick(
                    slot: slot, kind: kind, atSeconds: at, playFromSeconds: from, cells: cells,
                    sentences: sentences))
        }
        func placedWithin(_ from: Int, _ seconds: Double) -> Int {
            events.indices.filter { i in
                i > from && events[i].first && events[i].atSeconds <= events[from].atSeconds + seconds
            }.count
        }

        // The opening: the first keystroke that writes a letter, right or wrong, in one sentence
        // lighting its square (owner ruling 2026-12-13). No first-word sentence.
        if let firstIndex = events.firstIndex(where: { $0.value != nil }),
            let firstWord = wordOf(events[firstIndex].cell)
        {
            let typed = events[firstIndex]
            add(
                "opening", "first-square", typed.atSeconds, typed.atSeconds - 2.5, [typed.cell],
                [
                    EndgameSentence(
                        key: "opening.square",
                        args: ["user": user(typed.userId), "clue": clue(firstWord)])
                ])
        }

        if want.contains(.silence) {
            var best = -1
            for i in 1..<events.count {
                let gap = events[i].atSeconds - events[i - 1].atSeconds
                let lead = best < 0 ? 0 : events[best].atSeconds - events[best - 1].atSeconds
                if gap > lead { best = i }
            }
            if best > 0, let word = wordOf(events[best].cell) {
                let breaker = events[best]
                let gap = breaker.atSeconds - events[best - 1].atSeconds
                let followed = placedWithin(best, 60)
                let erased = breaker.value == nil
                add(
                    "stall", "silence", breaker.atSeconds, breaker.atSeconds, [breaker.cell],
                    [
                        EndgameSentence(key: "silence.gap", args: ["span": duration(gap)]),
                        followed >= 3
                            ? EndgameSentence(
                                key: erased ? "silence.erasedFollowed" : "silence.nextFollowed",
                                args: [
                                    "user": user(breaker.userId), "clue": clue(word),
                                    "count": count(followed), "window": duration(60),
                                ])
                            : EndgameSentence(
                                key: erased ? "silence.erased" : "silence.next",
                                args: ["user": user(breaker.userId), "clue": clue(word)]),
                    ])
            }
        }

        if want.contains(.wrongLetter) {
            // The wrong letter that stood longest before a keystroke replaced or erased it.
            var standing: [Int: Int] = [:]
            var best: (from: Int, at: Int)?
            for (i, e) in events.enumerated() {
                if let before = standing[e.cell] {
                    let stood = e.atSeconds - events[before].atSeconds
                    let lead = best.map { events[$0.at].atSeconds - events[$0.from].atSeconds } ?? 0
                    if stood > lead { best = (before, i) }
                }
                if e.value != nil && !e.correct { standing[e.cell] = i } else { standing[e.cell] = nil }
            }
            if let found = best, let word = wordOf(events[found.at].cell) {
                let typedAt = events[found.from]
                let fixed = events[found.at]
                let own = typedAt.userId == fixed.userId
                let erased = fixed.value == nil
                // Never who typed it: the nameless form when the typist fixed their own letter.
                let second =
                    own
                    ? EndgameSentence(
                        key: erased ? "wrongLetter.erasedPlain" : "wrongLetter.replacedPlain",
                        args: [:])
                    : EndgameSentence(
                        key: erased ? "wrongLetter.erased" : "wrongLetter.replaced",
                        args: ["user": user(fixed.userId)])
                add(
                    "holdout", "wrong-letter", fixed.atSeconds, fixed.atSeconds - 2.5,
                    [fixed.cell],
                    [
                        EndgameSentence(
                            key: "wrongLetter.stood",
                            args: [
                                "clue": clue(word),
                                "span": duration(fixed.atSeconds - typedAt.atSeconds),
                            ]),
                        second,
                    ])
            }
        }

        if want.contains(.writtenOver) {
            // The go of two or more keystrokes that broke the most squares another had placed.
            struct Go {
                let by: String
                let from: Int
                var at: Int
                var cells: [Int]
            }
            var owner: [Int: String] = [:]
            var right = Set<Int>()
            var goes: [Go] = []
            for (i, e) in events.enumerated() {
                let breaks = right.contains(e.cell) && !e.correct && owner[e.cell] != e.userId
                if breaks {
                    if var go = goes.last, go.by == e.userId,
                        e.atSeconds - events[go.at].atSeconds <= 20
                    {
                        go.at = i
                        if !go.cells.contains(e.cell) { go.cells.append(e.cell) }
                        goes[goes.count - 1] = go
                    } else {
                        goes.append(Go(by: e.userId, from: i, at: i, cells: [e.cell]))
                    }
                }
                if e.first { owner[e.cell] = e.userId }
                if e.correct { right.insert(e.cell) } else { right.remove(e.cell) }
            }
            let found = goes.filter { $0.at > $0.from }.sorted {
                $0.cells.count != $1.cells.count ? $0.cells.count > $1.cells.count : $0.from < $1.from
            }.first
            if let found {
                let last = events[found.at]
                let owners = Set(found.cells.compactMap { owner[$0] })
                var again = Set<Int>()
                var restored = last.atSeconds
                for i in (found.at + 1)..<events.count {
                    let e = events[i]
                    guard found.cells.contains(e.cell) else { continue }
                    if e.correct { again.insert(e.cell) } else { again.remove(e.cell) }
                    if again.count == found.cells.count {
                        restored = e.atSeconds
                        break
                    }
                }
                let span = restored - last.atSeconds
                let n = count(found.cells.count)
                add(
                    "clash", "written-over", last.atSeconds, events[found.from].atSeconds - 1,
                    found.cells,
                    [
                        owners.count == 1
                            ? EndgameSentence(
                                key: "writtenOver.squaresOf",
                                args: ["user": user(found.by), "count": n, "owner": user(owners.first!)])
                            : EndgameSentence(
                                key: "writtenOver.squares", args: ["user": user(found.by), "count": n]),
                        EndgameSentence(
                            key: span >= 20 ? "writtenOver.wrongFor" : "writtenOver.rightAgain",
                            args: ["count": n, "span": duration(span)]),
                    ])
            }
        }

        if want.contains(.run) {
            // The 30 seconds in which one person placed the most squares.
            let placements = events.indices.filter { events[$0].first }
            var best: [Int] = []
            for (k, start) in placements.enumerated() {
                let head = events[start]
                let run = placements[k...].filter {
                    events[$0].userId == head.userId && events[$0].atSeconds <= head.atSeconds + 30
                }
                if run.count > best.count { best = Array(run) }
            }
            if best.count >= 3 {
                let head = events[best[0]]
                let tail = events[best[best.count - 1]]
                let inRun = Set(best)
                let words = log.rows.filter { inRun.contains($0.event) }.reduce(0) { $0 + $1.clues.count }
                var sentences = [
                    EndgameSentence(
                        key: "run.placed",
                        args: [
                            "user": user(head.userId), "count": count(best.count),
                            "span": duration(tail.atSeconds - head.atSeconds),
                        ])
                ]
                if words > 0 {
                    sentences.append(EndgameSentence(key: "run.finished", args: ["count": count(words)]))
                }
                add(
                    "run", "run", tail.atSeconds, head.atSeconds - 1, best.map { events[$0].cell },
                    sentences)
            }
        }

        if want.contains(.check) {
            // A check called once nine squares in ten are in place: fabricated, since the
            // simulator holds no vote. Its marked squares are the wrong letters standing then.
            let total = Double(solved.answers.count)
            var standing: [Int: Bool] = [:]
            var placed = 0
            var at = -1
            for (i, e) in events.enumerated() where at < 0 {
                let was = standing[e.cell] == true
                if was != e.correct { placed += e.correct ? 1 : -1 }
                if e.value == nil { standing[e.cell] = nil } else { standing[e.cell] = e.correct }
                if Double(placed) >= total * 0.9 { at = i }
            }
            if at >= 0 {
                let called = events[at]
                let marked = standing.filter { !$0.value }.map(\.key).sorted()
                var left = Set(marked)
                var cleared = called.atSeconds
                var i = at + 1
                while i < events.count && !left.isEmpty {
                    let e = events[i]
                    if e.correct && left.remove(e.cell) != nil { cleared = e.atSeconds }
                    i += 1
                }
                let people = Set(events.map(\.userId)).count
                var sentences =
                    people >= 2
                    ? [
                        EndgameSentence(
                            key: "check.called",
                            args: ["user": user(called.userId), "time": time(called.atSeconds)]),
                        EndgameSentence(
                            key: "check.tally",
                            args: [
                                "approvals": number(max(2, people - 1)), "electorate": number(people),
                            ]),
                    ]
                    : [EndgameSentence(key: "check.plain", args: ["time": time(called.atSeconds)])]
                if !marked.isEmpty {
                    sentences.append(
                        EndgameSentence(
                            key: "check.marked",
                            args: [
                                "count": count(marked.count),
                                "span": duration(cleared - called.atSeconds),
                            ]))
                }
                add(
                    "decision", "check", called.atSeconds, called.atSeconds - 2.5, marked,
                    sentences)
            }
        }

        if want.contains(.sittingBreak) {
            // A sitting seam: a wall-clock gap the solve clock collapses to nothing.
            for i in 1..<raw.count {
                let gap = raw[i].at - raw[i - 1].at
                guard gap >= sittingGapMs else { continue }
                let back = events[i]
                let followed = placedWithin(i, 60)
                add(
                    "break", "break", back.atSeconds, back.atSeconds - 2.5, [back.cell],
                    [
                        EndgameSentence(
                            key: "sittingBreak.stopped", args: ["span": duration(gap / 1000)]),
                        followed >= 3
                            ? EndgameSentence(
                                key: "sittingBreak.firstFollowed",
                                args: [
                                    "user": user(back.userId), "sitting": number(2),
                                    "count": count(followed), "window": duration(60),
                                ])
                            : EndgameSentence(
                                key: "sittingBreak.first",
                                args: ["user": user(back.userId), "sitting": number(2)]),
                    ])
                break
            }
        }

        // The finish: the last keystroke, with the words it finished.
        if let last = events.last, let lastWord = wordOf(last.cell) {
            let done = log.rows.first { $0.event == events.count - 1 }?.clues ?? []
            let who = user(last.userId)
            let t = time(last.atSeconds)
            let sentence: EndgameSentence =
                done.count >= 2
                ? EndgameSentence(
                    key: "finish.two",
                    args: ["user": who, "time": t, "first": clue(done[0]), "second": clue(done[1])])
                : done.count == 1
                    ? EndgameSentence(
                        key: "finish.one", args: ["user": who, "time": t, "clue": clue(done[0])])
                    : EndgameSentence(
                        key: "finish.plain", args: ["user": who, "clue": clue(lastWord), "time": t])
            add(
                "finish", "last-square", last.atSeconds, last.atSeconds - 2.5, [last.cell],
                [sentence])
        }

        // Time order, then the lead-in's clamp over the final list: never before the pick before
        // it, never before 0, never after its own moment.
        let sorted = picks.enumerated().sorted {
            $0.element.atSeconds != $1.element.atSeconds
                ? $0.element.atSeconds < $1.element.atSeconds : $0.offset < $1.offset
        }.map(\.element)
        var floor = 0.0
        return sorted.map { p in
            let from = min(p.atSeconds, max(floor, p.playFromSeconds, 0))
            floor = p.atSeconds
            return EndgamePick(
                slot: p.slot, kind: p.kind, atSeconds: p.atSeconds, playFromSeconds: from,
                cells: p.cells, sentences: p.sentences)
        }
    }

    // MARK: - The rooms

    /// Wire colours whose 24-bit value is the roster slot itself, so each person lands on a
    /// different identity colour.
    static func wireColor(_ slot: Int) -> String { String(format: "#0000%02x", slot) }
    static let slotsOrder = [2, 1, 5, 3, 4, 8, 6, 9]

    static func room(
        _ key: String, _ note: String, _ name: String, _ spec: Spec, _ want: [Middle]
    ) -> EndgameFixture {
        let raw = simulate(spec)
        let keystrokes = project(raw, spec.solved)
        var letters: [Int: String] = [:]
        for e in keystrokes.events { letters[e.cell] = e.value }
        return EndgameFixture(
            key: key, note: note, name: name, puzzle: spec.solved.puzzle,
            words: spec.solved.across + spec.solved.down,
            members: spec.players.enumerated().map { i, p in
                EndgameMember(
                    userId: userId(i), name: p.name,
                    wireColor: wireColor(slotsOrder[i % slotsOrder.count]))
            },
            keystrokes: keystrokes,
            picks: handPicks(raw, keystrokes, spec.solved, want),
            letters: letters,
            wallSeconds: ((raw.last?.at ?? 0) - (raw.first?.at ?? 0)) / 1000,
            sittingCount: raw.isEmpty
                ? 0 : 1 + zip(raw, raw.dropFirst()).filter { $1.at - $0.at >= sittingGapMs }.count)
    }

    static func P(
        _ name: String, _ pace: Double, _ slip: Double, _ stomp: Double, _ home: (Double, Double),
        joinAfter: Double = 0, rebus: Bool = false
    ) -> Player {
        Player(
            name: name, pace: pace, slip: slip, stomp: stomp, home: home, joinAfter: joinAfter,
            rebus: rebus)
    }

    static func build() -> [EndgameFixture] {
        [
            room(
                "four", "Four people, one sitting, a 9 minute silence, a rebus square",
                "Thursday four",
                Spec(
                    seed: 4104, solved: mosaic15,
                    players: [
                        P("Mara", 44, 0.22, 0.3, (0.2, 0.2), rebus: true),
                        P("Ivo", 58, 0.34, 0.6, (0.25, 0.8)),
                        P("Sena", 50, 0.16, 0.2, (0.8, 0.25)),
                        P("Dario", 66, 0.28, 0.4, (0.8, 0.8), joinAfter: 95),
                    ],
                    pauses: [(0.58, 544)], eraseRate: 0.3, fixRate: 0.22),
                [.silence, .run]),
            room(
                "five", "Five people on a daily, the titles reveal's room: a sprint, a potluck, a rush hour, the closer",
                "Friday five",
                Spec(
                    seed: 5105, solved: mosaic15,
                    players: [
                        P("Mara", 40, 0.2, 0.3, (0.2, 0.2)),
                        P("Ivo", 56, 0.3, 0.5, (0.25, 0.8)),
                        P("Sena", 48, 0.16, 0.2, (0.8, 0.25)),
                        P("Dario", 62, 0.26, 0.4, (0.8, 0.8)),
                        P("Ines", 52, 0.22, 0.3, (0.5, 0.5), joinAfter: 60),
                    ],
                    pauses: [(0.45, 80), (0.97, 40)], eraseRate: 0.25, fixRate: 0.2),
                [.silence, .run]),
            room(
                "long",
                "Six people with long names on a daily, the titles reveal at its widest: no name fits a row",
                "Saturday six",
                Spec(
                    seed: 6106, solved: mosaic15,
                    players: [
                        P("Maximiliana Oyelaran-Whitcombe", 40, 0.2, 0.3, (0.2, 0.2)),
                        P("Bartholomew Featherstonehaugh", 56, 0.3, 0.5, (0.25, 0.8)),
                        P("Anastasiya Villalobos-Okonkwo", 48, 0.16, 0.2, (0.8, 0.25)),
                        P("Christabel Adeyemi-Lindqvist", 62, 0.26, 0.4, (0.8, 0.8)),
                        P("Guinevere Montgomery-Achebe", 52, 0.22, 0.3, (0.5, 0.5), joinAfter: 60),
                        P("Leopoldina Szczepanowska-Reyes", 58, 0.24, 0.3, (0.5, 0.15), joinAfter: 90),
                    ],
                    pauses: [(0.45, 80), (0.97, 40)], eraseRate: 0.25, fixRate: 0.2),
                [.silence, .run]),
            room(
                "solo", "One person, the 5 by 5 starter with real clues", "Warm-up",
                Spec(
                    seed: 51, solved: starter5, players: [P("Noor", 11, 0.3, 0, (0.5, 0.5))],
                    eraseRate: 0.5, fixRate: 0.5),
                []),
            room(
                "sittings", "Two people over two sittings, a day apart", "Sunday with Tomasz",
                Spec(
                    seed: 2202, solved: mosaic15,
                    players: [
                        P("Tomasz", 62, 0.2, 0.3, (0.3, 0.3)),
                        P("Aiko", 54, 0.12, 0.2, (0.7, 0.7), rebus: true),
                    ],
                    pauses: [(0.31, 190), (0.52, 74400), (0.8, 260)], eraseRate: 0.2,
                    fixRate: 0.12),
                [.sittingBreak, .run]),
            room(
                "hour",
                "Two people past an hour on the solve clock, two long quiet spells inside one sitting",
                "The long Saturday",
                Spec(
                    seed: 3606, solved: mosaic15,
                    players: [
                        P("Noor", 64, 0.2, 0.3, (0.3, 0.3)),
                        P("Tomasz", 58, 0.16, 0.2, (0.7, 0.7)),
                    ],
                    pauses: [(0.34, 1500), (0.68, 1500)], eraseRate: 0.2, fixRate: 0.2),
                [.silence, .run]),
            room(
                "seven", "Eight people, a 40 character name, seven picks of mixed kinds",
                "Friendsgiving table",
                Spec(
                    seed: 8808, solved: mosaic15,
                    players: [
                        P("Bartholomew Featherstonehaugh-Cholmondly", 70, 0.4, 0.9, (0.5, 0.5)),
                        P("Jules", 52, 0.5, 0.95, (0.2, 0.5)),
                        P("Mara", 60, 0.2, 0.6, (0.15, 0.15)),
                        P("Ivo", 75, 0.28, 0.8, (0.2, 0.85)),
                        P("Sena", 66, 0.16, 0.5, (0.85, 0.2)),
                        P("Dario", 90, 0.3, 0.8, (0.85, 0.85), joinAfter: 140),
                        P("Lux", 80, 0.24, 0.7, (0.5, 0.15), joinAfter: 300),
                        P("Wen", 95, 0.2, 0.6, (0.5, 0.85), joinAfter: 420),
                    ],
                    pauses: [(0.66, 150)], eraseRate: 0.25, fixRate: 0.4),
                [.silence, .wrongLetter, .writtenOver, .run, .check]),
            room(
                "big", "Eight people on a synthetic 21 by 21: 441 squares, the worst case",
                "The big one",
                Spec(
                    seed: 2121, solved: grid21,
                    players: [
                        P("Jules", 60, 0.85, 0.9, (0.2, 0.2)),
                        P("Mara", 66, 0.7, 0.8, (0.2, 0.8)),
                        P("Ivo", 80, 0.8, 0.9, (0.5, 0.5)),
                        P("Sena", 70, 0.6, 0.7, (0.8, 0.2)),
                        P("Dario", 90, 0.85, 0.9, (0.8, 0.8)),
                        P("Lux", 85, 0.75, 0.8, (0.5, 0.15), joinAfter: 120),
                        P("Wen", 95, 0.75, 0.8, (0.5, 0.85), joinAfter: 240),
                        P("Aiko", 75, 0.7, 0.8, (0.35, 0.6), joinAfter: 500),
                    ],
                    pauses: [(0.5, 320)], eraseRate: 0.75, fixRate: 0.6),
                [.writtenOver, .run]),
            // The pacing shapes (ENDGAME-SURFACE.md section 7, iOS): the timing aggregates of real
            // games, as numbers only, turned into seeded rooms. A typical room: about 370
            // keystrokes, the first word finished within the first ten, a few quiet spells, and
            // a slow hunt for the last squares, the last ten spread over a minute or more.
            room(
                "typical",
                "Three people, a typical solve: a quick first word, a few quiet spells, a slow hunt for the last squares",
                "Tuesday night",
                Spec(
                    seed: 3737, solved: mosaic15,
                    players: [
                        P("Ines", 30, 0.3, 0.4, (0.25, 0.3)),
                        P("Rafa", 36, 0.35, 0.5, (0.7, 0.6)),
                        P("Kit", 42, 0.25, 0.3, (0.5, 0.85), joinAfter: 60),
                    ],
                    pauses: [(0.4, 70), (0.975, 50), (0.99, 30)], eraseRate: 0.25,
                    fixRate: 0.2),
                [.wrongLetter, .run]),
            // A slow start: long thinking between the first few words, so the opening minutes
            // hold the quiet spells.
            room(
                "slowstart", "Two people, a slow start: the first minutes are long quiet spells",
                "Slow Sunday",
                Spec(
                    seed: 5152, solved: mosaic15,
                    players: [
                        P("Oona", 70, 0.2, 0.3, (0.3, 0.3)),
                        P("Bram", 80, 0.25, 0.3, (0.7, 0.7)),
                    ],
                    pauses: [(0.02, 95), (0.04, 70), (0.07, 120), (0.1, 60)], eraseRate: 0.2,
                    fixRate: 0.25),
                [.silence, .run]),
        ]
    }
}
