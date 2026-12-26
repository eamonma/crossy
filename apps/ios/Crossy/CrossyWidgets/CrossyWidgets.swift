//
//  CrossyWidgets.swift
//  CrossyWidgets
//
//  The Live Activity is Quarters (owner ruling 2026-12-14, "let's do quarters for dynamic
//  island"): Crosstopher, asleep, holds the island's leading edge and the room's fill reads as a
//  whole percentage and four quarter bars. He wakes, eyes only, for a beat when something happens
//  in the room the person left (a join, half, three quarters, the finish) and sleeps again; the
//  rules are IslandWake (CrossyProtocol) and the memory between renders is IslandWakeStore
//  (Shared/). The timer renders natively from the fixed `firstFillAt` and ticks with zero
//  ActivityKit updates, surviving app death (root DESIGN.md D15; reports/spikes/sp-i3-island.md).
//  The timer text is greedy, so every presentation caps it with a trailing frame or it shoves the
//  leading region (SP-i3).
//
//    compact     Crosstopher leading, the percentage trailing (the clock before any progress)
//    minimal     Crosstopher inside the progress ring
//    expanded    the crew leading, the clock trailing; under them Crosstopher, the headline (the
//                room line, or the beat while he is awake), the counts, the percentage, and the
//                four quarter bars
//    lock screen the expanded card, with the crew and the clock in a row beneath
//
//  Every rule reads from one place: IslandRender.frame(state:attributes:isStale:) folds the pushed
//  content-state, the immutable attributes, context.isStale and the wake memory into a
//  render-ready frame. Black glass is always; chrome is achromatic; color belongs to the pucks
//  (and his gold cell) alone. If the content-state carries no cluster yet (pre-push) OR no grid
//  (total 0), progress is hidden and the frozen attributes cluster renders. When the
//  content-state is stale, everything push-fed drops to the away register (0.38) while the timer
//  stays full white: it is computed on device and cannot lie.
//
//  The payload model (IslandContentState), the fraction and frozen-time math
//  (IslandPresentation) and the wake rules (IslandWake) come from CrossyProtocol, the one package
//  product this extension links; all are pinned headlessly in CrossyProtocolTests.
//
//  The words (the solved line, the counts, the beats) come from the copy catalog through Copy/,
//  which the generator writes into this extension's own folder: IslandLines decides them,
//  WidgetCopy.swift and Copy/Resources/en.lproj hold them, read from this .appex's bundle.
//

import ActivityKit
import CrossyProtocol
import SwiftUI
import WidgetKit

@main
struct CrossyWidgetsBundle: WidgetBundle {
    var body: some Widget {
        SolveActivityWidget()
    }
}

struct SolveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: SolveActivityAttributes.self) { context in
            // The lock screen banner and the pull-down cover sheet: the Quarters card, with the
            // crew and the clock in a row beneath.
            QuartersCard(frame: IslandRender.frame(context: context), lock: true)
                .activityBackgroundTint(.black)
                .activitySystemActionForegroundColor(.white)
                // A tap returns to the room (crossy://room/<gameId>, the app's one URL
                // router). Nil without a game id: the tap just opens the app.
                .widgetURL(SolveActivityLink.url(gameId: context.attributes.gameId))
        } dynamicIsland: { context in
            let frame = IslandRender.frame(context: context)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    PuckCluster(pucks: frame.pucks, diameter: 25, overlap: -6)
                        .padding(.leading, 6)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    TimerLabel(frame: frame, size: 20, weight: .semibold, maxWidth: 65)
                        .padding(.trailing, 6)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    QuartersCard(frame: frame, lock: false)
                }
            } compactLeading: {
                IslandMark(awake: frame.awake).frame(width: 25, height: 25)
            } compactTrailing: {
                // The percentage once progress exists; before it, the clock, capped to the
                // ruled MM:SS form.
                if let percent = frame.percent {
                    Percentage(value: percent, size: 15, dim: frame.dim)
                } else {
                    TimerLabel(frame: frame, size: 13, weight: .semibold, maxWidth: 40)
                }
            } minimal: {
                ZStack {
                    if let fraction = frame.fraction {
                        ProgressRing(
                            fraction: frame.sealed ? 1 : fraction, diameter: 25, stroke: 2,
                            dim: frame.dim)
                    }
                    IslandMark(awake: frame.awake).frame(width: 17, height: 17)
                }
            }
            // Every island presentation returns to its room on tap, as the lock screen does.
            .widgetURL(SolveActivityLink.url(gameId: context.attributes.gameId))
        }
    }
}

// MARK: - The render frame (the one fold every presentation reads)

/// A render-ready puck: the resolved color, the initial, the opacity the frame decided
/// (connected, away, terminal-full, or stale-dimmed), and the avatar image the store held for
/// this member (nil = the colored initial, the floor), so the views carry no logic.
private struct RenderPuck: Identifiable {
    let id: Int
    let color: Color
    let initial: String
    let opacity: Double
    /// The avatar image read from the shared container for this puck's userId, or nil (no
    /// key, no file, or no container). Layered over the colored initial; nil is the initial.
    let avatar: Image?
}

/// The folded island frame. Everything a presentation needs, decided once: which cluster
/// to show and at what opacities, whether progress exists and its fraction, whether the
/// timer is frozen (terminal) or live, the room line, and the global push-fed dim under
/// stale weather.
private struct IslandFrame {
    let pucks: [RenderPuck]
    /// The room line: the name, or the solved line (`completion.solved`) on a completed room.
    let roomLine: String
    /// `filled of total` counts, or nil when progress is hidden (pre-push, no grid).
    let counts: String?
    /// The progress fraction in `0...1`, or nil when progress is hidden.
    let fraction: Double?
    /// The frozen solve string when terminal-completed, else nil (live timer runs).
    let frozenTime: String?
    /// The live timer's anchor (the attributes' first fill).
    let anchor: Date
    /// The push-fed dim: 0.38 under stale weather, 1 otherwise. Applies to pucks, counts,
    /// percentage, bars, and ring, never to the timer.
    let dim: Double
    /// Whether the bars and ring should read as fully sealed (a completed room), so a
    /// near-full fraction still closes the ring and fills the bars solid.
    let sealed: Bool
    /// The whole percentage (IslandLines.percent), or nil when progress is hidden.
    let percent: Int?
    /// The headline: the room line, or the beat while Crosstopher is awake.
    let headline: String
    /// Whether Crosstopher is awake for a beat at this render (IslandWake).
    let awake: Bool
}

private enum IslandRender {
    static func frame(context: ActivityViewContext<SolveActivityAttributes>) -> IslandFrame {
        frame(state: context.state, attributes: context.attributes, isStale: context.isStale)
    }

    /// The one fold. The arithmetic delegates to IslandPresentation (CrossyProtocol),
    /// where CrossyProtocolTests pins it headlessly.
    static func frame(
        state: IslandContentState, attributes: SolveActivityAttributes, isStale: Bool
    ) -> IslandFrame {
        let completed = state.status == .completed
        let abandoned = state.status == .abandoned
        // The away register: stale weather dims everything push-fed to 0.38 (LAW). A
        // completed room seals at full regardless.
        let dim = (isStale && !completed) ? 0.38 : 1

        // Pre-push (empty cluster) or no grid: render the frozen attributes snapshot and
        // hide progress. This is the pre-push island, unchanged from before the track.
        let prePush = IslandLines.progressHidden(state)

        // The shared-container avatar store: read once per fold, then each puck reads its own
        // image by userId. No container (no entitlement yet) makes every read nil, so every
        // puck stays initials, byte-identical to before the avatar track.
        let avatarStore = IslandAvatarStore()

        let pucks: [RenderPuck]
        if prePush {
            pucks = attributes.pucks.enumerated().map { index, puck in
                RenderPuck(
                    id: index,
                    color: Color(
                        red: Double(puck.red) / 255, green: Double(puck.green) / 255,
                        blue: Double(puck.blue) / 255),
                    initial: puck.initial,
                    opacity: 1,
                    avatar: avatarImage(for: puck.userId, from: avatarStore))
            }
        } else {
            pucks = state.pucks.enumerated().map { index, puck in
                // Terminal completion brings every puck to full brightness regardless of
                // connected; otherwise away (connected == false) is the 0.38 register.
                // Stale weather multiplies the whole cluster down.
                let presence = (completed || puck.connected) ? 1.0 : 0.38
                return RenderPuck(
                    id: index,
                    color: Color(
                        red: Double(puck.red) / 255, green: Double(puck.green) / 255,
                        blue: Double(puck.blue) / 255),
                    initial: puck.initial,
                    opacity: presence * dim,
                    avatar: avatarImage(for: puck.userId, from: avatarStore))
            }
        }

        let fraction: Double? =
            prePush
            ? nil : IslandPresentation.fraction(filled: state.filled, total: state.total)
        // The words come from the catalog through IslandLines (Copy/, this extension's own
        // tables): the counts hide with progress; a completed solve reads the solved line;
        // abandoned keeps the room name (no celebration); ongoing and pre-push keep the name.
        let counts = IslandLines.counts(state)
        let roomLine = IslandLines.roomLine(state, roomName: attributes.roomName)

        // The frozen timer: completed freezes at completedAt - firstFillAt, static. An
        // abandoned room has no completion instant to freeze against, so its native timer
        // shows what it last ticked to while the bars and pucks are frozen by the
        // terminal content-state. Only a completed room renders a static frozen string.
        var frozenTime: String? = nil
        if completed, let completedAtString = state.completedAt,
            let completedAt = parseISO(completedAtString) {
            let seconds = IslandPresentation.frozenSeconds(
                from: attributes.firstFillAt, to: completedAt)
            frozenTime = IslandPresentation.frozenSolveTime(seconds: seconds)
        }

        // The wake: fold this render into the game's memory (IslandWakeStore, the App Group) and
        // ask whether he is awake now. Pre-push there is nothing to fold and he sleeps.
        let moment =
            prePush
            ? nil
            : IslandWakeStore().observe(
                game: IslandWakeBook.key(
                    gameId: attributes.gameId, firstFillAt: attributes.firstFillAt),
                state: state)
        let sealed = completed && !abandoned

        return IslandFrame(
            pucks: pucks,
            roomLine: roomLine,
            counts: counts,
            fraction: fraction,
            frozenTime: frozenTime,
            anchor: attributes.firstFillAt,
            dim: dim,
            // A completed room seals the bars and ring solid; an abandoned room freezes
            // its partial fill without sealing.
            sealed: sealed,
            percent: prePush
                ? nil : IslandLines.percent(filled: state.filled, total: state.total, sealed: sealed),
            headline: IslandLines.headline(state, roomName: attributes.roomName, moment: moment),
            awake: moment != nil)
    }

    /// The avatar image for one puck's userId, read synchronously from the shared container
    /// (owner ask 2026-07-11). A widget render carries no network and no async load, so the
    /// image is a decode off disk or nothing: nil when there is no key, no file, or no
    /// container, and nil renders the colored initial, the floor.
    private static func avatarImage(for userId: String?, from store: IslandAvatarStore) -> Image? {
        guard let platform = store.image(for: userId) else { return nil }
        return Image(uiImage: platform)
    }

    /// ISO 8601, fractional seconds tolerated (the AmbientClock.parse rule, restated here
    /// because AmbientClock lives in CrossyUI and this extension links only CrossyProtocol).
    private static func parseISO(_ string: String) -> Date? {
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = fractional.date(from: string) { return date }
        let plain = ISO8601DateFormatter()
        plain.formatOptions = [.withInternetDateTime]
        return plain.date(from: string)
    }
}

// MARK: - The timer (live or frozen)

/// The shared clock. Live it renders and ticks natively from the fixed anchor (D15: zero
/// updates); frozen (a completed room) it renders the static solve string, never a live
/// timer and never local now (owner ruling). The timer stays full white even under stale
/// weather: it is computed on device and cannot lie.
private struct TimerLabel: View {
    let frame: IslandFrame
    let size: CGFloat
    let weight: Font.Weight
    let maxWidth: CGFloat

    var body: some View {
        Group {
            if let frozen = frame.frozenTime {
                Text(verbatim: frozen)
            } else {
                // The live register coarsens with the room's age (owner rulings
                // 2026-07-11). Ticking is bounded to the anchor's FIRST HOUR: the
                // auto-updating timer reserves layout width for the widest string its
                // range can show, so a wider range reserves H:MM:SS and the capped label
                // renders an ellipsis instead of the time (owner device report). Bounded
                // to the hour, the reservation is exactly "59:59" and always fits. At
                // the boundary the native timer clamps, and the server's clock push
                // (PROTOCOL.md 12a) lands just past the hour to cause the render that
                // flips this switch into the static H:MM register, so the clamp lasts
                // delivery time, not until the next organic push (owner device report
                // 2026-07-11: stuck at 59:59).
                switch IslandPresentation.elapsedRegister(
                    ageSeconds: Int(Date().timeIntervalSince(frame.anchor)))
                {
                case .ticking:
                    Text(
                        timerInterval: frame.anchor...frame.anchor.addingTimeInterval(
                            TimeInterval(IslandPresentation.tickingRangeSeconds)),
                        countsDown: false)
                case .coarse(let reading):
                    Text(verbatim: reading)
                case .infinity:
                    Text(verbatim: "\u{221E}")
                }
            }
        }
        .font(.system(size: size, weight: weight))
        .monospacedDigit()
        .foregroundStyle(.white)
        // The auto-updating timer reserves its widest possible width and CENTERS the
        // digits inside it, so the visible time floats left of its own box and dead air
        // opens between the clock and whatever trails it (owner device report
        // 2026-07-11). Trailing text alignment pins the digits to the box's right edge;
        // the frame cap then only bounds the reservation, never pads the glyphs.
        .multilineTextAlignment(.trailing)
        .frame(maxWidth: maxWidth, alignment: .trailing)
    }
}

// MARK: - The progress ring (minimal)

/// A thin achromatic progress ring: a white 0.85 arc on a white 0.14 track. Quantized
/// jumps are invisible at this size by design. The stale dim carries through the arc.
private struct ProgressRing: View {
    let fraction: Double
    let diameter: CGFloat
    let stroke: CGFloat
    let dim: Double

    var body: some View {
        ZStack {
            Circle().stroke(.white.opacity(0.14 * dim), lineWidth: stroke)
            Circle()
                .trim(from: 0, to: max(0, min(1, fraction)))
                .stroke(
                    .white.opacity(0.85 * dim),
                    style: StrokeStyle(lineWidth: stroke, lineCap: .round))
                .rotationEffect(.degrees(-90))
        }
        .frame(width: diameter, height: diameter)
    }
}

// MARK: - The Quarters card (expanded, lock screen)

/// The card: Crosstopher, the headline over the counts, the percentage trailing, and the four
/// quarter bars beneath. The lock screen adds the crew and the clock in a row under the bars.
private struct QuartersCard: View {
    let frame: IslandFrame
    let lock: Bool

    var body: some View {
        VStack(spacing: 10) {
            HStack(spacing: 10) {
                IslandMark(awake: frame.awake).frame(width: 46, height: 46)
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: frame.headline)
                        .font(.headline)
                        .lineLimit(1)
                        .contentTransition(.opacity)
                    if let counts = frame.counts {
                        Text(verbatim: counts)
                            .font(.subheadline)
                            .monospacedDigit()
                            .foregroundStyle(.white.opacity(0.6 * frame.dim))
                    }
                }
                Spacer(minLength: 0)
                if let percent = frame.percent {
                    Percentage(value: percent, size: 34, dim: frame.dim)
                }
            }
            if let fraction = frame.fraction {
                QuarterRule(fraction: frame.sealed ? 1 : fraction, dim: frame.dim)
            }
            if lock {
                HStack {
                    PuckCluster(pucks: frame.pucks, diameter: 22, overlap: -5)
                    Spacer()
                    TimerLabel(frame: frame, size: 17, weight: .semibold, maxWidth: 92)
                }
            }
        }
        .foregroundStyle(.white)
        .padding(lock ? 16 : 8)
    }
}

/// The whole percentage in rounded semibold, tabular, rolling as it changes. Localized by the
/// system's percent format; the stale dim carries through.
private struct Percentage: View {
    let value: Int
    let size: CGFloat
    let dim: Double

    var body: some View {
        Text(Double(value) / 100, format: .percent.precision(.fractionLength(0)))
            .font(.system(size: size, weight: .semibold, design: .rounded))
            .monospacedDigit()
            .foregroundStyle(.white.opacity(dim))
            .contentTransition(.numericText(value: Double(value)))
    }
}

/// Four bars, one per quarter of the grid, each filling in turn: half and three quarters land
/// on a bar's edge, the moments he wakes for. White on a white 0.2 track; a solved room fills
/// all four. Decorative: the percentage says the same thing in words.
private struct QuarterRule: View {
    let fraction: Double
    let dim: Double

    var body: some View {
        HStack(spacing: 4) {
            ForEach(0..<4) { index in
                GeometryReader { geometry in
                    let fill = min(1, max(0, 4 * fraction - Double(index)))
                    Capsule().fill(.white.opacity(0.2 * dim))
                        .overlay(alignment: .leading) {
                            Capsule().fill(.white.opacity(dim))
                                .frame(width: geometry.size.width * fill)
                        }
                }
            }
        }
        .frame(height: 6)
        .accessibilityHidden(true)
    }
}

// MARK: - Pucks

/// The roster pucks, the room bar's cluster condensed. Colors arrived resolved for the
/// dark ground at request or push time: the island is always black glass, so no ground
/// selection happens here. The frame already decided each puck's opacity (presence, away,
/// terminal-full, or stale).
private struct PuckCluster: View {
    let pucks: [RenderPuck]
    let diameter: CGFloat
    let overlap: CGFloat

    var body: some View {
        HStack(spacing: overlap) {
            ForEach(pucks) { puck in
                PuckView(puck: puck, diameter: diameter)
            }
        }
    }
}

/// One puck: the member's roster color at the frame's opacity, the initial in the
/// Observatory cell tone (the value mirrors Ground.observatory cell, 0x14171E), and, when the
/// shared container held one, the avatar image over that ground inside a rim of the color
/// (owner ask 2026-07-11). The initial is the floor: no image (nil key, missing file, or no
/// container) is the colored initial, byte-identical to before the avatar track. The ring,
/// the opacity, and the away-dim wrap the whole stack, so they apply to the image exactly as
/// to the initial (mirroring the in-app AvatarPuckOverlay law). The ring is black: on black
/// glass the seam between stacked pucks is the glass showing through.
///
/// The image renders at EVERY size, including the compact (16pt) and minimal (14-16pt) slots.
/// It is soft at those sizes, but a photo-disc still reads as "a person's picture", and the
/// same member keeping one identity across the compact, minimal, and expanded presentations
/// beats flipping between a face and a letter (taste call 2026-07-11, owner may overrule to
/// initials-only below 20pt).
private struct PuckView: View {
    let puck: RenderPuck
    let diameter: CGFloat

    var body: some View {
        ZStack {
            Circle().fill(puck.color)
            if diameter >= 14 {
                Text(verbatim: puck.initial)
                    .font(.system(size: diameter * 0.42, weight: .bold))
                    .foregroundStyle(Color(red: 0x14 / 255, green: 0x17 / 255, blue: 0x1E / 255))
            }
            if let avatar = puck.avatar {
                // Inside a rim of the member's colour, as on every small face in the app.
                let photo = diameter - max(2, diameter * 0.09) * 2
                avatar
                    .resizable()
                    .scaledToFill()
                    .frame(width: photo, height: photo)
                    .clipShape(Circle())
            }
        }
        .frame(width: diameter, height: diameter)
        .opacity(puck.opacity)
        .overlay(Circle().stroke(.black, lineWidth: diameter >= 20 ? 1.5 : 1))
    }
}
