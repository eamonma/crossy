// A board under a pen: which square a line is in, whether it is a scribble, and which way somebody is writing. Everything
// is measured in squares from the board's corner. Pure.

public struct PenGrid: Equatable, Sendable {
    public let rows: Int
    public let cols: Int
    public let blocks: Set<Int>

    public init(rows: Int, cols: Int, blocks: Set<Int>) { (self.rows, self.cols, self.blocks) = (rows, cols, blocks) }

    /// Nil outside the board and on a black square.
    public func square(atX x: Double, _ y: Double) -> Int? {
        guard x >= 0, y >= 0, x < Double(cols), y < Double(rows) else { return nil }
        let at = Int(y) * cols + Int(x)
        return blocks.contains(at) ? nil : at
    }

    public func corner(of square: Int) -> (x: Double, y: Double) { (Double(square % cols), Double(square / cols)) }

    private func isIn(_ point: PenPoint, _ square: Int) -> Bool {
        let (x, y) = corner(of: square)
        return point.x >= x && point.x < x + 1 && point.y >= y && point.y < y + 1
    }

    /// How many of a line's points are in each square.
    private func counts(_ stroke: PenStroke) -> [Int: Int] {
        stroke.points.compactMap { square(atX: $0.x, $0.y) }.reduce(into: [:]) { $0[$1, default: 0] += 1 }
    }

    /// The square a finished line is in: the one with most of it. `open` is the one with a letter under way, which keeps a
    /// line that runs over from it. It asks for a third and no less: a stem that stands just past the line is the next
    /// letter's.
    public func square(of stroke: PenStroke, open: Int?) -> Int? {
        if let open, !stroke.points.isEmpty,
            stroke.points.filter({ isIn($0, open) }).count * 3 >= stroke.points.count
        {
            return open
        }
        return counts(stroke).max { ($0.value, $1.key) < ($1.value, $0.key) }?.key
    }

    /// A line still being drawn is plainly in another square, so the letter in this one is finished.
    public func hasLeft(_ open: Int, for stroke: PenStroke) -> Bool {
        stroke.length > 0.25 && !stroke.points.contains { isIn($0, open) }
    }

    // MARK: Rubbing out

    /// Back and forth five times or more. A W turns three times, and no letter is wider than its square by half.
    public static func isScribble(_ stroke: PenStroke) -> Bool {
        let size = stroke.box.size
        let isLarge = isTooLarge(stroke)
        guard size > 0.35, stroke.length > size * 3.4 || isLarge else { return false }
        return max(turns(stroke.points.map(\.x)), turns(stroke.points.map(\.y))) >= (isLarge ? 4 : 5)
    }

    /// Part of no letter.
    public static func isTooLarge(_ stroke: PenStroke) -> Bool { stroke.box.size > 1.5 }

    /// How often a number changes its way by more than a small wobble.
    private static func turns(_ line: [Double]) -> Int {
        guard var far = line.first else { return 0 }
        let wobble = 0.16
        var (way, count) = (0.0, 0)
        for now in line {
            let step = now - far
            if way == 0 {
                if abs(step) > wobble { (way, far) = (step > 0 ? 1 : -1, now) }
            } else if step * way > 0 {
                far = now
            } else if abs(step) > wobble {
                (way, far) = (-way, now)
                count += 1
            }
        }
        return count
    }

    /// The squares a scribble rubs out: those with a fair part of it.
    public func squares(under stroke: PenStroke) -> [Int] {
        counts(stroke).filter { $0.value * 5 >= stroke.points.count }.keys.sorted()
    }

    /// A bar or a tail put in once the letter had been taken: short, and soon after. Anything as tall as a letter is a new
    /// one.
    static func isAddition(_ stroke: PenStroke, to letter: [PenStroke]) -> Bool {
        guard let last = letter.last else { return false }
        return stroke.began - last.ended < 3.4 && stroke.box.height < 0.3
    }

    // MARK: Which way

    private func word(_ square: Int, isAcross: Bool) -> ClosedRange<Int> {
        let (step, at) = isAcross ? (1, square % cols) : (cols, square / cols)
        let last = (isAcross ? cols : rows) - 1
        var (first, end) = (at, at)
        while first > 0, !blocks.contains(square - (at - first + 1) * step) { first -= 1 }
        while end < last, !blocks.contains(square + (end - at + 1) * step) { end += 1 }
        return first...end
    }

    /// Two squares of one word are written along it. Anything else keeps the way there was, unless the square is in only
    /// one word.
    public func isAcross(from: Int, to: Int, now: Bool) -> Bool {
        let (across, down) = (word(to, isAcross: true), word(to, isAcross: false))
        if across.count < 2 || down.count < 2 { return across.count >= down.count }
        if from == to { return now }
        if from / cols == to / cols, across.contains(from % cols) { return true }
        if from % cols == to % cols, down.contains(from / cols) { return false }
        return now
    }
}
