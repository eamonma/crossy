// What a feature of the room does to the hand and says aloud (Vote/, Flare/).

import SwiftUI

/// A test feels and listens instead.
struct RoomSenses {
    var feel: @MainActor (SolveHaptic) -> Void = { SolveHaptics.shared.play($0) }
    var say: @MainActor (String) -> Void = { AccessibilityNotification.Announcement($0).post() }

    /// Spoken once nothing else is.
    static let quiet = RoomSenses(say: { announce($0) })
}
