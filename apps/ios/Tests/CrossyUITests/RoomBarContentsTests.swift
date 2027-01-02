// What the room's bar has (RoomBarContents): which pieces stand, and what its clock and its menus read.

import CrossyProtocol
import CrossyStore
import XCTest

@testable import CrossyUI

@MainActor
final class RoomBarContentsTests: XCTestCase {
    private let link = URL(string: "https://crossy.ing/ABCD2345")!
    private let offer = WideOffer(layouts: [], chosen: "lists", choose: { _ in }, flip: {})
    private var pressed: [String] = []

    private func store(_ status: GameStatus = .ongoing, completedAt: String? = nil, abandonedAt: String? = nil) -> GameStore {
        let store = GameStore()
        store.receive(
            .welcome(
                WelcomeMessage(
                    protocolVersion: 1, selfIdentity: .init(userId: "me", role: .host),
                    board: Board(
                        seq: 1, status: status, firstFillAt: "2026-12-27T19:02:11Z", completedAt: completedAt,
                        abandonedAt: abandonedAt, cells: [Cell(v: nil, by: nil)], participants: [], cursors: [],
                        recentCommandIds: [], stats: nil))))
        return store
    }

    private func bar(
        _ store: GameStore, isSettled: Bool = true, surface: PostGameSurface = .solving, isShared: Bool = true,
        canStepBack: Bool = true
    ) -> RoomBarInputs {
        func press(_ what: String) -> () -> Void { { self.pressed.append(what) } }
        return RoomBarInputs(
            store: store, chrome: RoomChromeModel(), isSettled: isSettled, ground: .studio, members: [], status: .ongoing,
            surface: surface, replay: EndgameReplayReading(), company: CopyCompany(solverCount: nil, participantCount: 1),
            layouts: offer,
            share: .init(invite: isShared ? (link, "ABCD2345") : nil, card: nil, link: nil, crews: nil),
            presses: .init(
                back: press("back"), openClueList: press("clues"), openFacts: press("facts"),
                copyShareLink: press("copy"), shareInvite: press("share"), joinIn: press("join"),
                kick: { self.pressed.append("kick \($0)") }, goTo: { self.pressed.append("go to \($0.userId)") },
                stepBack: canStepBack ? press("step back") : nil))
    }

    /// The system will not draw an item that is put in a bar while the room is being pushed.
    func test_nothingComesIntoTheBarUntilThePushHasSettled() {
        let store = store()
        let (moving, still) = (bar(store, isSettled: false), bar(store))
        XCTAssertFalse(moving.showsTimer || moving.showsPlayers || moving.showsShare)
        XCTAssertNil(moving.wideOffer)
        XCTAssertTrue(still.showsTimer && still.showsPlayers && still.showsShare)
        XCTAssertNotNil(still.wideOffer)
    }

    func test_beforeTheWelcomeOnlyBackStands() {
        let bar = bar(GameStore())
        XCTAssertFalse(bar.showsTimer || bar.showsPlayers || bar.showsShare)
    }

    func test_theClockStopsWhenTheRoomIsSolvedOrEnded_ID2() {
        XCTAssertNil(bar(store()).completedAt)
        XCTAssertEqual(bar(store(.completed, completedAt: "2026-12-27T19:20:00Z")).completedAt, "2026-12-27T19:20:00Z")
        XCTAssertEqual(bar(store(.abandoned, abandonedAt: "2026-12-27T19:30:00Z")).completedAt, "2026-12-27T19:30:00Z")
    }

    /// The finished room has its record where the clue is.
    func test_onlyTheFinishedRoomHasItsCluesAndItsReplaysClockInTheBar() {
        let (solving, finished) = (bar(store()), bar(store(), surface: .endgame))
        XCTAssertNil(solving.onOpenClueList)
        XCTAssertNil(solving.replay)
        XCTAssertNotNil(finished.onOpenClueList)
        XCTAssertNotNil(finished.replay)
    }

    func test_withNothingToShareThereIsNoShare() {
        let (with, without) = (bar(store()), bar(store(), isShared: false))
        XCTAssertTrue(with.hasShare)
        XCTAssertEqual(with.shareCode, "ABCD2345")
        XCTAssertEqual(with.shareUrlString, link.absoluteString)
        XCTAssertFalse(without.hasShare)
        XCTAssertNil(without.shareCode)
        XCTAssertNil(without.shareUrlString)
    }

    func test_everyPressDoesItsOwn() {
        let bar = bar(store(), surface: .endgame)
        let bee = RosterMember(
            userId: "bee", displayName: "Bee", wireColor: "", avatarUrl: nil, isHost: false, isSpectator: false,
            connected: true)
        bar.onBack()
        bar.onOpenClueList?()
        bar.onTapTimePill()
        bar.onCopyShareLink()
        bar.onShareInvite()
        bar.onJoinIn()
        bar.onKick("bee")
        bar.onGoTo(bee)
        bar.onStepBack?()
        XCTAssertEqual(
            pressed, ["back", "clues", "facts", "copy", "share", "join", "kick bee", "go to bee", "step back"])
        XCTAssertNil(self.bar(store(), canStepBack: false).onStepBack)
    }
}
