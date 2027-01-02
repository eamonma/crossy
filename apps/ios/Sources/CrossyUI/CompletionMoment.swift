// Completion and the terminal states (roadmap I2d). The celebration is the mosaic
// (apps/ios/DESIGN.md §8): on the store's transition to completed, every letter
// tints to its writer's color, holds for a breath, then the letters settle back to
// ink while the crisp color melts into a BLURRED field that stands (ratified
// 2026-07-17, the wash-blur study) — the completed board keeps the room's
// fingerprint as a soft color field under the ink, the web reveal arc's settled
// record (ContributionMosaic). It fires on the status TRANSITION as the store
// exposes it,
// exactly once (INV-3): never on render, never again on a reconnect into an
// already-completed game (a welcome snapshot of a completed game shows the terminal
// state — which wears the settled field once first-correct owners land, without
// replaying the celebration). The gate is a pure fold over observed store states so
// exactly-once pins headlessly; RoomFinish (Finish/) is what it is fed by.

import CrossyDesign
import CrossyProtocol
import CrossyStore
import Foundation

/// The room's lifecycle as the render layer reads it, mapped from the store's
/// status at the view boundary (the RosterMember pattern: CrossyUI names its own
/// plain types, protocol types stay in their ring per ARCHITECTURE.md AD-2).
public enum RoomStatus: Equatable, Sendable {
    case ongoing
    case completed
    case abandoned

    init(_ status: GameStatus) {
        switch status {
        case .ongoing: self = .ongoing
        case .completed: self = .completed
        case .abandoned: self = .abandoned
        }
    }
}

/// The exactly-once celebration derivation (INV-3). A pure fold over observed
/// (status, live) pairs: the celebration fires on the one observation where the
/// status turns completed AFTER the store has exposed a live ongoing board. A
/// store that was never live-and-ongoing (a fresh connection whose first snapshot
/// is already terminal) shows the terminal state and never celebrates; a store
/// that already fired never fires again, whatever reconnects follow. The store
/// applies snapshots atomically, so the view never observes a transient
/// ongoing-live pair inside a welcome-into-completed.
public struct CelebrationGate: Equatable, Sendable {
    /// The room has been seen being solved, so its finish is one to play.
    private(set) var wasLiveOngoing = false
    private var fired = false

    public init() {}

    /// Feed one observed store state; returns true exactly when the celebration
    /// fires. Idempotent for repeated identical observations.
    public mutating func observe(status: RoomStatus, live: Bool) -> Bool {
        if status == .ongoing {
            if live { wasLiveOngoing = true }
            return false
        }
        guard status == .completed, wasLiveOngoing, !fired else { return false }
        fired = true
        return true
    }
}

/// The mosaic's clock (DESIGN.md §8: tint, hold, settle). Pure math over elapsed
/// seconds, the FlashEnvelope pattern. The rise is the celebration response from
/// the motion grammar (§7: celebration is the register allowed to breathe); hold
/// and settle are starting values for the I2e device tuning pass. The whole
/// envelope is an opacity crossfade, which is already the §7 reduced-motion form,
/// so Reduce Motion changes nothing here (it mutes the clarity beat instead,
/// RoomFinish).
public enum MosaicEnvelope {
    /// The tint: ink to the writers' colors.
    public static let riseDuration: TimeInterval = Motion.Springs.celebrationResponse
    /// The hold: one breath at full tint.
    public static let holdDuration: TimeInterval = 1.6
    /// The settle: back to ink, a slow exhale, longer than the rise.
    public static let settleDuration: TimeInterval = 0.9

    public static var duration: TimeInterval {
        riseDuration + holdDuration + settleDuration
    }

    /// The clarity beat's window (DESIGN.md §4, §8): standing glass clears through
    /// the tint and the hold, then refrosts across the settle, as the stats arrive.
    public static var clarityDuration: TimeInterval {
        riseDuration + holdDuration
    }

    /// The GLYPH tint's intensity `elapsed` seconds after the trigger, in [0, 1]:
    /// an ease-out rise, a flat hold, an ease-in-out settle back to zero (the
    /// letters return to ink). The crisp paper wash under them rides this SAME
    /// envelope (one clock, one melt): on the settle the hard cells let go with
    /// the letters' return while the blurred field breathes in (`fieldIntensity`).
    public static func intensity(elapsed: TimeInterval) -> Double {
        if elapsed <= 0 { return 0 }
        if elapsed < riseDuration {
            let t = elapsed / riseDuration
            return 1 - pow(1 - t, 3)
        }
        if elapsed < riseDuration + holdDuration { return 1 }
        let t = (elapsed - riseDuration - holdDuration) / settleDuration
        if t >= 1 { return 0 }
        // Ease-in-out: the settle leaves the hold as gently as it lands on ink.
        let eased = t < 0.5 ? 4 * t * t * t : 1 - pow(-2 * t + 2, 3) / 2
        return 1 - eased
    }

    /// The blurred field's melt (ratified 2026-07-17, the wash-blur study): the
    /// settle's crossfade partner starts this beat after the crisp cells begin
    /// letting go (web parity: the 120 ms transition delay).
    public static let fieldDelay: TimeInterval = 0.12
    /// The field's fade, an ease-out (web parity: 900 ms
    /// cubic-bezier(0.22, 0.61, 0.36, 1)).
    public static let fieldFadeDuration: TimeInterval = 0.9

    /// The blurred FIELD's intensity: zero through the tint and the hold, an
    /// ease-out rise across the settle (the melt), then 1 forever. The settled
    /// record is the field now — the web reveal arc still ends standing, never
    /// back at plain ink, and an envelope that ended at zero was the mosaic
    /// flash-then-disappear bug: the room's fingerprint erased itself ~3 s
    /// after it appeared. The fade's tail runs `fieldDelay` past the envelope's
    /// landing; the settled draw pass paints the exact resting weight, so the
    /// pause frame lands it.
    public static func fieldIntensity(elapsed: TimeInterval) -> Double {
        let t = (elapsed - riseDuration - holdDuration - fieldDelay) / fieldFadeDuration
        if t <= 0 { return 0 }
        if t >= 1 { return 1 }
        return 1 - pow(1 - t, 3)
    }

    public static func isClarified(elapsed: TimeInterval) -> Bool {
        elapsed >= 0 && elapsed < clarityDuration
    }
}

/// The mosaic's palette: writer attribution to roster color, one entry per cell
/// that holds a sequenced letter with a writer. Derived entirely from the event
/// log's `by` attribution (DESIGN.md §8), never from the optimistic overlay; a
/// cleared cell keeps its clearer as `by` with no value and must not tint. ID-1:
/// the completion mosaic is muteable by a single constant; a muted switch derives
/// nothing, so no draw pass can leak a tint.
public enum GridMosaic {
    /// The BLOOM's crisp wash under the tinted glyph, scaled by the envelope's
    /// intensity. Louder than the teammate wash (0.12): the mosaic is the
    /// celebration. The bloom's weight only — the settle melts it into the
    /// blurred field at `settledAlpha`. Web parity: this crisp 0.3 stays the
    /// time-gated replay's per-cell weight (mosaicReveal.ts WASH_ALPHA).
    public static let washAlpha: Double = 0.30

    /// The settled record's weight (ratified 2026-07-17 with the blur tokens
    /// below, 0.5 on all three platforms): the blurred field's alpha over the
    /// paper. A NEW constant
    /// beside `washAlpha` on purpose, so the replay weight never moves with it.
    public static let settledAlpha: Double = 0.5

    /// The field's gaussian radius as a fraction of the cell module (ratified
    /// 2026-07-17: 20/36 of the cell, ~0.56x). ONE constant expressed as the
    /// fraction, so the blur scales with the cell in points everywhere.
    public static let fieldBlurFraction: Double = 20.0 / 36.0

    /// The field's radius in module units (GridModule.unit is the 36-unit cell).
    public static var fieldBlurRadius: CGFloat {
        GridModule.unit * fieldBlurFraction
    }

    /// Edge cells' tint rects extend outward this many radii past the frame
    /// before blurring (edge saturation): the layer clips back to the board,
    /// and past ~1.5 radii the gaussian's missing tail is sub-perceptual, so
    /// the field holds full strength at the frame instead of fading into it.
    public static let fieldOverscanFactor: Double = 1.5

    /// The overscan in module units.
    public static var fieldOverscan: CGFloat {
        fieldBlurRadius * fieldOverscanFactor
    }

    /// The blurred field's tint rect for a cell: the full cell module, with
    /// edge cells extended outward past the frame by the overscan. Pure
    /// geometry, so the edge saturation pins headlessly.
    public static func fieldRect(_ cell: Int, rows: Int, cols: Int) -> CGRect {
        var rect = GridModule.cellRect(cell, cols: cols)
        let row = cell / cols
        let col = cell % cols
        if col == 0 {
            rect.origin.x -= fieldOverscan
            rect.size.width += fieldOverscan
        }
        if col == cols - 1 { rect.size.width += fieldOverscan }
        if row == 0 {
            rect.origin.y -= fieldOverscan
            rect.size.height += fieldOverscan
        }
        if row == rows - 1 { rect.size.height += fieldOverscan }
        return rect
    }

    /// Colors by cell. `writers` maps a cell to the userId whose letter it holds
    /// (sequenced state only); slotting follows the presence rule: the wire color
    /// is authoritative, the user-id hash is the fallback, and the local player
    /// tints like everyone else (the mosaic is the whole room's fingerprint).
    public static func colors(
        writers: [Int: String],
        participants: [GridPresence.ParticipantInput],
        ground: GridGround,
        completionMosaicEnabled: Bool = AttributionSwitches.completionMosaicEnabled
    ) -> [Int: RGBColor] {
        guard completionMosaicEnabled else { return [:] }
        let roster = Dictionary(
            participants.map { ($0.userId, $0) },
            uniquingKeysWith: { first, _ in first })
        var colors: [Int: RGBColor] = [:]
        for (cell, by) in writers {
            let identity = GridPresence.rosterColor(
                wireColor: roster[by]?.color ?? "", userId: by)
            colors[cell] = ground.rosterColor(identity)
        }
        return colors
    }
}

/// The completion confetti (owner ask 2026-07-11, amending §8's no-confetti
/// line): a restrained drift over the board in the room's roster colors, riding
/// the celebration's one instant beside the mosaic. It lives between paper and
/// glass (the §1 law: people between), never blocks a touch, and is skipped
/// entirely under Reduce Motion (the summary still lands; there is no reduced
/// equivalent because a static confetto is just litter). The field is pure math,
/// deterministically seeded, so the whole drift pins headlessly: the view only
/// evaluates poses against elapsed time. Deliberately quieter than the web's
/// drift; the mosaic stays the iOS headline.
public struct ConfettiFleck: Equatable, Sendable {
    /// Spawn x in unit stage width.
    public let unitX: Double
    /// Seconds after the trigger before this fleck enters.
    public let delay: TimeInterval
    /// Seconds this fleck takes to cross the stage.
    public let fall: TimeInterval
    /// Sway amplitude in unit stage width.
    public let sway: Double
    /// Sway angular rate, radians per second.
    public let swayRate: Double
    /// Sway phase offset, radians.
    public let phase: Double
    /// Spin rate, radians per second (signed).
    public let spin: Double
    /// Long edge, points.
    public let size: Double
    /// Index into the field's palette.
    public let colorIndex: Int
}

/// One fleck's render state at an instant, in unit stage coordinates.
public struct ConfettiPose: Equatable, Sendable {
    public let unitX: Double
    public let unitY: Double
    public let rotation: Double
    public let alpha: Double
}

/// The drift's constants and per-fleck kinematics. Analytic over elapsed time
/// (no per-frame integration), the MosaicEnvelope discipline: a dropped frame
/// costs smoothness, never trajectory.
public enum ConfettiEnvelope {
    public static let fleckCount = 90
    /// Spawn stagger window.
    public static let maxDelay: TimeInterval = 0.5
    public static let fallMin: TimeInterval = 1.7
    public static let fallMax: TimeInterval = 2.4
    /// The whole drift is over by here; the overlay unmounts on this clock.
    public static var duration: TimeInterval { maxDelay + fallMax }

    /// Pose `elapsed` seconds after the trigger, nil while the fleck has not
    /// entered or after it has finished. Enters just above the stage (unitY < 0),
    /// exits just below (unitY > 1), fades in fast and out over its last fifth.
    public static func pose(_ fleck: ConfettiFleck, elapsed: TimeInterval) -> ConfettiPose? {
        let t = elapsed - fleck.delay
        // The end check tolerates one ulp of float noise (a caller reconstructing
        // delay + fall lands a hair past fall); p clamps so the exit pose is exact.
        guard t >= 0, t <= fleck.fall + 1e-9 else { return nil }
        let p = min(1, t / fleck.fall)
        // Ease-in fall: gathering speed reads as gravity without integration.
        let unitY = -0.06 + 1.14 * (0.55 * p + 0.45 * p * p)
        let unitX = fleck.unitX + fleck.sway * sin(fleck.swayRate * t + fleck.phase)
        let alpha = min(1, t / 0.2) * max(0, min(1, (1 - p) / 0.2))
        return ConfettiPose(
            unitX: unitX, unitY: unitY,
            rotation: fleck.phase + fleck.spin * t,
            alpha: alpha)
    }
}

/// The confetti field: flecks plus their palette, built once per celebration.
/// Colors come from the room's roster (the people are the only color, §1); the
/// caller maps participants through the ground's roster table. An empty palette
/// yields an empty field, so a room with no one to color simply does not drift.
public struct ConfettiField: Equatable, Sendable {
    public let flecks: [ConfettiFleck]
    public let colors: [RGBColor]

    public init(flecks: [ConfettiFleck], colors: [RGBColor]) {
        self.flecks = flecks
        self.colors = colors
    }

    /// SplitMix64: tiny, deterministic, and pure (no Foundation randomness), so
    /// the same seed always builds the same drift and tests pin real values.
    private struct SplitMix64 {
        var state: UInt64
        mutating func next() -> UInt64 {
            state &+= 0x9E37_79B9_7F4A_7C15
            var z = state
            z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
            z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
            return z ^ (z >> 31)
        }
        /// Uniform in [0, 1).
        mutating func unit() -> Double {
            Double(next() >> 11) * (1.0 / 9_007_199_254_740_992.0)
        }
        mutating func range(_ lo: Double, _ hi: Double) -> Double {
            lo + unit() * (hi - lo)
        }
    }

    public static func make(colors: [RGBColor], seed: UInt64 = 0xC0FE_1D0) -> ConfettiField {
        guard !colors.isEmpty else { return ConfettiField(flecks: [], colors: []) }
        var rng = SplitMix64(state: seed)
        let flecks = (0..<ConfettiEnvelope.fleckCount).map { i in
            ConfettiFleck(
                unitX: rng.range(-0.02, 1.02),
                delay: rng.range(0, ConfettiEnvelope.maxDelay),
                fall: rng.range(ConfettiEnvelope.fallMin, ConfettiEnvelope.fallMax),
                sway: rng.range(0.008, 0.035),
                swayRate: rng.range(1.6, 3.4),
                phase: rng.range(0, 2 * Double.pi),
                spin: rng.range(-3, 3),
                size: rng.range(5, 9),
                colorIndex: i % colors.count)
        }
        return ConfettiField(flecks: flecks, colors: colors)
    }
}

/// One mosaic in flight: the palette and the trigger instant, snapshotted in the
/// view body (the GridFrame pattern) and consumed by the Canvas draw pass against
/// the render clock.
public struct MosaicWash: Equatable, Sendable {
    public let colors: [Int: RGBColor]
    /// Reference-date seconds at the celebration trigger.
    public let startedAt: TimeInterval
    /// True once the envelope has landed (or when the record stands without
    /// ever blooming, the reconnect-into-completed path): the draw pass paints
    /// the standing record (the blurred field at the settled weight, glyph 0)
    /// with no clock, and the grid's timeline pauses — a settled mosaic costs
    /// no frames.
    public let settled: Bool

    public init(colors: [Int: RGBColor], startedAt: TimeInterval, settled: Bool = false) {
        self.colors = colors
        self.startedAt = startedAt
        self.settled = settled
    }

}

/// The terminal pour-back's trigger (DESIGN.md §4: transient panels yield to
/// intent, and the room's own moments count as intent): fires exactly on an
/// observed transition from ongoing into a terminal status, when the solve
/// screen pours back the melt and the roster (the stats card then owns the
/// completion stage). A pure fold, the CelebrationGate pattern: a reconnect
/// whose first observation is already terminal fires nothing (there was no
/// open room on screen to pour back), and repeated terminal observations (two
/// onChange observers read one store) never refire.
public struct TerminalPourBackGate: Equatable, Sendable {
    private var last: RoomStatus?

    public init() {}

    /// Feed one observed status; true exactly when an ongoing room turned
    /// terminal.
    public mutating func observe(_ status: RoomStatus) -> Bool {
        defer { last = status }
        return status != .ongoing && last == .ongoing
    }
}

/// Terminal-state facts the room renders: the frozen-deck rule. The solved, ended and
/// removed lines are completion.solved, room.ended, common.removedByHost and
/// room.removed.back. The store already refuses mutations after a terminal status
/// (InputActions pins it); this is the rendered truth: the deck retires, selection stays
/// for browsing, navigation stays live.
public enum RoomTerminal {
    /// The deck leaves the room on a terminal status; taps and swipes stay live.
    public static func deckRetired(status: RoomStatus) -> Bool {
        status != .ongoing
    }
}
