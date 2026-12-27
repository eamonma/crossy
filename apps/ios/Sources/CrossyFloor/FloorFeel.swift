// What is felt for what happens on the floor, as numbers for whatever plays them. All of it is quiet: the
// drag of glass on porcelain under everything, and one thing at a time over that.

public enum FloorFeel {
    public struct Tap: Equatable, Sendable {
        /// Seconds after the first.
        public var after: Double = 0
        public let intensity: Float
        public let sharpness: Float
        /// How long it goes on. Nothing is a knock.
        public var long: Double = 0
    }

    /// The drag, for a crystal going at so many points a second. In a joint there is less under it.
    public static func drag(speed: Float, isOnGlaze: Bool) -> (intensity: Float, sharpness: Float) {
        guard speed > 6 else { return (0, 0.3) }
        let k = 1 - 1 / (1 + speed / 420)
        return ((0.06 + 0.3 * k) * (isOnGlaze ? 1 : 0.45), 0.28 + 0.34 * k)
    }

    public static func taps(for told: FloorTold) -> [Tap] {
        switch told {
        case .joint(let force): [Tap(intensity: 0.22 + 0.33 * force, sharpness: 0.85)]
        case .edge(let force): [Tap(intensity: 0.3 + 0.5 * force, sharpness: 0.45)]
        case .table(let force):
            // Heavy glass into its seat: the knock, and the table under it.
            [
                Tap(intensity: 0.5 + 0.4 * force, sharpness: 0.3),
                Tap(after: 0.012, intensity: 0.3 * force, sharpness: 0.12, long: 0.09),
            ]
        case .climbs:
            [
                Tap(intensity: 0.28, sharpness: 0.6), Tap(after: 0.07, intensity: 0.22, sharpness: 0.7),
                Tap(after: 0.19, intensity: 0.42, sharpness: 0.35),
            ]
        case .bump(let force): [Tap(intensity: 0.2 + 0.35 * force, sharpness: 0.75)]
        case .lifts: [Tap(intensity: 0.3, sharpness: 0.4)]
        case .turns: [Tap(intensity: 0.3, sharpness: 0.7)]
        case .lands(let force):
            [
                Tap(intensity: 0.4 + 0.3 * force, sharpness: 0.4),
                Tap(after: 0.012, intensity: 0.2 * force, sharpness: 0.15, long: 0.05),
            ]
        case .gives: [Tap(intensity: 0.6, sharpness: 0.35)]
        case .stuck: [Tap(intensity: 0.45, sharpness: 0.2)]
        case .night: [Tap(intensity: 0.32, sharpness: 0.8)]
        // Heard, where there is sound, and not felt.
        case .plays, .foot: []
        }
    }
}
