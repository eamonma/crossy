import CoreGraphics
import XCTest

@testable import CrossyUI

// The finger that holds a clue, and what a press does (design/solve/ASKING.md A1, A2, A6).

@MainActor
final class AskMenuModelTests: XCTestCase {
    private let clue = AskSample.clues.across[1]
    private var now: TimeInterval = 10
    private lazy var menu = AskMenuModel(clock: { self.now })
    private let people = AskPeople(
        everyone: true, room: [AskSample.member("leon")], crews: [AskSample.member("ivo")])

    private func hold() {
        menu.held(at: CGPoint(x: 50, y: 500))
        menu.open(clue, at: CGPoint(x: 12, y: 480), height: 70)
        menu.frames = [
            .everyone: CGRect(x: 0, y: 420, width: 300, height: 50),
            .person("leon"): CGRect(x: 0, y: 560, width: 100, height: 100),
        ]
    }

    func test_A1_lettingGoWhereItWasHeld_leavesTheMenuStanding() {
        hold()
        menu.slid(to: CGPoint(x: 54, y: 503))
        XCTAssertNil(menu.lit)
        XCTAssertNil(menu.letGo(at: CGPoint(x: 54, y: 503)))
        XCTAssertEqual(menu.showing?.clue, clue)
    }

    func test_A1_slidingOnToAFace_andLettingGo_isAPress() {
        hold()
        menu.slid(to: CGPoint(x: 50, y: 600))
        XCTAssertEqual(menu.lit, .person("leon"))
        XCTAssertEqual(menu.letGo(at: CGPoint(x: 52, y: 610)), .person("leon"))
        XCTAssertNil(menu.lit)
    }

    /// The menu moves up to stay on the screen, and can put an item under a finger that has gone nowhere.
    func test_A1_whatCameUpUnderTheFinger_isNotPressed_untilTheFingerHasLeftIt() {
        hold()
        menu.frames[.everyone] = CGRect(x: 0, y: 480, width: 300, height: 50)
        menu.slid(to: CGPoint(x: 70, y: 505))
        XCTAssertNil(menu.lit)
        menu.slid(to: CGPoint(x: 50, y: 600))
        menu.slid(to: CGPoint(x: 70, y: 505))
        XCTAssertEqual(menu.letGo(at: CGPoint(x: 70, y: 505)), .everyone)
    }

    func test_A2_theLiftOfTheFingerThatHeld_isNoTap_andTheNextTapIsOne() {
        XCTAssertFalse(menu.isHeld)
        hold()
        XCTAssertTrue(menu.isHeld)
        _ = menu.letGo(at: CGPoint(x: 50, y: 500))
        XCTAssertTrue(menu.isHeld)
        now += 0.5
        XCTAssertFalse(menu.isHeld)
    }

    func test_A6_aNameAsksAndCloses_andASecondPressAsksNobody() {
        hold()
        XCTAssertEqual(menu.choose(.person("leon"), of: people), .ask(people.room[0], clue))
        XCTAssertNil(menu.showing)
        XCTAssertNil(menu.choose(.person("leon"), of: people))
    }

    func test_A3_theCrewsPeople_openInItsPlace_andGoBack() {
        hold()
        XCTAssertNil(menu.choose(.crews, of: people))
        XCTAssertTrue(menu.showsCrews)
        XCTAssertNotNil(menu.showing)
        XCTAssertNil(menu.choose(.back, of: people))
        XCTAssertFalse(menu.showsCrews)
        XCTAssertEqual(menu.choose(.person("ivo"), of: people), .ask(people.crews[0], clue))
    }

    func test_A7_everyone_callsAndCloses() {
        hold()
        XCTAssertEqual(menu.choose(.everyone, of: people), .callEveryone(clue))
        XCTAssertNil(menu.showing)
    }

    // MARK: - Where it stands

    func test_A1_opensOnTheClue_andMovesUpOnlyAsFarAsItMust() {
        let room = CGRect(x: 0, y: 59, width: 393, height: 759)
        let held = CGPoint(x: 12, y: 480)
        let fits = AskMenuPlace.frame(held: held, size: CGSize(width: 369, height: 300), in: room)
        XCTAssertEqual(fits.origin, held)
        let tall = AskMenuPlace.frame(held: held, size: CGSize(width: 369, height: 420), in: room)
        XCTAssertEqual(tall.maxY, room.maxY - 12)
        let row = AskMenuPlace.frame(held: CGPoint(x: 12, y: 0), size: CGSize(width: 369, height: 300), in: room)
        XCTAssertEqual(row.minY, 71)
    }

    func test_peopleSpreadOverTheWidth() {
        XCTAssertEqual((1...9).map(AskPeopleGrid.columns(for:)), [1, 2, 3, 4, 3, 3, 4, 4, 4])
    }
}
