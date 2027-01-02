// What became of the files somebody opened: how many were added, and a line for each that needs a word, which were
// not added and why, and what an added one lost. One file that was added whole is on the page, and needs no words.
// The twin of apps/web/src/newGame/FileNews.tsx.

import CrossyCopy
import CrossyProtocol

public struct FileNews: Equatable, Sendable {
    struct Line: Equatable, Sendable {
        /// The file's name, or nothing where the phone gave none.
        let file: String
        let says: String
        let isRefusal: Bool
    }

    /// The puzzles that are in the person's list now, in the order their files were opened. One they had already
    /// is among them.
    public let puzzleIds: [String]
    let lines: [Line]
    /// Something has to be read before the puzzles are looked at.
    var hasRefusals: Bool { lines.first?.isRefusal == true }
    /// Some were not added, and may be if they are sent again.
    let canTryAgain: Bool
    private let opened: Int
    private let added: Int

    init(_ outcomes: [(file: String, outcome: Result<PuzzleView, FileRefusal>)]) {
        opened = outcomes.count
        let views = outcomes.compactMap { try? $0.outcome.get() }
        added = views.count
        puzzleIds = views.map(\.puzzleId)
        var refused: [Line] = []
        var quiet: [Line] = []
        var canTryAgain = false
        for (file, outcome) in outcomes {
            switch outcome {
            case .failure(let why):
                refused.append(Line(file: file, says: why.sentence, isRefusal: true))
                canTryAgain = canTryAgain || why.mayPass
            case .success(let view):
                if let says = Self.says(of: view) { quiet.append(Line(file: file, says: says, isRefusal: false)) }
            }
        }
        lines = refused + quiet
        self.canTryAgain = canTryAgain
    }

    /// Over the lines of several files.
    var head: String? { opened > 1 ? count : nil }

    /// The whole of it in one line, for somebody who is not looking at their puzzles.
    public var sentence: String { opened == 1 && added == 0 ? lines[0].says : count }

    var isFailure: Bool { added == 0 }

    private var count: String {
        guard added > 0 else { return Copy.create.add.noneAdded }
        let added = Copy.create.add.added(count: added)
        return opened == self.added ? added : "\(added) · \(Copy.create.add.notAdded(count: opened - self.added))"
    }

    /// Nothing was added of a puzzle that was there already, and so nothing was left out of it now.
    private static func says(of view: PuzzleView) -> String? {
        view.duplicate ? Copy.create.add.already : without(view.leftOut)
    }

    /// What did not come along. A name nobody here knows is said once, as something.
    static func without(_ leftOut: [String]) -> String? {
        guard !leftOut.isEmpty else { return nil }
        var things: [String] = []
        for thing in leftOut.map(phrase) where !things.contains(thing) { things.append(thing) }
        return Copy.create.add.without(things: CopyList.names(things))
    }

    private static func phrase(_ name: String) -> String {
        let left = Copy.create.left.self
        switch LeftOut(rawValue: name) {
        case .letters: return left.letters
        case .shades: return left.shades
        case .areas: return left.areas
        case .marks: return left.marks
        case .gaps: return left.gaps
        case .numbers: return left.numbers
        case .pictures: return left.pictures
        case .sounds: return left.sounds
        case .explanations: return left.explanations
        case .difficulty: return left.difficulty
        case .words: return left.words
        case nil: return left.other
        }
    }
}
