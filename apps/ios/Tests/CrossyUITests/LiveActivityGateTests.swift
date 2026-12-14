// The Live Activity switch (design/settings/UX.md, "Live Activity"): a per-device
// preference resolved with iOS's own per-app switch into one gate. The Settings row draws
// the gate and the island's controller starts only through it, so both read one truth.

import XCTest

@testable import CrossyUI

final class LiveActivityGateTests: XCTestCase {
    private func scratchDefaults(_ name: String = #function) -> UserDefaults {
        let suite = "LiveActivityGateTests.\(name)"
        let defaults = UserDefaults(suiteName: suite)!
        defaults.removePersistentDomain(forName: suite)
        return defaults
    }

    // Default on: a device that never touched the switch behaves as before the switch.
    func test_anUnsetDeviceReadsOn_settingsUX() {
        XCTAssertTrue(LiveActivityPreference.isOn(scratchDefaults()))
        XCTAssertTrue(LiveActivityPreference.defaultValue)
    }

    func test_aStoredOffReadsOff_settingsUX() {
        let defaults = scratchDefaults()
        defaults.set(false, forKey: LiveActivityPreference.key)
        XCTAssertFalse(LiveActivityPreference.isOn(defaults))
        defaults.set(true, forKey: LiveActivityPreference.key)
        XCTAssertTrue(LiveActivityPreference.isOn(defaults))
    }

    func test_preferenceOnAndSystemOnIsOn_settingsUX() {
        let gate = LiveActivityGate.resolve(preferenceOn: true, systemEnabled: true)
        XCTAssertEqual(gate, .on)
        XCTAssertTrue(gate.allowsStart)
        XCTAssertTrue(gate.isSwitchable)
        XCTAssertTrue(gate.showsOn)
    }

    func test_preferenceOffNeverStarts_settingsUX() {
        let gate = LiveActivityGate.resolve(preferenceOn: false, systemEnabled: true)
        XCTAssertEqual(gate, .off)
        XCTAssertFalse(gate.allowsStart)
        XCTAssertTrue(gate.isSwitchable)
        XCTAssertFalse(gate.showsOn)
    }

    // iOS wins: with Live Activities off for Crossy in iOS Settings, the row reads off and
    // cannot be switched, whatever this device stored.
    func test_systemDisabledWinsOverEitherPreference_settingsUX() {
        for preferenceOn in [true, false] {
            let gate = LiveActivityGate.resolve(preferenceOn: preferenceOn, systemEnabled: false)
            XCTAssertEqual(gate, .offInSystem, "preferenceOn: \(preferenceOn)")
            XCTAssertFalse(gate.allowsStart)
            XCTAssertFalse(gate.isSwitchable)
            XCTAssertFalse(gate.showsOn)
        }
    }
}
