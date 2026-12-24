import CrossyDesign
import SwiftUI
import XCTest

@testable import CrossyUI

// The lists' first load (docs/design/loading.md): the remembered shape and its plan under a
// cap (rule 4), the blank-paper tones on both grounds, the one sheen's sweep, and the frames
// a loading card shares with its loaded card (rules 1 to 3), measured by rendering both.

/// QuickDraw also exports an `RGBColor` on the macOS test host.
private typealias RGBColor = CrossyDesign.RGBColor

// MARK: - The plan

final class RoomsShelfPlanTests: XCTestCase {
    func test_aShapeUnderTheCapPlansAsItself_loadingMd4() {
        let shape = RoomsShelfShape(live: 2, solved: 1, ended: 1)
        XCTAssertEqual(shape.planned(cap: 6), shape)
    }

    func test_thePlanFillsLiveFirstThenSolvedThenEnded_loadingMd4() {
        XCTAssertEqual(
            RoomsShelfShape(live: 3, solved: 4, ended: 2).planned(cap: 6),
            RoomsShelfShape(live: 3, solved: 3, ended: 0))
        XCTAssertEqual(
            RoomsShelfShape(live: 9, solved: 4, ended: 2).planned(cap: 6),
            RoomsShelfShape(live: 6, solved: 0, ended: 0))
        XCTAssertEqual(
            RoomsShelfShape(live: 0, solved: 1, ended: 9).planned(cap: 6),
            RoomsShelfShape(live: 0, solved: 1, ended: 5))
    }

    func test_aRememberedZeroPlansNothing_theEmptyStateWillLand_loadingMd4() {
        XCTAssertEqual(
            RoomsShelfShape(live: 0, solved: 0, ended: 0).planned(cap: 6),
            RoomsShelfShape(live: 0, solved: 0, ended: 0))
    }

    func test_theFirstVisitDefaultIsSmallAndLiveOnly_loadingMd4() {
        let first = RoomsShelfShape.firstVisit
        XCTAssertGreaterThan(first.live, 0)
        XCTAssertLessThanOrEqual(first.live, FeaturedWall.count, "never past the wall")
        XCTAssertEqual(first.solved, 0)
        XCTAssertEqual(first.ended, 0)
    }

    func test_theShapeCountsTheShelvesTheScreenDraws() {
        func room(_ id: String, completed: String? = nil, abandoned: String? = nil)
            -> RoomCardModel
        {
            RoomCardModel(
                gameId: id, name: nil, puzzleTitle: nil, rows: 15, cols: 15, mask: [],
                memberCount: 1, createdBy: "u1", createdAt: "2026-07-01T00:00:00.000Z",
                completedAt: completed, abandonedAt: abandoned, lastActivityAt: nil,
                members: [], inviteCode: nil)
        }
        let rooms = [
            room("a"), room("b", completed: "x"), room("c"), room("d", abandoned: "y"),
            room("e", completed: "z"),
        ]
        XCTAssertEqual(RoomsShelfShape(rooms: rooms), RoomsShelfShape(live: 2, solved: 2, ended: 1))
        XCTAssertEqual(RoomsShelfShape(rooms: []), RoomsShelfShape(live: 0, solved: 0, ended: 0))
    }

    func test_theWallTakesTheFirstFourLiveAndTheRestFallToRows() {
        let split = FeaturedWall.split(Array(0..<6))
        XCTAssertEqual(split.featured, [0, 1, 2, 3])
        XCTAssertEqual(split.rest, [4, 5])
        XCTAssertEqual(FeaturedWall.split([7]).featured, [7])
        XCTAssertEqual(FeaturedWall.split([7]).rest, [])
    }

    func test_theCapsHoldOneScreenAndTheDefaultsSitUnderThem_loadingMd4() {
        XCTAssertLessThanOrEqual(RoomsShelfShape.firstVisit.live, RoomsShelfShape.cap)
        XCTAssertLessThanOrEqual(PuzzlesShelf.firstVisit, PuzzlesShelf.cap)
        XCTAssertGreaterThan(PuzzlesShelf.firstVisit, 0)
    }
}

// MARK: - The remembered shape

@MainActor
final class ListShapeStoreTests: XCTestCase {
    private var suiteName = ""
    private var defaults: UserDefaults!

    override func setUp() {
        super.setUp()
        suiteName = "test.loading.\(UUID().uuidString)"
        defaults = UserDefaults(suiteName: suiteName)
    }

    override func tearDown() {
        defaults.removePersistentDomain(forName: suiteName)
        super.tearDown()
    }

    func test_nothingRemembered_readsTheFirstVisitDefaults_loadingMd4() {
        let store = ListShapeStore(defaults: defaults)
        XCTAssertEqual(store.roomsShelf(), RoomsShelfShape.firstVisit)
        XCTAssertEqual(store.puzzlesCount(), PuzzlesShelf.firstVisit)
    }

    func test_aWrittenShapeReadsBackOnTheNextVisit_loadingMd4() {
        ListShapeStore(defaults: defaults).remember(
            rooms: RoomsShelfShape(live: 3, solved: 1, ended: 1))
        ListShapeStore(defaults: defaults).remember(puzzles: 4)
        let next = ListShapeStore(defaults: defaults)
        XCTAssertEqual(next.roomsShelf(), RoomsShelfShape(live: 3, solved: 1, ended: 1))
        XCTAssertEqual(next.puzzlesCount(), 4)
    }

    func test_aRememberedZeroDrawsNone_loadingMd4() {
        let store = ListShapeStore(defaults: defaults)
        store.remember(rooms: RoomsShelfShape(live: 0, solved: 0, ended: 0))
        store.remember(puzzles: 0)
        XCTAssertEqual(store.roomsShelf(), RoomsShelfShape(live: 0, solved: 0, ended: 0))
        XCTAssertEqual(store.puzzlesCount(), 0)
    }

    func test_theReadIsPlannedUnderTheCap_loadingMd4() {
        let store = ListShapeStore(defaults: defaults)
        store.remember(rooms: RoomsShelfShape(live: 40, solved: 3, ended: 2))
        store.remember(puzzles: 90)
        XCTAssertEqual(
            store.roomsShelf(), RoomsShelfShape(live: 40, solved: 3, ended: 2).planned())
        XCTAssertEqual(store.puzzlesCount(), PuzzlesShelf.cap)
    }

    func test_junkDegradesEachCountToItsDefaultAlone_loadingMd4() {
        let store = ListShapeStore(defaults: defaults)
        store.remember(rooms: RoomsShelfShape(live: 1, solved: 1, ended: 1))
        defaults.set("many", forKey: "loading.rooms.live")
        defaults.set(-2, forKey: "loading.rooms.ended")
        defaults.set(true, forKey: "loading.puzzles")
        XCTAssertEqual(
            store.roomsShelf(),
            RoomsShelfShape(live: RoomsShelfShape.firstVisit.live, solved: 1, ended: 0))
        XCTAssertEqual(store.puzzlesCount(), PuzzlesShelf.firstVisit)
    }

    func test_aNumeralStringReads_theLaunchArgumentDomainsForm() {
        // `-loading.rooms.live 3` on a launch line lands in UserDefaults as the string "3".
        defaults.set("3", forKey: "loading.rooms.live")
        defaults.set("0", forKey: "loading.puzzles")
        let store = ListShapeStore(defaults: defaults)
        XCTAssertEqual(store.roomsShelf().live, 3)
        XCTAssertEqual(store.puzzlesCount(), 0)
    }

    func test_aNegativeWriteIsIgnored() {
        let store = ListShapeStore(defaults: defaults)
        store.remember(puzzles: 2)
        store.remember(puzzles: -1)
        XCTAssertEqual(store.puzzlesCount(), 2)
    }
}

// MARK: - The tones and the sheen

final class BlankPaperToneTests: XCTestCase {
    func test_blocksAreQuietButPresentOnTheCard_onEveryGround_ID6() {
        for ground in GridGround.allCases {
            let card = ground.tokens.cell
            let block = ground.blankPaper.block
            let step = block.contrast(with: card)
            XCTAssertGreaterThanOrEqual(step, 1.10, "\(ground): a block must read on the card")
            XCTAssertLessThanOrEqual(step, 1.30, "\(ground): a block is a hush, not a slab")
        }
    }

    func test_theSheenLiftsTheBlockGently_onEveryGround_loadingMd7() {
        for ground in GridGround.allCases {
            let tones = ground.blankPaper
            XCTAssertGreaterThan(
                tones.sheen.relativeLuminance, tones.block.relativeLuminance,
                "\(ground): a sheen is light passing, never a shadow")
            let step = tones.sheen.contrast(with: tones.block)
            XCTAssertGreaterThanOrEqual(step, 1.03, "\(ground): the sheen must be seen")
            XCTAssertLessThanOrEqual(step, 1.15, "\(ground): one slow sheen, not a glint")
        }
    }

    func test_theSheenSweepsOncePerPeriod_offScreenAtEitherEnd_loadingMd() {
        let period = Motion.Loading.sheenPeriod
        let start = BlankPaper.sheenCenter(atSeconds: 0)
        XCTAssertLessThanOrEqual(start, -BlankPaper.sheenWidth / 2, "enters from off the left")
        XCTAssertGreaterThanOrEqual(
            BlankPaper.sheenCenter(atSeconds: period * 0.999),
            BlankPaper.sweepEnd - 1, "leaves past the widest phone")
        XCTAssertEqual(
            BlankPaper.sheenCenter(atSeconds: 0.4),
            BlankPaper.sheenCenter(atSeconds: 0.4 + period * 3), accuracy: 0.001,
            "periodic, and every block shares the one clock")
        XCTAssertLessThan(
            BlankPaper.sheenCenter(atSeconds: period * 0.25),
            BlankPaper.sheenCenter(atSeconds: period * 0.75), "it travels left to right")
    }
}

// MARK: - One frame, two states (rules 1 to 3)

@MainActor
final class LoadingCardFrameTests: XCTestCase {
    /// The rendered size of a view at a proposed width, at 4x so a sub-point drift shows.
    private func size<V: View>(_ view: V, width: CGFloat) -> CGSize {
        let renderer = ImageRenderer(content: view)
        renderer.proposedSize = ProposedViewSize(width: width, height: nil)
        renderer.scale = 4
        guard let image = renderer.cgImage else {
            XCTFail("render failed")
            return .zero
        }
        return CGSize(width: CGFloat(image.width) / 4, height: CGFloat(image.height) / 4)
    }

    /// The typical room: no game name (so no subline), a few people.
    private let typicalRoom = RoomCardModel(
        gameId: "g1", name: nil, puzzleTitle: "Themeless Saturday", rows: 15, cols: 15,
        mask: [], memberCount: 3, createdBy: "u1", createdAt: "2026-07-01T00:00:00.000Z",
        completedAt: nil, abandonedAt: nil, lastActivityAt: nil, members: [], inviteCode: nil)

    /// The typical upload: a title and an author.
    private let typicalPuzzle = PuzzleCardModel(
        puzzleId: "p1", title: "A door left ajar", author: "June Park", rows: 9, cols: 9, mask: [])

    func test_aBarFillsItsLinesFullLineHeight_notTheFontSize_loadingMd3() {
        for style in [
            CardLineStyle.headline, CardLineStyle.subline, CardLineStyle.rowHeadline,
            CardLineStyle.finishedRowHeadline,
        ] {
            let line = size(
                Text(verbatim: typicalRoom.headline).font(style.font).lineLimit(1), width: 300)
            let bar = size(BlankLine(style, ground: .studio), width: 300)
            XCTAssertEqual(bar.height, line.height, accuracy: 0.26, "\(style)")
            XCTAssertGreaterThan(bar.height, style.size, "the line box, never the font size")
        }
    }

    func test_aLoadingRoomCardStandsAtItsLoadedSize_onEveryGround_loadingMd1() {
        for ground in GridGround.allCases {
            XCTAssertEqual(
                size(RoomCard.loading(ground: ground), width: 361),
                size(RoomCard(model: typicalRoom, ground: ground), width: 361), "\(ground)")
        }
    }

    func test_aLoadingFinishedRoomCardStandsAtItsLoadedSize_onEveryGround_loadingMd1() {
        let solved = RoomCardModel(
            gameId: "g2", name: nil, puzzleTitle: "Themeless Saturday", rows: 15, cols: 15,
            mask: [], memberCount: 3, createdBy: "u1", createdAt: "2026-07-01T00:00:00.000Z",
            completedAt: "2026-07-01T01:00:00.000Z", abandonedAt: nil, lastActivityAt: nil,
            members: [], inviteCode: nil)
        for ground in GridGround.allCases {
            XCTAssertEqual(
                size(RoomCard.loading(ground: ground, terminal: true), width: 361),
                size(RoomCard(model: solved, ground: ground), width: 361), "\(ground)")
        }
    }

    func test_aLoadingFeaturedCardStandsAtItsLoadedSize_onEveryGround_loadingMd1() {
        for ground in GridGround.allCases {
            XCTAssertEqual(
                size(FeaturedRoomCard.loading(ground: ground), width: 174),
                size(FeaturedRoomCard(model: typicalRoom, ground: ground), width: 174),
                "\(ground)")
        }
    }

    func test_aLoadingPuzzleCardStandsAtItsLoadedSize_onEveryGround_loadingMd1() {
        for ground in GridGround.allCases {
            XCTAssertEqual(
                size(PuzzleCard.loading(ground: ground), width: 361),
                size(PuzzleCard(model: typicalPuzzle, ground: ground), width: 361), "\(ground)")
        }
    }
}
