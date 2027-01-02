// Hold-to-propose (apps/ios Wave 15.5 UX): in a multiplayer room the Check control becomes
// press-and-hold (~600 ms) with a fill that grows under the finger; releasing early cancels,
// so a check is never proposed by a stray tap. The completed hold is the proposal. Solo rooms
// keep the plain confirm dialog (the caller decides which control to mount), since there is no
// room to interpose on an auto-pass. The button says Hold beside its title, or small under it in a
// line of words, so that a short press is not met with nothing.
//
// Accessibility: the timed hold is not reachable by VoiceOver, so an accessibility activation
// path fires the proposal directly (the `.accessibilityAction`), and the label says what the
// control does. Reduce Motion keeps the fill as a stepped state rather than a continuous sweep.

import CrossyCopy
import CrossyDesign
import SwiftUI

@available(iOS 17.0, macOS 14.0, *)
public struct HoldToProposeButton: View {
    private let title: String
    private let ground: GridGround
    private let reduceMotion: Bool
    private let enabled: Bool
    private let onPropose: () -> Void
    /// Fired as the fill begins, for the call haptic/ring pulse (the first of the five beats).
    private let onHoldBegan: () -> Void
    private let onHoldCancelled: () -> Void
    /// In a line of words the title and Hold under it are the line's size, and a finger that goes on to
    /// move the line lets the button go.
    private var line: (title: Font, cue: Font)?
    /// Drawn in place of the title where the line has no width for both.
    private var mark: String?
    private var reach: CGFloat { line == nil ? 40 : 8 }

    @State private var fill: CGFloat = 0
    @State private var pressing = false
    /// The Reduce Motion stepper: while pressing, a task advances the fill in quarters
    /// (U3's stepped state; the old binary fill read armed at touch-down, then did nothing).
    @State private var stepTask: Task<Void, Never>?

    /// The hold that counts as a proposal (~600 ms).
    public static let holdDuration: Double = 0.6

    /// The Reduce Motion fill at `elapsed` seconds into the hold: quarters, starting at
    /// 0.25 on touch-down and advancing every holdDuration/4 (150 ms), reaching full one
    /// step before the commit so the state is legible without a sweep. Pure, pinned in
    /// HoldToProposeSteppedFillTests.
    public static func steppedFill(elapsed: Double) -> Double {
        let quarter = holdDuration / 4
        return min(1, 0.25 * ((elapsed / quarter).rounded(.down) + 1))
    }

    public init(
        title: String,
        ground: GridGround,
        reduceMotion: Bool,
        enabled: Bool = true,
        onPropose: @escaping () -> Void,
        onHoldBegan: @escaping () -> Void = {},
        onHoldCancelled: @escaping () -> Void = {}
    ) {
        self.title = title
        self.ground = ground
        self.reduceMotion = reduceMotion
        self.enabled = enabled
        self.onPropose = onPropose
        self.onHoldBegan = onHoldBegan
        self.onHoldCancelled = onHoldCancelled
    }

    init(
        title: String, ground: GridGround, reduceMotion: Bool, inLine line: (title: Font, cue: Font),
        mark: String? = nil,
        onPropose: @escaping () -> Void
    ) {
        self.init(title: title, ground: ground, reduceMotion: reduceMotion, onPropose: onPropose)
        self.line = line
        self.mark = mark
    }

    private var gold: Color { Color(rgb: AnalysisPalette.gold(ground)) }
    private var ink: Color { Color(rgb: ground.tokens.ink) }

    public var body: some View {
        ZStack(alignment: .leading) {
            GeometryReader { geo in
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .fill(gold.opacity(0.28))
                    // With motion the fill sweeps under the finger; under Reduce Motion
                    // `fill` is set by the quarter stepper (no sweep, honest progress).
                    .frame(width: geo.size.width * fill)
            }
            if let line {
                HoldUnder(title: title, mark: mark, ground: ground, titleFont: line.title, cueFont: line.cue)
            } else {
                HoldLabel(title: title, ground: ground, enabled: enabled)
            }
        }
        .background(
            RoundedRectangle(cornerRadius: 14, style: .continuous).fill(ink.opacity(0.08)))
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(gold.opacity(pressing ? 0.9 : 0.35), lineWidth: 1.5))
        .contentShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .opacity(enabled ? 1 : 0.6)
        .onLongPressGesture(
            minimumDuration: Self.holdDuration, maximumDistance: reach,
            perform: {
                guard enabled else { return }
                onPropose()
                resetFill()
            },
            onPressingChanged: { isPressing in
                guard enabled else { return }
                pressing = isPressing
                if isPressing {
                    onHoldBegan()
                    if reduceMotion {
                        // The stepped fill (U3): quarters advancing every 150 ms, no sweep.
                        fill = CGFloat(Self.steppedFill(elapsed: 0))
                        stepTask?.cancel()
                        stepTask = Task { @MainActor in
                            let quarter = Self.holdDuration / 4
                            for step in 1...3 {
                                try? await Task.sleep(for: .seconds(quarter))
                                guard !Task.isCancelled, pressing else { return }
                                fill = CGFloat(
                                    Self.steppedFill(elapsed: Double(step) * quarter))
                            }
                        }
                    } else {
                        withAnimation(.linear(duration: Self.holdDuration)) {
                            fill = 1
                        }
                    }
                } else {
                    // Released before the threshold: cancel and drain the fill back.
                    if fill < 1 { onHoldCancelled() }
                    resetFill()
                }
            }
        )
        .accessibilityElement()
        // The spoken name is the visible title, so Voice Control's "tap Check puzzle"
        // works (design/solve/ACCESSIBILITY.md A7); what activation does is the hint.
        .accessibilityLabel(Text(verbatim: title))
        .accessibilityHint(Text(verbatim: Copy.check.propose))
        .accessibilityAddTraits(.isButton)
        // VoiceOver cannot perform a timed hold; activation proposes directly.
        .accessibilityAction {
            guard enabled else { return }
            onPropose()
        }
    }

    private func resetFill() {
        stepTask?.cancel()
        withAnimation(reduceMotion ? nil : .easeOut(duration: 0.15)) { fill = 0 }
        pressing = false
    }
}

/// The button's title, and Hold beside it. The title is in the middle while there is room for as much
/// before it as Hold takes after it, and both are whole either way.
@available(iOS 17.0, macOS 14.0, *)
struct HoldLabel: View {
    let title: String
    let ground: GridGround
    let enabled: Bool
    /// The two fonts, for a test on a Mac, where a text style has one size.
    var titleFont: Font = .body
    var cueFont: Font = .footnote

    private static let gap: CGFloat = 8

    private var ink: Color { Color(rgb: ground.tokens.ink) }

    var body: some View {
        ViewThatFits(in: .horizontal) {
            row(before: cue.hidden())
            row(before: EmptyView())
        }
        .padding(.horizontal, 14)
        .frame(maxWidth: .infinity, minHeight: RoomFactsSheetLayout.holdControlHeight)
        // The sheet gives the button that height whatever the text size, and a phone's width holds
        // both words up to here.
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
    }

    private func row(before: some View) -> some View {
        HStack(spacing: 0) {
            before
            Spacer(minLength: 0)
            Text(verbatim: title)
                .font(titleFont.weight(.semibold))
                .foregroundStyle(enabled ? ink : ink.opacity(0.35))
                .fixedSize()
                .padding(.horizontal, Self.gap)
            Spacer(minLength: 0)
            cue
        }
    }

    /// Nothing while the button is off: what is missing is said under it.
    private var cue: some View {
        Text(verbatim: enabled ? Copy.check.hold.cue : "")
            .font(cueFont.weight(.medium))
            .foregroundStyle(ink.opacity(0.65))
            .fixedSize()
    }
}

/// The title with Hold small under it, as wide as the title: the words beside the button keep their room.
@available(iOS 17.0, macOS 14.0, *)
private struct HoldUnder: View {
    let title: String
    let mark: String?
    let ground: GridGround
    let titleFont: Font
    let cueFont: Font

    var body: some View {
        VStack(spacing: 0) {
            Group { if let mark { Image(systemName: mark) } else { Text(verbatim: title) } }
                .font(titleFont).foregroundStyle(Color(rgb: ground.tokens.ink))
            Text(verbatim: Copy.check.hold.cue).font(cueFont)
                .foregroundStyle(Color(rgb: ground.tokens.ink).opacity(0.65))
        }
        .fixedSize()
        .padding(.horizontal, 10)
        .frame(minWidth: 44, maxHeight: .infinity)
    }
}
