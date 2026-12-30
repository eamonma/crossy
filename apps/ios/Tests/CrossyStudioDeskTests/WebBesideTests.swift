import XCTest

@testable import CrossyStudioDesk

// The web view an app searches in, with the real word list and the real definitions: it and the queue give
// the same answers to the same messages. It is WebKit's own process, so these take seconds.

@MainActor
final class WebBesideTests: XCTestCase {
    #if os(macOS)
    func testAWebViewFillsAGridAndKnowsAWord() async throws {
        try await fillAndLookUp { WebBeside(files: $0) }
    }
    func testAQueueDoesTheSame() async throws { try await fillAndLookUp { QueueBeside(files: $0) } }

    func testAFillGoesOnAfterTheProcessHasBeenEnded() async throws {
        let files = try Real.files()
        let beside = WebBeside(files: files)
        let desk = try desk(files, beside)
        try await wait("the word list") { desk.autofill?.words.status == .ready }
        beside.webViewWebContentProcessDidTerminate(beside.view)
        // It waits for the page to come back, and nobody has to know.
        desk.press(.command("autofill.grid"))
        try await wait("the fill") { desk.autofill?.run?.placed == true }
        XCTAssertEqual(desk.autofill?.run?.ending, "filled")
    }

    private func fillAndLookUp(_ make: (StudioFiles) -> any BesideDesk) async throws {
        let files = try Real.files()
        let desk = try desk(files, make(files))
        try await wait("the word list") { desk.autofill?.words.status == .ready }
        for letter in "TEMPO" { desk.press(.key(String(letter))) }
        desk.press(.command("autofill.grid"))
        try await wait("the fill") { desk.autofill?.run?.placed == true }
        XCTAssertEqual(desk.puzzle?.letters.prefix(5), ["T", "E", "M", "P", "O"])
        XCTAssertEqual(desk.puzzle?.numbers.filledSquares, 25)
        XCTAssertEqual(desk.puzzle?.suggested.count, 20)
        let story = try XCTUnwrap(desk.story(from: 0))
        XCTAssertEqual(story.entries?.count, 10)
        XCTAssertEqual(story.settled?.count, 25)
        XCTAssertGreaterThan(story.next, 0)

        desk.press(.square(0))
        desk.shows.insert(.clues)
        try await wait("the definition") { desk.clues?.definition?.status == "ready" }
        XCTAssertEqual(desk.clues?.definition?.definition?.groups.isEmpty, false)
    }
    private func desk(_ files: StudioFiles, _ beside: any BesideDesk) throws -> StudioDesk {
        let desk = try XCTUnwrap(
            StudioDesk(files: files, beside: beside, storage: MemoryStorage(), outside: .device))
        desk.onFault = { XCTFail($0) }
        let new = DeskNewPuzzle(rows: 5, cols: 5, preset: "mini", symmetry: "none", themeEntries: [])
        XCTAssertEqual(desk.open(id: "p", document: desk.create(new)), .open)
        return desk
    }
    private func wait(_ what: String, _ until: () -> Bool) async throws {
        let from = Date()
        while !until() {
            if Date().timeIntervalSince(from) > 60 { return XCTFail("\(what) never came") }
            try await Task.sleep(for: .milliseconds(5))
        }
    }
    #endif
}

#if os(macOS)
/// The word list and the definitions of this checkout.
enum Real {
    static func files() throws -> StudioFiles {
        let words = try words.get()
        let pack = try XCTUnwrap(pack)
        return StudioFiles(program: try ProgramHere.text(), words: { words }, definitions: { pack.file($0) })
    }
    private static let pack = DefinitionPack(
        packed: ProgramHere.checkout.appending(path: "packages/definitions/definitions.br"),
        cache: FileManager.default.temporaryDirectory.appending(path: "studio-definitions-tests-\(getpid())"))
    private static let words = Result { () throws -> Data in
        let folder = ProgramHere.checkout.appending(path: "packages/fill/words")
        let list = try XCTUnwrap(
            FileManager.default.contentsOfDirectory(atPath: folder.path).first { $0.hasSuffix(".words") })
        let run = Process()
        run.executableURL = URL(filePath: "/usr/bin/gunzip")
        run.arguments = ["-c", folder.appending(path: list).path]
        let out = Pipe()
        run.standardOutput = out
        try run.run()
        let data = out.fileHandleForReading.readDataToEndOfFile()
        run.waitUntilExit()
        return data
    }
}
#endif
