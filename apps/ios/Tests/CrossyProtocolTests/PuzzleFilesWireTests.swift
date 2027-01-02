import XCTest

@testable import CrossyProtocol

// What `POST /puzzles` is sent and answers about a person's own file (PROTOCOL.md section 12, "Puzzle files").

final class PuzzleFilesWireTests: XCTestCase {
    private func read<T: Decodable>(_ type: T.Type, _ json: String) throws -> T {
        try JSONDecoder().decode(type, from: Data(json.utf8))
    }
    private func view(_ more: String = "") throws -> PuzzleView {
        try read(
            PuzzleView.self,
            #"{"puzzleId":"p","puzzle":{"rows":1,"cols":1,"blocks":[],"circles":[],"clues":{"across":[],"down":[]}}\#(more)}"#)
    }

    func test_anAnswerThatSaysNothingMore_isANewPuzzleWithNothingLeftOut() throws {
        let view = try view()
        XCTAssertFalse(view.duplicate)
        XCTAssertEqual(view.leftOut, [])
    }

    func test_anAnswerSaysItIsAnOldPuzzle_andWhatWasLeftOut_withANameFromANewerServer() throws {
        let view = try view(#","duplicate":true,"leftOut":["shades","smells"]"#)
        XCTAssertTrue(view.duplicate)
        XCTAssertEqual(view.leftOut, ["shades", "smells"])
        XCTAssertEqual(try JSONDecoder().decode(PuzzleView.self, from: JSONEncoder().encode(view)), view)
    }

    func test_aRefusalCarriesWhatItKnows_andWhatCannotBeReadNeverCostsTheCode() throws {
        let cut = try read(APIErrorEnvelope.self, #"{"error":"FILE_DAMAGED","message":"m","clues":12}"#)
        XCTAssertEqual(cut.code, .fileDamaged)
        XCTAssertEqual(cut.clues, 12)
        let other = try read(APIErrorEnvelope.self, #"{"error":"NOT_A_CROSSWORD","message":"m","kind":"sudoku"}"#)
        XCTAssertEqual(other.kind, "sudoku")
        XCTAssertEqual(try JSONDecoder().decode(APIErrorEnvelope.self, from: JSONEncoder().encode(other)), other)
        let odd = try read(APIErrorEnvelope.self, #"{"error":"FILE_DAMAGED","message":"m","clues":"x","kind":4}"#)
        XCTAssertEqual(odd.code, .fileDamaged)
        XCTAssertNil(odd.clues)
        XCTAssertNil(odd.kind)
    }

    /// The names and the limit are the server's own (packages/protocol/src/puzzle-files.ts).
    func test_theNamesAndTheLimitAreTheServers() throws {
        let source = try String(
            contentsOf: URL(fileURLWithPath: #filePath).deletingLastPathComponent()
                .appending(path: "../../../../packages/protocol/src/puzzle-files.ts"), encoding: .utf8)
        let list = try XCTUnwrap(source.firstMatch(of: #/LEFT_OUT = \[([^\]]*)\]/#)).1
        XCTAssertEqual(list.matches(of: #/"(\w+)"/#).map { String($0.1) }, LeftOut.allCases.map(\.rawValue))
        XCTAssertTrue(source.contains("PUZZLE_FILE_MAX_BYTES = 1 << 20;"))
        XCTAssertEqual(PuzzleDocument.maxFileBytes, 1 << 20)
    }
}
