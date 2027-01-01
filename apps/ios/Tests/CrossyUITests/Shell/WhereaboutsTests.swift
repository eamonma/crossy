import XCTest

@testable import CrossyUI

// Where a person is, and every way in and out of it. A test is a way: what was pressed or what arrived, where
// that leads, and where back from there leads.

final class WhereaboutsTests: XCTestCase {
    private func room(_ gameId: String) -> ShellPage { .room(gameId: gameId) }
    private func card(_ gameId: String) -> String { RoomZoomSource.sourceID(for: gameId) }

    /// After these, one by one.
    private func at(_ events: Whereabouts.Event..., tab: ShellTab = .rooms) -> Whereabouts {
        var place = Whereabouts(tab: tab)
        for event in events { place.take(event) }
        return place
    }

    // MARK: A room pressed, and back

    func test_aRoomPressed_growsOutOfItsCard_andBackIsTheListWithThatRoomChosen() {
        var place = at(.room("a"))
        XCTAssertEqual(place.rooms.pages, [room("a")])
        XCTAssertEqual(place.rooms.growsFrom, card("a"))
        XCTAssertEqual(place.openGame, "a")

        place.take(.left(room("a")))
        XCTAssertEqual(place.rooms.pages, [])
        XCTAssertNil(place.openGame)
        XCTAssertEqual(place.choice, .room("a"))
        XCTAssertEqual(place.rooms.growsFrom, card("a"), "it still pours back into its card")
    }

    func test_watchReplay_opensTheSameRoomAnotherWay() {
        let place = at(.room("a", opening: .replay))
        XCTAssertEqual(place.rooms.pages, [.room(gameId: "a", opening: .replay)])
        XCTAssertEqual(place.openGame, "a")
    }

    func test_aRoomPressedInTheList_isOverTheList_whateverStoodBesideIt() {
        XCTAssertEqual(at(.crew("c"), .room("a")).rooms.pages, [room("a")])
        let place = at(.puzzles, .room("a"))
        XCTAssertEqual(place.tab, .rooms)
        XCTAssertEqual(place.rooms.pages, [room("a")])
    }

    func test_aSwipeBack_isMadeByTheSystem() {
        var place = at(.crew("c"), .roomHere("a"))
        place.rooms.pages.removeLast()
        XCTAssertEqual(place.choice, .crew("c"))
        XCTAssertNil(place.openGame)
    }

    func test_backPressedTwice_isBackOnce() {
        var place = at(.crew("c"), .roomHere("a"))
        place.take(.left(room("a")))
        place.take(.left(room("a")))
        XCTAssertEqual(place.rooms.pages, [.crew("c")])
    }

    // MARK: Home as it opens

    func test_atFirst_theChoiceIsTheRoomPlayedLast() {
        let place = Whereabouts()
        XCTAssertEqual(place.tab, .rooms)
        XCTAssertEqual(place.choice, .room(nil))
        XCTAssertNil(place.top)
    }

    // MARK: A crew

    func test_aCrewPressed_isItsPageAlone() {
        XCTAssertEqual(at(.crew("c"), .crew("d")).rooms.pages, [.crew("d")])
        let place = at(.room("a"), .left(room("a")), .crew("c"))
        XCTAssertEqual(place.choice, .crew("c"))
        XCTAssertFalse(place.rooms.hasWholePage, "the tab bar stays under a crew's page")
    }

    func test_aRoomOfTheCrews_isOverItsPage_andBackIsThePage() {
        var place = at(.crew("c"), .roomHere("a"))
        XCTAssertEqual(place.rooms.pages, [.crew("c"), room("a")])
        XCTAssertEqual(place.rooms.growsFrom, card("a"))
        XCTAssertTrue(place.rooms.hasWholePage)
        place.take(.left(room("a")))
        XCTAssertEqual(place.choice, .crew("c"))
    }

    func test_aPuzzleOnTheCrewsFloor_isOverTheFloor() {
        let place = at(.crew("c"), .floor("c", .hockey), .roomHere("a"))
        XCTAssertEqual(place.rooms.pages, [.crew("c"), .crewFloor("c", .hockey), room("a")])
    }

    func test_aCrewThatIsGone_takesItsPageAndWhatStoodOverIt() {
        var place = at(.room("a"), .left(room("a")), .crew("c"), .floor("c", .puzzles))
        place.take(.left(.crew("c")))
        XCTAssertEqual(place.rooms.pages, [])
        XCTAssertEqual(place.choice, .room("a"))
    }

    /// Left from its page while the person has gone to Puzzles: nobody is moved.
    func test_aCrewThatIsGone_leavesSomebodyElsewhereWhereTheyAre() {
        var place = at(.crew("c"))
        place.tab = .puzzles
        place.take(.left(.crew("c")))
        XCTAssertEqual(place.tab, .puzzles)
        XCTAssertEqual(place.rooms.pages, [])
    }

    func test_aFinishLeadsToItsCrew_andTheRoomIsClosed() {
        let place = at(.started("a", puzzle: "p"), .finishedInto(crew: "c"), tab: .puzzles)
        XCTAssertEqual(place.tab, .rooms)
        XCTAssertEqual(place.rooms.pages, [.crew("c")])
        XCTAssertEqual(place.puzzles.pages, [])
    }

    // MARK: New game

    func test_newGameForACrew_isPuzzles_andRemembersWhoItIsFor() {
        let place = at(.crew("c"), .newGame(NextGame(crewId: "c")))
        XCTAssertEqual(place.tab, .puzzles)
        XCTAssertEqual(place.choice, .puzzles)
        XCTAssertEqual(place.next, NextGame(crewId: "c"))
        XCTAssertEqual(place.rooms.pages, [])
    }

    func test_whoTheNextGameIsFor_isForgottenOnLeavingPuzzles() {
        var place = at(.newGame(NextGame(crewId: "c")))
        place.tab = .rooms
        XCTAssertNil(place.next)
        XCTAssertNil(at(.newGame(NextGame(crewId: "c")), .toRoom("a")).next)
    }

    func test_aGameStarted_growsOutOfItsPuzzle_andBackIsPuzzles() {
        var place = at(.newGame(NextGame(crewId: "c")), .started("a", puzzle: "p"))
        XCTAssertEqual(place.puzzles.pages, [room("a")])
        XCTAssertEqual(place.puzzles.growsFrom, RoomZoomSource.sourceID(forPuzzle: "p"))
        XCTAssertNil(place.next)
        place.take(.left(room("a")))
        XCTAssertEqual(place.puzzles.pages, [])
        XCTAssertEqual(place.choice, .puzzles)
        place.tab = .rooms
        XCTAssertEqual(place.choice, .room("a"))
    }

    /// The server answers after the person has turned to Rooms. The room is there when they turn back.
    func test_aGameThatStartsAfterPuzzlesWasLeft_movesNobody() {
        var place = at(.puzzles)
        place.tab = .rooms
        place.sheets.join = true
        place.take(.started("a", puzzle: nil))
        XCTAssertEqual(place.tab, .rooms)
        XCTAssertTrue(place.sheets.join)
        XCTAssertEqual(place.puzzles.pages, [room("a")])
        XCTAssertNil(place.puzzles.growsFrom)
    }

    func test_puzzles_isTheListOfThem_withNothingOverIt() {
        let place = at(.askSlop, .puzzles)
        XCTAssertEqual(place.tab, .puzzles)
        XCTAssertEqual(place.puzzles.pages, [])
    }

    // MARK: A link, cold, warm and in the middle of another room

    func test_aLinkToARoom_opensIt_andBackIsHomeWithThatRoomChosen() {
        for before in [at(), at(.room("b")), at(.crew("c"), .roomHere("b")), at(.askSlop), at(.puzzles)] {
            var place = before
            place.sheets.settings = true
            place.take(.toRoom("a"))
            XCTAssertEqual(place.tab, .rooms)
            XCTAssertEqual(place.rooms.pages, [room("a")])
            XCTAssertNil(place.rooms.growsFrom, "nothing on the screen for it to grow out of")
            XCTAssertFalse(place.sheets.settings)
            place.take(.left(room("a")))
            XCTAssertEqual(place.choice, .room("a"))
        }
    }

    func test_aLinkToTheRoomThatIsOpen_leavesItAsItIs() {
        for before in [
            at(.room("a", opening: .replay)), at(.crew("c"), .roomHere("a")), at(.started("a", puzzle: "p"), tab: .puzzles),
        ] {
            var place = before
            place.take(.toRoom("a"))
            XCTAssertEqual(place, before)
        }
    }

    func test_aGameHasOnePage_soOpeningItTakesItFromTheOtherTab() {
        var place = at(.room("a"))
        place.tab = .puzzles
        place.take(.roomHere("a"))
        XCTAssertEqual(place.puzzles.pages, [room("a")])
        XCTAssertEqual(place.rooms.pages, [])
    }

    func test_aLinkToACrew_isItsPage() {
        let place = at(.room("b"), .crew("c"))
        XCTAssertEqual(place.tab, .rooms)
        XCTAssertEqual(place.rooms.pages, [.crew("c")])
    }

    /// Where a link and an answer differ from a finish: what was on Puzzles is there to go back to.
    func test_aLinkToACrew_keepsWhatWasOnPuzzles() {
        let place = at(.studio(puzzle: "p"), .crew("c"))
        XCTAssertEqual(place.tab, .rooms)
        XCTAssertEqual(place.puzzles.pages, [.studio(.puzzles), .studio(.puzzle("p"))])
    }

    // MARK: A code

    func test_aCodeOpensItsRoom_whenTheSheetHasGone_outOfTheButtonItWentInto() {
        var place = at()
        place.sheets.join = true
        place.take(.joined("a"))
        XCTAssertEqual(place.joined, "a")
        XCTAssertNil(place.openGame)

        place.sheets.join = false
        place.take(.joinSheetGone)
        XCTAssertNil(place.joined)
        XCTAssertEqual(place.rooms.pages, [room("a")])
        XCTAssertEqual(place.rooms.growsFrom, RoomZoomSource.joinCapsuleID)
        XCTAssertEqual(place.choice, .room("a"))
    }

    func test_aJoinSheetClosedByHand_leadsNowhere() {
        XCTAssertEqual(at(.crew("c"), .joinSheetGone), at(.crew("c")))
    }

    /// A dead invite link brings the sheet up over Puzzles too, and a code that works can be typed there.
    func test_aCodeTypedOverPuzzles_opensItsRoomWhereItCanBeSeen() {
        let place = at(.puzzles, .joined("a"), .joinSheetGone)
        XCTAssertEqual(place.tab, .rooms)
        XCTAssertEqual(place.rooms.pages, [room("a")])
        XCTAssertNil(place.rooms.growsFrom, "the Join button was not on the screen")
    }

    /// A link that arrives while the sheet says it has joined is newer, so it is where they go.
    func test_aLinkThatArrivesBeforeTheSheetHasGone_isNotOvertakenByTheCode() {
        let place = at(.joined("a"), .toRoom("b"), .joinSheetGone)
        XCTAssertEqual(place.rooms.pages, [room("b")])
    }

    // MARK: A notification, an answer, an ask, a puzzle on the plan: the tab they are in

    func test_aNotification_opensItsRoomInTheTabTheyAreIn() {
        let onRooms = at(.room("b"), .roomHere("a"))
        XCTAssertEqual(onRooms.rooms.pages, [room("a")])
        XCTAssertEqual(onRooms.rooms.growsFrom, card("a"))

        var onPuzzles = at(.started("b", puzzle: "p"), .roomHere("a"), tab: .puzzles)
        XCTAssertEqual(onPuzzles.tab, .puzzles)
        XCTAssertEqual(onPuzzles.puzzles.pages, [room("a")])
        XCTAssertNil(onPuzzles.puzzles.growsFrom)
        XCTAssertEqual(onPuzzles.rooms.pages, [])
        onPuzzles.tab = .rooms
        XCTAssertEqual(onPuzzles.choice, .room("a"))
    }

    func test_aNotificationForTheRoomThatIsOpen_onlyClosesTheSheets() {
        var place = at(.room("a"))
        place.sheets.join = true
        place.take(.roomHere("a"))
        XCTAssertEqual(place, at(.room("a")))
    }

    func test_aPuzzlePressedInSettings_hasNoCardToGrowOutOf() {
        var place = at()
        place.sheets.settings = true
        place.take(.roomHere("a", fromCard: false))
        XCTAssertEqual(place.rooms.pages, [room("a")])
        XCTAssertNil(place.rooms.growsFrom)
        XCTAssertFalse(place.sheets.settings)
    }

    func test_whereTheInvitationsAre_isRoomsWithNothingOverIt() {
        let place = at(.crew("c"), .puzzles, .invitations)
        XCTAssertEqual(place.tab, .rooms)
        XCTAssertEqual(place.rooms.pages, [])
    }

    // MARK: A puzzle file opened in another app

    func test_aFile_isAddedOnPuzzles_fromWhereverTheyAre() {
        for place in [
            at(.file), at(.crew("c"), .file), at(.puzzles, .file), at(.studio(puzzle: "p"), .file),
            at(.room("a"), .left(room("a")), .file),
        ] { XCTAssertTrue(place.isAtPuzzles) }
        var behindSheet = at()
        behindSheet.sheets.settings = true
        behindSheet.take(.file)
        XCTAssertFalse(behindSheet.sheets.settings)
    }

    func test_aFile_takesNobodyOutOfARoom_orOffThePageThatLeadsToOne() {
        for event in [Whereabouts.Event.room("a"), .roomOnPuzzles("a"), .wait("w"), .askSlop] {
            let before = at(event)
            var place = before
            place.take(.file)
            XCTAssertEqual(place, before)
            XCTAssertFalse(place.isAtPuzzles)
        }
    }

    func test_aFile_keepsWhoTheNextGameIsFor() {
        XCTAssertEqual(at(.newGame(NextGame(crewId: "c")), .file).next, NextGame(crewId: "c"))
    }

    // MARK: A room gone, and the list read again

    /// Taken out of it, or the wait came to nothing. It may not be the page they are looking at.
    func test_aRoomThatIsGone_isLeftWhereverItIs() {
        var place = at(.room("a"), .puzzles)
        place.take(.left(room("a")))
        XCTAssertEqual(place.tab, .puzzles)
        XCTAssertEqual(place.rooms.pages, [])
    }

    private func listed(_ was: [String], _ now: [String], isWhole: Bool = true) -> Whereabouts.Event {
        .listed(RoomsReading(was: was, now: now, isWhole: isWhole))
    }

    func test_aChosenRoomThatHasLeftTheList_givesWayToTheNextRow() {
        let chosen = at(.room("b"), .left(room("b")))
        func choice(after event: Whereabouts.Event) -> Whereabouts.Choice {
            var place = chosen
            place.take(event)
            return place.choice
        }
        XCTAssertEqual(choice(after: listed(["a", "b", "c"], ["a", "c"])), .room("c"))
        XCTAssertEqual(choice(after: listed(["a", "b", "c", "d"], ["a", "d"])), .room("d"), "the next that is there")
        XCTAssertEqual(choice(after: listed(["a", "b"], ["a"])), .room("a"), "the last row: the one before")
        XCTAssertEqual(choice(after: listed(["b"], [])), .room(nil))
        XCTAssertEqual(choice(after: listed(["a"], ["a"])), .room("b"), "joined since the list was asked for")
    }

    func test_aChosenRoomStaysChosen_whenItMovesShelf_orMayBeFurtherDown() {
        var place = at(.room("b"), .left(room("b")))
        place.take(listed(["a", "b", "c"], ["a", "c", "b"]))
        XCTAssertEqual(place.choice, .room("b"))
        place.take(listed(["a", "b"], ["n", "a"], isWhole: false))
        XCTAssertEqual(place.choice, .room("b"))
    }

    func test_theListReadAgain_movesNobodyOutOfARoomOrACrew() {
        var place = at(.crew("c"), .roomHere("b"))
        place.take(listed(["a", "b"], ["a"]))
        XCTAssertEqual(place.rooms.pages, [.crew("c"), room("b")])
        XCTAssertEqual(place.openGame, "b")
    }

    // MARK: Waiting for a puzzle

    func test_aCrewsWait_isOverTheCrewsPage_andBecomesItsRoomOnTheSamePage() {
        var place = at(.crew("c"), .crewWait("w"))
        XCTAssertEqual(place.rooms.pages, [.crew("c"), .slopWait("w")])
        XCTAssertNil(place.openGame)
        place.take(.made("a", in: "w"))
        XCTAssertEqual(place.rooms.pages, [.crew("c"), .slopWait("w")])
        XCTAssertEqual(place.openGame, "a")
        let before = place
        place.take(.roomHere("a"))
        XCTAssertEqual(place, before, "its notification, with its board up")
        place.take(.left(.slopWait("w")))
        XCTAssertEqual(place.choice, .crew("c"))
    }

    func test_aLinkToTheWaitOnTheScreen_leavesItAsItIs() {
        let place = at(.crew("c"), .crewWait("w"))
        XCTAssertEqual(at(.crew("c"), .crewWait("w"), .wait("w")), place)
    }

    func test_aWaitHasOnePage() {
        var moved = at(.crew("c"), .crewWait("w"))
        moved.tab = .puzzles
        moved.take(.wait("w"))
        XCTAssertEqual(moved.puzzles.pages, [.slopWait("w")])
        XCTAssertEqual(moved.rooms.pages, [.crew("c")])

        var place = at(.wait("w"))
        place.tab = .rooms
        place.take(.crewWait("w"))
        XCTAssertEqual(place.tab, .puzzles)
        XCTAssertEqual(place.rooms.pages, [])
    }

    func test_aCrewsWait_pressedOnPuzzles_isThere() {
        let place = at(.puzzles, .crewWait("w"))
        XCTAssertEqual(place.puzzles.pages, [.slopWait("w")])
        XCTAssertEqual(place.tab, .puzzles)
    }

    func test_aLinkToAWaitThatIsAlreadyAGame_isItsRoomOnPuzzles() {
        let place = at(.crew("c"), .roomOnPuzzles("a"))
        XCTAssertEqual(place.tab, .puzzles)
        XCTAssertEqual(place.puzzles.pages, [room("a")])
        XCTAssertNil(place.puzzles.growsFrom)
    }

    // MARK: The Studio

    func test_aRoomOnAStudiosPuzzle_isOverIt_andBackIsThePuzzle() {
        var place = at(.studio(puzzle: nil))
        XCTAssertEqual(place.puzzles.pages, [.studio(.puzzles)])
        place.take(.studio(puzzle: "p"))
        place.take(.studioRoom("a"))
        let pages: [ShellPage] = [.studio(.puzzles), .studio(.puzzle("p"))]
        XCTAssertEqual(place.puzzles.pages, pages + [room("a")])
        place.take(.left(room("a")))
        XCTAssertEqual(place.puzzles.pages, pages)
    }

    // MARK: A window with the list beside something

    func test_aRoomChosenInTheList_isNotOpened_andWhatStoodBesideTheListGoes() {
        for before in [at(), at(.crew("c")), at(.newGame(NextGame(crewId: "c")))] {
            var place = before
            place.take(.chose("a"))
            XCTAssertEqual(place.choice, .room("a"))
            XCTAssertNil(place.top)
            XCTAssertNil(place.next)
        }
    }

    func test_whatIsOverBothColumns_isEveryPageButTheCrewBesideTheList() {
        XCTAssertEqual(at(.crew("c")).over, [])
        XCTAssertEqual(at(.crew("c"), .roomHere("a")).over, [room("a")])
        XCTAssertEqual(
            at(.crew("c"), .floor("c", .puzzles), .roomHere("a")).over, [.crewFloor("c", .puzzles), room("a")])
        XCTAssertEqual(at(.room("a")).over, [room("a")])
        XCTAssertEqual(at(.studio(puzzle: nil)).over, [.studio(.puzzles)])
        XCTAssertEqual(at(.room("a"), .puzzles).over, [], "what is in the other tab is not over this")
    }

    func test_aSwipeBackOverBothColumns_leavesTheCrewBesideTheList() {
        var place = at(.crew("c"), .roomHere("a"))
        place.over = []
        XCTAssertEqual(place.rooms.pages, [.crew("c")])
        place = at(.studio(puzzle: "p"))
        place.over.append(.studio(.trash))
        XCTAssertEqual(place.puzzles.pages.last, .studio(.trash))
        XCTAssertEqual(place.puzzles.pages.count, 3)
    }

    func test_whatTheTopPageGrewOutOf_isItsOwnTabs() {
        XCTAssertEqual(at(.room("a")).growsFrom, card("a"))
        XCTAssertNil(at(.room("a"), .puzzles).growsFrom)
        XCTAssertEqual(
            at(.started("b", puzzle: "p"), tab: .puzzles).growsFrom, RoomZoomSource.sourceID(forPuzzle: "p"))
    }

    // MARK: Signing out

    func test_signingOut_forgetsWhereTheyWere() {
        var place = at(.room("a"), .newGame(NextGame(crewId: "c")), .wait("w"), .made("b", in: "w"), .joined("d"))
        place.sheets.settings = true
        place.take(.signedOut(to: .rooms))
        XCTAssertEqual(place, Whereabouts())
    }

    /// The join sheet is made anew for each refusal, so the count outlives the person or a sheet on its way
    /// down is made again.
    func test_signingOut_doesNotRemakeTheSheetThatIsLeaving() {
        var place = Whereabouts()
        place.sheets.refused(code: "AB23CD45", ArrivalFailure(code: "GAME_NOT_FOUND"))
        let refusals = place.sheets.refusals
        place.take(.signedOut(to: .rooms))
        XCTAssertEqual(place.sheets.refusals, refusals)
        XCTAssertFalse(place.sheets.join)
    }
}
