import CrossyFloor
import CrossyProtocol
import XCTest

@testable import CrossyUI

/// A crew's floor as it is read (PROTOCOL.md section 12d, "Puzzles laid out"): every place at once, and the
/// colours page by page, with nothing already there moved.
@MainActor
final class CrewFloorModelTests: XCTestCase {
    private let server = CrewsStandIn()
    private lazy var model = CrewFloorModel(crewId: "sun", port: server)

    private static let stones = (1...5).map { CrewStone(number: $0, x: -7, y: 12 + ($0 - 1) * 4, cols: 3, rows: 3) }
    private static func tile(_ number: Int, kind: String? = nil) -> CrewTile {
        let stone = stones[number - 1]
        return CrewTile(
            number: number, stone: .init(x: stone.x, y: stone.y), face: Sample.face("g-\(number)"),
            solve: CrewSolve(seconds: 60, by: ["maya"], others: 1), completedAt: "2026-12-22T19:41:00.000Z",
            open: true, people: [.init(userId: "maya", slot: 3), .init(userId: nil, slot: nil)],
            squares: [0, 0, nil, 1, 0, nil, nil, 1, 1], order: [0, 1, 3, 4, 7, 8],
            lead: kind.map { .init(kind: $0, by: [0], cell: 4) })
    }
    /// The five after number `out` was taken out: those after it are counted one lower and lie where they did.
    private static func without(_ out: Int) -> (stones: [CrewStone], tile: (Int) -> CrewTile) {
        let was = (1...5).filter { $0 != out }
        let stones = was.enumerated().map { index, number in
            let stone = Self.stones[number - 1]
            return CrewStone(number: index + 1, x: stone.x, y: stone.y, cols: stone.cols, rows: stone.rows)
        }
        return (stones, { number in
            let tile = Self.tile(was[number - 1])
            return CrewTile(
                number: number, stone: tile.stone, face: tile.face, solve: tile.solve, completedAt: tile.completedAt,
                open: tile.open, people: tile.people, squares: tile.squares, order: tile.order, lead: tile.lead)
        })
    }
    private func games() -> [String] { model.tiles.sorted { $0.key < $1.key }.map(\.value.face.gameId) }

    /// Every number after it is now another puzzle's, on pages that have not been read again.
    func test_aPuzzleTakenOut_takesItsTile_andNoneIsLeftUnderAnothersNumber_PROTOCOL12d() async {
        server.tiles[nil] = page([5, 4], next: 4)
        server.tiles[4] = page([3, 2, 1], next: nil)
        await model.look()
        await model.fill()
        let was = FloorKey(model)
        let (stones, tile) = Self.without(2)
        server.tiles[nil] = .success(CrewTiles(tiles: [tile(4)], stones: stones, nextBefore: 4))
        server.tiles[4] = .success(CrewTiles(tiles: [tile(3), tile(2), tile(1)], stones: stones, nextBefore: nil))
        await model.look()
        XCTAssertEqual(model.stones, stones)
        XCTAssertEqual(games(), ["g-1", "g-5"], "the first is where it was, and the last came with the page")
        XCTAssertNotEqual(FloorKey(model), was)
        await model.fill()
        XCTAssertEqual(games(), ["g-1", "g-3", "g-4", "g-5"])
    }

    func test_theLastPuzzleLaid_takenOut_leavesTheRestAlone() async {
        server.tiles[nil] = page([5, 4], next: 4)
        server.tiles[4] = page([3, 2, 1], next: nil)
        await model.look()
        await model.fill()
        let (stones, tile) = Self.without(5)
        server.tiles[nil] = .success(CrewTiles(tiles: [tile(4)], stones: stones, nextBefore: 4))
        await model.look()
        XCTAssertEqual(games(), ["g-1", "g-2", "g-3", "g-4"])
        let asked = server.calls("tiles").count
        await model.fill()
        XCTAssertEqual(server.calls("tiles").count, asked, "what is still where it was is not read again")
    }

    /// Taken out and added again, or another laid in the same place: as many as before, and not the same ones.
    func test_asManyPuzzlesAsBefore_isNotTheSameFloor() async {
        server.tiles[nil] = page([5, 4, 3, 2, 1], next: nil)
        await model.look()
        let was = FloorKey(model)
        let other = CrewTile(
            number: 5, stone: Self.tile(5).stone, face: Sample.face("g-6"), solve: Self.tile(5).solve,
            completedAt: Self.tile(5).completedAt, open: true, people: Self.tile(5).people,
            squares: Self.tile(5).squares, order: Self.tile(5).order, lead: nil)
        server.tiles[nil] = .success(
            CrewTiles(tiles: [other] + [4, 3, 2, 1].map { Self.tile($0) }, stones: Self.stones, nextBefore: nil))
        await model.look()
        XCTAssertEqual(games().last, "g-6")
        XCTAssertNotEqual(FloorKey(model), was)
    }

    /// One that could not be read is not one that cannot be: the number is another puzzle's now.
    func test_aNumberThatDidNotRead_isAskedForAgain_onceItIsAnothersNumber() async {
        server.tiles[nil] = page([5, 4, 2, 1], next: nil)
        await model.look()
        await model.fill()
        XCTAssertEqual(server.calls("tiles").count, 1)
        let (stones, tile) = Self.without(1)
        server.tiles[nil] = .success(CrewTiles(tiles: [tile(4)], stones: stones, nextBefore: 4))
        server.tiles[4] = .success(CrewTiles(tiles: [tile(3), tile(2), tile(1)], stones: stones, nextBefore: nil))
        await model.look()
        await model.fill()
        XCTAssertEqual(games(), ["g-2", "g-3", "g-4", "g-5"])
    }

    /// What is drawn and what is said of it change together.
    func test_theFloorAsLaid_keepsThePuzzlesItWasMadeFrom() {
        let laid = FloorLaid(stones: Self.stones, tiles: [5: Self.tile(5)])
        XCTAssertEqual(laid.tiles, [5: Self.tile(5)])
    }

    private func page(_ numbers: [Int], next: Int?) -> CrewsAnswer<CrewTiles> {
        .success(CrewTiles(tiles: numbers.map { Self.tile($0) }, stones: Self.stones, nextBefore: next))
    }

    func test_aServerWithNoStones_hasNoFloor() async {
        await model.look()
        XCTAssertFalse(model.isThere)
        server.tiles[nil] = .success(CrewTiles(tiles: [], stones: [], nextBefore: nil))
        await model.look()
        XCTAssertFalse(model.isThere, "a crew that has solved nothing has no floor to go to")
        server.tiles[nil] = .failure(CrewsFailure(.offline))
        await model.look()
        XCTAssertFalse(model.isThere)
    }

    func test_theFirstPageHasEveryPlace_andTheRestHaveOnlyColours() async {
        server.tiles[nil] = page([5, 4], next: 4)
        server.tiles[4] = page([3, 2], next: 2)
        server.tiles[2] = page([1], next: nil)
        await model.look()
        XCTAssertTrue(model.isThere)
        XCTAssertEqual(model.stones, Self.stones)
        XCTAssertEqual(model.tiles.keys.sorted(), [4, 5])
        XCTAssertEqual(server.calls("tiles").count, 1, "the rest wait for somebody to go in")
        await model.fill()
        XCTAssertEqual(model.tiles.keys.sorted(), [1, 2, 3, 4, 5])
        XCTAssertEqual(server.calls("tiles"), ["tiles sun first", "tiles sun 4", "tiles sun 2"])
        await model.fill()
        XCTAssertEqual(server.calls("tiles").count, 3, "nothing is asked for twice")
    }

    func test_aPageThatDoesNotCome_leavesWhatDid_andIsAskedForNextTime() async {
        server.tiles[nil] = page([5, 4], next: 4)
        server.tiles[4] = .failure(CrewsFailure(.offline))
        await model.look()
        await model.fill()
        XCTAssertEqual(model.tiles.keys.sorted(), [4, 5])
        server.tiles[4] = page([3, 2, 1], next: nil)
        await model.fill()
        XCTAssertEqual(model.tiles.count, 5)
    }

    func test_aTileThatDidNotRead_isNotAskedForForEver() async {
        server.tiles[nil] = page([5, 3], next: 3)
        server.tiles[3] = page([1], next: nil)
        await model.look()
        await model.fill()
        await model.fill()
        XCTAssertEqual(server.calls("tiles").count, 2)
        XCTAssertEqual(model.tiles.keys.sorted(), [1, 3, 5])
    }

    func test_aFailedLookKeepsTheFloorThatWasThere() async {
        server.tiles[nil] = page([5, 4], next: 4)
        await model.look()
        server.tiles[nil] = .failure(CrewsFailure(.offline))
        await model.look()
        XCTAssertTrue(model.isThere)
        XCTAssertEqual(model.tiles.count, 2)
    }

    // MARK: What is drawn

    func test_everyStoneIsLaid_andOneWhosePageHasNotComeIsBlankInItsPlace() {
        let one = FloorLaid(stones: Self.stones, tiles: [5: Self.tile(5)])
        let two = FloorLaid(stones: Self.stones, tiles: [5: Self.tile(5), 1: Self.tile(1)])
        XCTAssertEqual(one.plan.slabs.count, 5)
        XCTAssertEqual(one.puzzles.map { $0 == nil }, [true, true, true, true, false])
        XCTAssertEqual(two.puzzles.map { $0 == nil }, [false, true, true, true, false])
        XCTAssertEqual(one.plan, two.plan, "the floor does not move as colours come")
    }

    func test_aSquareIsTheColourThatPersonWoreThen_black_orNobodys() throws {
        let laid = FloorLaid(stones: Self.stones, tiles: [5: Self.tile(5)])
        let puzzle = try XCTUnwrap(laid.puzzles[4])
        let (black, someone, nobody) = (FloorPuzzle.black, UInt8(FloorPuzzle.someone), FloorPuzzle.nobody)
        XCTAssertEqual(puzzle.squares, [3, 3, black, someone, 3, nobody, black, someone, someone])
    }

    func test_oneAnimalOfEachKind_onTheLastOfItsPuzzles() {
        let tiles = [2: Self.tile(2, kind: "closer"), 5: Self.tile(5, kind: "closer"), 4: Self.tile(4, kind: "unheard-of")]
        let laid = FloorLaid(stones: Self.stones, tiles: tiles)
        XCTAssertEqual(laid.standing().map(\.kind), ["closer"])
        XCTAssertEqual(laid.standing().map(\.slab), [4])
    }

    func test_theReaderSitsAtTheFootOfTheTable() {
        let chairs = FloorChair.of([Sample.maya, Sample.theo, Sample.person("wes", "Wes", slot: 5, asked: true)], you: "theo")
        XCTAssertEqual(chairs.map(\.slot), [1, 5, 0])
        XCTAssertEqual(chairs[0].turn, .pi / 2, accuracy: 1e-5)
        XCTAssertEqual(chairs.map(\.isAsked), [false, true, false])
    }
}
