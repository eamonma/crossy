import CryptoKit
import Foundation
import XCTest

@testable import CrossyAPI

// The bytes of a puzzle's pictures (PROTOCOL.md section 12, "A picture on the board"): asked for as a member,
// kept on the device by hash, held to a size, and let go of at sign-out.

final class PicturesTests: XCTestCase {
    private var folder: URL!

    override func setUp() {
        folder = FileManager.default.temporaryDirectory.appendingPathComponent("pictures-\(UUID().uuidString)")
    }

    override func tearDown() { try? FileManager.default.removeItem(at: folder) }

    private func sum(_ data: Data) -> String {
        SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }

    /// Counts what is asked of the server.
    private actor Server {
        private(set) var asked = 0
        let answer: Data?
        init(_ answer: Data?) { self.answer = answer }
        func give() throws -> Data {
            asked += 1
            guard let answer else { throw URLError(.notConnectedToInternet) }
            return answer
        }
    }

    private var kept: [String] {
        ((try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []).sorted()
    }

    // MARK: The route

    func test_aPictureIsAskedForAsTheMember_andComesBackWhole_PROTOCOL12() async throws {
        let bytes = Data([0x89, 0x50, 0, 255])
        StubURLProtocol.installWithHeaders { _ in (200, ["Content-Type": "image/png"], bytes) }
        let data = try await makeStubbedClient().gamePicture(gameId: "g1", hash: "ab")
        XCTAssertEqual(data, bytes)
        let asked = try XCTUnwrap(StubURLProtocol.recordedRequests.first)
        XCTAssertEqual("\(asked.method) \(asked.path)", "GET /games/g1/pictures/ab")
        XCTAssertEqual(asked.headers["Authorization"], "Bearer test-token")
    }

    /// The answer may be kept for a year by its own header, where sign-out does not reach.
    func test_theSystemsCacheNeverKeepsAPicture_soSignOutLetsGoOfAll() async throws {
        let configuration = URLSessionConfiguration.ephemeral
        let cache = URLCache(memoryCapacity: 1 << 20, diskCapacity: 0)
        configuration.urlCache = cache
        configuration.protocolClasses = [CacheableStub.self]
        let session = URLSession(configuration: configuration)
        let base = URL(string: "https://api.crossy.test")!
        let client = CrossyAPIClient(
            baseURL: base, tokenProvider: FixedTokenProvider(token: "t"), session: session)

        // Another route's answer is kept, so the cache is really in play.
        _ = try await client.gamePicks("g1")
        try await Task.sleep(for: .milliseconds(200))
        XCTAssertGreaterThan(cache.currentMemoryUsage, 0)
        cache.removeAllCachedResponses()
        try await Task.sleep(for: .milliseconds(100))
        let empty = cache.currentMemoryUsage

        _ = try await client.gamePicture(gameId: "g1", hash: "ab")
        try await Task.sleep(for: .milliseconds(200))
        XCTAssertEqual(cache.currentMemoryUsage, empty)
    }

    // MARK: What is kept

    func test_aRoomOpenedAgainAsksForNothing() async {
        let bytes = Data("a picture".utf8)
        let server = Server(bytes)
        let first = await PictureShelf(folder: folder).picture(sum(bytes)) { try await server.give() }
        // Another run of the app.
        let second = await PictureShelf(folder: folder).picture(sum(bytes)) { try await server.give() }
        let asked = await server.asked
        XCTAssertEqual(first, bytes)
        XCTAssertEqual(second, bytes)
        XCTAssertEqual(asked, 1)
    }

    func test_bytesThatAreNotThePictureNamedAreNoPicture_andAreNotKept() async throws {
        let bytes = Data("a picture".utf8)
        let named = sum(bytes)
        let wrong = Server(Data("another".utf8))
        let read = await PictureShelf(folder: folder).picture(named) { try await wrong.give() }
        XCTAssertNil(read)
        XCTAssertEqual(kept, [])

        // One that went bad on the device is asked for again.
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try Data("torn".utf8).write(to: folder.appendingPathComponent(named))
        let server = Server(bytes)
        let mended = await PictureShelf(folder: folder).picture(named) { try await server.give() }
        XCTAssertEqual(mended, bytes)
    }

    func test_oneThatDoesNotComeIsNil_andIsAskedForTheNextTime() async {
        let bytes = Data("a picture".utf8)
        let shelf = PictureShelf(folder: folder)
        let away = await shelf.picture(sum(bytes)) { throw URLError(.timedOut) }
        XCTAssertNil(away)
        let back = await shelf.picture(sum(bytes)) { bytes }
        XCTAssertEqual(back, bytes)
    }

    func test_aNameThatIsNoHashIsNeverAskedForOrWritten() async {
        let server = Server(Data())
        for name in ["", "../x", String(repeating: "A", count: 64), String(repeating: "a", count: 63)] {
            let read = await PictureShelf(folder: folder).picture(name) { try await server.give() }
            XCTAssertNil(read, name)
        }
        let asked = await server.asked
        XCTAssertEqual(asked, 0)
    }

    func test_theOldestUsedGoFirst_whenThereIsNoRoom() async throws {
        let shelf = PictureShelf(folder: folder, limit: 250)
        let pictures = (0..<4).map { Data(repeating: UInt8($0), count: 100) }
        func put(_ index: Int) async throws {
            _ = await shelf.picture(sum(pictures[index])) { pictures[index] }
            try await Task.sleep(for: .milliseconds(20))
        }
        try await put(0)
        try await put(1)
        try await put(0)  // used again
        try await put(2)
        XCTAssertEqual(kept, [sum(pictures[0]), sum(pictures[2])].sorted())
        // One that is larger than all the room there is comes to the board and is not kept.
        let huge = Data(repeating: 9, count: 300)
        let read = await shelf.picture(sum(huge)) { huge }
        XCTAssertEqual(read, huge)
        XCTAssertEqual(kept, [sum(pictures[0]), sum(pictures[2])].sorted())
    }

    func test_signOutLetsGoOfAll_andOfOneStillOnItsWay() async {
        let bytes = Data("a picture".utf8)
        let late = Data("a late one".utf8)
        let shelf = PictureShelf(folder: folder)
        _ = await shelf.picture(sum(bytes)) { bytes }
        XCTAssertEqual(kept.count, 1)
        _ = await shelf.picture(sum(late)) {
            await shelf.forget()
            return late
        }
        XCTAssertEqual(kept, [])
    }
}

/// Answers that say they may be kept.
private final class CacheableStub: URLProtocol {
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        let response = HTTPURLResponse(
            url: request.url!, statusCode: 200, httpVersion: "HTTP/1.1",
            headerFields: [
                "Content-Type": "image/png", "Cache-Control": "private, max-age=31536000, immutable",
            ])!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .allowed)
        client?.urlProtocol(self, didLoad: Data(repeating: 7, count: 2_000))
        client?.urlProtocolDidFinishLoading(self)
    }
    override func stopLoading() {}
}
