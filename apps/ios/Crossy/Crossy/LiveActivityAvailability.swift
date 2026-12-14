//
//  LiveActivityAvailability.swift
//  Crossy
//
//  Whether iOS allows Crossy's Live Activities at all (Settings > Crossy > Live
//  Activities), observed for the Settings row (design/settings/UX.md, "Live Activity").
//  ActivityKit stays in the app target (SP-i3); the row in CrossyUI receives the answer
//  as a plain Bool. Seeded from `areActivitiesEnabled` and kept current by
//  `activityEnablementUpdates`, with a re-read on every foreground return as a floor,
//  since the person changes it in another app.
//
//  `-liveActivitySystemOff` on the launch line reads it as off (evidence only: a
//  simulator still of the row in its iOS-disabled state).
//

import ActivityKit
import Observation

@MainActor
@Observable
final class LiveActivityAvailability {
    private(set) var systemEnabled: Bool

    private static var forcedOff: Bool { LaunchFacts.flag("liveActivitySystemOff") }

    init() {
        systemEnabled = !Self.forcedOff && ActivityAuthorizationInfo().areActivitiesEnabled
    }

    /// Re-read the system switch (a foreground return).
    func refresh() {
        systemEnabled = !Self.forcedOff && ActivityAuthorizationInfo().areActivitiesEnabled
    }

    /// Follow the system switch for as long as the caller's task lives.
    func watch() async {
        refresh()
        for await enabled in ActivityAuthorizationInfo().activityEnablementUpdates {
            systemEnabled = enabled && !Self.forcedOff
        }
    }
}
