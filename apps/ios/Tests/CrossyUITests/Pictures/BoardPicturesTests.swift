import CrossyCopy
import CrossyDesign
import CrossyProtocol
import XCTest

@testable import CrossyUI

// A room's pictures, from the puzzle's layers to what the board draws (PROTOCOL.md section 12, "A picture on
// the board").

@MainActor
final class BoardPicturesTests: XCTestCase {
    private let puzzle = GridPuzzle(rows: 5, cols: 5, blocks: [0, 24], numbers: [1: 1])

    private func layer(_ name: String, alt: String? = nil, x: Double = 0) -> ArtLayer {
        ArtLayer(
            picture: String(repeating: name, count: 64), alt: alt, frame: ArtFrame(x: x, y: 0, w: 5, h: 5))
    }

    /// Counts what is asked for.
    private actor Room {
        private(set) var asked: [String] = []
        let pictures: [String: Data]
        init(_ pictures: [String: Data]) { self.pictures = pictures }
        func read(_ hash: String) -> Data? {
            asked.append(String(hash.prefix(1)))
            return pictures[String(hash.prefix(1))]
        }
    }

    private func pictures(_ room: Room, _ layers: [ArtLayer]) -> BoardPictures {
        let pictures = BoardPictures { await room.read($0) }
        pictures.lay(layers, on: puzzle)
        return pictures
    }

    func test_theBoardHasThemOnceTheyHaveCome_theFirstLowest_andIsPlainUntilThen() async throws {
        let room = Room(["a": MadePicture.flat([MadePicture.red]), "b": MadePicture.flat([MadePicture.blue])])
        let made = pictures(room, [layer("a"), layer("b", x: -0.5)])
        XCTAssertNil(made.art(on: .studio))
        await made.prepare(on: .studio, isPlain: false, displayScale: 3)
        let art = try XCTUnwrap(made.art(on: .studio))
        XCTAssertEqual(art.pictures.map(\.frame.minX), [0, -18])
        XCTAssertEqual(art.pictures.map(\.frame.width), [180, 180])
    }

    func test_oneThatDoesNotComeOrWillNotOpenIsLeftOut_andTheOthersAreNot() async throws {
        let svg = Data(#"<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>"#.utf8)
        let room = Room([
            "b": Data("no picture".utf8), "c": MadePicture.flat([MadePicture.red]), "d": svg,
            // A kind the server never keeps.
            "e": MadePicture.flat([MadePicture.red], type: .tiff),
        ])
        let made = pictures(room, ["a", "b", "c", "d", "e"].map { layer($0) })
        await made.prepare(on: .studio, isPlain: false, displayScale: 3)
        XCTAssertEqual(try XCTUnwrap(made.art(on: .studio)).pictures.count, 1)

        let none = pictures(room, [layer("a"), layer("b")])
        await none.prepare(on: .studio, isPlain: false, displayScale: 3)
        XCTAssertNil(none.art(on: .studio), "the plain grid, and no mark")
    }

    func test_aPictureIsReadAndOpenedOnce_forEveryGroundAndEveryLetter() async throws {
        let room = Room(["a": MadePicture.flat([MadePicture.night])])
        let made = pictures(room, [layer("a")])
        await made.prepare(on: .studio, isPlain: false, displayScale: 3)
        await made.prepare(on: .observatory, isPlain: false, displayScale: 3)
        await made.prepare(on: .studio, isPlain: false, displayScale: 3)
        let asked = await room.asked
        XCTAssertEqual(asked, ["a"])
        // Dark ink needs a veil over it, and bone does not.
        XCTAssertGreaterThan(try XCTUnwrap(made.art(on: .studio)).veil, 0.3)
        XCTAssertEqual(try XCTUnwrap(made.art(on: .observatory)).veil, 0)
        // On a ground it has not been measured on, enough for any picture.
        let other = try XCTUnwrap(GridGround.allCases.first { $0 != .studio && $0 != .observatory })
        XCTAssertEqual(try XCTUnwrap(made.art(on: other)).veil, PictureVeil.full)
    }

    /// The black squares hold no letter, so what is on them asks for no veil.
    func test_onlyTheOpenSquaresAreMeasured() async throws {
        let room = Room(["a": MadePicture.flat([MadePicture.night])])
        let made = BoardPictures { await room.read($0) }
        let corner = ArtLayer(
            picture: String(repeating: "a", count: 64), alt: nil, frame: ArtFrame(x: 0, y: 0, w: 1, h: 1))
        made.lay([corner], on: puzzle)
        await made.prepare(on: .studio, isPlain: false, displayScale: 3)
        XCTAssertEqual(try XCTUnwrap(made.art(on: .studio)).veil, 0)
    }

    func test_plainGridAsksForNothing_andLetsGoOfWhatItHad() async {
        let room = Room(["a": MadePicture.flat([MadePicture.red])])
        let made = pictures(room, [layer("a")])
        await made.prepare(on: .studio, isPlain: true, displayScale: 3)
        var asked = await room.asked
        XCTAssertEqual(asked, [])
        XCTAssertTrue(made.isPictured, "the switch and the words stay")
        await made.prepare(on: .studio, isPlain: false, displayScale: 3)
        XCTAssertNotNil(made.art(on: .studio))
        await made.prepare(on: .studio, isPlain: true, displayScale: 3)
        XCTAssertNil(made.art(on: .studio))
        asked = await room.asked
        XCTAssertEqual(asked, ["a"])
    }

    /// Known with the puzzle, so that the board opens where it will stay, and let go of when none will be drawn.
    func test_howFarTheyPassTheGridIsKnownBeforeTheyCome_andIsNothingWhenTheyDoNot() async {
        let here = Room(["a": MadePicture.flat([MadePicture.red])])
        let made = pictures(here, [layer("a", x: -1)])
        let past = BoardReach(left: 36, top: 0, right: 0, bottom: 0)
        XCTAssertEqual(made.reach, past)
        await made.prepare(on: .studio, isPlain: false, displayScale: 3)
        XCTAssertEqual(made.reach, past)

        let away = pictures(Room([:]), [layer("a", x: -1)])
        XCTAssertEqual(away.reach, past)
        await away.prepare(on: .studio, isPlain: false, displayScale: 3)
        XCTAssertEqual(away.reach, .none)
        // One of two: what came is what is reached for.
        let half = pictures(here, [layer("a"), layer("b", x: -1)])
        await half.prepare(on: .studio, isPlain: false, displayScale: 3)
        XCTAssertEqual(half.reach, .none)
    }

    // MARK: Its pixels

    func test_aPictureHoldsNoMorePixelsThanTheClosestZoomShows_andNoneItNeverHad() throws {
        let large = MadePicture.flat([MadePicture.red], width: 1_600, height: 1_600)
        // Five squares at 72 points and three pixels to a point.
        XCTAssertEqual(PictureFile.open(large, across: 5, down: 5, displayScale: 3)?.width, 1_080)
        XCTAssertEqual(PictureFile.open(large, across: 15, down: 15, displayScale: 3)?.width, 1_600)
        // A long one keeps what its longer need asks for.
        let long = try XCTUnwrap(PictureFile.open(large, across: 5, down: 10, displayScale: 3))
        XCTAssertEqual([long.width, long.height], [1_600, 1_600])
    }

    func test_aMovingPictureShowsItsFirstFrame() throws {
        let moving = MadePicture.flat([MadePicture.red, MadePicture.blue], type: .gif)
        let image = try XCTUnwrap(PictureFile.open(moving, across: 5, down: 5, displayScale: 3))
        let pixels = try XCTUnwrap(PictureFile.pixels(width: 1, height: 1) { context in
            context.draw(image, in: CGRect(x: 0, y: 0, width: 1, height: 1))
        })
        XCTAssertGreaterThan(pixels[0], 150)
        XCTAssertLessThan(pixels[2], 80)
    }

    // MARK: Its words

    func test_theMakersWordsAreSaid_orThatThereAreNone_eachOnce() {
        let room = Room([:])
        XCTAssertNil(pictures(room, []).words)
        XCTAssertFalse(pictures(room, []).isPictured)
        XCTAssertEqual(pictures(room, [layer("a", alt: "A moon over a lake.")]).words, "A moon over a lake.")
        XCTAssertEqual(pictures(room, [layer("a")]).words, Copy.solve.grid.picture)
        XCTAssertEqual(pictures(room, [layer("a"), layer("b")]).words, Copy.solve.grid.picture)
        XCTAssertEqual(
            pictures(room, [layer("a", alt: "A moon."), layer("b", alt: "Stars.")]).words, "A moon. Stars.")
    }
}
