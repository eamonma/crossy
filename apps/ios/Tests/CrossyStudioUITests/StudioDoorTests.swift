import CrossyStudio
import CrossyStudioAccount
import CrossyStudioDesk
import XCTest

@testable import CrossyStudioUI

// Who sees the Studio, and what there is of it before it is opened and after it is left.
@MainActor
final class StudioDoorTests: XCTestCase {
    // MARK: who sees it

    func test_isShownToAFullAccountWithTheFeature_asTheWebsiteLinksToIt() {
        let phone = StandInPhone("me")
        XCTAssertFalse(phone.door.isShown, "nothing is known yet")
        phone.signIn("me", features: ["crews", "studio"])
        XCTAssertTrue(phone.door.isShown)
        phone.signIn("me", features: ["crews"])
        XCTAssertFalse(phone.door.isShown)
        phone.signIn("me", features: ["studio"], isGuest: true)
        XCTAssertFalse(phone.door.isShown)
    }

    func test_whatWasSaidOfAnAccountStandsForAStartWithNoNetwork_andForNoOtherAccount() async {
        let phone = StandInPhone("me")
        phone.signIn("me")
        let isKept = await until { phone.store.stringArray(forKey: "studio.mayStart") == ["me"] }
        XCTAssertTrue(isKept)
        phone.restart()
        phone.door.expect("me")
        XCTAssertTrue(phone.door.isShown)
        phone.signOut()
        XCTAssertFalse(phone.door.isShown)
        phone.signedIn = "you"
        phone.door.expect("you")
        XCTAssertFalse(phone.door.isShown)
    }

    func test_aBuildWithNowhereToKeepPuzzlesHasNoStudio() {
        let door = StudioDoor(ports: nil, signedIn: { "me" }, store: StandInPhone().store)
        door.account("me", features: ["studio"], isGuest: false)
        XCTAssertFalse(door.isShown)
        door.enter()
        XCTAssertNil(door.home)
    }

    // MARK: what there is of it

    func test_nothingIsMadeOrReadForSomebodyWhoNeverOpensIt() {
        let phone = StandInPhone("me")
        phone.signIn("me")
        phone.door.phase(.active)
        phone.door.phase(.background)
        XCTAssertNil(phone.door.home)
        XCTAssertEqual(phone.reads, 0)
        XCTAssertFalse(FileManager.default.fileExists(atPath: phone.folder.path))
    }

    func test_theListOfPuzzlesReadsNoneOfTheFiles() async throws {
        let phone = StandInPhone("me")
        phone.signIn("me")
        phone.door.enter()
        phone.door.stand(on: [.puzzles])
        let home = try XCTUnwrap(phone.door.home)
        let isRead = await until { home.isRead }
        XCTAssertTrue(isRead)
        XCTAssertEqual(phone.reads, 0)
        XCTAssertNil(home.rig)
    }

    func test_theWebViewAndTheProgramGoWhenItIsLeft() async throws {
        let phone = StandInPhone("me")
        phone.signIn("me")
        phone.door.enter()
        phone.door.stand(on: [.puzzles])
        weak var beside: WebBeside?
        weak var desk: StudioDesk?
        weak var home: StudioHome?
        do {
            home = phone.door.home
            let rig = try XCTUnwrap(phone.door.home?.work())
            (beside, desk) = (rig.beside, rig.desk)
            let new = DeskNewPuzzle(rows: 5, cols: 5, preset: "mini", symmetry: "none", themeEntries: [])
            XCTAssertEqual(rig.desk.open(id: "p", document: rig.desk.create(new)), .open)
        }
        XCTAssertNotNil(beside)
        phone.door.stand(on: [])
        let isGone = await until(10) { beside == nil && desk == nil && home == nil }
        XCTAssertTrue(isGone, "\(beside == nil) \(desk == nil) \(home == nil)")
        XCTAssertNil(phone.door.home)
        XCTAssertEqual(phone.awake.asked, phone.awake.over)
        XCTAssertGreaterThan(phone.awake.asked, 0)
    }

    // MARK: leaving

    func test_whatIsLeftIsOnThePhoneAtOnce_andGoesToTheAccountAfter() async throws {
        let phone = StandInPhone("me")
        phone.signIn("me")
        let (home, page) = try await phone.open(ready())
        let inAccount = await until { page.account?.status == .saved }
        XCTAssertTrue(inAccount)
        phone.server.waiting = []
        page.changed(to: ready(title: "Two"))
        phone.door.stand(on: [])
        // The screen is gone and nothing has been heard. It is all here for the next time.
        XCTAssertEqual(try phone.titles(), ["Two"])
        XCTAssertNotNil(phone.door.home, "still sending")
        phone.server.letGo()
        let isSent = await until { phone.server.puzzles.values.first?.document.meta.title == "Two" }
        XCTAssertTrue(isSent)
        let isOver = await until { phone.door.home == nil }
        XCTAssertTrue(isOver)
        _ = home
    }

    func test_comingBackWhileItIsStillSendingIsTheSameStudio_soNothingIsSentTwice() async throws {
        let phone = StandInPhone("me")
        phone.signIn("me")
        let (home, page) = try await phone.open(ready())
        _ = await until { page.account?.status == .saved }
        phone.server.waiting = []
        page.changed(to: ready(title: "Two"))
        phone.door.stand(on: [])
        phone.door.enter()
        phone.door.stand(on: [.puzzles])
        XCTAssertTrue(phone.door.home === home)
        phone.server.letGo()
        _ = await until { phone.server.puzzles.values.first?.document.meta.title == "Two" }
        try await Task.sleep(for: .milliseconds(100))
        XCTAssertTrue(phone.door.home === home, "somebody is in it")
        XCTAssertEqual(phone.server.puzzles.values.first?.revision, 2)
    }

    func test_leavingWithNoNetworkEnds_andTheNextVisitSends() async throws {
        let phone = StandInPhone("me")
        phone.signIn("me")
        let (_, page) = try await phone.open(ready())
        _ = await until { page.account?.status == .saved }
        phone.server.isOnline = false
        page.changed(to: ready(title: "Two"))
        phone.door.stand(on: [])
        let isOver = await until { phone.door.home == nil }
        XCTAssertTrue(isOver)
        phone.server.isOnline = true
        phone.door.enter()
        phone.door.stand(on: [.puzzles])
        let isSent = await until { phone.server.puzzles.values.first?.document.meta.title == "Two" }
        XCTAssertTrue(isSent)
    }

    func test_theAppClosedOnAnOpenPuzzleLosesNothing() async throws {
        let phone = StandInPhone("me")
        phone.signIn("me")
        let (_, page) = try await phone.open(ready())
        phone.server.isOnline = false
        page.changed(to: ready(title: "Two"))
        phone.door.phase(.inactive)
        phone.restart()
        XCTAssertEqual(try phone.titles(), ["Two"])
    }

    func test_aPuzzleStaysOpenBehindARoom_andClosesForThePageUnderIt() async throws {
        let phone = StandInPhone("me")
        phone.signIn("me")
        let (home, page) = try await phone.open(ready())
        let open = OpenStandIn(id: page.id)
        home.current = open
        phone.door.stand(on: [.puzzles, .puzzle(page.id)])
        XCTAssertFalse(open.isClosed)
        phone.door.stand(on: [.puzzles])
        XCTAssertTrue(open.isClosed)
        XCTAssertNil(home.current)
    }

    /// Where a new puzzle opens is where it was left, though nobody chose the step.
    func test_theStepANewPuzzleOpensOnIsKeptWithTheCursor() {
        let id = UUID().uuidString
        defer { StudioSpot.forget(id) }
        XCTAssertNil(StudioSpot.read(id))
        var spot = StudioSpot.read(id, opensOn: "theme")
        XCTAssertEqual(spot.step, "theme")
        spot.cursor = 4
        spot.keep(id)
        XCTAssertEqual(StudioSpot.read(id)?.step, "theme")
        XCTAssertEqual(StudioSpot.read(id, opensOn: "clues").step, "theme")
    }

    func test_aPuzzleThatComesAfterItsPageWasLeftOpensNothing() throws {
        let phone = StandInPhone("me")
        phone.signIn("me")
        phone.door.enter()
        phone.door.stand(on: [.puzzles, .puzzle("p")])
        let home = try XCTUnwrap(phone.door.home)
        XCTAssertTrue(home.isOn("p"))
        phone.door.stand(on: [.puzzles])
        XCTAssertFalse(home.isOn("p"))
        phone.door.stand(on: [])
        XCTAssertNil(home.work(), "no desk is made on the way out")
    }

    // MARK: whose it is

    func test_signingOutInTheMiddleKeepsTheWork_showsItToNobodyElse_andItsMakerFindsIt() async throws {
        let phone = StandInPhone("me")
        phone.signIn("me")
        let (_, page) = try await phone.open(ready())
        _ = await until { page.account?.status == .saved }
        phone.server.isOnline = false
        page.changed(to: ready(title: "Two"))
        phone.signOut()
        XCTAssertFalse(phone.door.isShown)
        let isOver = await until { phone.door.home == nil }
        XCTAssertTrue(isOver)

        phone.server.isOnline = true
        phone.signIn("you")
        let theirs = try await phone.listed()
        XCTAssertEqual(theirs, [])
        XCTAssertEqual(phone.server.puzzles.values.first?.document.meta.title, "Pets", "nothing is sent for another")

        phone.signOut()
        phone.signIn("me")
        let mine = try await phone.listed()
        XCTAssertEqual(mine, ["Two"])
        let isSent = await until { phone.server.puzzles.values.first?.document.meta.title == "Two" }
        XCTAssertTrue(isSent)
    }

    func test_nothingIsSentBesideTheRequestThatDeletesTheAccount_evenWithTheStudioClosed() async throws {
        let phone = StandInPhone("me")
        phone.signIn("me")
        phone.door.isDeleting("me")
        let (_, page) = try await phone.open(ready())
        try await Task.sleep(for: .milliseconds(100))
        XCTAssertEqual(phone.server.puzzles.count, 0)
        _ = page
        // The server never accepted it.
        phone.door.isNotDeleting("me")
        let isSent = await until { phone.server.puzzles.count == 1 }
        XCTAssertTrue(isSent)
    }

    func test_aFreshSignInAfterADeletionThatFailedSendsAgain_withNoStudioOpenToSeeIt() async throws {
        let phone = StandInPhone("me")
        phone.signIn("me")
        phone.door.isDeleting("me")
        phone.signOut()
        phone.restart()
        phone.signIn("me")
        _ = try await phone.open(ready())
        let isSent = await until { phone.server.puzzles.count == 1 }
        XCTAssertTrue(isSent)
    }

    // MARK: a room

    func test_aPublishedPuzzleStartsARoomOfItsMakers_andTheNextVisitFindsIt() async throws {
        let phone = StandInPhone("me")
        phone.signIn("me")
        let (home, page) = try await phone.open(ready())
        let publishing = home.publishing(for: page)
        _ = await until { page.account?.held != nil }
        await publishing.publish()
        XCTAssertNil(publishing.stop)
        XCTAssertEqual(phone.server.presses.count, 1)
        await publishing.startRoom()
        guard case .open(let room) = publishing.room else { return XCTFail("\(publishing.room)") }
        XCTAssertEqual(phone.server.rooms.map(\.gameId), [room.gameId])
        XCTAssertEqual(phone.server.rooms.map(\.puzzleId), ["puzzle-1"])
        phone.door.stand(on: [])
        _ = await until { phone.door.home == nil }

        phone.door.enter()
        let again = try XCTUnwrap(phone.door.home)
        guard case .open(let puzzle) = await again.puzzles.open(page.id) else { return XCTFail("not open") }
        let later = again.publishing(for: puzzle)
        let isFound = await until { later.room == .open(room) }
        XCTAssertTrue(isFound, "\(later.room)")
        XCTAssertEqual(phone.server.rooms.count, 1)
    }

    /// INV-S11: a maker's work is in no log.
    func test_theModuleWritesNoLog_INVS11() throws {
        let sources = ProgramHere.checkout.appending(path: "apps/ios/Sources/CrossyStudioUI")
        let files = try FileManager.default.contentsOfDirectory(at: sources, includingPropertiesForKeys: nil)
        XCTAssertGreaterThan(files.count, 10)
        for file in files {
            let text = try String(contentsOf: file, encoding: .utf8)
            for word in ["Logger(", "os_log", "NSLog(", " print(\"", "import OSLog"] {
                XCTAssertFalse(text.contains(word), "\(file.lastPathComponent): \(word)")
            }
        }
    }
}

@MainActor
private final class OpenStandIn: OpenInStudio {
    let id: String
    private(set) var isClosed = false
    init(id: String) { self.id = id }
    func close() { isClosed = true }
}

extension StandInPhone {
    /// Make a puzzle and open it, as the New puzzle page and the puzzle's page do.
    fileprivate func open(_ document: StudioDocument) async throws -> (StudioHome, OpenPuzzle) {
        await Task.yield()  // What `GET /me` said has been taken in.
        door.enter()
        let home = try XCTUnwrap(door.home)
        let id = try await home.puzzles.create(document)
        door.stand(on: [.puzzles, .puzzle(id)])
        guard case .open(let puzzle) = await home.puzzles.open(id) else {
            XCTFail("not open")
            throw ProgramHere.NotBuilt()
        }
        return (home, puzzle)
    }
    /// The titles on the list, for whoever is signed in.
    fileprivate func listed() async throws -> [String] {
        door.enter()
        door.stand(on: [.puzzles])
        let home = try XCTUnwrap(door.home)
        _ = await until { home.isRead }
        return home.kept.map(\.summary.title)
    }
    /// What is in the phone's storage this moment, whoever is asking.
    fileprivate func titles() throws -> [String] {
        try PuzzleDatabase(folder: folder, now: { 0 }, newId: { "none" }).rows().map(\.summary.title)
    }
}
