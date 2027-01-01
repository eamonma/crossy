import Foundation
import XCTest

@testable import CrossyFinishSound

/// Every case of vectors/finish-sound, by path from this file, and what holds for every grid there is. The Swift
/// of packages/finish-sound/src/notes.test.ts.
final class FinishNotesVectorTests: XCTestCase {
    static let root = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyFinishSoundTests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
    private static let folder = root.appendingPathComponent("vectors/finish-sound", isDirectory: true)

    private struct Case: Decodable {
        struct Given: Decodable { let grid: [String] }
        struct Then: Decodable {
            struct Note: Decodable {
                let note: Int
                let at: Int
                let left: Double
                let right: Double
                let squares: [Int]
            }
            let notes: [Note]
        }
        let name: String
        let given: Given
        let then: Then
    }

    private static func cases() throws -> [Case] {
        try JSONDecoder().decode(
            [Case].self, from: Data(contentsOf: folder.appendingPathComponent("notes.json")))
    }

    func test_thereIsNoFileThatIsNotRead() throws {
        let files = try FileManager.default.contentsOfDirectory(atPath: Self.folder.path).filter { !$0.hasPrefix(".") }
        XCTAssertEqual(files.sorted(), ["README.md", "notes.json"])
    }

    func test_theNotesOfAPuzzle() throws {
        let cases = try Self.cases()
        XCTAssertGreaterThan(cases.count, 10)
        for one in cases {
            XCTAssertEqual(
                FinishNotes.read(FinishGrid(lines: one.given.grid)),
                one.then.notes.map {
                    FinishNote(note: $0.note, at: $0.at, left: $0.left, right: $0.right, squares: $0.squares)
                }, one.name)
        }
    }

    func test_itMakesEveryNoteThatItSaysItCan_andNoOther() throws {
        let made = Set(try Self.cases().flatMap { $0.then.notes.map(\.note) })
        XCTAssertEqual(made.sorted(), FinishNotes.all)
    }

    /// A seed of its own, so a grid that fails is the same grid the next time.
    func test_itIsOverBeforeTheLanding_inOrder_onSquaresThatTakeALetter_whateverTheGrid() {
        var seed = 7
        func random() -> Double {
            seed = (seed * 16807) % 2_147_483_647
            return Double(seed) / 2_147_483_647
        }
        for _ in 0..<2000 {
            let (rows, cols) = (1 + Int(random() * 25), 1 + Int(random() * 25))
            let black = random() * 0.6
            let blocks = Set((0..<rows * cols).filter { _ in random() < black })
            let notes = FinishNotes.read(FinishGrid(cols: cols, rows: rows, blocks: blocks))
            XCTAssertLessThanOrEqual(notes.count, 8)
            var last = -1
            for note in notes {
                XCTAssertTrue(FinishNotes.all.contains(note.note))
                XCTAssertGreaterThan(note.at, last)
                XCTAssertLessThan(note.at, FinishNotes.landsAt)
                last = note.at
                XCTAssertLessThan(max(note.left, note.right), 1)
                XCTAssertFalse(note.squares.isEmpty)
                XCTAssertTrue(note.squares.allSatisfy { !blocks.contains($0) && (0..<rows * cols).contains($0) })
            }
        }
    }

    func test_aPuzzleWithNoSquaresHasNoNotes() {
        XCTAssertEqual(FinishNotes.read(FinishGrid(cols: 0, rows: 0, blocks: [])), [])
    }
}

extension FinishGrid {
    /// As the vectors draw one: a line for each row, `#` for a black square.
    init(lines: [String]) {
        self.init(
            cols: lines[0].count, rows: lines.count,
            blocks: Set(lines.joined().enumerated().filter { $0.element == "#" }.map(\.offset)))
    }
}
