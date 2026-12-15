// The Solving page (design/settings/UX.md, "Solving"): show the cursor. Two parts.
//
// 1. The typing card ("Route"), one instrument read top to bottom: the Skip filled
//    squares switch, the trace of the word CROSS (SolvingTrace, computed from the real
//    navigation), and the At the end of a word control. Still until touched: changing
//    either setting plays the keystrokes once, about 640 ms a step, then rests on the
//    finished diagram. Replay replays. Nothing loops. Under Reduce Motion there is no
//    playback and no Replay; the finished diagram is the whole design. Beneath the
//    instrument, in the same card behind the list's own hairline, the Backspace into
//    previous word switch: a plain toggle with no diagram, so changing it never
//    replays the trace (the trace only types). Its own row keeps it clear of the
//    diagram and the two controls that drive it. Below it, the Space switches
//    direction switch, built the same way: off (the default) Space clears the square
//    and advances, on it switches between across and down. Space reaches the board
//    only from a hardware keyboard, and its explanation says so.
// 2. Swipe sensitivity: the test pad (SwipeTestPad, judged by SwipePadVerdict, the real
//    classifier) and the three presets, each showing "Counts" or "Ignored" for the
//    pad's last swipe so the person picks the preset that matches their hand.
// 3. Board: the Outline cursors and words switch (17.3), built as the Backspace switch
//    is, with no diagram. It shows the board's effective marks: when iOS Increase
//    Contrast is on the board is outlined regardless, so the switch reads on, is
//    disabled, and its explanation says why. The page's scope footer closes this
//    section, the last on the page.
//
// AD-2: the page sees bindings to plain values and the person's roster color; the
// composition writes them through to NavigationSettingsStore.

import CrossyCopy
import CrossyDesign
import CrossyStore
import SwiftUI

@available(iOS 17.0, macOS 14.0, *)
struct SettingsSolvingPage: View {
    @Binding var skipFilled: Bool
    @Binding var endOfWordIsNextClue: Bool
    @Binding var backspaceIntoPreviousWord: Bool
    @Binding var spaceSwitchesDirection: Bool
    @Binding var swipeSensitivity: SwipeSensitivity
    @Binding var outlinedBoardMarks: Bool
    /// The person's roster color: the trace's cursor and the pad's trail wear it.
    let accent: IdentityColor

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.colorSchemeContrast) private var colorSchemeContrast
    @Environment(\.accessibilityDifferentiateWithoutColor) private var differentiateWithoutColor
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// Keystrokes revealed during a playback; nil is the finished diagram.
    @State private var shown: Int?
    @State private var player: Task<Void, Never>?
    @State private var shot: SwipePadShot?
    @State private var padLive = false

    /// One step of the playback (UX.md: about 640 ms per step).
    static let stepDuration: Duration = .milliseconds(640)

    private var g: SettingsGround { SettingsGround(colorScheme) }

    private var trace: SolvingTrace {
        SolvingTrace(
            prefs: BoardNavigation.NavigationPrefs(
                skipFilledInWord: skipFilled,
                endOfWord: endOfWordIsNextClue ? .nextClue : .firstBlank))
    }

    var body: some View {
        List {
            Section {
                typingCard
                    .settingsRow(g)
                    .listRowInsets(EdgeInsets(top: 12, leading: 16, bottom: 14, trailing: 16))
                backspaceSwitch
                    .settingsRow(g)
                    .listRowInsets(EdgeInsets(top: 11, leading: 16, bottom: 12, trailing: 16))
                spaceSwitch
                    .settingsRow(g)
                    .listRowInsets(EdgeInsets(top: 11, leading: 16, bottom: 12, trailing: 16))
            }

            Section {
                swipeSection
                    .settingsRow(g)
                    .listRowInsets(EdgeInsets(top: 12, leading: 12, bottom: 12, trailing: 12))
            } header: {
                Text(verbatim: Copy.settings.solving.swipe.title)
                    .foregroundStyle(g.explanation)
            } footer: {
                SettingsFooter(text: Copy.settings.solving.swipe.footer, g: g)
            }

            Section {
                outlineSwitch
                    .settingsRow(g)
                    .listRowInsets(EdgeInsets(top: 11, leading: 16, bottom: 12, trailing: 16))
            } header: {
                Text(verbatim: Copy.settings.solving.board.title)
                    .foregroundStyle(g.explanation)
            } footer: {
                SettingsFooter(text: Copy.settings.solving.footer, g: g)
            }
        }
        .settingsList(g)
        .settingsPageTitle(Copy.settings.solving.title)
        .onChange(of: skipFilled) { _, _ in play() }
        .onChange(of: endOfWordIsNextClue) { _, _ in play() }
        .onChange(of: reduceMotion) { _, still in if still { rest() } }
        .onDisappear { rest() }
    }

    // MARK: - The typing card

    private var typingCard: some View {
        VStack(alignment: .leading, spacing: 0) {
            Toggle(isOn: $skipFilled) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(verbatim: Copy.settings.solving.skipFilled.title)
                        .foregroundStyle(g.ink)
                    Text(verbatim: ArrivalCopy.settingsSkipFilledExplanation(on: skipFilled))
                        .font(.footnote)
                        .foregroundStyle(g.explanation)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .toggleStyle(.ink)

            SolvingTraceView(
                trace: trace, shown: shown, nextClueSelected: endOfWordIsNextClue,
                accentColor: g.ground.rosterColor(accent), markStyle: boardMarks, g: g
            )
            .padding(.top, 14)
            .overlay(alignment: .topLeading) {
                if !reduceMotion { replayButton.padding(.leading, 12) }
            }

            Text(verbatim: Copy.settings.solving.endOfWord.title)
                .foregroundStyle(g.ink)
                .padding(.top, 4)

            SettingsSegments(
                label: Copy.settings.solving.endOfWord.title,
                options: [
                    .init(false, Copy.settings.solving.endOfWord.firstBlank),
                    .init(true, Copy.settings.solving.endOfWord.nextClue),
                ],
                selection: $endOfWordIsNextClue, g: g
            )
            .padding(.top, 8)

            Text(verbatim: ArrivalCopy.settingsEndOfWordExplanation(nextClue: endOfWordIsNextClue))
                .font(.footnote)
                .foregroundStyle(g.explanation)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 8)
        }
    }

    /// The Backspace into previous word switch, built as the Skip filled squares switch
    /// is: title over the explanation that follows the value. No onChange: it steers
    /// Backspace, which the trace never shows.
    private var backspaceSwitch: some View {
        Toggle(isOn: $backspaceIntoPreviousWord) {
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: Copy.settings.solving.backspace.title)
                    .foregroundStyle(g.ink)
                Text(
                    verbatim: ArrivalCopy.settingsBackspaceExplanation(
                        on: backspaceIntoPreviousWord)
                )
                .font(.footnote)
                .foregroundStyle(g.explanation)
                .fixedSize(horizontal: false, vertical: true)
            }
        }
        .toggleStyle(.ink)
    }

    /// The Space switches direction switch, built as the Backspace switch is. No
    /// onChange: Space never appears in the trace.
    private var spaceSwitch: some View {
        Toggle(isOn: $spaceSwitchesDirection) {
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: Copy.settings.solving.space.title)
                    .foregroundStyle(g.ink)
                Text(
                    verbatim: ArrivalCopy.settingsSpaceExplanation(
                        switchesDirection: spaceSwitchesDirection)
                )
                .font(.footnote)
                .foregroundStyle(g.explanation)
                .fixedSize(horizontal: false, vertical: true)
            }
        }
        .toggleStyle(.ink)
    }

    // MARK: - Board

    /// The marks an open room's board draws right now: the trace wears the same.
    private var boardMarks: BoardMarkStyle {
        BoardMarkStyle.effective(
            prefersOutlined: outlinedBoardMarks,
            systemIncreasedContrast: colorSchemeContrast == .increased,
            systemDifferentiatesWithoutColor: differentiateWithoutColor)
    }

    /// Increase Contrast or Differentiate Without Colour holds the board outlined
    /// (BoardMarkStyle.effective), so the switch shows the effective value and steps
    /// aside rather than lie about it.
    private var hold: OutlineHold {
        OutlineHold.resolve(
            increasedContrast: colorSchemeContrast == .increased,
            differentiateWithoutColor: differentiateWithoutColor)
    }

    private var heldBySystem: Bool { hold.isHeld }

    /// The Outline cursors and words switch, built as the Backspace switch is. Under
    /// Increase Contrast it reads on and is disabled; the stored choice is untouched
    /// and returns when the system setting goes off.
    private var outlineSwitch: some View {
        let style = boardMarks
        let isOn: Binding<Bool> = heldBySystem ? .constant(true) : $outlinedBoardMarks
        return Toggle(isOn: isOn) {
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: Copy.settings.solving.board.outline.title)
                    .foregroundStyle(g.ink)
                Text(
                    verbatim: hold.explanation(on: style == .outlined)
                )
                .font(.footnote)
                .foregroundStyle(g.explanation)
                .fixedSize(horizontal: false, vertical: true)
            }
        }
        .toggleStyle(.ink)
        .disabled(heldBySystem)
    }

    private var replayButton: some View {
        Button {
            play()
        } label: {
            HStack(spacing: 5) {
                Image(systemName: "arrow.counterclockwise")
                    .accessibilityHidden(true)
                Text(verbatim: Copy.settings.solving.replay)
            }
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(g.explanation)
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .offset(y: 2)
    }

    // MARK: - Motion: still until touched

    /// Play the keystrokes once from the first, then rest on the finished diagram. Any
    /// standing playback is cancelled first, so a quick second change restarts cleanly.
    private func play() {
        player?.cancel()
        guard !reduceMotion else {
            shown = nil
            return
        }
        let total = trace.steps.count
        shown = 0
        player = Task { @MainActor in
            for k in 1...max(total, 1) {
                try? await Task.sleep(for: Self.stepDuration)
                guard !Task.isCancelled else { return }
                withAnimation(.easeOut(duration: 0.18)) { shown = k }
            }
            shown = nil
        }
    }

    /// Stop any playback and show the finished diagram.
    private func rest() {
        player?.cancel()
        player = nil
        shown = nil
    }

    // MARK: - Swipe sensitivity

    private func verdict(_ preset: SwipeSensitivity) -> SwipePadVerdict? {
        guard let shot, !padLive else { return nil }
        return SwipePadVerdict.judge(
            translation: shot.translation, predicted: shot.predicted, tuning: preset.tuning)
    }

    private var verdictLine: String {
        if padLive { return Copy.settings.solving.swipe.padDuring }
        if let v = verdict(swipeSensitivity) {
            return ArrivalCopy.swipePadVerdictLine(v, preset: swipeSensitivity)
        }
        return Copy.settings.solving.swipe.padIdle
    }

    private var swipeSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SwipeTestPad(
                tuning: swipeSensitivity.tuning, shot: $shot, live: $padLive,
                verdict: verdict(swipeSensitivity), accent: g.accent(accent), g: g)

            Text(verbatim: verdictLine)
                .font(.footnote)
                .foregroundStyle(verdict(swipeSensitivity) == nil ? g.explanation : g.ink)
                .frame(maxWidth: .infinity, minHeight: 18, alignment: .leading)
                .padding(.horizontal, 2)
                .accessibilityAddTraits(.updatesFrequently)

            SettingsSegments(
                label: Copy.settings.solving.swipe.title,
                options: SwipeSensitivity.allCases.map { preset in
                    let v = verdict(preset)
                    return .init(
                        preset, ArrivalCopy.settingsSwipePresetName(preset),
                        mark: v.map {
                            $0.counts
                                ? Copy.settings.solving.swipe.counts : Copy.settings.solving.swipe.ignored
                        },
                        markStrong: v?.counts == true)
                },
                selection: $swipeSensitivity, reservesMarks: true, g: g
            )
        }
    }
}

#Preview("Solving, Studio") {
    if #available(iOS 17.0, macOS 14.0, *) {
        previewSettings(path: [.solving])
    }
}

#Preview("Solving, Observatory") {
    if #available(iOS 17.0, macOS 14.0, *) {
        previewSettings(path: [.solving])
            .preferredColorScheme(.dark)
    }
}
