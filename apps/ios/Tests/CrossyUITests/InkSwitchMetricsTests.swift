import XCTest

@testable import CrossyUI

// The ink switch keeps the system switch's own geometry (InkSwitch.swift): the drawn
// knob must rest inside its track at the right side for its state and widen toward its
// travel under the finger, never past the track (ID-6: the switch is ink, not a new
// control).

final class InkSwitchMetricsTests: XCTestCase {
    private let all: [InkSwitchMetrics] = [.glass, .classic]

    func test_metricsAreTheSystemSwitchs_ID6() {
        XCTAssertEqual(InkSwitchMetrics.glass.track, CGSize(width: 63, height: 28))
        XCTAssertEqual(InkSwitchMetrics.glass.knob, CGSize(width: 37, height: 24))
        XCTAssertEqual(InkSwitchMetrics.classic.track, CGSize(width: 51, height: 31))
        XCTAssertEqual(InkSwitchMetrics.classic.knob, CGSize(width: 27, height: 27))
    }

    func test_knobRestsAtItsStatesSide_insideTheTrack_ID6() {
        for m in all {
            let bounds = CGRect(origin: .zero, size: m.track)
            for isOn in [false, true] {
                for pressed in [false, true] {
                    let knob = m.knobFrame(isOn: isOn, pressed: pressed)
                    XCTAssertTrue(bounds.contains(knob), "\(m) on=\(isOn) pressed=\(pressed)")
                    XCTAssertEqual(knob.minY, m.inset, accuracy: 0.001)
                }
            }
            XCTAssertEqual(m.knobFrame(isOn: false, pressed: false).minX, m.inset)
            XCTAssertEqual(
                m.knobFrame(isOn: true, pressed: false).maxX, m.track.width - m.inset,
                accuracy: 0.001)
        }
    }

    func test_pressWidensTheKnobTowardItsTravel_ID6() {
        for m in all {
            let offRest = m.knobFrame(isOn: false, pressed: false)
            let offHeld = m.knobFrame(isOn: false, pressed: true)
            XCTAssertEqual(offHeld.minX, offRest.minX, "off: anchored at the leading edge")
            XCTAssertGreaterThan(offHeld.width, offRest.width)
            let onRest = m.knobFrame(isOn: true, pressed: false)
            let onHeld = m.knobFrame(isOn: true, pressed: true)
            XCTAssertEqual(onHeld.maxX, onRest.maxX, accuracy: 0.001, "on: anchored trailing")
            XCTAssertGreaterThan(onHeld.width, onRest.width)
        }
    }
}
