import XCTest

@testable import CrossyUI

// The shell's sheets: a dead invite says why wherever the person stood when they tapped its link.

final class ArrivalSheetsTests: XCTestCase {
    private let gone = ArrivalFailure(code: "GAME_NOT_FOUND")

    func test_aDeadInviteOpenedOverSettingsIsSaid_notHeldBehindIt() {
        var sheets = ArrivalSheets()
        sheets.settings = true
        sheets.refused(code: "AB23CD45", gone)
        XCTAssertFalse(sheets.settings)
        XCTAssertTrue(sheets.join)
        XCTAssertEqual(sheets.refusal?.code, "AB23CD45")
        XCTAssertEqual(sheets.refusal?.failure, gone)
    }

    func test_aDeadInviteOpenedWhileJoinIsUpMakesTheSheetAnew() {
        var sheets = ArrivalSheets(join: true)
        sheets.refused(code: "AB23CD45", gone)
        let first = sheets.refusals
        XCTAssertNotEqual(first, ArrivalSheets(join: true).refusals)
        // The same link, tapped again.
        sheets.refused(code: "AB23CD45", gone)
        XCTAssertNotEqual(sheets.refusals, first)
    }

    func test_aClosedRefusalIsNotShownAgain_andTheSheetLeavingIsNotRemade() {
        var sheets = ArrivalSheets()
        sheets.refused(code: "AB23CD45", gone)
        let shown = sheets.refusals
        sheets.join = false
        XCTAssertNil(sheets.refusal)
        XCTAssertEqual(sheets.refusals, shown)
        sheets.join = true
        XCTAssertNil(sheets.refusal, "Join by hand opens the camera")
    }

    func test_closingTakesBothDown() {
        var sheets = ArrivalSheets()
        sheets.refused(code: "AB23CD45", gone)
        sheets.close()
        XCTAssertFalse(sheets.join)
        XCTAssertFalse(sheets.settings)
        XCTAssertNil(sheets.refusal)
    }
}
