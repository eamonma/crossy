// The finish wake's decision and its beats: once per game, on a finish seen live, the black square
// beside the last square filled opens its eyes, looks at it, holds, and closes; then the board is
// the board again. The Swift twin of apps/web/src/crosstopher/wakeChooser.ts, held to
// vectors/crosstopher/finish-wake.json. He never reacts to letters, checks or reveals: the only
// inputs are the live completion edge (CelebrationGate's one firing, INV-3), the finishing square
// (GameStore.finalCell) and the board's blocks.

import Foundation

public struct FinishWake: Equatable, Sendable {
    public var block: Int
    public var cell: Int
    /// Where he looks: the finishing square, as a gaze vector.
    public var gaze: SIMD2<Double>
}

public enum FinishWakeChooser {
    /// In cells: a square next door draws a clear sideways look, a diagonal one the full stop.
    static let reachCells = 1.2

    /// The block beside `cell`: the nearest black square by distance between centres. Ties go to
    /// the block in the cell's own row, then to the one on its left (so he looks across at the
    /// square, the way the icon looks at the gold), then to the lower index. Nil with no block.
    public static func block(cols: Int, blocks: Set<Int>, beside cell: Int) -> Int? {
        let r0 = cell / cols
        let c0 = cell % cols
        func key(_ b: Int) -> [Double] {
            let r = b / cols
            let c = b % cols
            let d = Double((r - r0) * (r - r0) + (c - c0) * (c - c0)).squareRoot()
            return [d, r == r0 ? 0 : 1, c < c0 ? 0 : 1, Double(b)]
        }
        func less(_ a: [Double], _ b: [Double]) -> Bool {
            for i in a.indices where abs(a[i] - b[i]) > 1e-9 { return a[i] < b[i] }
            return false
        }
        var best: (block: Int, key: [Double])?
        for b in blocks {
            let k = key(b)
            if best == nil || less(k, best!.key) { best = (b, k) }
        }
        return best?.block
    }

    /// Whether he wakes, and where. `bloom` is the live completion edge (false for a room opened
    /// finished); `finalCell` is nil when the finish came by snapshot.
    public static func wake(
        bloom: Bool, finalCell: Int?, reduce: Bool, cols: Int, blocks: Set<Int>
    ) -> FinishWake? {
        guard bloom, !reduce, let finalCell,
            let block = block(cols: cols, blocks: blocks, beside: finalCell)
        else { return nil }
        let dx = finalCell % cols - block % cols
        let dy = finalCell / cols - block / cols
        return FinishWake(
            block: block, cell: finalCell,
            gaze: CrosstopherRig.gazeToward(dx: Double(dx), dy: Double(dy), reach: reachCells))
    }
}

/// The wake's beats, as the web plays them (wakeBeats.ts): he lifts, one eye opens, he looks and
/// holds about seven seconds (the owner's "6 to 8", 2026-12-14), closes, settles. Pure over elapsed
/// seconds, the MosaicEnvelope pattern.
public enum FinishWakeBeats {
    public enum Phase: String, Equatable, Sendable {
        case enter, waking, look, close, leave
    }

    /// The beat boundaries, seconds from the wake's start.
    static let waking = 0.3
    static let look = 0.72
    static let close = 7.3
    static let leave = 7.65
    /// When the layer unmounts.
    public static let duration = 7.95
    /// The lift's ease, seconds (a strong ease-out, as on web).
    public static let liftDuration = 0.24

    public static func phase(elapsed t: TimeInterval) -> Phase {
        if t < waking { return .enter }
        if t < look { return .waking }
        if t < close { return .look }
        if t < leave { return .close }
        return .leave
    }

    public static func expression(_ p: Phase) -> CrosstopherExpression {
        switch p {
        case .enter, .close, .leave: .asleep
        case .waking: .waking
        case .look: .watching
        }
    }

    /// Whether he stands lifted out of his cell (tilted, his cell's frame showing).
    public static func lifted(elapsed t: TimeInterval) -> Bool {
        t >= 0.05 && phase(elapsed: t) != .leave
    }

    /// From this cell size, in points, he is the rendered tile; below it, a flat face.
    public static let glazeAt: CGFloat = 56
}
