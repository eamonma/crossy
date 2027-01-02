// What a phone does with a flare it receives (design/solve/FLARE.md F7, F10 to F18), as a
// pure book beside the store: the store keeps nothing for a flare (PROTOCOL.md §9), so its
// clock, its replace and join, the line's words and the go-and-back live here, with time as
// data. The fixture is the shared 5 by 4 grid with black squares 2, 6 and 13.

import CrossyCopy
import CrossyDesign
import XCTest

@testable import CrossyUI

final class FlareBookTests: XCTestCase {
    /// 0 1 # 3 4 / 5 # 7 8 9 / 10 11 12 # 14 / 15 16 17 18 19
    private let puzzle = GridPuzzle(rows: 4, cols: 5, blocks: [2, 6, 13])

    private let clues = ClueBook(
        across: [
            ClueEntry(number: 1, text: "Opening pair", cells: [0, 1], isAcross: true),
            ClueEntry(number: 3, text: "Top right", cells: [3, 4], isAcross: true),
            ClueEntry(number: 5, text: "Giver, no strings", cells: [7, 8, 9], isAcross: true),
            ClueEntry(number: 6, text: "Middle", cells: [10, 11, 12], isAcross: true),
            ClueEntry(number: 8, text: "Foot", cells: [15, 16, 17, 18, 19], isAcross: true),
        ],
        down: [
            ClueEntry(number: 1, text: "Left column", cells: [0, 5, 10, 15], isAcross: false),
            ClueEntry(number: 3, text: "Short", cells: [3, 8], isAcross: false),
            ClueEntry(number: 4, text: "Right column", cells: [4, 9, 14, 19], isAcross: false),
            ClueEntry(number: 5, text: "Middle down", cells: [7, 12, 17], isAcross: false),
            ClueEntry(number: 7, text: "Lower", cells: [11, 16], isAcross: false),
        ])

    private let members: [String: FlareMember] = [
        "bee": FlareMember(name: "Bee", wireColor: "#3BC7B4", avatarUrl: nil),
        "jun": FlareMember(name: "Jun", wireColor: "#9D95FF", avatarUrl: nil),
        "me": FlareMember(name: "Me", wireColor: "#FF7A50", avatarUrl: nil),
    ]

    private func context(
        onScreen: Bool = true, ongoing: Bool = true, members: [String: FlareMember]? = nil
    ) -> FlareContext {
        FlareContext(
            selfUserId: "me", puzzle: puzzle, clues: clues, members: members ?? self.members,
            boardOnScreen: onScreen, ongoing: ongoing)
    }

    private func flare(
        _ book: inout FlareBook, _ userId: String, _ cell: Int, across: Bool = true,
        at now: TimeInterval, context: FlareContext? = nil
    ) -> FlareReceipt {
        book.receive(
            userId: userId, cell: cell, isAcross: across, context: context ?? self.context(),
            at: now)
    }

    // MARK: - F7 Pinned

    func test_aFlareMarksTheSquareAndWordItWasSentWith_F7() {
        var book = FlareBook()
        XCTAssertEqual(flare(&book, "bee", 8, at: 0), .shown)
        XCTAssertEqual(book.showing?.word.cells, [7, 8, 9])
        XCTAssertEqual(book.showing?.word.isAcross, true)
        XCTAssertEqual(book.showing?.callers.map(\.cell), [8])
        XCTAssertEqual(book.showing?.word.clue?.number, 5)
    }

    func test_theBookOffersNoCursorAndNothingLaterMovesTheMarks_F7_F13() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        let pinned = book.showing
        // The only ways the book is told anything are flares, a dismiss, a go and a back.
        // Time passing does not move the marks either.
        book.expire(at: 2, reduceMotion: false)
        XCTAssertEqual(book.showing, pinned)
    }

    // MARK: - F8 Two marks

    func test_theWashCoversTheWordAndEachCallersSquareIsSolid_F8() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        let marks = FlareMarks.make(book.showing, viewerCell: 15)
        XCTAssertEqual(marks?.wash, [7, 8, 9])
        XCTAssertEqual(marks?.squares.map(\.cell), [8])
        XCTAssertEqual(marks?.squares.first?.initial, "B")
        XCTAssertEqual(
            marks?.washColor, GridPresence.rosterColor(wireColor: "#3BC7B4", userId: "bee"))
    }

    func test_theViewersOwnSquareKeepsItsLookWhereTheWordCrossesIt_F8() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        let crossed = FlareMarks.make(book.showing, viewerCell: 9)
        XCTAssertEqual(crossed?.wash, [7, 8])
        let onTheSquare = FlareMarks.make(book.showing, viewerCell: 8)
        XCTAssertEqual(onTheSquare?.squares, [])
    }

    func test_theDuckKeepsTheWordAndTheSquaresForward_F9() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        XCTAssertEqual(book.showing?.forward, [7, 8, 9])
    }

    // MARK: - F10 How long

    func test_theMarksHoldFiveSecondsThenFadeOver300Milliseconds_F10() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 10)
        XCTAssertEqual(book.marksOpacity(at: 10, reduceMotion: false), 1)
        XCTAssertEqual(book.marksOpacity(at: 14.99, reduceMotion: false), 1)
        let fading = book.marksOpacity(at: 15.15, reduceMotion: false)
        XCTAssertGreaterThan(fading, 0)
        XCTAssertLessThan(fading, 1)
        XCTAssertEqual(book.marksOpacity(at: 15.3, reduceMotion: false), 0, accuracy: 1e-9)
        XCTAssertTrue(book.isLive(at: 15.2, reduceMotion: false))
        XCTAssertFalse(book.isLive(at: 15.31, reduceMotion: false))
        book.expire(at: 15.31, reduceMotion: false)
        XCTAssertNil(book.showing)
    }

    func test_aDismissClearsAtOnce_F10_F12() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        book.dismiss()
        XCTAssertNil(book.showing)
        XCTAssertEqual(book.marksOpacity(at: 1, reduceMotion: false), 0)
    }

    func test_aGameLeavingOngoingClearsAtOnceAndTakesNoMore_F10_F2() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        book.clear()
        XCTAssertNil(book.showing)
        XCTAssertEqual(
            flare(&book, "bee", 8, at: 1, context: context(ongoing: false)),
            .ignored(.notOngoing))
        XCTAssertNil(book.showing)
    }

    func test_theBookNamesItsNextBoundarySoTheRoomCanWakeForIt_F10() {
        var book = FlareBook()
        XCTAssertNil(book.nextBoundary(after: 0, reduceMotion: false))
        _ = flare(&book, "bee", 8, at: 10)
        XCTAssertEqual(book.nextBoundary(after: 10, reduceMotion: false)!, 15, accuracy: 1e-9)
        XCTAssertEqual(book.nextBoundary(after: 15, reduceMotion: false)!, 15.3, accuracy: 1e-9)
    }

    // MARK: - F14 One at a time

    func test_aNewerFlareForAnotherWordReplaces_F14() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        XCTAssertEqual(flare(&book, "jun", 16, at: 2), .shown)
        XCTAssertEqual(book.showing?.word.cells, [15, 16, 17, 18, 19])
        XCTAssertEqual(book.showing?.callers.map(\.userId), ["jun"])
        XCTAssertEqual(book.showing?.arrivedAt, 2)
    }

    func test_theSameWordInTheOtherDirectionIsAnotherWord_F14() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        XCTAssertEqual(flare(&book, "jun", 8, across: false, at: 1), .shown)
        XCTAssertEqual(book.showing?.word.cells, [3, 8])
    }

    func test_aNewerFlareInTheWordShowingJoinsIt_F14() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        XCTAssertEqual(flare(&book, "jun", 9, at: 3), .joined(namesChanged: true))
        let showing = book.showing
        XCTAssertEqual(showing?.word.cells, [7, 8, 9])
        XCTAssertEqual(showing?.callers.map(\.userId), ["bee", "jun"])
        XCTAssertEqual(showing?.callers.map(\.cell), [8, 9], "each caller's own square")
        XCTAssertEqual(showing?.arrivedAt, 0, "a join is not a new arrival: no second duck")
        XCTAssertEqual(book.marksOpacity(at: 7.9, reduceMotion: false), 1, "the 5 s start over")
        let marks = FlareMarks.make(showing, viewerCell: 0)
        XCTAssertEqual(
            marks?.washColor, GridPresence.rosterColor(wireColor: "#9D95FF", userId: "jun"),
            "the wash takes the newest caller's colour")
        XCTAssertEqual(marks?.squares.map(\.initial), ["B", "J"])
    }

    func test_aSecondFlareFromSomeoneInTheLineMovesTheirSquareAndRestartsTheTime_F14() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        _ = flare(&book, "jun", 9, at: 1)
        XCTAssertEqual(flare(&book, "bee", 7, at: 4), .joined(namesChanged: false))
        XCTAssertEqual(book.showing?.callers.map(\.userId), ["jun", "bee"], "newest last")
        XCTAssertEqual(book.showing?.callers.map(\.cell), [9, 7])
        XCTAssertEqual(book.marksOpacity(at: 8.9, reduceMotion: false), 1)
    }

    // MARK: - F15 Whose flare

    func test_theViewersOwnFlareShowsNothing_F15() {
        var book = FlareBook()
        XCTAssertEqual(flare(&book, "me", 8, at: 0), .ignored(.own))
        XCTAssertNil(book.showing)
    }

    func test_aFlareOnASquareThatIsNotPlayableShowsNothing_F15() {
        var book = FlareBook()
        for cell in [2, 6, 13, -1, 20, 400] {
            XCTAssertEqual(flare(&book, "bee", cell, at: 0), .ignored(.unplayable), "\(cell)")
        }
        XCTAssertNil(book.showing)
    }

    func test_aSenderWithNoKnownNameShowsAsTheUnnamedPerson_F15() {
        var book = FlareBook()
        _ = flare(&book, "ghost", 8, at: 0)
        XCTAssertEqual(book.showing?.callers.first?.name, Copy.common.someone)
        XCTAssertEqual(
            book.showing?.callers.first?.identity, IdentityRoster.color(for: "ghost"),
            "coloured as an unknown cursor is")
    }

    func test_aSenderWhoDisconnectsDoesNotClearTheirFlare_F15() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        // The roster forgetting them changes nothing the book holds.
        _ = book.receive(
            userId: "jun", cell: 9, isAcross: true, context: context(members: [:]), at: 1)
        XCTAssertEqual(book.showing?.callers.first?.name, "Bee")
    }

    // MARK: - F16 Nothing queues

    func test_aFlareThatArrivesWhileTheBoardIsCoveredShowsNothingLater_F16() {
        var book = FlareBook()
        XCTAssertEqual(
            flare(&book, "bee", 8, at: 0, context: context(onScreen: false)), .ignored(.offBoard))
        XCTAssertNil(book.showing)
        book.expire(at: 1, reduceMotion: false)
        XCTAssertNil(book.showing, "nothing was kept for later")
    }

    // MARK: - F12 Go, and back

    func test_goingMovesTheViewerToTheCalledSquareAndDirection_F12() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        let here = GridSelection(cell: 15, isAcross: false)
        XCTAssertEqual(book.lineAction(selection: here, at: 1), .go(GridSelection(cell: 8, isAcross: true)))
        XCTAssertEqual(book.go(from: here, at: 1), GridSelection(cell: 8, isAcross: true))
    }

    func test_goingTakesTheNewestCallersSquare_F12_F14() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        _ = flare(&book, "jun", 9, at: 1)
        XCTAssertEqual(
            book.go(from: GridSelection(cell: 0, isAcross: true), at: 2),
            GridSelection(cell: 9, isAcross: true))
    }

    func test_afterGoingTheLineOffersBackForFourSeconds_F12() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        let from = GridSelection(cell: 15, isAcross: false)
        let there = book.go(from: from, at: 4)!
        XCTAssertEqual(book.lineAction(selection: there, at: 5), .back(from))
        // The marks end at 5.3; the back offer keeps the line until 8.
        XCTAssertTrue(book.isLive(at: 7.9, reduceMotion: false))
        XCTAssertEqual(book.marksOpacity(at: 7.9, reduceMotion: false), 0)
        XCTAssertFalse(book.isLive(at: 8.01, reduceMotion: false))
        XCTAssertEqual(book.back(at: 6), from)
        XCTAssertNil(book.showing, "going back is the end of this flare on this screen")
    }

    func test_backIsOnlyOfferedInsideItsWindow_F12() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        _ = book.go(from: GridSelection(cell: 15, isAcross: false), at: 1)
        XCTAssertNil(book.back(at: 5.5))
    }

    func test_whenTheCalledWordIsAlreadyTheViewersTheLineHasNoGo_F12() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        XCTAssertEqual(book.lineAction(selection: GridSelection(cell: 7, isAcross: true), at: 1), .none)
        XCTAssertNil(book.go(from: GridSelection(cell: 7, isAcross: true), at: 1))
        XCTAssertNotEqual(
            book.lineAction(selection: GridSelection(cell: 7, isAcross: false), at: 1), .none,
            "the same square in the other direction is another word")
    }

    // MARK: - F10 The clue comes first

    /// The clue is readable from the first key, and the call is still there to be answered.
    func test_theFirstPressMakesTheLineSmall_andTheMarksAndTheWayThereStand_F10_F12() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        XCTAssertTrue(book.isWhole)
        book.act()
        XCTAssertFalse(book.isWhole)
        XCTAssertEqual(book.marksOpacity(at: 4.9, reduceMotion: false), 1)
        let from = GridSelection(cell: 15, isAcross: false)
        XCTAssertNotNil(book.go(from: from, at: 1))
    }

    func test_whoeverJoinsACallThatIsSmallLeavesItSmall_andAnotherCallIsWhole_F10_F14() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        book.act()
        _ = flare(&book, "jun", 9, at: 1)
        XCTAssertFalse(book.isWhole, "somebody is solving")
        _ = flare(&book, "jun", 16, at: 2)
        XCTAssertTrue(book.isWhole)
    }

    func test_afterGoingOnlyTheWayBackIsLeft_andItIsSmall_F12() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        _ = book.go(from: GridSelection(cell: 15, isAcross: false), at: 1)
        XCTAssertFalse(book.isWhole, "whoever goes to a clue goes to read it")
    }

    // MARK: - F17 Reduced motion

    func test_underReducedMotionTheMarksLeaveWithAFadeOf150MillisecondsOrLess_F17() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        XCTAssertEqual(book.marksOpacity(at: 4.99, reduceMotion: true), 1)
        XCTAssertEqual(book.marksOpacity(at: 5.15, reduceMotion: true), 0, accuracy: 1e-9)
        XCTAssertLessThanOrEqual(FlareBook.reducedFadeSeconds, 0.15)
        XCTAssertFalse(book.isLive(at: 5.16, reduceMotion: true))
    }

    // MARK: - F11, F18 The line's words

    func test_theLineSaysWhoAndWhere_F11() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        let line = FlareLine.make(book.showing!, action: .none)
        XCTAssertEqual(line.here, Copy.room.flare.here(names: "Bee", count: 1))
        XCTAssertEqual(line.tag, "5A")
        XCTAssertEqual(line.clue, "Giver, no strings")
    }

    func test_aJoinedLineNamesEveryoneCalling_F14() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        _ = flare(&book, "jun", 9, at: 1)
        let line = FlareLine.make(book.showing!, action: .none)
        XCTAssertEqual(
            line.here,
            Copy.room.flare.here(names: Copy.common.list.two(first: "Bee", second: "Jun"), count: 2))
    }

    func test_theLineSpeaksItsGoAndBack_F12_F18() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        let go = FlareLine.make(
            book.showing!, action: .go(GridSelection(cell: 8, isAcross: true)))
        XCTAssertEqual(go.actionLabel, Copy.room.flare.goTo(label: "5 Across"))
        let back = FlareLine.make(
            book.showing!, action: .back(GridSelection(cell: 15, isAcross: false)), clues: clues)
        XCTAssertEqual(back.actionLabel, Copy.room.flare.back(label: "1 Down"))
        XCTAssertNil(FlareLine.make(book.showing!, action: .none).actionLabel)
    }

    func test_theAnnouncementNamesTheCallerTheClueAndItsText_F18() {
        var book = FlareBook()
        _ = flare(&book, "bee", 8, at: 0)
        XCTAssertEqual(
            FlareLine.make(book.showing!, action: .none).announcement,
            Copy.room.flare.announce(
                names: "Bee", count: 1, label: "5 Across", clue: "Giver, no strings"))
    }

    func test_aWordWithNoClueStillShows_F11() {
        var book = FlareBook()
        let bare = FlareContext(
            selfUserId: "me", puzzle: puzzle, clues: .empty, members: members,
            boardOnScreen: true, ongoing: true)
        XCTAssertEqual(
            book.receive(userId: "bee", cell: 8, isAcross: true, context: bare, at: 0), .shown)
        XCTAssertEqual(book.showing?.word.cells, [7, 8, 9])
        XCTAssertNil(book.showing?.word.clue)
    }
}
