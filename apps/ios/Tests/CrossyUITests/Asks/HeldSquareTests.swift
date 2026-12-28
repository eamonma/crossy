import CrossyCopy
import XCTest

@testable import CrossyUI

// Which clue a held square of the board is about (design/solve/ASKING.md A1, A4), and what the system's menu
// is made of (A3, A7), as data: the menu itself is the system's.

@MainActor
final class HeldSquareTests: XCTestCase {
    private let people = AskPeople(
        everyone: true,
        room: [AskSample.member("leon", "Leon Fischer"), AskSample.member("ana", "", connected: true)],
        crews: [AskSample.member("ivo", "Ivo Hartmann")])

    private func held(_ cell: Int, isAcross: Bool, filled: Set<Int> = []) -> ClueEntry? {
        HeldSquare.clue(at: cell, isAcross: isAcross, clues: AskSample.clues, filled: filled)
    }

    // MARK: - A1, A4: which clue

    func test_A1_theHeldSquaresWord_inTheDirectionTheReaderIsGoing() {
        XCTAssertEqual(held(4, isAcross: true)?.id, "4A")
        XCTAssertEqual(held(4, isAcross: false)?.id, "2D")
        XCTAssertEqual(held(4, isAcross: true, filled: [3, 5])?.id, "4A")
    }

    func test_A1_aWordThatIsFilledIn_givesWayToTheOneThatCrosses() {
        XCTAssertEqual(held(4, isAcross: true, filled: [3, 4, 5])?.id, "2D")
        XCTAssertEqual(held(4, isAcross: false, filled: [1, 4, 7])?.id, "4A")
    }

    func test_A4_bothFilledIn_isNoClue() {
        XCTAssertNil(held(4, isAcross: true, filled: [1, 3, 4, 5, 7]))
    }

    func test_A4_aSquareInNoWord_isNoClue_andASquareWithOneWord_isThatOne() {
        XCTAssertNil(held(40, isAcross: true))
        let one = ClueBook(across: [], down: AskSample.clues.down)
        XCTAssertEqual(HeldSquare.clue(at: 4, isAcross: true, clues: one, filled: [])?.id, "2D")
    }

    /// What closes an open menu: its clue filled in under it, or no menus any more.
    func test_A4_anOpenMenu_standsForAsLongAsItsClueCanBeAskedAbout() throws {
        var filled: Set<Int> = [3]
        let hold = BoardHold(
            held: { cell in
                HeldSquare.clue(at: cell, isAcross: true, clues: AskSample.clues, filled: filled)
                    .flatMap { AskMenu(clue: $0, people: self.people, isResting: false) }
                    .map { HeldSquare(cell: cell, menu: $0) }
            }, onOpen: { _ in }, onChoose: { _, _ in })
        let square = try XCTUnwrap(hold.held(4))
        XCTAssertEqual(square.selection, GridSelection(cell: 4, isAcross: true))
        XCTAssertTrue(hold.stillStands(square))
        filled = [3, 4, 5]
        XCTAssertFalse(hold.stillStands(square), "the crossing word is another menu")
    }

    // MARK: - A2: whose finger it is

    func test_A2_aFingerThatHasMovedTenPoints_isAPan_andATremorIsNot() {
        XCTAssertFalse(CrossyGridView.isMove(nil))
        XCTAssertFalse(CrossyGridView.isMove(CGSize(width: 6, height: -5)))
        XCTAssertTrue(CrossyGridView.isMove(CGSize(width: 0, height: 11)))
    }

    // MARK: - A1: what lifts

    private let phone = CGSize(width: 393, height: 500)

    func test_A1_theWholeWordLifts_whereItStands() throws {
        let camera = GridCamera(scale: 1, offset: CGPoint(x: 20, y: 100))
        let frame = try XCTUnwrap(
            LiftedWord.frame(of: [3, 4, 5], camera: camera, cols: 3, viewport: phone, occlusion: .none))
        let unit = GridModule.unit
        XCTAssertEqual(frame, CGRect(x: 20, y: 100 + unit, width: unit * 3, height: unit))
    }

    func test_A1_aWordLongerThanTheZoomedBoard_liftsWhatIsOnTheScreen_andNeverOverTheBarOrTheKeys() throws {
        let camera = GridCamera(scale: 8, offset: CGPoint(x: -100, y: -100))
        let occlusion = GridOcclusion(top: 60, bottom: 40)
        let down = try XCTUnwrap(
            LiftedWord.frame(of: [1, 4, 7], camera: camera, cols: 3, viewport: phone, occlusion: occlusion))
        XCTAssertGreaterThanOrEqual(down.minY, 60)
        XCTAssertLessThanOrEqual(down.maxY, 460)
        let off = GridCamera(scale: 1, offset: CGPoint(x: 0, y: 900))
        XCTAssertNil(LiftedWord.frame(of: [0], camera: off, cols: 3, viewport: phone, occlusion: .none))
    }

    // MARK: - A3: what is in the menu

    private func menu(_ people: AskPeople, isResting: Bool = false) -> AskMenu? {
        AskMenu(clue: AskSample.clues.across[1], people: people, isResting: isResting)
    }

    private func item(_ title: String, _ id: String, _ face: RosterMember) -> AskMenu.Element {
        .item(.init(title: title, choice: .person(id), face: face.atFullStrength, isOn: true))
    }

    func test_A3_everythingInItsOrder_underTheCluesNameAndWords() throws {
        let menu = try XCTUnwrap(menu(people))
        XCTAssertEqual(menu.title, "4 Across\nCat's cry")
        XCTAssertEqual(
            menu.elements,
            [
                .item(.init(title: Copy.asking.menu.everyone, choice: .everyone, face: nil, isOn: true)),
                .section(
                    title: Copy.asking.menu.people,
                    [item("Leon Fischer", "leon", people.room[0]), item("Someone", "ana", people.room[1])]),
                .submenu(
                    title: Copy.asking.menu.crews,
                    [.section(title: Copy.asking.crews.note, [item("Ivo Hartmann", "ivo", people.crews[0])])]),
            ])
    }

    func test_A3_aPartWithNobodyInIt_isLeftOut_andNobodyAtAllIsNoMenu() {
        let alone = menu(AskPeople(everyone: false, room: people.room, crews: []))
        XCTAssertEqual(alone?.elements.count, 1)
        XCTAssertNil(menu(AskPeople(everyone: false, room: [], crews: [])))
    }

    func test_A7_showEveryoneHere_isVisiblyAtRestWithTheCallButton() {
        guard case .item(let everyone)? = menu(people, isResting: true)?.elements.first else {
            return XCTFail("the first item is the call")
        }
        XCTAssertFalse(everyone.isOn)
    }

    /// Whoever is away or was asked a moment ago is an item like any other.
    func test_A22_everyPersonIsPressable_andDrawnAtFullStrength() {
        guard case .section(_, let room)? = menu(people)?.elements.dropFirst().first else { return XCTFail() }
        for case .item(let person) in room {
            XCTAssertTrue(person.isOn)
            XCTAssertEqual(person.face?.connected, true)
        }
    }
}
