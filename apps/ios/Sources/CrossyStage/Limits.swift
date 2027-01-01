// What is too much, and the numbers that are the stage's own.

enum StageLimit {
    static let events = 160
    static let props = 24
    static let shapes = 12
    /// Names in one event, lists in it counted through.
    static let names = 120
    /// Of the JSON of a show once it is read.
    static let bytes = 48 * 1024

    /// What comes after `home`: everything goes back, and a tenth of a second when nothing moves.
    static let back = 0.8
    static let after = 0.9
    /// A show is 15 seconds at the most, and everybody waits for it.
    static let home = 1.0...(15 - after)
    /// A change of the lights takes this long at the least, and the next may begin this long after.
    static let lightsLeast = 0.2
    static let lightsApart = 0.4
}

func clamp(_ value: Double, _ low: Double = 0, _ high: Double = 1) -> Double { min(high, max(low, value)) }
