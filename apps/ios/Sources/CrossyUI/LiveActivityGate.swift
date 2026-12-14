// The Live Activity switch (design/settings/UX.md, "Live Activity"): a per-device
// preference, default on, resolved with iOS's own per-app switch into one gate. The
// Settings row draws the gate; the island's controller starts only through it, so the row
// never shows a state the room ignores. Pure and ActivityKit-free (the app target reads
// `areActivitiesEnabled` and hands it in as data), so every rule pins headlessly.
//
// Per device, never the account: a Live Activity lives on one phone's Lock Screen. Stored in
// UserDefaults under `key`, read live through @AppStorage by the Settings root and by every
// room's island host, so a flip in Settings reaches an open room at once.

import Foundation

public enum LiveActivityPreference {
    /// The UserDefaults key. `-liveActivity.enabled NO` on the launch line sets it for a run.
    public static let key = "liveActivity.enabled"
    /// On: a device that never touched the switch keeps the island it always had.
    public static let defaultValue = true

    /// The stored choice; an absent key reads the default (`bool(forKey:)` would read false).
    public static func isOn(_ defaults: UserDefaults = .standard) -> Bool {
        defaults.object(forKey: key) as? Bool ?? defaultValue
    }
}

/// The switch as the room and the row read it.
public enum LiveActivityGate: Equatable, Sendable {
    /// This device wants the island and iOS allows it.
    case on
    /// This device turned it off.
    case off
    /// iOS has Live Activities off for Crossy. Wins over the stored choice, which is kept and
    /// returns when iOS allows it again.
    case offInSystem

    public static func resolve(preferenceOn: Bool, systemEnabled: Bool) -> LiveActivityGate {
        guard systemEnabled else { return .offInSystem }
        return preferenceOn ? .on : .off
    }

    /// Whether the next leave may start an island.
    public var allowsStart: Bool { self == .on }
    /// Whether the row's switch can change anything. Off in iOS Settings, only iOS can.
    public var isSwitchable: Bool { self != .offInSystem }
    /// What the switch shows: the effective state, never a stored choice iOS overrides.
    public var showsOn: Bool { self == .on }
}
