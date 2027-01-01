import Foundation
import XCTest

@testable import CrossyUI

// The hardware keyboard map (design/solve/ACCESSIBILITY.md A8): the web's keyboard map
// (apps/web/src/input/actions.ts keyEffect, root DESIGN.md section 5) re-expressed as a
// pure key-to-action table so the macOS host pins it. Where the web answers null (Enter,
// a Cmd/Ctrl/Option chord, a key outside A-Z0-9) the map answers nil, so the system keeps
// the key. The iOS additions are the room's own surfaces: Escape closes the fan or the
// clue list, and with nothing open it and Insert open a rebus entry (design/solve/REBUS.md
// R3), which Return and Escape then write (R12).

final class HardwareKeyMapTests: XCTestCase {
    private let idle = HardwareKeyContext()

    private func press(
        _ key: HardwareKey, shift: Bool = false, command: Bool = false, control: Bool = false,
        option: Bool = false
    ) -> HardwareKeyPress {
        HardwareKeyPress(key: key, shift: shift, command: command, control: control, option: option)
    }

    private func action(
        _ key: HardwareKey, shift: Bool = false, context: HardwareKeyContext = HardwareKeyContext()
    ) -> HardwareKeyAction? {
        HardwareKeyMap.action(for: press(key, shift: shift), in: context)
    }

    // MARK: - Letters and digits (typing-advance.json through the typing op)

    func test_letters_placeThroughTheDeckPath_lowercaseFoldsAsciiOnly_INV1() {
        XCTAssertEqual(action(.character("a")), .deck(.letter("A")))
        XCTAssertEqual(action(.character("z")), .deck(.letter("Z")))
    }

    /// What says that a keyboard is being typed on (Keys/LetterKeys.swift).
    func test_aLetterOrADigitIsALetter_andNothingElseIs() {
        XCTAssertEqual(action(.character("a"))?.isLetter, true)
        XCTAssertEqual(action(.character("7"))?.isLetter, true)
        XCTAssertEqual(action(.character("A"), shift: true)?.isLetter, true)
        for key in [HardwareKey.backspace, .leftArrow, .tab, .space, .escape, .character(".")] {
            XCTAssertEqual(action(key)?.isLetter, false, "\(key)")
        }
    }

    /// `\\` changes a wide window's layout, as it hides the clues on the web, and is the system's anywhere else. An open
    /// rebus entry stays open.
    func test_backslashChangesAWideWindowsLayout_andNothingElse() {
        XCTAssertNil(action(.character("\\")))
        let wide = HardwareKeyContext(canChangeLayout: true)
        XCTAssertEqual(action(.character("\\"), context: wide), .changeLayout)
        XCTAssertEqual(
            action(.character("\\"), context: HardwareKeyContext(rebusOpen: true, canChangeLayout: true)), .changeLayout)
        XCTAssertNil(HardwareKeyMap.action(for: press(.character("\\"), command: true), in: wide))
    }

    // MARK: - Pencil (D33): `.` toggles, Shift inverts the mode for one letter

    func test_period_togglesPencil_D33() {
        XCTAssertEqual(action(.character(".")), .togglePencil)
    }

    func test_R11_periodFlipsPencilForAnOpenEntryToo_D33() {
        XCTAssertEqual(
            action(.character("."), context: HardwareKeyContext(rebusOpen: true)), .togglePencil)
    }

    func test_shiftedLetter_invertsTheModeForThatLetter_D33() {
        XCTAssertEqual(action(.character("Q"), shift: true), .invertedLetter("Q"))
        XCTAssertEqual(action(.character("q"), shift: true), .invertedLetter("Q"))
    }

    func test_R11_shiftedLetterInAnEntry_isJustALetter_neverPencil_D33() {
        XCTAssertEqual(
            action(.character("Q"), shift: true, context: HardwareKeyContext(rebusOpen: true)),
            .deck(.letter("Q")))
    }

    func test_digits_place_theWireCharsetIsAZ09() {
        XCTAssertEqual(action(.character("0")), .deck(.letter("0")))
        XCTAssertEqual(action(.character("7")), .deck(.letter("7")))
    }

    func test_nonAsciiAndPunctuation_areNotTheBoards_noLocaleCasingRescue_INV1() {
        // The web returns null for these, so the browser keeps them; so does the map.
        for raw in ["é", "ß", "ı", "İ", "ǅ", "-", ",", "/", "?", "ab", ""] {
            XCTAssertNil(action(.character(raw)), "\(raw) must not reach the board")
        }
    }

    // MARK: - Backspace and Delete (backspace-step-back.json, backspace-previous-word.json)

    func test_backspaceAndForwardDelete_areAliased_likeTheWeb() {
        XCTAssertEqual(action(.backspace), .deck(.backspace))
        XCTAssertEqual(action(.deleteForward), .deck(.backspace))
    }

    // MARK: - Arrows (single-cell-advance.json)

    func test_arrows_carryTheirAxisAndHeading_theModelDecidesMoveOrToggle() {
        XCTAssertEqual(action(.leftArrow), .arrow(isAcross: true, forward: false))
        XCTAssertEqual(action(.rightArrow), .arrow(isAcross: true, forward: true))
        XCTAssertEqual(action(.upArrow), .arrow(isAcross: false, forward: false))
        XCTAssertEqual(action(.downArrow), .arrow(isAcross: false, forward: true))
    }

    // MARK: - Tab and Shift-Tab (next-word.json, previous-word.json)

    func test_tab_movesByWord_shiftReverses() {
        XCTAssertEqual(action(.tab), .word(forward: true))
        XCTAssertEqual(action(.tab, shift: true), .word(forward: false))
    }

    // MARK: - Space (space-clear-advance.json)

    func test_space_clearsAndAdvances_neverToggles() {
        XCTAssertEqual(action(.space), .space)
        XCTAssertEqual(action(.character(" ")), .space)
    }

    // MARK: - Return and Escape

    func test_return_isNotTheBoards_outsideTheRebusField_likeTheWebsEnter() {
        XCTAssertNil(action(.returnKey))
    }

    func test_R3_escapeClosesTheTopmostSurfaceFirst_thenOpensAnEntry() {
        XCTAssertEqual(action(.escape), .openRebus, "nothing open: Escape opens an entry")
        XCTAssertEqual(
            action(.escape, context: HardwareKeyContext(clueListOpen: true)), .closeClueList)
        XCTAssertEqual(
            action(.escape, context: HardwareKeyContext(fanOpen: true, clueListOpen: true)),
            .closeFan)
    }

    func test_R3_insertOpensAnEntry() {
        XCTAssertEqual(action(.insert), .openRebus)
        XCTAssertEqual(action(.insert, context: HardwareKeyContext(rebusOpen: true)), .hold)
    }

    func test_R4_aSeatThatCannotComposeLeavesEscapeAndInsertToTheSystem() {
        let idle = HardwareKeyContext(canCompose: false)
        XCTAssertNil(action(.escape, context: idle))
        XCTAssertNil(action(.insert, context: idle))
    }

    func test_R12_returnAndEscapeWriteAnOpenEntry() {
        let rebus = HardwareKeyContext(rebusOpen: true, fanOpen: true, clueListOpen: true)
        XCTAssertEqual(action(.escape, context: rebus), .commitRebus)
        XCTAssertEqual(action(.returnKey, context: rebus), .commitRebus)
    }

    // MARK: - Keys while composing (R11 to R13)

    func test_R11_lettersAndDigitsGrowAnEntry_backspaceTrims_spaceIsHeld() {
        let rebus = HardwareKeyContext(rebusOpen: true)
        XCTAssertEqual(action(.character("b"), context: rebus), .deck(.letter("B")))
        XCTAssertEqual(action(.character("4"), context: rebus), .deck(.letter("4")))
        XCTAssertEqual(action(.backspace, context: rebus), .deck(.backspace))
        XCTAssertEqual(action(.deleteForward, context: rebus), .deck(.backspace))
        XCTAssertEqual(action(.space, context: rebus), .hold)
        XCTAssertEqual(action(.character(" "), context: rebus), .hold)
    }

    func test_R13_arrowsAndTabMoveAsEver_theModelWritesTheEntryFirst() {
        let rebus = HardwareKeyContext(rebusOpen: true)
        XCTAssertEqual(action(.rightArrow, context: rebus), .arrow(isAcross: true, forward: true))
        XCTAssertEqual(action(.upArrow, context: rebus), .arrow(isAcross: false, forward: false))
        XCTAssertEqual(action(.tab, context: rebus), .word(forward: true))
        XCTAssertEqual(action(.tab, shift: true, context: rebus), .word(forward: false))
    }

    // MARK: - System chords are never swallowed

    func test_commandControlOptionChords_belongToTheSystem_likeTheWebsEarlyReturn() {
        let keys: [HardwareKey] = [
            .character("a"), .character("7"), .backspace, .deleteForward, .leftArrow, .tab,
            .space, .escape, .returnKey,
        ]
        for key in keys {
            XCTAssertNil(HardwareKeyMap.action(for: press(key, command: true), in: idle))
            XCTAssertNil(HardwareKeyMap.action(for: press(key, control: true), in: idle))
            XCTAssertNil(HardwareKeyMap.action(for: press(key, option: true), in: idle))
        }
        // Not even inside a rebus entry: Cmd-V, Cmd-Z and friends stay the system's.
        let rebus = HardwareKeyContext(rebusOpen: true)
        XCTAssertNil(HardwareKeyMap.action(for: press(.character("v"), command: true), in: rebus))
    }

    // MARK: - From a UIKit key press to the map's key

    /// HID usages (USB HID Usage Tables, keyboard page 0x07), the values UIKey.keyCode
    /// carries on iOS.
    private enum Usage {
        static let returnOrEnter = 0x28
        static let escape = 0x29
        static let deleteOrBackspace = 0x2A
        static let tab = 0x2B
        static let spacebar = 0x2C
        static let insert = 0x49
        static let deleteForward = 0x4C
        static let rightArrow = 0x4F
        static let leftArrow = 0x50
        static let downArrow = 0x51
        static let upArrow = 0x52
        static let keypadEnter = 0x58
        static let r = 0x15
    }

    private func uikit(
        _ usage: Int, _ characters: String, shift: Bool = false, command: Bool = false,
        control: Bool = false, option: Bool = false
    ) -> HardwareKeyPress {
        HardwareKeyPress(
            hidUsage: usage, characters: characters, shift: shift, command: command,
            control: control, option: option)
    }

    func test_uikitKeyCodes_translate_byUsageNotByCharacter() {
        // The room reads UIKit presses by key code: the non-text keys' characters vary by
        // keyboard and layout, their usages do not.
        XCTAssertEqual(uikit(Usage.deleteOrBackspace, "\u{8}"), press(.backspace))
        XCTAssertEqual(uikit(Usage.deleteForward, "\u{7F}"), press(.deleteForward))
        XCTAssertEqual(uikit(Usage.returnOrEnter, "\r"), press(.returnKey))
        XCTAssertEqual(uikit(Usage.keypadEnter, "\u{3}"), press(.returnKey))
        XCTAssertEqual(uikit(Usage.escape, "\u{1B}"), press(.escape))
        XCTAssertEqual(uikit(Usage.insert, ""), press(.insert))
        XCTAssertEqual(uikit(Usage.tab, "\t", shift: true), press(.tab, shift: true))
        XCTAssertEqual(uikit(Usage.spacebar, " "), press(.space))
        XCTAssertEqual(uikit(Usage.leftArrow, "UIKeyInputLeftArrow"), press(.leftArrow))
        XCTAssertEqual(uikit(Usage.rightArrow, "UIKeyInputRightArrow"), press(.rightArrow))
        XCTAssertEqual(uikit(Usage.upArrow, "UIKeyInputUpArrow"), press(.upArrow))
        XCTAssertEqual(uikit(Usage.downArrow, "UIKeyInputDownArrow"), press(.downArrow))
        XCTAssertEqual(uikit(Usage.r, "r"), press(.character("r")))
        XCTAssertEqual(uikit(Usage.r, "R", shift: true), press(.character("R"), shift: true))
        XCTAssertEqual(
            uikit(Usage.r, "r", command: true), press(.character("r"), command: true))
        XCTAssertEqual(
            uikit(Usage.r, "r", control: true), press(.character("r"), control: true))
        XCTAssertEqual(
            uikit(Usage.r, "®", option: true), press(.character("®"), option: true))
    }

    // MARK: - Held keys

    func test_aHeldDelete_isTheDecksHeldStep_aHeldArrowIsTheArrow_17_6() {
        // 17.6: a held Backspace never crosses into the previous word; the hardware key
        // repeats through the same step, so a hold cannot chew through a friend's word.
        let held = { (key: HardwareKey) in
            HardwareKeyMap.action(
                for: self.press(key), in: HardwareKeyContext(), held: true)
        }
        XCTAssertEqual(held(.backspace), .heldBackspace)
        XCTAssertEqual(held(.deleteForward), .heldBackspace)
        XCTAssertEqual(held(.leftArrow), .arrow(isAcross: true, forward: false))
        XCTAssertEqual(held(.downArrow), .arrow(isAcross: false, forward: true))
    }

    func test_heldDeleteAndArrowsRepeat_lettersAndSurfacesDoNot() {
        for key: HardwareKey in [.backspace, .deleteForward, .leftArrow, .rightArrow, .upArrow, .downArrow] {
            XCTAssertTrue(key.repeatsWhenHeld, "\(key)")
        }
        for key: HardwareKey in [.character("a"), .tab, .space, .escape, .insert, .returnKey] {
            XCTAssertFalse(key.repeatsWhenHeld, "\(key)")
        }
    }
}
