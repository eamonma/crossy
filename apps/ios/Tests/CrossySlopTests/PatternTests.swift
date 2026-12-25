import CrossyProtocol
import XCTest

@testable import CrossySlop

// How the patterns tried are played: at the screen's pace, each once and in order, with every black square
// keeping its identity. The twin of apps/web/src/slop/patterns.test.ts.

private let a = ["#..", "...", "..#"]
private let b = [".#.", "...", ".#."]
private let c = ["...", ".#.", "..."]

final class PatternTests: XCTestCase {
    private func ask(_ tries: [[String]] = [], mask: [String]? = nil, id: String = "a1") -> SlopAsk {
        SlopAsk(askId: id, tries: tries.enumerated().map { SlopTry(n: $0 + 1, mask: $1) }, mask: mask)
    }
    private func drawn(_ blocks: [SlopBlock]) -> [String] {
        var rows = Array(repeating: Array(repeating: Character("."), count: 3), count: 3)
        for block in blocks where block.isOn { rows[block.cell / 3][block.cell % 3] = "#" }
        return rows.map { String($0) }
    }
    private func all(_ played: PlayedPatterns) -> [[String]?] {
        var now = played
        var seen = [now.mask]
        while now.hasNext {
            now.step()
            seen.append(now.mask)
        }
        return seen
    }

    func test_itDrawsThePatternItWasGiven_andMovesTheNearestSquareToEachPlace() {
        let first = SlopBlock.moved([], to: a)
        let next = SlopBlock.moved(first, to: b)
        XCTAssertEqual(drawn(first), a)
        XCTAssertEqual(drawn(next), b)
        XCTAssertEqual(next.count, 2)
        XCTAssertEqual(next[0].cell, 1)
    }

    func test_aSquareWithNowhereToGoIsPutAway_andComesBack() {
        let fewer = SlopBlock.moved(SlopBlock.moved([], to: a), to: c)
        XCTAssertEqual(drawn(fewer), c)
        XCTAssertEqual(fewer.filter { !$0.isOn }.count, 1)
        let more = SlopBlock.moved(fewer, to: b)
        XCTAssertEqual(more.count, 2)
        XCTAssertEqual(drawn(more), b)
    }

    func test_theFirstTryShowsAtOnce_andEachOfTheOthersOnce_thoughEveryAnswerRepeatsThem() {
        var played = PlayedPatterns(ask([a, b]))
        XCTAssertEqual(played.mask, a)
        XCTAssertEqual(played.n, 1)
        XCTAssertFalse(played.isSettled)
        played.hear(ask([a, b, c]))
        XCTAssertEqual(all(played), [a, b, c])
        let before = played
        played.hear(ask([a, b, c]))
        XCTAssertEqual(played, before)
    }

    func test_nobodyWaitsThroughOldTriesOnceThePatternIsSettled() {
        var played = PlayedPatterns(ask(Array(repeating: a, count: 8)))
        played.hear(ask(mask: b))
        XCTAssertFalse(played.isSettled)
        XCTAssertEqual(all(played), [a, a, b])
        played.finish()
        XCTAssertTrue(played.isSettled)
        XCTAssertEqual(played.mask, b)
    }

    func test_somebodyWhoComesInAfterHasNothingToWatch() {
        let played = PlayedPatterns(ask(mask: b))
        XCTAssertTrue(played.isSettled)
        XCTAssertEqual(played.mask, b)
        XCTAssertNil(played.n)
        XCTAssertFalse(played.hasNext)
    }

    func test_aNewAskStartsAgain() {
        var played = PlayedPatterns(ask(mask: b))
        played.hear(ask(id: "a2"))
        XCTAssertNil(played.mask)
        XCTAssertFalse(played.isSettled)
    }

    func test_aPatternsNumbersAndEntries() {
        let pattern = SlopPattern(mask: ["..#", "...", "#.."])
        XCTAssertEqual(pattern.numbers, [0: 1, 1: 2, 3: 3, 5: 4, 7: 5])
        XCTAssertEqual(pattern.entries.map { "\($0.number)\($0.isAcross ? "A" : "D")" }, ["1A", "1D", "2D", "3A", "4D", "5A"])
        XCTAssertEqual(pattern.entry(at: 7)?.number, 5)
        XCTAssertNil(pattern.entry(at: 2))
        XCTAssertFalse(pattern.isOpen(2))
        XCTAssertFalse(pattern.isOpen(9))
    }
}
