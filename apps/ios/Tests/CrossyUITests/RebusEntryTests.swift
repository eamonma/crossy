import XCTest

@testable import CrossyUI

// The rebus entry as pure state (design/solve/REBUS.md R5, R9, R14 to R16, R18), the Swift
// twin of apps/web/src/input/rebus.ts. It opens holding what the square holds, selected, so the
// first letter replaces it and Backspace clears it; letters grow it to the wire's cap of 10; and
// what leaving it writes is its letters, or nothing when it is empty or unchanged.

final class RebusEntryTests: XCTestCase {
    private func typed(_ entry: RebusEntry, _ characters: String) -> RebusEntry {
        var entry = entry
        for character in characters {
            guard case .grew(let next) = entry.typing(character) else { return entry }
            entry = next
        }
        return entry
    }

    // MARK: - R5 opening

    func test_R5_anEmptySquareOpensAnEmptyEntry_nothingSelected() {
        let entry = RebusEntry.open(cell: 4, value: nil)
        XCTAssertEqual(entry.cell, 4)
        XCTAssertEqual(entry.letters, "")
        XCTAssertEqual(entry.seed, "")
        XCTAssertFalse(entry.selected)
    }

    func test_R5_aFilledSquareOpensHoldingItsValue_selected() {
        let entry = RebusEntry.open(cell: 4, value: "HEART")
        XCTAssertEqual(entry.letters, "HEART")
        XCTAssertEqual(entry.seed, "HEART")
        XCTAssertTrue(entry.selected)
    }

    func test_R5_theFirstLetterReplacesASelectedValue() {
        let entry = typed(RebusEntry.open(cell: 0, value: "HEART"), "s")
        XCTAssertEqual(entry.letters, "S")
        XCTAssertFalse(entry.selected)
    }

    func test_R5_backspaceClearsASelectedValue_andKeepsTheEntryOpen() {
        let entry = RebusEntry.open(cell: 0, value: "HEART").backspace()
        XCTAssertEqual(entry?.letters, "")
        XCTAssertEqual(entry?.selected, false)
    }

    // MARK: - R11 letters and digits, ASCII-only (INV-1)

    func test_R11_lettersAndDigitsGrowIt_foldedAsciiOnly_INV1() {
        let entry = typed(RebusEntry.open(cell: 0, value: nil), "he2")
        XCTAssertEqual(entry.letters, "HE2")
    }

    func test_R11_aCharacterOutsideAZ09IsIgnored_noLocaleCasing_INV1() {
        let entry = RebusEntry.open(cell: 0, value: nil)
        for character: Character in ["é", "ı", " ", ".", "-"] {
            XCTAssertEqual(entry.typing(character), .ignored, "\(character)")
        }
    }

    // MARK: - R9 the cap

    func test_R9_theEleventhLetterIsRefused() {
        let ten = typed(RebusEntry.open(cell: 0, value: nil), "ABCDEFGHIJ")
        XCTAssertEqual(ten.letters, "ABCDEFGHIJ")
        XCTAssertEqual(ten.typing("K"), .full)
        XCTAssertEqual(RebusEntry.cap, 10)
    }

    func test_R9_aSelectedTenLetterValueStillTakesAReplacingLetter() {
        let entry = RebusEntry.open(cell: 0, value: "ABCDEFGHIJ")
        guard case .grew(let next) = entry.typing("Z") else {
            return XCTFail("a selected value is replaced, never full")
        }
        XCTAssertEqual(next.letters, "Z")
    }

    // MARK: - R15 Backspace

    func test_R15_backspaceTrimsOneLetter_thenClosesWhenEmpty() {
        let entry = typed(RebusEntry.open(cell: 0, value: nil), "AB")
        let one = entry.backspace()
        XCTAssertEqual(one?.letters, "A")
        let none = one?.backspace()
        XCTAssertEqual(none?.letters, "")
        XCTAssertNil(none?.backspace(), "Backspace on an empty entry closes it")
    }

    // MARK: - R18 keeping the value

    func test_R18_aTapOnTheEntryKeepsTheSelectedValueAndAddsToIt() {
        let kept = RebusEntry.open(cell: 0, value: "HEA").kept()
        XCTAssertFalse(kept.selected)
        XCTAssertEqual(typed(kept, "RT").letters, "HEART")
    }

    // MARK: - R14 and R16 what writing writes

    func test_R14_anUnchangedEntryWritesNothing() {
        XCTAssertNil(RebusEntry.open(cell: 3, value: "HEART").write)
        XCTAssertNil(RebusEntry.open(cell: 3, value: "HEART").kept().write)
    }

    func test_R14_anEmptyEntryWritesNothing_emptyingIsTakingItBack() {
        XCTAssertNil(RebusEntry.open(cell: 3, value: "HEART").backspace()?.write)
    }

    func test_R16_anAccidentalStartWritesNothing() {
        XCTAssertNil(RebusEntry.open(cell: 3, value: nil).write)
    }

    func test_R14_aChangedEntryWritesItsLettersAsOneValue() {
        let entry = typed(RebusEntry.open(cell: 3, value: "HEA").kept(), "RT")
        XCTAssertEqual(entry.write?.cell, 3)
        XCTAssertEqual(entry.write?.value, "HEART")
    }
}
