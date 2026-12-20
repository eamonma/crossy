// The unlock on the Colours page: Crosstopher stands at its foot, and five taps on him, each
// within two seconds of the last, unlock the hidden themes on this device (ThemePreference
// `unlockedKey`). He grows more uneasy with each tap, in his own expressions, and on the fifth he
// looks away. A pause of more than two seconds starts the count over and settles his face.
//
// Pure: the clock is each tap's own time, handed in, so the rule is tested without waiting
// (ThemeUnlockTests). The page owns the timer that settles him and writes the flag.

import Foundation

public struct ThemeUnlockTaps: Equatable, Sendable {
    /// Taps in a run that unlock.
    public static let required = 5
    /// The longest a run may pause between two taps and still count, seconds.
    public static let window: TimeInterval = 2

    /// His face after each tap of a run: watching at rest, then curious, a sideways look,
    /// worried, shy, and on the fifth he looks away.
    static let faces: [CrosstopherExpression] = [
        .watching, .curious, .sideEye, .worried, .shy, .away,
    ]

    /// Taps in the current run.
    public private(set) var count = 0
    private var last: Date?

    public init() {}

    /// Whether the run reached five: once it has, more taps change nothing.
    public var unlocked: Bool { count >= Self.required }

    /// His face for the run so far.
    public var expression: CrosstopherExpression { Self.faces[min(count, Self.required)] }

    /// His face on the page: looking away while this device has the pair unlocked (he rests
    /// there until it is hidden again), otherwise the run's.
    public func face(unlocked device: Bool) -> CrosstopherExpression {
        device ? .away : expression
    }

    /// A tap at `now`. Returns true on the one tap that unlocks.
    public mutating func tap(at now: Date) -> Bool {
        guard !unlocked else { return false }
        self = settled(at: now)
        count += 1
        last = now
        return unlocked
    }

    /// The run as it stands at `now`: over, back to rest, once more than two seconds have
    /// passed since its last tap. An unlocked run stays as it is.
    public func settled(at now: Date) -> ThemeUnlockTaps {
        guard !unlocked, let last, now.timeIntervalSince(last) > Self.window else { return self }
        return ThemeUnlockTaps()
    }
}
