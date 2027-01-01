// The lab's puzzles that end with something, as rooms that three people solved but for the last square (debug builds
// only), so that whoever opens one types a letter and sees the ending, and then the real finish in everybody's colors.

#if DEBUG
    import CrossyProtocol
    import Foundation

    /// A solved puzzle and what it ends with, as the server would tell it.
    public protocol EndingSample: Sendable {
        var rawValue: String { get }
        /// The solved grid, a letter for each square and `#` for a black one.
        var lines: [String] { get }
        var clues: (across: [Int: String], down: [Int: String]) { get }
        /// `ClientPuzzle.art`.
        var art: SentJSON? { get }
        /// The answer of `GET /games/{id}/ending`.
        var ending: Data { get }
        /// The bytes of a picture that this puzzle names.
        func picture(_ hash: String) -> Data?
    }

    extension DressedSample: EndingSample {}

    public enum EndingSamples {
        /// The one a launch line names, of either kind.
        public static func requested(_ arguments: [String]) -> (any EndingSample)? {
            guard let index = arguments.firstIndex(of: "-demoDressed"), arguments.indices.contains(index + 1)
            else { return nil }
            let name = arguments[index + 1]
            return DressedSample(rawValue: name) ?? ShowSample(rawValue: name)
        }
        /// The launch line its room opens with: with one letter to go, or solved by others before you came.
        static func arguments(_ name: String, solved: Bool) -> [String] {
            ["-demoRoom", "-demoDressed", name] + (solved ? ["-demoDressedSolved"] : [])
        }
        /// Plays it again, for a launch line that cannot press the row.
        @MainActor
        public static func replay(_ ending: PuzzleEnding) { ending.replay() }

        static let people = [
            EndgameMember(userId: "you", name: "You", wireColor: "#6F66D4"),
            EndgameMember(userId: "bee", name: "Bee", wireColor: "#17917F"),
            EndgameMember(userId: "ada", name: "Ada", wireColor: "#DE5722"),
        ]
    }

    extension EndingSample {
        public var solution: [Int: String] {
            lines.joined().enumerated().reduce(into: [:]) { if $1.element != "#" { $0[$1.offset] = "\($1.element)" } }
        }
        public var blocks: Set<Int> {
            Set(lines.joined().enumerated().filter { $0.element == "#" }.map(\.offset))
        }
        var puzzle: GridPuzzle { GridPuzzle(rows: lines.count, cols: lines[0].count, blocks: blocks) }

        /// The square that is left, the last of the grid.
        public var lastSquare: Int { solution.keys.max() ?? 0 }

        public var room: EndgameFixture {
            let (plain, solution) = (puzzle, solution)
            let (numbers, words) = words(of: plain)
            let puzzle = GridPuzzle(rows: plain.rows, cols: plain.cols, blocks: plain.blocks, numbers: numbers)
            // Each to a corner of the board, and a square every two seconds.
            func solver(_ cell: Int) -> String {
                let (row, column) = (cell / puzzle.cols * 3 / puzzle.rows, cell % puzzle.cols * 2 / puzzle.cols)
                return cell == lastSquare ? "you" : EndingSamples.people[(row + column) % 3].userId
            }
            let events = solution.keys.sorted().enumerated().map { i, cell in
                EndgameKeystroke(
                    cell: cell, userId: solver(cell), value: solution[cell], atSeconds: Double(i) * 2, correct: true,
                    first: true)
            }
            let seconds = events.last?.atSeconds ?? 0
            return EndgameFixture(
                key: rawValue, note: "", name: "A dressed puzzle", puzzle: puzzle, words: words, members: EndingSamples.people,
                keystrokes: EndgameKeystrokes(durationSeconds: seconds, events: events, rows: []), picks: [],
                letters: solution, wallSeconds: seconds, sittingCount: 1)
        }

        private func words(of puzzle: GridPuzzle) -> (numbers: [Int: Int], words: [EndgameWord]) {
            let clues = clues
            func isOpen(_ row: Int, _ col: Int) -> Bool {
                row >= 0 && row < puzzle.rows && col >= 0 && col < puzzle.cols
                    && !puzzle.blocks.contains(row * puzzle.cols + col)
            }
            func run(_ row: Int, _ col: Int, _ down: Int, _ across: Int) -> [Int]? {
                guard !isOpen(row - down, col - across), isOpen(row + down, col + across) else { return nil }
                return sequence(first: (row, col)) { at in
                    let next = (at.0 + down, at.1 + across)
                    return isOpen(next.0, next.1) ? next : nil
                }.map { $0.0 * puzzle.cols + $0.1 }
            }
            var numbers: [Int: Int] = [:]
            var words: [EndgameWord] = []
            for cell in 0..<puzzle.cellCount where !puzzle.blocks.contains(cell) {
                let (row, col) = (cell / puzzle.cols, cell % puzzle.cols)
                let runs: [(Direction, [Int]?)] = [(.across, run(row, col, 0, 1)), (.down, run(row, col, 1, 0))]
                guard runs.contains(where: { $0.1 != nil }) else { continue }
                let number = numbers.count + 1
                numbers[cell] = number
                for case (let direction, let cells?) in runs {
                    let text = (direction == .across ? clues.across : clues.down)[number]
                    words.append(
                        EndgameWord(clue: EndgameClue(number: number, direction: direction), cells: cells, text: text))
                }
            }
            return (numbers, words)
        }

        /// As the room's pictures, and what it ends with.
        @MainActor
        public func pictures(on puzzle: GridPuzzle) -> BoardPictures {
            let pictures = BoardPictures { self.picture($0) }
            pictures.lay(art, on: puzzle)
            return pictures
        }
        @MainActor
        public var puzzleEnding: PuzzleEnding {
            PuzzleEnding(source: .init(
                ask: {
                    // As long as a room takes to answer.
                    try await Task.sleep(for: .milliseconds(150))
                    return self.ending
                }, read: { self.picture($0) }))
        }
    }
#endif
