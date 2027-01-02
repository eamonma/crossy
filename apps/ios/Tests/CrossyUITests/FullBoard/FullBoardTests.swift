// When somebody solving is told that the board is full and wrong: vectors/full-board/says.json.

import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

final class FullBoardTests: XCTestCase {
    private static let vectors = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // FullBoard
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/full-board/says.json")

    private struct Case: Decodable {
        enum Step: Decodable {
            case putAway
            case reads(FullBoardReading)

            private struct Reading: Decodable {
                let status: GameStatus
                let full: Bool
                let lastLetter: Bool?
                let waiting: Bool
                let vote: Bool
                let marks: Bool
            }

            init(from decoder: any Decoder) throws {
                let one = try decoder.singleValueContainer()
                if let word = try? one.decode(String.self) {
                    guard word == "putAway" else {
                        throw DecodingError.dataCorruptedError(in: one, debugDescription: "no such step: \(word)")
                    }
                    self = .putAway
                    return
                }
                let read = try one.decode(Reading.self)
                self = .reads(
                    FullBoardReading(
                        status: read.status, isFull: read.full, lastLetter: read.lastLetter, isWaiting: read.waiting,
                        hasVote: read.vote, hasMarks: read.marks))
            }
        }
        let name: String
        let when: [Step]
        let then: [Bool]
    }

    func test_everyCase_saysJson() throws {
        let cases = try JSONDecoder().decode([Case].self, from: Data(contentsOf: Self.vectors))
        XCTAssertFalse(cases.isEmpty)
        for one in cases {
            var now = FullBoard.quiet
            let said = one.when.map { step in
                switch step {
                case .putAway: now = .over
                case .reads(let reading): now = now.reading(reading)
                }
                return now == .says
            }
            XCTAssertEqual(said, one.then, one.name)
        }
    }
}
