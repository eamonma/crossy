import CrossyBoards
import CrossyCopy
import CrossyDesign
import CrossyProtocol
import XCTest

@testable import CrossyUI

// When a solved puzzle's ending is shown, and what the finish waits for (PROTOCOL.md section 12, "Showing an ending").
// The clock is the real one, run short.

@MainActor
final class PuzzleEndingTests: XCTestCase {
    /// Counts what is asked for, and answers what it was given, one after another and then the last for good.
    private actor Room {
        enum Said { case body(Data), none, nothing }
        private(set) var asked = 0
        private(set) var read: [String] = []
        private var said: [Said]
        private let pictures: [String: Data]
        private let takes: Double

        init(_ said: [Said], pictures: [String: Data] = [:], takes: Double = 0) {
            (self.said, self.pictures, self.takes) = (said, pictures, takes)
        }
        func ask() async throws -> Data? {
            asked += 1
            let now = said.count > 1 ? said.removeFirst() : said[0]
            try await Task.sleep(for: .milliseconds(takes))
            switch now {
            case .body(let data): return data
            case .none: return nil
            case .nothing: throw URLError(.notConnectedToInternet)
            }
        }
        func picture(_ hash: String) -> Data? {
            read.append(hash)
            return pictures[hash]
        }
    }

    private let puzzle = GridPuzzle(rows: 3, cols: 3, blocks: [4])
    private let letters = [0: "C", 1: "A", 2: "R", 3: "A", 5: "G", 6: "T", 7: "E", 8: "N"]
    private let quick = PuzzleEnding.Timing(settle: 30, late: 400, retry: 10, giveUp: 200)
    private let sum = String(repeating: "a", count: 64)

    /// Nothing is drawn, and two letters light: 200 ms in all.
    private let strip = Data(
        #"{"art":[],"strip":{"things":[],"boards":[{},{"ms":150,"hold":50,"lit":{"cells":[0,1],"line":"CA"}}]}}"#.utf8)
    private func picture(over: Bool = false, alt: String = "null") -> Data {
        Data(#"{"art":[{"picture":"\#(sum)","alt":\#(alt),"over":\#(over),"frame":{"x":0,"y":0,"w":3,"h":3}}]}"#.utf8)
    }

    private func ending(_ room: Room, plain: Bool = false, lessMotion: Bool = false) -> PuzzleEnding {
        let ending = PuzzleEnding(
            source: .init(ask: { try await room.ask() }, read: { await room.picture($0) }), timing: quick)
        ending.want(plain: plain, lessMotion: lessMotion, on: .studio)
        return ending
    }
    private var now: TimeInterval { Date().timeIntervalSinceReferenceDate }
    private func begin(_ ending: PuzzleEnding, landed: Bool = true, tv: Bool = false) -> TimeInterval {
        let at = now
        ending.begin(landedAt: landed ? at : nil, withTV: tv, puzzle: puzzle, letters: letters, points: 30)
        return at
    }
    private func until(_ seconds: Double = 3, line: UInt = #line, _ isSo: () -> Bool) async {
        let end = now + seconds
        while !isSo(), now < end { try? await Task.sleep(for: .milliseconds(4)) }
        XCTAssert(isSo(), "it never came", line: line)
    }

    func test_nothingIsAskedBeforeTheGameIsCompleted_INV6() async {
        let room = Room([.body(strip)])
        let ending = ending(room)
        try? await Task.sleep(for: .milliseconds(40))
        let asked = await room.asked
        XCTAssertEqual(asked, 0)
        XCTAssertFalse(ending.replays)
        XCTAssertFalse(ending.holds)
        XCTAssertEqual(ending.words, "")
    }

    func test_whoeverSawTheLastLetterSeesItOnce_andThenTheFinishGoesOn_PROTOCOL12() async throws {
        let room = Room([.body(strip)])
        let ending = ending(room)
        let landed = begin(ending)
        XCTAssertTrue(ending.holds)
        await until { ending.play != nil }
        XCTAssertGreaterThanOrEqual(try XCTUnwrap(ending.play).startedAt, landed + 0.03, "the last letter is seen first")
        XCTAssertTrue(ending.holds)
        XCTAssertEqual(ending.words, "CA")
        await until { ending.play == nil }
        XCTAssertFalse(ending.holds)
        XCTAssertGreaterThanOrEqual(try XCTUnwrap(ending.over), landed + 0.23)
        XCTAssertTrue(ending.replays)
        let asked = await room.asked
        XCTAssertEqual(asked, 1)
    }

    func test_withNoEndingTheFinishIsAsIfItHadNeverWaited_PROTOCOL12() async {
        let unknown = Data(#"{"art":[{"kit":"stars"}],"hologram":{"deep":true}}"#.utf8)
        for said in [Room.Said.none, .body(Data("no".utf8)), .body(unknown)] {
            let ending = ending(Room([said]))
            let landed = begin(ending)
            await until { !ending.holds }
            XCTAssertEqual(ending.over, landed)
            XCTAssertEqual(ending.span, 0)
            XCTAssertNil(ending.play)
            XCTAssertFalse(ending.replays)
        }
    }

    func test_aShowPlaysToItsEnd_andIsSpokenOfInOneLine_PROTOCOL12() async throws {
        let show = Data(#"{"art":[],"show":{"props":[],"events":[{"at":0.2,"sound":"bell"}],"home":1}}"#.utf8)
        let ending = ending(Room([.body(show)]))
        let landed = begin(ending)
        await until { ending.play != nil }
        XCTAssertEqual(ending.words, Copy.solve.ending.show)
        XCTAssertNotNil(ending.parts.first as? ShowPart)
        await until { ending.play == nil }
        XCTAssertGreaterThanOrEqual(try XCTUnwrap(ending.over), landed + 1.93)
        XCTAssertTrue(ending.replays)
    }

    func test_aRoomThatDoesNotAnswerIsAskedAgain_andANoIsNot() async {
        let later = Room([.nothing, .nothing, .body(strip)])
        let ending = ending(later)
        _ = begin(ending)
        await until { ending.play != nil }
        let asked = await later.asked
        XCTAssertEqual(asked, 3)

        let no = Room([.none])
        let none = self.ending(no)
        _ = begin(none)
        await until { !none.holds }
        try? await Task.sleep(for: .milliseconds(40))
        let once = await no.asked
        XCTAssertEqual(once, 1)
    }

    func test_whatIsLateIsNotWaitedFor_andIsThereToReplay_PROTOCOL12() async throws {
        let timing = PuzzleEnding.Timing(settle: 10, late: 60, retry: 10, giveUp: 2000)
        let room = Room([.body(strip)], takes: 160)
        let ending = PuzzleEnding(
            source: .init(ask: { try await room.ask() }, read: { await room.picture($0) }), timing: timing)
        let landed = begin(ending)
        await until { !ending.holds }
        XCTAssertLessThan(try XCTUnwrap(ending.over), landed + 0.15)
        await until { ending.replays }
        try? await Task.sleep(for: .milliseconds(60))
        XCTAssertNil(ending.play, "the finish has gone on")
        ending.replay()
        await until { ending.play?.again == true }
    }

    func test_whoeverComesLaterIsAskedForNothingByItself_andCanReplay_PROTOCOL12() async {
        let room = Room([.body(picture())], pictures: [sum: MadePicture.flat([MadePicture.red])])
        let ending = ending(room)
        _ = begin(ending, landed: false)
        XCTAssertFalse(ending.holds)
        await until { ending.replays }
        XCTAssertNil(ending.play)
        var read = await room.read
        XCTAssertEqual(read, [], "no picture is fetched")
        ending.replay()
        await until { ending.play?.again == true }
        read = await room.read
        XCTAssertEqual(read, [sum])
        ending.aside()
        XCTAssertNil(ending.play, "the board has gone from its finish")
        ending.replay()
        await until { ending.play != nil }
    }

    func test_itCanBeSkippedFromItsFirstMoment_PROTOCOL12() async throws {
        let ending = ending(Room([.body(strip)]))
        _ = begin(ending)
        await until { ending.play != nil }
        ending.skip()
        XCTAssertNil(ending.play)
        XCTAssertFalse(ending.holds)
        XCTAssertLessThan(now - (try XCTUnwrap(ending.over)), 0.1)
        try? await Task.sleep(for: .milliseconds(300))
        XCTAssertNil(ending.play, "what was to end the first does nothing to what follows")
    }

    func test_plainGridShowsNone_andTheFinishDoesNotWait_PROTOCOL12() async {
        let room = Room([.body(picture())])
        let ending = ending(room, plain: true)
        let landed = begin(ending)
        XCTAssertEqual(ending.over, landed)
        try? await Task.sleep(for: .milliseconds(60))
        XCTAssertNil(ending.play)
        XCTAssertFalse(ending.replays)
        let read = await room.read
        XCTAssertEqual(read, [])
    }

    func test_withLessMotionItsLastMomentIsHeld_PROTOCOL12() async {
        let ending = ending(Room([.body(strip)]), lessMotion: true)
        _ = begin(ending)
        await until { ending.play != nil }
        XCTAssertEqual(ending.play?.isStill, true)
    }

    /// In a room with a TV no phone says a title before the TV does, whoever skipped.
    func test_withATVTheTitlesCountFromWhenTheWholeEndingIsOver_PROTOCOL12() async throws {
        for tv in [true, false] {
            let ending = ending(Room([.body(strip)]))
            let landed = begin(ending, tv: tv)
            await until { ending.play != nil }
            let started = try XCTUnwrap(ending.play?.startedAt)
            ending.skip()
            let over = try XCTUnwrap(ending.over)
            XCTAssertEqual(ending.titlesCount(from: over), tv ? started + 0.2 : over, accuracy: 0.001)
            XCTAssertGreaterThan(ending.titlesCount(from: over), landed)
        }
    }

    func test_theMakersWordsAreSaid_orThatThereAreNone() async {
        for (alt, words) in [("null", Copy.solve.ending.picture), (#""A whale""#, "A whale")] {
            let room = Room([.body(picture(alt: alt))], pictures: [sum: MadePicture.flat([MadePicture.red])])
            let ending = ending(room)
            _ = begin(ending)
            await until { ending.play != nil }
            XCTAssertEqual(ending.words, words)
        }
    }

    // MARK: - A moving picture

    func test_aFilmPlaysOneRound_andStopsOnItsLastFrame_PROTOCOL12() async throws {
        let colors = [MadePicture.red, MadePicture.blue, MadePicture.night]
        let data = MadePicture.flat(colors, type: .gif)
        let film = try XCTUnwrap(EndingFilm(data))
        XCTAssertEqual(film.length, 300, "a frame that says no time stands for a tenth of a second")
        XCTAssertEqual([0, 99, 100, 250, 9000].map(film.frame), [0, 0, 1, 2, 2])

        let layer = ArtLayer(picture: sum, alt: nil, frame: ArtFrame(x: 0, y: 0, w: 3, h: 3))
        let part = try XCTUnwrap(PicturePart(.init(layer: layer, over: false), data, on: puzzle, points: 30))
        await part.rewind(toLast: false, on: .studio)
        func red(_ ms: Double) throws -> Int {
            let image = try XCTUnwrap(part.images(at: ms).first?.image)
            return Int(try XCTUnwrap(PictureFile.pixels(width: 1, height: 1) {
                $0.draw(image, in: CGRect(x: 0, y: 0, width: 1, height: 1))
            })[0])
        }
        XCTAssertGreaterThan(try red(0), 150)
        // The night has 12 of red in it, and the blue before it 30. Frames open in their own time.
        for _ in 0..<1000 where try red(5000) > 20 { try await Task.sleep(for: .milliseconds(10)) }
        XCTAssertLessThanOrEqual(try red(5000), 20, "the last")
        // By day a letter cannot be read on a dark picture, so the squares hold it back.
        XCTAssertGreaterThan(part.veil(on: .studio), 0.3)
        // And once more from the first.
        await part.rewind(toLast: false, on: .studio)
        XCTAssertGreaterThan(try red(0), 150)
    }
}
