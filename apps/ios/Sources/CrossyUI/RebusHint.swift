// The first-time line (design/solve/REBUS.md R25): the lens carries one sentence under its letters
// every time an entry opens on this device until the person has written a rebus square here once.
// Per device and off the wire, so it lives in UserDefaults beside the other local settings
// (NavigationSettingsStore's convention: one namespaced key that never changes once shipped). A
// launch argument `-rebus.hintRetired NO` shows it again for a run.

import Foundation

public enum RebusHint {
    /// The defaults key: true once a rebus has been written on this device.
    static let key = "rebus.hintRetired"

    /// Whether the lens shows the line.
    public static func shows(_ defaults: UserDefaults = .standard) -> Bool {
        !defaults.bool(forKey: key)
    }

    /// The first write retires it for good.
    public static func retire(_ defaults: UserDefaults = .standard) {
        defaults.set(true, forKey: key)
    }
}
