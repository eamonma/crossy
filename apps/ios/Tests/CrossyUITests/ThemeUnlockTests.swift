import CrossyDesign
import Foundation
import XCTest

@testable import CrossyUI

// The unlock on the Colours page (ThemeUnlock.swift): five taps on Crosstopher, each within two
// seconds of the last, unlock the hidden themes on this device. The clock is the tap's own
// time, handed in, so the rule runs without waiting.

final class ThemeUnlockTests: XCTestCase {
    private let start = Date(timeIntervalSinceReferenceDate: 800_000_000)

    private func defaults() -> UserDefaults {
        let name = "ThemeUnlockTests.\(name)"
        let defaults = UserDefaults(suiteName: name)!
        defaults.removePersistentDomain(forName: name)
        return defaults
    }

    /// Taps at these offsets from `start`, writing the flag on the tap that unlocks, as the
    /// page does. Returns the hidden themes the day picker lists afterwards.
    private func tap(_ offsets: [TimeInterval], _ store: UserDefaults) -> [Theme] {
        var taps = ThemeUnlockTaps()
        for offset in offsets where taps.tap(at: start.addingTimeInterval(offset)) {
            ThemePreference.setUnlocked(true, store)
        }
        return Theme.listed(dark: false, unlocked: ThemePreference.unlocked(store))
            .filter(\.hidden)
    }

    func test_theHiddenPair_isAbsentUntilTheFifthTap() {
        let store = defaults()
        for n in 0..<5 {
            XCTAssertEqual(tap((0..<n).map { Double($0) * 0.5 }, store), [], "\(n) taps")
        }
        XCTAssertEqual(tap([0, 0.5, 1, 1.5, 2], store), [.straw, .umber])
    }

    func test_fourTapsAndAPause_doNotCount_theCountStartsOver() {
        var taps = ThemeUnlockTaps()
        for i in 0..<4 { XCTAssertFalse(taps.tap(at: start.addingTimeInterval(Double(i)))) }
        XCTAssertEqual(taps.count, 4)
        // Over two seconds after the fourth: this tap is the first of a new run.
        XCTAssertFalse(taps.tap(at: start.addingTimeInterval(3 + 2.01)))
        XCTAssertEqual(taps.count, 1)
        for i in 1..<4 { XCTAssertFalse(taps.tap(at: start.addingTimeInterval(5.01 + Double(i)))) }
        XCTAssertTrue(taps.tap(at: start.addingTimeInterval(5.01 + 4)), "five in a run unlock")
    }

    func test_exactlyTwoSecondsApart_stillCounts() {
        var taps = ThemeUnlockTaps()
        var unlocked = false
        for i in 0..<5 { unlocked = taps.tap(at: start.addingTimeInterval(Double(i) * 2)) }
        XCTAssertTrue(unlocked)
    }

    func test_heGrowsMoreUneasyEachTap_andLooksAwayOnTheFifth() {
        var taps = ThemeUnlockTaps()
        var faces = [taps.expression]
        for i in 0..<5 {
            _ = taps.tap(at: start.addingTimeInterval(Double(i)))
            faces.append(taps.expression)
        }
        XCTAssertEqual(faces, [.watching, .curious, .sideEye, .worried, .shy, .away])
        XCTAssertEqual(Set(faces).count, faces.count, "a new face on every tap")
        // Once unlocked, more taps change nothing.
        XCTAssertFalse(taps.tap(at: start.addingTimeInterval(5)))
        XCTAssertEqual(taps.expression, .away)
    }

    func test_whileThePairIsUnlocked_heRestsLookingAway() {
        let rest = ThemeUnlockTaps()
        XCTAssertEqual(rest.face(unlocked: false), .watching)
        XCTAssertEqual(rest.face(unlocked: true), .away)
    }

    func test_thePause_resetsHisFace_too() {
        var taps = ThemeUnlockTaps()
        _ = taps.tap(at: start)
        _ = taps.tap(at: start.addingTimeInterval(1))
        XCTAssertEqual(taps.expression, .sideEye)
        XCTAssertEqual(taps.settled(at: start.addingTimeInterval(1 + 2.01)).expression, .watching)
        XCTAssertEqual(taps.settled(at: start.addingTimeInterval(1.5)).expression, .sideEye)
    }

    func test_theFlagPersists_andTheLongPressHidesThePairAgain() {
        let name = "ThemeUnlockTests.persists"
        let store = UserDefaults(suiteName: name)!
        store.removePersistentDomain(forName: name)
        XCTAssertEqual(tap([0, 1, 2, 3, 4], store), [.straw, .umber])
        let later = UserDefaults(suiteName: name)!
        XCTAssertTrue(ThemePreference.unlocked(later), "the unlock stays on this device")
        ThemePreference.setUnlocked(false, later)
        XCTAssertEqual(
            Theme.listed(dark: true, unlocked: ThemePreference.unlocked(later)).filter(\.hidden), [])
        store.removePersistentDomain(forName: name)
    }
}
