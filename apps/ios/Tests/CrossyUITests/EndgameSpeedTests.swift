import CoreGraphics
import Foundation
import XCTest

@testable import CrossyUI

// The speed (ENDGAME-SURFACE.md section 2.6): five steps a tap walks round, a hold that doubles
// the chosen speed and never passes 4x, a choice remembered on the device, and a run's clock that
// changes speed without losing its place.

final class EndgameSpeedTests: XCTestCase {
    func test_steps_aTapWalksUpOne_andRoundToTheSlowestAfterTheFastest() {
        XCTAssertEqual(EndgameSpeed.steps, [0.5, 0.75, 1, 1.5, 2])
        XCTAssertEqual(EndgameSpeed.standard, 1)
        XCTAssertEqual(EndgameSpeed.next(after: 0.5), 0.75)
        XCTAssertEqual(EndgameSpeed.next(after: 0.75), 1)
        XCTAssertEqual(EndgameSpeed.next(after: 1), 1.5)
        XCTAssertEqual(EndgameSpeed.next(after: 1.5), 2)
        XCTAssertEqual(EndgameSpeed.next(after: 2), 0.5)
        XCTAssertEqual(EndgameSpeed.next(after: 1.2), 1.5, "a value off the steps moves to the next one up")
    }

    func test_hold_doublesTheChosenSpeed_neverPastFour() {
        XCTAssertEqual(EndgameSpeed.most, 4)
        XCTAssertEqual(EndgameSpeed.boosted(0.5), 1)
        XCTAssertEqual(EndgameSpeed.boosted(0.75), 1.5)
        XCTAssertEqual(EndgameSpeed.boosted(1), 2)
        XCTAssertEqual(EndgameSpeed.boosted(1.5), 3)
        XCTAssertEqual(EndgameSpeed.boosted(2), 4)
        XCTAssertEqual(EndgameSpeed.boosted(3), 4)
    }

    func test_hold_aStillTouchBecomesAHoldAt350ms_aTouchThatTravelsDoesNot() {
        XCTAssertEqual(EndgameTouch.holdAfter, 0.35)
        XCTAssertFalse(EndgameTouch.isHold(distance: 0, duration: 0.349))
        XCTAssertTrue(EndgameTouch.isHold(distance: 0, duration: 0.35))
        XCTAssertTrue(EndgameTouch.isHold(distance: 9.9, duration: 2))
        XCTAssertFalse(EndgameTouch.isHold(distance: 10, duration: 2), "a touch that travels is a drag")
        // A hold and a tap never both: a tap lifts before a hold begins.
        for d in stride(from: 0.0, through: 0.5, by: 0.01) {
            XCTAssertFalse(EndgameTouch.isHold(distance: 0, duration: d) && EndgameTouch.isTap(distance: 0, duration: d))
        }
    }

    /// A tenth of a second between the tap's end and the hold's start, so the same touch never
    /// goes either way.
    func test_hold_startsATenthOfASecondAfterATapEnds() {
        XCTAssertEqual(EndgameTouch.holdAfter - EndgameTouch.tapTime, 0.1, accuracy: 1e-9)
    }

    /// The control reads the chosen speed, quiet at 1x, or twice it in full ink while a finger
    /// holds. Its slot is as wide as its widest step, so nothing beside it moves.
    func test_control_readsTheChosenOrTheHeldSpeed_quietOnlyAtAnUnheldOneX() {
        XCTAssertEqual(EndgameSpeed.reading(chosen: 1, held: false).speed, 1)
        XCTAssertTrue(EndgameSpeed.reading(chosen: 1, held: false).quiet)
        XCTAssertFalse(EndgameSpeed.reading(chosen: 1.5, held: false).quiet)
        XCTAssertEqual(EndgameSpeed.reading(chosen: 1, held: true).speed, 2)
        XCTAssertFalse(EndgameSpeed.reading(chosen: 1, held: true).quiet)
        XCTAssertEqual(EndgameSpeed.reading(chosen: 0.5, held: true).speed, 1)
        XCTAssertFalse(EndgameSpeed.reading(chosen: 0.5, held: true).quiet, "a hold is full ink at 1x too")
        XCTAssertEqual(EndgameSpeed.reading(chosen: 2, held: true).speed, 4)
    }

    func test_labels_theVisibleAndTheSpokenForms() {
        let en = Locale(identifier: "en_US")
        XCTAssertEqual(
            [0.5, 0.75, 1, 1.5, 2, 3, 4].map { EndgameSpeed.label($0, locale: en) },
            ["0.5×", "0.75×", "1×", "1.5×", "2×", "3×", "4×"])
        XCTAssertEqual(EndgameSpeed.label(0.75, locale: Locale(identifier: "fr_FR")), "0,75×")
        XCTAssertEqual(EndgameSpeed.widest(locale: en), "0.75×")
        for s in EndgameSpeed.steps + [3, 4] {
            XCTAssertLessThanOrEqual(
                EndgameSpeed.label(s, locale: en).count, EndgameSpeed.widest(locale: en).count)
        }
        // A screen reader says the label, then the value: "Playback speed, 1.5×".
        XCTAssertEqual(EndgameSpeed.spoken(chosen: 1.5, held: false, locale: en).label, "Playback speed")
        XCTAssertEqual(EndgameSpeed.spoken(chosen: 1.5, held: false, locale: en).value, "1.5×")
        XCTAssertEqual(EndgameSpeed.spoken(chosen: 1, held: false, locale: en).value, "1×")
        XCTAssertEqual(EndgameSpeed.spoken(chosen: 1, held: true, locale: en).value, "Playing at 2×")
    }

    func test_memory_theChoiceIsRememberedOnTheDevice_oneXUntilChanged() throws {
        let suite = "crossy.tests.endgame.speed.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        XCTAssertEqual(EndgameSpeed.stored(defaults), 1)
        EndgameSpeed.store(1.5, defaults)
        XCTAssertEqual(EndgameSpeed.stored(defaults), 1.5)
        EndgameSpeed.store(0.5, defaults)
        XCTAssertEqual(EndgameSpeed.stored(defaults), 0.5)
        // Anything that is not a step reads as 1x: a hold is never remembered.
        defaults.set(4.0, forKey: EndgameSpeed.key)
        XCTAssertEqual(EndgameSpeed.stored(defaults), 1)
        defaults.set("fast", forKey: EndgameSpeed.key)
        XCTAssertEqual(EndgameSpeed.stored(defaults), 1)
    }
}
