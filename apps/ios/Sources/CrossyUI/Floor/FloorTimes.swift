// How long the floor's frames take, for the read-out in a debug build and for drawing fewer points on a phone that
// cannot keep up.

import Foundation
import OSLog

final class FloorTimes: @unchecked Sendable {
    struct Told: Equatable {
        /// Frames a second while it was being drawn, and how many came late.
        var rate = 0.0
        var late = 0
        /// Milliseconds, the middle one and the worst.
        var step = (mid: 0.0, worst: 0.0)
        var draw = (mid: 0.0, worst: 0.0)
        /// Every frame drawn since the start: it stands still while nothing moves.
        var drawn = 0

        static func == (a: Told, b: Told) -> Bool { a.drawn == b.drawn }
    }
    private static let kept = 240
    private let lock = NSLock()
    private var apart: [(seconds: Double, due: Double)] = []
    private var steps: [Double] = []
    private var draws: [Double] = []
    private var drawn = 0
    private var (seen, broken) = (0, 0)
    /// Every frame since the start: asked for, ended well, seen on the screen, and ended badly, and why the last of
    /// those did.
    struct Counts {
        var asked = 0
        var whole = 0
        var presented = 0
        var broken = 0
        var error: String?
    }
    private var ever = Counts()
    private var said: [String] = []
    private static let log = Logger(subsystem: "CrossyUI", category: "floor")

    /// A frame was asked for so long after the last, `due` when the screen next wanted one. Nil after a rest.
    func frame(apart seconds: Double?, due: Double, step: Double) {
        lock.lock()
        defer { lock.unlock() }
        drawn += 1
        if let seconds { Self.keep(&apart, (seconds, due)) }
        Self.keep(&steps, step)
    }
    /// A frame has come to its end: whole, or with an error.
    func done(error: (any Error)?, isWhole: Bool, seconds: Double) {
        lock.lock()
        defer { lock.unlock() }
        guard isWhole else {
            (broken, ever.broken) = (broken + 1, ever.broken + 1)
            ever.error = error.map { String(describing: $0) } ?? "did not complete"
            Self.log.error("a frame ended in an error: \(self.ever.error ?? "", privacy: .public)")
            return
        }
        (ever.whole, broken) = (ever.whole + 1, 0)
        #if targetEnvironment(simulator)
            // The simulator does not say when a frame was seen.
            seen += 1
        #endif
        Self.keep(&draws, seconds)
    }
    /// Since this was last asked: frames seen on the screen, and those that ended in an error with none whole after.
    func takeDone() -> (seen: Int, broken: Int) {
        lock.lock()
        defer { (seen, broken) = (0, 0); lock.unlock() }
        return (seen, broken)
    }
    func asked() {
        lock.lock()
        ever.asked += 1
        lock.unlock()
    }
    /// The screen is done with a frame. The time is zero for one that it passed over.
    func presented(at time: Double) {
        guard time > 0 else { return }
        lock.lock()
        (seen, ever.presented) = (seen + 1, ever.presented + 1)
        lock.unlock()
    }
    /// Something worth knowing when no frame comes. The last few are kept, and one said again is not added.
    func note(_ line: String) {
        lock.lock()
        defer { lock.unlock() }
        if said.last != line { Self.keep(&said, line) }
        if said.count > 8 { said.removeFirst() }
    }
    var notes: [String] {
        lock.lock()
        defer { lock.unlock() }
        return said
    }
    var counts: Counts {
        lock.lock()
        defer { lock.unlock() }
        return ever
    }
    private static func keep<Time>(_ all: inout [Time], _ one: Time) {
        all.append(one)
        if all.count > kept { all.removeFirst(all.count - kept) }
    }

    /// The graphics chip's middle time over its last frames, once there are enough to go by. It starts over
    /// after each answer.
    func takeDraw(over count: Int) -> Double? {
        lock.lock()
        defer { lock.unlock() }
        guard draws.count >= count else { return nil }
        defer { draws.removeAll(keepingCapacity: true) }
        return draws.sorted()[draws.count / 2]
    }

    var told: Told {
        lock.lock()
        defer { lock.unlock() }
        func both(_ all: [Double]) -> (Double, Double) {
            let sorted = all.sorted()
            return sorted.isEmpty ? (0, 0) : (sorted[sorted.count / 2] * 1000, sorted[sorted.count - 1] * 1000)
        }
        var out = Told()
        let sum = apart.reduce(0) { $0 + $1.seconds }
        out.rate = sum > 0 ? Double(apart.count) / sum : 0
        out.late = apart.filter { $0.seconds > $0.due * 1.5 }.count
        (out.step, out.draw) = (both(steps), both(draws))
        out.drawn = drawn
        return out
    }
}
