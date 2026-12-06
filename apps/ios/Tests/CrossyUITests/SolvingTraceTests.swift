import XCTest

@testable import CrossyStore
@testable import CrossyUI

// The Solving page's route trace (design/settings/UX.md, "Solving"): truth by
// construction. The trace types into the word CROSS with R and S prefilled, starting on
// the O, and draws whatever the real prefs-aware typing advance returns. These cases pin
// the drawn steps for all four preference combinations, so a change to the navigation
// rule moves the diagram with it and a hand-authored diagram can never drift from it.

final class SolvingTraceTests: XCTestCase {
    private func trace(skip: Bool, end: BoardNavigation.EndOfWord) -> SolvingTrace {
        SolvingTrace(prefs: BoardNavigation.NavigationPrefs(skipFilledInWord: skip, endOfWord: end))
    }

    private typealias Step = SolvingTrace.Step

    func test_skipOn_firstBlank_hopsTheFilledS_thenReturnsToTheBlankC_settingsUX() {
        XCTAssertEqual(
            trace(skip: true, end: .firstBlank).steps,
            [
                Step(typed: 2, landing: .square(4), isEndOfWord: false),
                Step(typed: 4, landing: .square(0), isEndOfWord: true),
            ])
    }

    func test_skipOff_firstBlank_stepsOntoTheFilledS_thenReturnsToTheBlankC_settingsUX() {
        XCTAssertEqual(
            trace(skip: false, end: .firstBlank).steps,
            [
                Step(typed: 2, landing: .square(3), isEndOfWord: false),
                Step(typed: 3, landing: .square(4), isEndOfWord: false),
                Step(typed: 4, landing: .square(0), isEndOfWord: true),
            ])
    }

    func test_skipOn_nextClue_hopsTheFilledS_thenLeavesForTheNextClue_settingsUX() {
        XCTAssertEqual(
            trace(skip: true, end: .nextClue).steps,
            [
                Step(typed: 2, landing: .square(4), isEndOfWord: false),
                Step(typed: 4, landing: .nextClue, isEndOfWord: true),
            ])
    }

    func test_skipOff_nextClue_stepsOntoTheFilledS_thenLeavesForTheNextClue_settingsUX() {
        XCTAssertEqual(
            trace(skip: false, end: .nextClue).steps,
            [
                Step(typed: 2, landing: .square(3), isEndOfWord: false),
                Step(typed: 3, landing: .square(4), isEndOfWord: false),
                Step(typed: 4, landing: .nextClue, isEndOfWord: true),
            ])
    }

    /// The trace only types (UX.md): the Backspace switch has no diagram, so its value
    /// never moves a drawn step, and flipping it has nothing to replay.
    func test_theBackspaceSwitch_neverMovesTheTrace_settingsUX() {
        for skip in [true, false] {
            for end in [BoardNavigation.EndOfWord.firstBlank, .nextClue] {
                let on = SolvingTrace(
                    prefs: BoardNavigation.NavigationPrefs(
                        skipFilledInWord: skip, endOfWord: end, backspaceIntoPreviousWord: true))
                let off = SolvingTrace(
                    prefs: BoardNavigation.NavigationPrefs(
                        skipFilledInWord: skip, endOfWord: end, backspaceIntoPreviousWord: false))
                XCTAssertEqual(on.steps, off.steps, "skip \(skip), \(end)")
            }
        }
    }

    func test_theStageIsCROSS_withRAndSPrefilled_typingFromTheO_settingsUX() {
        XCTAssertEqual(SolvingTrace.word, ["C", "R", "O", "S", "S"])
        XCTAssertEqual(SolvingTrace.prefilled, [1, 3])
        XCTAssertEqual(SolvingTrace.start, 2)
    }

    func test_framesReplayTheKeystrokes_restingOnTheFinishedDiagram_settingsUX() {
        let t = trace(skip: true, end: .firstBlank)
        // Before any keystroke: only the prefilled squares, cursor on the O.
        XCTAssertEqual(t.frame(after: 0), SolvingTrace.Frame(filled: [1, 3], cursor: .square(2)))
        // After the O lands the cursor hops the S.
        XCTAssertEqual(t.frame(after: 1), SolvingTrace.Frame(filled: [1, 2, 3], cursor: .square(4)))
        // The finished diagram: every typed square filled, the C still blank and waiting.
        XCTAssertEqual(t.finished, SolvingTrace.Frame(filled: [1, 2, 3, 4], cursor: .square(0)))
        XCTAssertEqual(t.frame(after: 99), t.finished)

        let next = trace(skip: false, end: .nextClue)
        XCTAssertEqual(next.finished, SolvingTrace.Frame(filled: [1, 2, 3, 4], cursor: .nextClue))
    }

    func test_theDefaultPrefsDrawTheDefaultRoute_settingsUX() {
        // An unset device (NavigationPrefs.default) sees the skip-on, first-blank trace.
        XCTAssertEqual(
            SolvingTrace(prefs: .default).steps, trace(skip: true, end: .firstBlank).steps)
    }
}
