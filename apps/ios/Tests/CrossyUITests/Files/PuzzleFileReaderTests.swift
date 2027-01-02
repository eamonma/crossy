import CrossyProtocol
import XCTest

@testable import CrossyUI

// Reading a file another app holds, and keeping it until the server has it.

final class PuzzleFileReaderTests: XCTestCase {
    private var folder: URL!

    override func setUpWithError() throws {
        folder = URL.temporaryDirectory.appending(path: UUID().uuidString, directoryHint: .isDirectory)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    }
    override func tearDownWithError() throws { try FileManager.default.removeItem(at: folder) }

    private var outside: PuzzleFileReader { PuzzleFileReader(home: folder.appending(path: "app")) }
    private func file(_ name: String, _ bytes: Data, in folder: URL? = nil) throws -> URL {
        let url = (folder ?? self.folder).appending(path: name)
        try bytes.write(to: url)
        return url
    }

    func test_aFileIsReadWhole_andIsLeftWhereItLies() async throws {
        let url = try file("friday.puz", Data([1, 2, 3]))
        let answer = await outside.read(url)
        XCTAssertEqual(answer, .success(PuzzleFile(name: "friday.puz", bytes: Data([1, 2, 3]))))
        XCTAssertTrue(FileManager.default.fileExists(atPath: url.path))
    }

    func test_aCopyThePhoneMadeForThisApp_isTakenAway() async throws {
        let url = try file("friday.puz", Data([1]))
        let answer = await PuzzleFileReader(home: folder).read(url)
        XCTAssertEqual(answer, .success(PuzzleFile(name: "friday.puz", bytes: Data([1]))))
        XCTAssertFalse(FileManager.default.fileExists(atPath: url.path))
    }

    func test_theLargestFileIsRead_andOneByteMoreIsTooBig() async throws {
        let most = PuzzleDocument.maxFileBytes
        let fits = await outside.read(try file("a.puz", Data(count: most)))
        XCTAssertEqual(try fits.get().bytes.count, most)
        let over = await outside.read(try file("b.puz", Data(count: most + 1)))
        XCTAssertEqual(over, .failure(.server(.fileTooBig)))
    }

    func test_aFileThatIsGone_orIsAFolder_couldNotBeRead() async {
        let gone = await outside.read(folder.appending(path: "gone.puz"))
        XCTAssertEqual(gone, .failure(.unreadable))
        let isFolder = await outside.read(folder)
        XCTAssertEqual(isFolder, .failure(.unreadable))
    }

    func test_aFileThatCouldNotBeFetched_isTheNetworks() {
        let wrapped = NSError(
            domain: NSCocoaErrorDomain, code: 256, userInfo: [NSUnderlyingErrorKey: URLError(.notConnectedToInternet)])
        for error: any Error in [
            CocoaError(.ubiquitousFileUnavailable), URLError(.timedOut), wrapped,
            NSError(domain: "NSFileProviderErrorDomain", code: -1004),
        ] { XCTAssertEqual(PuzzleFileReader.refusal(error), .offline, "\(error)") }
        XCTAssertEqual(PuzzleFileReader.refusal(CocoaError(.fileReadNoPermission)), .unreadable)
    }

    // MARK: The shelf

    private func kept(_ name: String, at seconds: Double, owner: String? = nil) -> KeptPuzzleFile {
        KeptPuzzleFile(
            id: UUID(), file: PuzzleFile(name: name, bytes: Data([7])), owner: owner,
            openedAt: Date(timeIntervalSince1970: seconds))
    }

    func test_theShelfHasWhatWasLeftOnIt_asItWasOpened_andNothingElse() async throws {
        let place = folder.appending(path: "shelf")
        XCTAssertEqual(PuzzleFileShelf(folder: place).all(), [])
        let shelf = PuzzleFileShelf(folder: place)
        let (first, second, third) = (kept("a", at: 1), kept("b", at: 2, owner: "ana"), kept("c", at: 3))
        for one in [third, first, second] { await shelf.keep(one) }
        await shelf.drop(first.id)
        try Data("no file of ours".utf8).write(to: place.appending(path: "odd"))
        XCTAssertEqual(PuzzleFileShelf(folder: place).all(), [second, third])
    }
}
