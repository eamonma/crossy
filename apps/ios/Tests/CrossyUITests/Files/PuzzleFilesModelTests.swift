import CrossyCopy
import CrossyProtocol
import XCTest

@testable import CrossyUI

// Files on their way into somebody's puzzles: one bad one never stops the others, and none is lost to a sign-in, a
// network or a closed app.

/// The server. It answers each file by what is in it, and waits where a test holds it.
@MainActor
private final class Server: PuzzleFilesPort {
    private(set) var sent: [String] = []
    private var refusals: [String: FileRefusal] = [:]
    private var isHeld = false
    private var held: [CheckedContinuation<Void, Never>] = []

    func refuse(_ text: String, _ why: FileRefusal?) { refusals[text] = why }
    func hold() { isHeld = true }
    func letGo() {
        isHeld = false
        for one in held { one.resume() }
        held = []
    }

    func add(_ body: Data) async -> Result<PuzzleView, FileRefusal> {
        let text = (try? JSONDecoder().decode(PuzzleDocument.self, from: body).document) ?? "?"
        sent.append(text)
        if isHeld { await withCheckedContinuation { held.append($0) } }
        if let why = refusals[text] { return .failure(why) }
        return .success(PuzzleView(puzzleId: "puzzle \(text)", puzzle: .blank))
    }
}

/// The files other apps hold. One that is not on the phone yet comes when it is brought.
@MainActor
private final class Elsewhere {
    private var fetched: [String: CheckedContinuation<Void, Never>] = [:]

    func read(_ url: URL) async -> Result<PuzzleFile, FileRefusal> {
        let name = url.lastPathComponent
        if name.hasPrefix("big") { return .failure(.server(.fileTooBig)) }
        if name.hasPrefix("far") { await withCheckedContinuation { fetched[name] = $0 } }
        return .success(PuzzleFile(name: name, bytes: Data(name.utf8)))
    }
    func isAsked(for name: String) -> Bool { fetched[name] != nil }
    func bring(_ name: String) { fetched.removeValue(forKey: name)?.resume() }
}

@MainActor
final class PuzzleFilesModelTests: XCTestCase {
    private var folder: URL!
    private let server = Server()
    private let elsewhere = Elsewhere()
    private var settled: [FileNews] = []

    override func setUp() async throws {
        folder = URL.temporaryDirectory.appending(path: UUID().uuidString, directoryHint: .isDirectory)
    }
    override func tearDown() async throws { try? FileManager.default.removeItem(at: folder) }

    private func model(signedInAs userId: String? = "ana") -> PuzzleFilesModel {
        let model = PuzzleFilesModel(
            port: server, read: { [elsewhere] in await elsewhere.read($0) }, shelf: PuzzleFileShelf(folder: folder))
        model.onSettled = { [weak self] in self?.settled.append($0) }
        model.account(isSignedIn: userId != nil, userId: userId)
        return model
    }
    private func urls(_ names: String...) -> [URL] { names.map { URL(filePath: "/files/\($0)") } }
    private var left: [String] { PuzzleFileShelf(folder: folder).all().map(\.file.name) }

    private func waitForFiles(_ count: Int = 1, file: StaticString = #filePath, line: UInt = #line) async {
        await waitForUI("the files to be answered", file: file, line: line) { settled.count == count }
    }
    private func waitForShelf(_ names: [String], file: StaticString = #filePath, line: UInt = #line) async {
        await waitForUI("the shelf to hold \(names)", file: file, line: line) { Set(left) == Set(names) }
    }

    func test_oneFile_isAdded_isNotSpokenOf_andIsNotKept() async {
        let model = model()
        model.open(urls("a.ipuz")) { self.settled.append($0) }
        await waitForFiles()
        XCTAssertEqual(settled[0].puzzleIds, ["puzzle a.ipuz"])
        XCTAssertNil(model.news)
        XCTAssertNil(model.adding)
        await waitForShelf([])
    }

    func test_oneBadFileNeverStopsTheOthers() async {
        server.refuse("b.ipuz", .server(.diagramless))
        let model = model()
        model.open(urls("big.puz", "b.ipuz", "c.ipuz")) { self.settled.append($0) }
        await waitForFiles()
        XCTAssertEqual(settled[0].puzzleIds, ["puzzle c.ipuz"])
        XCTAssertEqual(model.news?.lines.map(\.file), ["big.puz", "b.ipuz"])
        XCTAssertEqual(model.news?.canTryAgain, false)
        model.close()
        XCTAssertNil(model.news)
        await waitForShelf([])
    }

    func test_aFileThatHasToBeFetched_holdsUpNoneOfTheOthers() async {
        let model = model()
        model.open(urls("far.ipuz", "b.ipuz")) { self.settled.append($0) }
        await waitForUI("the one that is here to be added") { model.adding == .init(number: 2, count: 2) }
        XCTAssertTrue(settled.isEmpty)
        await waitForUI("the far one to be asked for") { elsewhere.isAsked(for: "far.ipuz") }
        elsewhere.bring("far.ipuz")
        await waitForFiles()
        XCTAssertEqual(settled[0].puzzleIds, ["puzzle far.ipuz", "puzzle b.ipuz"], "in the order they were opened")
    }

    func test_whatBecameOfFiles_isToldWhereTheyWereOpened() async {
        let model = model()
        var told: [FileNews] = []
        model.open(urls("a.ipuz")) { told.append($0) }
        await waitForUI("the files to be answered") { told.count == 1 }
        XCTAssertTrue(settled.isEmpty)
    }

    func test_filesOpenedOneByOne_areOneLot() async {
        server.hold()
        let model = model()
        model.open(urls("a.ipuz")) { self.settled.append($0) }
        model.open(urls("b.ipuz")) { self.settled.append($0) }
        XCTAssertEqual(model.adding, .init(number: 1, count: 2))
        await waitForUI("the file to be sent") { !server.sent.isEmpty }
        server.letGo()
        await waitForFiles()
        XCTAssertEqual(settled[0].puzzleIds.count, 2)
    }

    // MARK: Stopping

    func test_stopped_whatWasAddedStays_andTheRestIsLetGo() async {
        let model = model()
        model.open(urls("a.ipuz", "far.ipuz")) { self.settled.append($0) }
        await waitForUI("the first to be added") { model.adding == .init(number: 2, count: 2) }
        model.stop()
        await waitForFiles()
        XCTAssertEqual(settled[0].puzzleIds, ["puzzle a.ipuz"])
        XCTAssertNil(model.adding)
        await waitForShelf([])
    }

    func test_stoppedWithNothingAdded_saysNothing() async {
        server.hold()
        let model = model()
        model.open(urls("a.ipuz")) { self.settled.append($0) }
        await waitForUI("the file to be sent") { !server.sent.isEmpty }
        model.stop()
        XCTAssertNil(model.adding)
        server.letGo()
        model.open(urls("b.ipuz")) { self.settled.append($0) }
        await waitForFiles()
        XCTAssertEqual(settled[0].puzzleIds, ["puzzle b.ipuz"])
    }

    // MARK: The network

    func test_aFileTheNetworkFailed_isKept_andIsSentAgain() async {
        server.refuse("a.ipuz", .offline)
        let model = model()
        model.open(urls("a.ipuz")) { self.settled.append($0) }
        await waitForFiles()
        XCTAssertEqual(model.news?.lines.map(\.says), [Copy.common.errors.network])
        XCTAssertEqual(model.news?.canTryAgain, true)
        XCTAssertEqual(left, ["a.ipuz"])

        server.refuse("a.ipuz", nil)
        model.tryAgain()
        XCTAssertNotNil(model.adding)
        await waitForFiles(2)
        XCTAssertEqual(settled[1].puzzleIds, ["puzzle a.ipuz"])
        await waitForShelf([])
    }

    func test_closingWhatWasSaid_letsGoOfWhatTheNetworkFailed() async {
        server.refuse("a.ipuz", .offline)
        let model = model()
        model.open(urls("a.ipuz")) { self.settled.append($0) }
        await waitForFiles()
        model.close()
        await waitForShelf([])
    }

    func test_anAppClosedHalfway_sendsTheFileWhenItIsOpenedAgain() async {
        server.hold()
        let closed = model()
        closed.open(urls("a.ipuz")) { self.settled.append($0) }
        await waitForShelf(["a.ipuz"])

        let reopened = model()
        XCTAssertEqual(reopened.adding, .init(number: 1, count: 1))
        server.letGo()
        await waitForUI("the file to be added") { reopened.adding == nil }
        XCTAssertEqual(settled.last?.puzzleIds, ["puzzle a.ipuz"])
    }

    // MARK: Signing in

    func test_signedOut_aFileWaitsForTheSignIn() async {
        let model = model(signedInAs: nil)
        model.open(urls("a.ipuz")) { self.settled.append($0) }
        XCTAssertEqual(model.waiting, ["a.ipuz"])
        XCTAssertNil(model.adding)
        await waitForShelf(["a.ipuz"])
        XCTAssertEqual(server.sent, [])

        model.account(isSignedIn: true, userId: "ana")
        XCTAssertEqual(model.waiting, [])
        await waitForFiles()
        XCTAssertEqual(settled[0].puzzleIds, ["puzzle a.ipuz"])
    }

    func test_signedOut_aFileWaitsThroughAClosedAppToo() async {
        model(signedInAs: nil).open(urls("a.ipuz")) { self.settled.append($0) }
        await waitForShelf(["a.ipuz"])
        let reopened = model(signedInAs: nil)
        XCTAssertEqual(reopened.waiting, ["a.ipuz"])
        reopened.account(isSignedIn: true, userId: "ana")
        await waitForFiles()
        XCTAssertEqual(settled[0].puzzleIds, ["puzzle a.ipuz"])
    }

    func test_aSignInThatEndsUnderAFile_keepsIt() async {
        server.refuse("a.ipuz", .server(.unauthorized))
        let model = model()
        model.open(urls("a.ipuz")) { self.settled.append($0) }
        await waitForFiles()
        model.account(isSignedIn: false, userId: nil)
        XCTAssertEqual(model.waiting, ["a.ipuz"])
        server.refuse("a.ipuz", nil)
        model.account(isSignedIn: true, userId: "ana")
        await waitForFiles(2)
        XCTAssertEqual(settled[1].puzzleIds, ["puzzle a.ipuz"])
    }

    func test_onePersonsFile_neverGoesIntoAnothersPuzzles() async {
        server.refuse("a.ipuz", .offline)
        let model = model(signedInAs: "ana")
        model.open(urls("a.ipuz")) { self.settled.append($0) }
        await waitForFiles()
        model.account(isSignedIn: false, userId: nil)
        server.refuse("a.ipuz", nil)
        model.account(isSignedIn: true, userId: "ben")
        XCTAssertNil(model.adding)
        await waitForShelf([])
        XCTAssertEqual(server.sent, ["a.ipuz"], "once, for ana")
    }

    /// Not even one that was still on its way to the phone as they signed out.
    func test_aFileThatComesAfterItsPersonHasGone_isStillTheirs() async {
        let model = model(signedInAs: "ana")
        model.open(urls("far.ipuz")) { self.settled.append($0) }
        await waitForUI("the far one to be asked for") { elsewhere.isAsked(for: "far.ipuz") }
        model.account(isSignedIn: false, userId: nil)
        elsewhere.bring("far.ipuz")
        await waitForShelf(["far.ipuz"])
        model.account(isSignedIn: true, userId: "ben")
        await waitForShelf([])
        XCTAssertEqual(server.sent, [])
    }

    func test_whatWasSaidToOnePerson_isNotThereForTheNext() async {
        server.refuse("a.ipuz", .server(.diagramless))
        let model = model()
        model.open(urls("a.ipuz")) { self.settled.append($0) }
        await waitForFiles()
        model.account(isSignedIn: false, userId: nil)
        XCTAssertNil(model.news)
    }
}
