// A press of the Pencil on what is written on, told from a line as it lifts: it was quick and it went nowhere much. A press
// of a real hand lasts 38 to 62 ms and slides up to 11 points, and the shortest stroke was 8 points in 108 ms, so neither
// says it alone. On a button, a menu or a list there is nothing to tell: those are in front, and the press is theirs.

enum PenPress {
    static let (longest, farthest) = (0.08, 12.0)

    static func isOne(seconds: Double, farthest: Double) -> Bool { seconds <= longest && farthest <= Self.farthest }
}
