import CrossyProtocol
import XCTest

@testable import CrossyUI

// What a file is sent as: the kind is read from how the file begins, and the server reads the rest (INV-6). The
// cases are the website's (apps/web/src/newGame/files.test.ts).

final class PuzzleFileTests: XCTestCase {
    private static let magic = Data("\u{1}\u{2}ACROSS&DOWN\0".utf8)

    private func body(_ name: String, _ text: String) async throws -> Data { try await body(name, Data(text.utf8)) }
    private func body(_ name: String, _ bytes: Data) async throws -> Data {
        try await PuzzleFile(name: name, bytes: bytes).body().get()
    }
    private func document(_ name: String, _ text: String) async throws -> PuzzleDocument {
        try await JSONDecoder().decode(PuzzleDocument.self, from: body(name, text))
    }

    func test_aPuzFileIsSentAsItsBytes_whateverTheyAre_andWhateverItIsCalled() async throws {
        let bytes = Self.magic + Data((0..<70_000).map { UInt8($0 % 256) })
        for name in ["saturday.puz", "SATURDAY.PUZ", "attachment", "a.txt"] {
            let sent = try await JSONDecoder().decode(PuzzleDocument.self, from: body(name, bytes))
            XCTAssertEqual(sent.format, .puz, name)
            XCTAssertEqual(Data(base64Encoded: sent.document), bytes, name)
        }
    }

    func test_aFileCalledPuzThatIsNone_isSentAllTheSame_forTheServerToSaySo() async throws {
        let sent = try await document("empty.puz", "")
        XCTAssertEqual(sent, PuzzleDocument(format: .puz, document: ""))
    }

    func test_anIpuzFileIsSentAsItsText_byItsNameOrByItsVersion() async throws {
        let text = #"{ "version" : "http://ipuz.org/v2", "title": "Café" }"#
        for name in ["a.ipuz", "a.json", "a"] {
            let sent = try await document(name, text)
            XCTAssertEqual(sent, PuzzleDocument(format: .ipuz, document: text), name)
        }
        let call = #"ipuz({"version":"http:\/\/ipuz.org\/v1"})"#
        let sent = try await document("a.txt", call)
        XCTAssertEqual(sent, PuzzleDocument(format: .ipuz, document: call))
    }

    func test_anyOtherJSONIsSentAsItIs_withoutAMarkBeforeIt() async throws {
        let text = #" {"size":{"rows":1,"cols":2}}"#
        let plain = try await body("monday.json", text)
        XCTAssertEqual(plain, Data(text.utf8))
        let marked = try await body("monday.json", "\u{FEFF}" + text)
        XCTAssertEqual(marked, Data(text.utf8))
    }

    func test_anythingElseIsRefusedHere_byTheKindItsNameSays() async {
        for (name, why) in [
            ("scan.pdf", FileRefusal.otherFormat(".pdf")), ("Barred.JPZ", .otherFormat(".jpz")),
            ("monday.json", .server(.validation)), ("README", .server(.validation)),
        ] {
            let answer = await PuzzleFile(name: name, bytes: Data("<xml>".utf8)).body()
            XCTAssertEqual(answer, .failure(why), name)
        }
    }

    /// The server takes a body of two megabytes, and a whole file in base64 is well inside it.
    func test_theLargestFileFitsTheServersBody() async throws {
        let sent = try await body("a.puz", Data(repeating: 0xFF, count: PuzzleDocument.maxFileBytes))
        XCTAssertLessThan(sent.count, 2 << 20)
    }
}
