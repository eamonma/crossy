// Dressed puzzles with no server behind them (debug builds only), to look at on a phone and to test with. The puzzle is
// our own. Each is told as the server would tell it: what is drawn on the board while it is solved, and apart from
// that what it ends with. Open the list on a phone with the link crossy://debug?boardPictures=1.

#if DEBUG
    import CrossyBoards
    import CrossyDesign
    import CrossyProtocol
    import Foundation

    public enum DressedSample: String, CaseIterable, Identifiable, Sendable {
        /// A river in the black squares, which floods the grid.
        case current
        /// Flowers in the black squares, which open.
        case windowBox
        /// A lamp in every black square. The sun goes down, and eight letters light up.
        case lanterns
        /// The hardest first board for whoever solves: strong colors under every letter.
        case quilt
        /// The heaviest there is, 25 by 25.
        case large
        /// A plain board that ends with a picture of its maker's, which moves.
        case moonrise

        public var id: String { rawValue }

        /// The launch line the room opens with: with one letter to go, or solved by others before you came.
        public func arguments(solved: Bool) -> [String] {
            ["-demoRoom", "-demoDressed", rawValue] + (solved ? ["-demoDressedSolved"] : [])
        }

        /// The sample a launch line names.
        public static func requested(_ arguments: [String]) -> DressedSample? {
            guard let index = arguments.firstIndex(of: "-demoDressed"), arguments.indices.contains(index + 1)
            else { return nil }
            return DressedSample(rawValue: arguments[index + 1])
        }

        // MARK: - The puzzle

        /// The solved grid, a letter for each square and `#` for a black one.
        public var lines: [String] {
            guard self == .large else { return Self.fifteen }
            let letters: [Character] = Array("ETAOINSHRDLU")
            func letter(_ r: Int, _ c: Int) -> Character {
                let isBlack = (r * 7 + c * 3) % 11 < 2
                return isBlack ? "#" : letters[(r * 5 + c) % 12]
            }
            return (0..<25).map { r in String((0..<25).map { letter(r, $0) }) }
        }

        public var solution: [Int: String] {
            lines.joined().enumerated().reduce(into: [:]) { if $1.element != "#" { $0[$1.offset] = "\($1.element)" } }
        }

        public var clues: (across: [Int: String], down: [Int: String]) {
            self == .large ? ([:], [:]) : (Self.across, Self.down)
        }

        public var blocks: Set<Int> {
            Set(lines.joined().enumerated().filter { $0.element == "#" }.map(\.offset))
        }

        var puzzle: GridPuzzle { GridPuzzle(rows: lines.count, cols: lines[0].count, blocks: blocks) }

        // MARK: - What it is told as

        private static func read(_ text: String) -> BoardStrip? {
            BoardReading.strip(SentJSON(Data(text.utf8)))
        }

        /// The whole strip, as its maker has it.
        var strip: BoardStrip? {
            switch self {
            case .current: Self.read(DressedLooks.current)
            case .windowBox: Self.read(DressedLooks.windowBox)
            case .large: Self.read(DressedLooks.windowBoxLarge)
            case .lanterns: lanterns
            case .quilt: quilt
            case .moonrise: nil
            }
        }

        /// `ClientPuzzle.art`.
        public var art: SentJSON? { strip?.cut.art.map { .array($0.map(\.json)) } }

        /// The answer of `GET /games/{id}/ending`.
        public var ending: Data {
            var said: [(String, SentJSON?)] = [("art", .array([])), ("strip", strip?.cut.ending?.json)]
            if self == .moonrise {
                let frame = ArtFrame(x: -0.35, y: -0.35, w: 15.7, h: 15.7)
                let layer = ArtLayer(picture: Self.moon, alt: "The moon comes up over the hills", frame: frame)
                said[0].1 = .array([DressedLayer.picture(layer).json])
            }
            return (try? JSONEncoder().encode(Written.object(said))) ?? Data()
        }

        private static let moon = String(repeating: "5", count: 64)
        /// The bytes of a picture that this puzzle names.
        public func picture(_ hash: String) -> Data? { hash == Self.moon ? MoonriseFile.bytes() : nil }

        // MARK: - Two looks that only the lab has

        private var frame: ArtFrame { ArtFrame(x: 0, y: 0, w: Double(puzzle.cols), h: Double(puzzle.rows)) }
        private var box: BoardDrawing.Box {
            BoardDrawing.Box(x: 0, y: 0, w: Double(puzzle.cols) * 100, h: Double(puzzle.rows) * 100)
        }
        private func corner(_ cell: Int) -> BoardPlace {
            BoardPlace([Double(cell % puzzle.cols) * 100, Double(cell / puzzle.cols) * 100])
        }
        private static func mark(
            _ ink: BoardMark.Ink, _ color: Int, _ at: [BoardPlace], line: Double? = nil
        ) -> BoardMark {
            var mark = BoardMark(ink)
            (mark.color, mark.at, mark.line) = (.one(Double(color)), at, line.map { .one($0) })
            return mark
        }
        private func there(_ colors: [(String, String)], alt: String?) -> StripThingChange {
            var said = StripThingChange()
            (said.shown, said.frame, said.alt) = (1, frame, alt)
            said.colors = BoardColors(day: colors.map(\.0), night: colors.map(\.1))
            return said
        }

        private static let square = "M0 0 L100 0 L100 100 L0 100 Z"

        private var lanterns: BoardStrip {
            let (puzzle, letters) = (puzzle, solution)
            let (cols, rows) = (puzzle.cols, puzzle.rows)
            let black = puzzle.blocks.sorted()
            let open = (0..<puzzle.cellCount).filter { !puzzle.blocks.contains($0) }
            let middles = black.map { [Double($0 % cols) * 100 + 50, Double($0 / cols) * 100 + 51] }
            let paths = [
                Self.square,
                "M0 -27 C22 -27 34 -15 34 0 C34 15 22 27 0 27 C-22 27 -34 15 -34 0 C-34 -15 -22 -27 0 -27 Z",
                "M-31 -11 Q0 -17 31 -11 M-34 0 Q0 -4 34 0 M-31 11 Q0 9 31 11",
                "M-12 -26 L12 -26 L12 -33 L-12 -33 Z M-12 26 L12 26 L12 33 L-12 33 Z", "M0 -50 L0 -33",
                "M0 33 L0 44",
            ]
            func lamp(_ from: Int, _ at: [BoardPlace]) -> [BoardMark] {
                [
                    Self.mark(.path(4), from, at, line: 2.4), Self.mark(.path(5), from, at, line: 3),
                    Self.mark(.path(3), from, at), Self.mark(.path(1), from + 1, at),
                    Self.mark(.path(2), from + 2, at, line: 2),
                ]
            }
            // One after another, as if somebody went round with a match.
            let lit = middles.enumerated().map { i, at in
                let turn = Double(i * 7 % black.count) * (600 / Double(black.count))
                return BoardPlace(at + [0, 1, turn.rounded() / 1000])
            }
            func lights(_ mark: BoardMark, _ see: [Double], gently: Bool = false) -> BoardMark {
                var mark = mark
                (mark.see, mark.when, mark.ease) = (.values(see), BoardPart(0, 0.4), gently ? .gentle : nil)
                return mark
            }
            let things = [
                StripThing(
                    id: "lamps",
                    body: .drawing(
                        BoardDrawing(
                            box: box, paths: paths,
                            marks: [Self.mark(.path(0), 0, black.map(corner))] + lamp(1, middles.map(BoardPlace.init))))
                ),
                StripThing(
                    id: "sky",
                    body: .drawing(
                        BoardDrawing(
                            box: box, paths: [Self.square],
                            marks: (0..<5).map { band in
                                Self.mark(.path(0), band, open.filter { $0 / cols * 5 / rows == band }.map(corner))
                            })), on: .open),
                StripThing(
                    id: "light",
                    body: .drawing(
                        BoardDrawing(
                            box: box, paths: paths,
                            marks: [lights(Self.mark(.glow(210), 3, lit), [0, 0.42], gently: true)]
                                + lamp(0, lit).map { lights($0, [0, 1]) }
                                + [lights(Self.mark(.glow(34), 4, lit), [0, 0.85])])), over: .dark),
            ]
            let shining = [23, 45, 73, 81, 130, 150, 200, 209]
            var boards = [StripBoard(), StripBoard(), StripBoard(), StripBoard()]
            boards[0].things["lamps"] = there(
                [("#211b33", "#0b0816"), ("#4b3f63", "#2b2342"), ("#6d4a63", "#402a49"), ("#4b3354", "#271a35")],
                alt: "A paper lantern in every black square")
            (boards[1].ms, boards[1].hold) = (2200, 250)
            var sky = there(
                [
                    ("#dccdf0", "#33305c"), ("#f3c8dc", "#4e3462"), ("#ffcbbf", "#663a55"), ("#ffd9b0", "#6d4640"),
                    ("#ffedc4", "#67512f"),
                ], alt: "An evening sky")
            sky.way = .foot
            boards[1].things["sky"] = sky
            boards[2].ms = 2600
            boards[2].dark = .init(to: 1, when: BoardPart(0, 0.62))
            boards[2].gone = StripSquares(
                cells: open.filter { !shining.contains($0) }, way: .top, when: BoardPart(0, 0.62))
            var light = there(
                ["#c9762c", "#f6a63f", "#d97f2b", "#ff9d3c", "#fff0c2"].map { ($0, $0) }, alt: "The lanterns are lit")
            (light.state, light.when, light.moves) = (1, BoardPart(0.3, 0.3), BoardPart(0.3, 1))
            boards[2].things["light"] = light
            (boards[3].ms, boards[3].hold) = (2400, 1400)
            boards[3].lit = StripSquares(cells: shining, line: shining.compactMap { letters[$0] }.joined())
            return BoardStrip(things: things, boards: boards)
        }

        private var quilt: BoardStrip {
            let puzzle = puzzle
            func at(_ kind: Int) -> [BoardPlace] {
                (0..<puzzle.cellCount).filter {
                    !puzzle.blocks.contains($0) && ($0 % puzzle.cols + 2 * ($0 / puzzle.cols)) % 5 == kind
                }.map(corner)
            }
            var stripes = Self.mark(.path(2), 2, at(2), line: 22)
            stripes.inside = 0
            let drawing = BoardDrawing(
                box: box,
                paths: [
                    Self.square, "M0 100 L100 0 L100 100 Z", "M-40 40 L40 -40 M0 100 L100 0 M60 140 L140 60",
                ],
                marks: [
                    Self.mark(.path(0), 0, at(0)), Self.mark(.path(1), 1, at(1)), stripes, Self.mark(.path(0), 3, at(3)),
                ])
            var boards = [StripBoard(), StripBoard()]
            boards[0].things["quilt"] = there(
                [("#c8102e", "#e0405a"), ("#1d5fd0", "#5f9bff"), ("#e8a200", "#ffcf4d"), ("#0f7a4f", "#3fc48c")],
                alt: "A patchwork quilt")
            (boards[1].ms, boards[1].hold) = (1200, 600)
            var faint = StripThingChange()
            faint.strength = 0.3
            boards[1].things["quilt"] = faint
            return BoardStrip(things: [StripThing(id: "quilt", body: .drawing(drawing), on: .open)], boards: boards)
        }

        // MARK: - Our own puzzle

        private static let fifteen = [
            "VATS###HASH#WAY", "EXACT##ILLUMINE", "GENRES#SEALANTS", "ASSURED##BAR###", "###FRUIT###CANT",
            "SETFORTH###OBOE", "OUR#RACE###NOUN", "CROSSTHATBRIDGE", "COPA###LURE#EAT", "EPIC###PROTESTS",
            "RACK###SKIRT###", "###FIT##SLACKER", "STRUDELS#SCHEME", "IWILLNOT##TEEMS", "BOD#EDGY###SPAT",
        ]
        private static let across = [
            1: "Vessels for dyeing", 5: "Diner potatoes", 9: "Path", 12: "Precise", 14: "Light up",
            16: "Noir and others", 18: "They keep water out", 19: "Sure of oneself", 21: "Ruler's shape",
            22: "Peach or pear", 24: "Is unable to", 28: "Began a journey, with “on”", 31: "Reed in the orchestra",
            32: "Belonging to us", 33: "It starts with a gun", 34: "Person, place or thing",
            35: "What to do once we come to it", 40: "Barry's nightclub", 41: "Angler's need", 42: "Dine",
            43: "Like the Odyssey", 44: "Marches with signs", 46: "Place for spices", 47: "Go around",
            48: "In good shape", 51: "One who won't work", 55: "Viennese pastries", 60: "Crafty plan", 61: "Refusal",
            62: "Is full (with)", 63: "Physique, for short", 64: "Daring", 65: "Small quarrel",
        ]
        private static let down = [
            1: "Brightest star in Lyra", 2: "Log splitters", 3: "Lies in the sun, perhaps", 4: "Back of the neck",
            5: "Not hers", 6: "Pub order", 7: "Thick slice", 8: "Island dance", 9: "Come first", 10: "Picnic visitor",
            11: "“I do!”", 13: "Night frights", 15: "Radio pioneer", 17: "Painter of dots", 20: "Trench",
            23: "Home of the Matterhorn", 25: "Dwellings", 26: "Chewy sweet", 27: "Core beliefs",
            28: "The beautiful game", 29: "Moon of Jupiter", 30: "Cancer or Capricorn", 36: "As much as a bag holds",
            37: "Ankara residents", 38: "Cooks under flames", 39: "Take back", 45: "Cuts into glass",
            49: "Doing nothing", 50: "Look after", 52: "Hold on to", 53: "Austen's matchmaker", 54: "Musical pause",
            55: "Bro or sis", 56: "A pair", 57: "Free (of)", 58: "Yule burner", 59: "Pig's place",
        ]
    }
#endif
