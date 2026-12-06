import XCTest

@testable import CrossyUI

// The clue slot's type step (design/solve/UX.md): one constant frame per device class,
// all text. Large phones hold three lines at 15 pt and never step. Compact and standard
// phones show a clue that fits two lines at 15 pt that way, and step once to 13 pt,
// three lines, for anything longer. A clue that still overflows fades at its tail. The
// choice is a pure function of MEASURED line counts (never character counts); the
// measurer itself is CoreText at the slot's real text width.

final class ClueSlotTypeTests: XCTestCase {
    // MARK: - The pure choice

    func test_large_alwaysThreeLinesAt15_neverSteps() {
        for lines in 1...3 {
            XCTAssertEqual(
                ClueSlotType.step(for: .large, linesAtRegular: lines, linesAtSmall: 1),
                ClueSlotType.Step(fontSize: 15, lineLimit: 3, overflows: false))
        }
        XCTAssertEqual(
            ClueSlotType.step(for: .large, linesAtRegular: 4, linesAtSmall: 3),
            ClueSlotType.Step(fontSize: 15, lineLimit: 3, overflows: true),
            "large never steps the type: past three lines it fades")
    }

    func test_compactAndStandard_twoLinesAt15WhenTheClueFits() {
        for deviceClass in [SolveDeviceClass.compact, .standard] {
            for lines in 1...2 {
                XCTAssertEqual(
                    ClueSlotType.step(for: deviceClass, linesAtRegular: lines, linesAtSmall: 1),
                    ClueSlotType.Step(fontSize: 15, lineLimit: 2, overflows: false))
            }
        }
    }

    func test_compactAndStandard_stepOnceTo13ThreeLinesForLongerClues() {
        for deviceClass in [SolveDeviceClass.compact, .standard] {
            XCTAssertEqual(
                ClueSlotType.step(for: deviceClass, linesAtRegular: 3, linesAtSmall: 3),
                ClueSlotType.Step(fontSize: 13, lineLimit: 3, overflows: false))
            XCTAssertEqual(
                ClueSlotType.step(for: deviceClass, linesAtRegular: 5, linesAtSmall: 4),
                ClueSlotType.Step(fontSize: 13, lineLimit: 3, overflows: true),
                "past three small lines the tail fades; there is no third step")
        }
    }

    // MARK: - At the text size (design/solve/ACCESSIBILITY.md, A1)

    /// The step rule is unchanged at every size; only its two sizes move. Large phones
    /// show three lines at the clue size; compact and standard two at the clue size, then
    /// three at the step size.
    func test_step_followsTheTextSize_A1() {
        let xxxL = SlotTypeScale(.xxxLarge)
        XCTAssertEqual(
            ClueSlotType.step(for: .large, scale: xxxL, linesAtRegular: 2, linesAtSmall: 2),
            ClueSlotType.Step(fontSize: 21, lineLimit: 3, overflows: false))
        XCTAssertEqual(
            ClueSlotType.step(for: .standard, scale: xxxL, linesAtRegular: 2, linesAtSmall: 2),
            ClueSlotType.Step(fontSize: 21, lineLimit: 2, overflows: false))
        XCTAssertEqual(
            ClueSlotType.step(for: .compact, scale: xxxL, linesAtRegular: 3, linesAtSmall: 4),
            ClueSlotType.Step(fontSize: 19, lineLimit: 3, overflows: true))
    }

    /// Past AX1 the slot's type is AX1's (the clamp): 25 pt, stepping to 23.
    func test_step_clampsAtAX1_A1() {
        let ax5 = SlotTypeScale(.accessibility5)
        XCTAssertEqual(
            ClueSlotType.step(for: .large, scale: ax5, linesAtRegular: 1, linesAtSmall: 1).fontSize, 25)
        XCTAssertEqual(
            ClueSlotType.step(for: .compact, scale: ax5, linesAtRegular: 3, linesAtSmall: 3).fontSize,
            23)
    }

    /// At Large the scaled rule is today's rule exactly.
    func test_step_atLarge_isTodaysStep_A1() {
        for deviceClass in [SolveDeviceClass.compact, .standard, .large] {
            for regular in 1...5 {
                for small in 1...regular {
                    XCTAssertEqual(
                        ClueSlotType.step(
                            for: deviceClass, scale: .large, linesAtRegular: regular,
                            linesAtSmall: small),
                        ClueSlotType.step(
                            for: deviceClass, linesAtRegular: regular, linesAtSmall: small))
                }
            }
        }
    }

    /// Where the step size equals the clue size (xSmall: both 12) the step changes no
    /// type: a longer clue simply takes the slot's third line.
    func test_step_whereTheSizesMeet_takesTheThirdLineWithoutATypeChange_A1() {
        let xS = SlotTypeScale(.xSmall)
        let step = ClueSlotType.step(
            for: .compact, scale: xS, linesAtRegular: 3, linesAtSmall: 3)
        XCTAssertEqual(step, ClueSlotType.Step(fontSize: 12, lineLimit: 3, overflows: false))
        XCTAssertEqual(
            ClueSlotType.shownLines(step: step, scale: xS, linesAtRegular: 3, linesAtSmall: 3), 3)
    }

    /// The open header (17.4) is the slot, so it shows the slot's type at the text size,
    /// clamped like the slot: four lines at the clue size, then four at the step.
    func test_openStep_followsTheTextSize_A1() {
        let xL = SlotTypeScale(.xLarge)
        XCTAssertEqual(
            ClueSlotType.openStep(scale: xL, linesAtRegular: 4, linesAtSmall: 3),
            ClueSlotType.Step(fontSize: 17, lineLimit: 4, overflows: false))
        XCTAssertEqual(
            ClueSlotType.openStep(scale: xL, linesAtRegular: 5, linesAtSmall: 5),
            ClueSlotType.Step(fontSize: 15, lineLimit: 4, overflows: true))
        XCTAssertEqual(
            ClueSlotType.openStep(scale: .large, linesAtRegular: 5, linesAtSmall: 4),
            ClueSlotType.openStep(linesAtRegular: 5, linesAtSmall: 4))
    }

    /// A long clue at AX1 on the 375 pt phone: the measurer at the clamped step size
    /// fills the slot's three lines and fades; a short one sits on one line.
    func test_measurer_atAX1_onTheCompactSlot_A1() {
        let ax1 = SlotTypeScale(.accessibility1)
        let column = ClueSlotMeasure.labelColumn(maxClueNumber: 72, scale: ax1)
        let width: CGFloat = 351 - 32
        XCTAssertEqual(
            ClueSlotMeasure.lineCount(oneWord, fontSize: ax1.clue, width: width, firstLineIndent: column),
            1)
        XCTAssertGreaterThan(
            ClueSlotMeasure.lineCount(long150, fontSize: ax1.step, width: width, firstLineIndent: column),
            3)
    }

    // MARK: - Centring (owner ask 2026-12-05: centre the text in the slot)

    func test_shownLines_isTheMeasuredCountAtTheStepCappedByItsLimit() {
        let regular = ClueSlotType.Step(fontSize: 15, lineLimit: 2, overflows: false)
        XCTAssertEqual(ClueSlotType.shownLines(step: regular, linesAtRegular: 1, linesAtSmall: 1), 1)
        XCTAssertEqual(ClueSlotType.shownLines(step: regular, linesAtRegular: 2, linesAtSmall: 2), 2)
        let small = ClueSlotType.Step(fontSize: 13, lineLimit: 3, overflows: true)
        XCTAssertEqual(ClueSlotType.shownLines(step: small, linesAtRegular: 5, linesAtSmall: 4), 3)
    }

    func test_topInset_centresTheShownLinesInTheConstantSlot() {
        XCTAssertEqual(ClueSlotType.topInset(slotHeight: 62, lineHeight: 18, lines: 1), 22)
        XCTAssertEqual(ClueSlotType.topInset(slotHeight: 62, lineHeight: 18, lines: 2), 13)
        XCTAssertEqual(ClueSlotType.topInset(slotHeight: 58, lineHeight: 16, lines: 3), 5)
        XCTAssertEqual(ClueSlotType.topInset(slotHeight: 20, lineHeight: 18, lines: 3), 0)
    }

    // MARK: - Real measurement

    private let oneWord = "Dash"
    private let twoLine = "The one who leaves the porch light on and waits up for you"
    private let long150 =
        "Classic 1967 film whose title character, a recent college graduate, drifts through a "
        + "summer of pool floats and an awkward affair before a wedding run."

    func test_measurer_countsRealLines() {
        XCTAssertEqual(long150.count, 150, "the 150-character fixture")
        let width: CGFloat = 334
        XCTAssertEqual(
            ClueSlotMeasure.lineCount(oneWord, fontSize: 15, width: width, firstLineIndent: 30), 1)
        XCTAssertEqual(
            ClueSlotMeasure.lineCount(twoLine, fontSize: 15, width: width, firstLineIndent: 30), 2)
        XCTAssertGreaterThanOrEqual(
            ClueSlotMeasure.lineCount(long150, fontSize: 15, width: width, firstLineIndent: 30), 3)
        XCTAssertLessThanOrEqual(
            ClueSlotMeasure.lineCount(long150, fontSize: 13, width: width, firstLineIndent: 30), 3)
    }

    func test_measurer_honoursTheRunInIndent() {
        // A clue that just fits one line loses it once the label's run-in indent eats
        // the start of the line.
        let text = "Push with everything you have and then some more"
        let free = ClueSlotMeasure.lineCount(text, fontSize: 15, width: 400, firstLineIndent: 0)
        let indented = ClueSlotMeasure.lineCount(
            text, fontSize: 15, width: 400, firstLineIndent: 200)
        XCTAssertEqual(free, 1)
        XCTAssertGreaterThan(indented, free)
    }

    func test_measurer_emptyTextIsOneLine() {
        XCTAssertEqual(ClueSlotMeasure.lineCount("", fontSize: 15, width: 300, firstLineIndent: 0), 1)
    }

    func test_lineHeight_isPositiveAndGrowsWithSize() {
        XCTAssertGreaterThan(ClueSlotMeasure.lineHeight(fontSize: 15), ClueSlotMeasure.lineHeight(fontSize: 13))
        XCTAssertGreaterThan(ClueSlotMeasure.lineHeight(fontSize: 13), 13)
    }

    /// The slot's height holds its type: two lines at 15 (or three on large) and three
    /// at 13 each fit inside the class's constant frame.
    func test_slotHeights_holdTheirLines() {
        let regular = ClueSlotMeasure.lineHeight(fontSize: 15)
        let small = ClueSlotMeasure.lineHeight(fontSize: 13)
        XCTAssertLessThan(regular * 2, SolveClassMetrics(.compact).clueHeight)
        XCTAssertLessThan(small * 3, SolveClassMetrics(.compact).clueHeight)
        XCTAssertLessThan(regular * 2, SolveClassMetrics(.standard).clueHeight)
        XCTAssertLessThan(small * 3, SolveClassMetrics(.standard).clueHeight)
        XCTAssertLessThan(regular * 3, SolveClassMetrics(.large).clueHeight)
    }
}
