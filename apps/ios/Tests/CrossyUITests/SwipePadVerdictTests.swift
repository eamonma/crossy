import CrossyCopy
import XCTest

@testable import CrossyUI

// The swipe test pad's verdict (design/settings/UX.md, "Swipe sensitivity"): truth by
// construction. The pad calls the real classifier with the real preset tuning, flick
// assist and its 2x cap included, and these cases pin the per-preset outcome for the
// representative swipes a person tries: short, diagonal, long and straight, and a short
// flick that flick assist rescues. The sweep at the end holds the verdict to the
// classifier itself, so the pad can never say "Counts" for a swipe the grid ignores.

final class SwipePadVerdictTests: XCTestCase {
    private func judge(
        _ dx: CGFloat, _ dy: CGFloat, predicted: (CGFloat, CGFloat)? = nil,
        _ preset: SwipeSensitivity
    ) -> SwipePadVerdict {
        let translation = CGSize(width: dx, height: dy)
        let p = predicted.map { CGSize(width: $0.0, height: $0.1) } ?? translation
        return SwipePadVerdict.judge(translation: translation, predicted: p, tuning: preset.tuning)
    }

    func test_aLongStraightSwipe_countsOnEveryPreset_andLightsItsWedge_settingsUX() {
        for preset in SwipeSensitivity.allCases {
            XCTAssertEqual(judge(90, 6, preset).outcome, .counts(.nextWord, wedge: .right))
            XCTAssertEqual(judge(-90, 6, preset).outcome, .counts(.previousWord, wedge: .left))
            XCTAssertEqual(judge(4, -90, preset).outcome, .counts(.toggleDirection, wedge: .up))
            XCTAssertEqual(judge(4, 90, preset).outcome, .counts(.toggleDirection, wedge: .down))
            XCTAssertFalse(judge(90, 6, preset).flickRescued)
        }
    }

    func test_aShortSwipe_countsOnlyOnRelaxed_settingsUX() {
        // 20 pt clears Relaxed's 16 pt floor and falls under Standard (24) and Precise (32).
        XCTAssertEqual(judge(20, 0, .relaxed).outcome, .counts(.nextWord, wedge: .right))
        XCTAssertEqual(judge(20, 0, .standard).outcome, .tooShort)
        XCTAssertEqual(judge(20, 0, .precise).outcome, .tooShort)
    }

    func test_aDiagonalSwipe_countsOnlyWhereTheRatioAllowsIt_settingsUX() {
        // 60 x 36 is a 1.67 ratio: inside Relaxed's 1.5, outside Standard's 2 and
        // Precise's 2.5, and long enough that the reason is the angle, not the length.
        XCTAssertEqual(judge(60, 36, .relaxed).outcome, .counts(.nextWord, wedge: .right))
        XCTAssertEqual(judge(60, 36, .standard).outcome, .tooDiagonal)
        XCTAssertEqual(judge(60, 36, .precise).outcome, .tooDiagonal)
    }

    func test_aShortFlick_isRescuedByFlickAssist_upToTheTwoTimesCap_settingsUX() {
        // 14 pt of real travel, a fast lift-off projecting 200 pt. The cap holds the
        // carry to twice the real travel (28 pt): enough for Relaxed and Standard, not
        // for Precise's 32 pt floor.
        let relaxed = judge(14, 0, predicted: (200, 0), .relaxed)
        XCTAssertEqual(relaxed.outcome, .counts(.nextWord, wedge: .right))
        XCTAssertTrue(relaxed.flickRescued)
        XCTAssertEqual(relaxed.carry?.width ?? 0, 28, accuracy: 1e-9)
        XCTAssertEqual(relaxed.carry?.height ?? 1, 0, accuracy: 1e-9)

        let standard = judge(14, 0, predicted: (200, 0), .standard)
        XCTAssertEqual(standard.outcome, .counts(.nextWord, wedge: .right))
        XCTAssertTrue(standard.flickRescued)

        let precise = judge(14, 0, predicted: (200, 0), .precise)
        XCTAssertEqual(precise.outcome, .tooShort)
        XCTAssertFalse(precise.flickRescued)
    }

    func test_aTwitch_isNeverRescued_theCapBites_settingsUX() {
        // 6 pt with a huge projection: the cap allows 12 pt, under every floor.
        for preset in SwipeSensitivity.allCases {
            let v = judge(6, 0, predicted: (400, 0), preset)
            XCTAssertEqual(v.outcome, .tooShort)
            XCTAssertFalse(v.flickRescued)
        }
    }

    func test_theVerdictAgreesWithTheRealClassifier_acrossASweep_settingsUX() {
        let values: [CGFloat] = [-120, -60, -31, -24, -17, -9, 0, 9, 17, 24, 31, 60, 120]
        let flicks: [CGFloat] = [1, 1.6, 3, 8]
        for preset in SwipeSensitivity.allCases {
            for dx in values {
                for dy in values {
                    for k in flicks {
                        let t = CGSize(width: dx, height: dy)
                        let p = CGSize(width: dx * k, height: dy * k)
                        let expected = SwipeClassifier.classify(
                            translation: t, predicted: p, isAcross: true,
                            tuning: preset.tuning)
                        let verdict = SwipePadVerdict.judge(
                            translation: t, predicted: p, tuning: preset.tuning)
                        XCTAssertEqual(verdict.intent, expected, "\(preset) \(t) x\(k)")
                    }
                }
            }
        }
    }

    // MARK: - The verdict line (copy/settings.yaml, settings.solving.swipe.verdict)

    func test_theVerdictLineReadsTheOutcome_withThePresetNamed_copyCatalog() {
        XCTAssertEqual(
            ArrivalCopy.swipePadVerdictLine(judge(90, 6, .standard), preset: .standard),
            Copy.settings.solving.swipe.verdict.nextClue)
        XCTAssertEqual(
            ArrivalCopy.swipePadVerdictLine(judge(-90, 6, .standard), preset: .standard),
            Copy.settings.solving.swipe.verdict.previousClue)
        XCTAssertEqual(
            ArrivalCopy.swipePadVerdictLine(judge(4, 90, .standard), preset: .standard),
            Copy.settings.solving.swipe.verdict.directionSwitched)
        XCTAssertEqual(
            ArrivalCopy.swipePadVerdictLine(judge(20, 0, .standard), preset: .standard),
            Copy.settings.solving.swipe.verdict.tooShort(
                preset: Copy.settings.solving.swipe.standard))
        XCTAssertEqual(
            ArrivalCopy.swipePadVerdictLine(judge(60, 36, .precise), preset: .precise),
            Copy.settings.solving.swipe.verdict.tooDiagonal(
                preset: Copy.settings.solving.swipe.precise))
        XCTAssertEqual(
            ArrivalCopy.swipePadVerdictLine(
                judge(14, 0, predicted: (200, 0), .standard), preset: .standard),
            Copy.settings.solving.swipe.verdict.flicked(
                verdict: Copy.settings.solving.swipe.verdict.nextClue))
    }
}
