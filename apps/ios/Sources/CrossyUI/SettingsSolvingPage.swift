// The Solving page (design/settings/UX.md, "Solving"): show the cursor. Rendered from
// SolvingSettingsRegistry, which is pinned to vectors/settings/solving.json, so the page
// carries the manifest's sections in its order, each led by its demo:
//
// 1. Within a word: the CROSS trace (SolvingTrace, computed from the real navigation),
//    then Skip filled squares, At the end of a word, Space switches direction.
// 2. Between clues: the clue hop (ClueHopTrace, likewise computed), then Skip finished
//    clues, Backspace into previous word.
// 3. Touch: the swipe test pad (SwipeTestPad, judged by SwipePadVerdict, the real
//    classifier), then the three Swipe sensitivity presets, each showing "Counts" or
//    "Ignored" for the pad's last swipe so the person picks the preset that matches their
//    hand.
// 4. Board: the picture of the board making room (MakeRoomPictureView), then Make room for
//    cross-references and Outline cursors and words. When iOS Increase Contrast holds the board
//    outlined, the switch reads on, is disabled, and its explanation says why. The page's
//    scope footer closes this last section.
//
// A switch is its title over the explanation that follows its value; a choice is its
// title over the segments, with the selected option's explanation beneath.
//
// Motion: still until touched. At rest each demo is the finished diagram. Changing a
// setting whose registry entry names a demo plays that demo once, about 640 ms a step,
// then rests. Replay, above each diagram, replays. Nothing loops. The Board picture keeps its
// own clock: its switch moves it at once. Under Reduce Motion there is no playback and no Replay;
// the finished diagram is the whole design.
//
// AD-2: the page reads and writes NavigationSettingsStore (this layer's plain values)
// through the registry, never an engine type.

import CrossyCopy
import CrossyDesign
import CrossyStore
import SwiftUI

@available(iOS 17.0, macOS 14.0, *)
struct SettingsSolvingPage: View {
    @Bindable var prefs: NavigationSettingsStore
    /// The person's roster color: the demos' cursor and the pad's trail wear it.
    let accent: IdentityColor

    @Environment(\.gridGround) private var ground
    @Environment(\.colorSchemeContrast) private var colorSchemeContrast
    @Environment(\.accessibilityDifferentiateWithoutColor) private var differentiateWithoutColor
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// Moves revealed during each demo's playback; absent is the finished diagram.
    @State private var shown: [SolvingDemo: Int] = [:]
    @State private var players: [SolvingDemo: Task<Void, Never>] = [:]
    @State private var shot: SwipePadShot?
    @State private var padLive = false

    /// One step of the playback (UX.md: about 640 ms per step).
    static let stepDuration: Duration = .milliseconds(640)

    private var g: SettingsGround { SettingsGround(ground) }

    private var trace: SolvingTrace { SolvingTrace(prefs: prefs.navigationPrefs) }
    private var hop: ClueHopTrace { ClueHopTrace(prefs: prefs.navigationPrefs) }

    private static func text(_ key: String) -> String { SolvingSettingsRegistry.text(key) }

    var body: some View {
        let groups = SolvingSettingsRegistry.groups
        List {
            ForEach(groups, id: \.id) { group in
                Section {
                    if let demo = group.demo {
                        demoRow(demo)
                            .settingsRow(g)
                            .listRowInsets(
                                demo == .swipePad
                                    ? EdgeInsets(top: 12, leading: 12, bottom: 12, trailing: 12)
                                    : EdgeInsets(top: 8, leading: 12, bottom: 12, trailing: 12))
                    }
                    ForEach(SolvingSettingsRegistry.settings(in: group.id), id: \.id) { entry in
                        row(entry, in: group)
                            .settingsRow(g)
                            .listRowInsets(EdgeInsets(top: 11, leading: 16, bottom: 12, trailing: 16))
                    }
                } header: {
                    Text(verbatim: Self.text(group.title))
                        .foregroundStyle(g.explanation)
                } footer: {
                    if let footer = group.footer {
                        SettingsFooter(text: Self.text(footer), g: g)
                    } else if group.id == groups.last?.id {
                        SettingsFooter(text: Copy.settings.solving.footer, g: g)
                    }
                }
            }
        }
        .settingsList(g)
        .settingsPageTitle(Copy.settings.solving.title)
        .onChange(of: reduceMotion) { _, still in if still { restAll() } }
        .onDisappear { restAll() }
    }

    // MARK: - Rows

    @ViewBuilder
    private func row(_ entry: SolvingSetting, in group: SolvingGroup) -> some View {
        switch entry.access {
        case .toggle(let keyPath):
            toggleRow(entry, keyPath: keyPath)
        case .choice(let get, let set):
            choiceRow(entry, get: get, set: set, marksFromPad: group.demo == .swipePad)
        }
    }

    private func toggleRow(
        _ entry: SolvingSetting, keyPath: ReferenceWritableKeyPath<NavigationSettingsStore, Bool>
    ) -> some View {
        let held = entry.heldBySystem && hold.isHeld
        let isOn = Binding<Bool>(
            get: { held ? true : prefs[keyPath: keyPath] },
            set: { value in
                prefs[keyPath: keyPath] = value
                if let demo = entry.replays { play(demo) }
            })
        let on = isOn.wrappedValue
        let explanation =
            entry.heldBySystem
            ? hold.explanation(on: boardMarks == .outlined)
            : Self.text((on ? entry.copy["on"] : entry.copy["off"]) ?? "")
        return Toggle(isOn: isOn) {
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: Self.text(entry.copy["title"] ?? ""))
                    .foregroundStyle(g.ink)
                Text(verbatim: explanation)
                    .font(.footnote)
                    .foregroundStyle(g.explanation)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .toggleStyle(.ink)
        .disabled(held)
    }

    private func choiceRow(
        _ entry: SolvingSetting, get: @escaping (NavigationSettingsStore) -> String,
        set: @escaping (NavigationSettingsStore, String) -> Void, marksFromPad: Bool
    ) -> some View {
        let options: [SolvingSetting.Option]
        if case .choice(let list) = entry.kind { options = list } else { options = [] }
        let selection = Binding<String>(
            get: { get(prefs) },
            set: { value in
                guard value != get(prefs) else { return }
                set(prefs, value)
                if let demo = entry.replays { play(demo) }
            })
        let title = Self.text(entry.copy["title"] ?? "")
        let explanation = options.first { $0.value == selection.wrappedValue }?.explanation
        return VStack(alignment: .leading, spacing: 0) {
            Text(verbatim: title)
                .foregroundStyle(g.ink)
            SettingsSegments(
                label: title,
                options: options.map { option in
                    let v = marksFromPad ? padVerdict(option.value) : nil
                    return .init(
                        option.value, Self.text(option.label),
                        mark: v.map {
                            $0.counts
                                ? Copy.settings.solving.swipe.counts
                                : Copy.settings.solving.swipe.ignored
                        },
                        markStrong: v?.counts == true)
                },
                selection: selection, reservesMarks: marksFromPad, g: g
            )
            .padding(.top, 8)
            if let explanation {
                Text(verbatim: Self.text(explanation))
                    .font(.footnote)
                    .foregroundStyle(g.explanation)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 8)
            }
        }
    }

    // MARK: - Demos

    @ViewBuilder
    private func demoRow(_ demo: SolvingDemo) -> some View {
        switch demo {
        case .route:
            VStack(alignment: .leading, spacing: 4) {
                replayButton(demo)
                SolvingTraceView(
                    trace: trace, shown: shown[demo],
                    nextClueSelected: prefs.endOfWordIsNextClue,
                    accentColor: g.ground.rosterColor(accent), markStyle: boardMarks, g: g
                )
                .frame(maxWidth: .infinity)
            }
        case .clueHop:
            VStack(alignment: .leading, spacing: 4) {
                replayButton(demo)
                ClueHopTraceView(
                    trace: hop, shown: shown[demo],
                    accentColor: g.ground.rosterColor(accent), markStyle: boardMarks, g: g)
            }
        case .swipePad:
            swipePad
        case .makeRoom:
            MakeRoomPictureView(
                isOn: prefs.makesRoom, accentColor: g.ground.rosterColor(accent),
                markStyle: boardMarks, g: g)
        }
    }

    @ViewBuilder
    private func replayButton(_ demo: SolvingDemo) -> some View {
        if !reduceMotion {
            SolvingReplayButton(g: g) { play(demo) }
        }
    }

    // MARK: - Board marks

    /// The marks an open room's board draws right now: the demos wear the same.
    private var boardMarks: BoardMarkStyle {
        BoardMarkStyle.effective(
            prefersOutlined: prefs.outlinedBoardMarks,
            systemIncreasedContrast: colorSchemeContrast == .increased,
            systemDifferentiatesWithoutColor: differentiateWithoutColor)
    }

    /// Increase Contrast or Differentiate Without Colour holds the board outlined
    /// (BoardMarkStyle.effective), so a held switch shows the effective value and steps
    /// aside rather than lie about it. The stored choice is untouched.
    private var hold: OutlineHold {
        OutlineHold.resolve(
            increasedContrast: colorSchemeContrast == .increased,
            differentiateWithoutColor: differentiateWithoutColor)
    }

    // MARK: - Motion: still until touched

    private func steps(_ demo: SolvingDemo) -> Int {
        switch demo {
        case .route: return trace.steps.count
        case .clueHop: return hop.steps.count
        case .swipePad, .makeRoom: return 0
        }
    }

    /// Play one demo's moves once from the first, then rest on the finished diagram. A
    /// standing playback of that demo is cancelled first, so a quick second change
    /// restarts cleanly.
    private func play(_ demo: SolvingDemo) {
        players[demo]?.cancel()
        let total = steps(demo)
        guard !reduceMotion, total > 0 else {
            shown[demo] = nil
            return
        }
        shown[demo] = 0
        players[demo] = Task { @MainActor in
            for k in 1...total {
                try? await Task.sleep(for: Self.stepDuration)
                guard !Task.isCancelled else { return }
                withAnimation(.easeOut(duration: 0.18)) { shown[demo] = k }
            }
            shown[demo] = nil
        }
    }

    /// Stop every playback and show the finished diagrams.
    private func restAll() {
        for player in players.values { player.cancel() }
        players = [:]
        shown = [:]
    }

    // MARK: - Swipe pad

    private func padVerdict(_ value: String) -> SwipePadVerdict? {
        guard let preset = SwipeSensitivity(rawValue: value) else { return nil }
        return verdict(preset)
    }

    private func verdict(_ preset: SwipeSensitivity) -> SwipePadVerdict? {
        guard let shot, !padLive else { return nil }
        return SwipePadVerdict.judge(
            translation: shot.translation, predicted: shot.predicted, tuning: preset.tuning)
    }

    private var verdictLine: String {
        if padLive { return Copy.settings.solving.swipe.padDuring }
        if let v = verdict(prefs.swipeSensitivity) {
            return ArrivalCopy.swipePadVerdictLine(v, preset: prefs.swipeSensitivity)
        }
        return Copy.settings.solving.swipe.padIdle
    }

    private var swipePad: some View {
        VStack(alignment: .leading, spacing: 10) {
            SwipeTestPad(
                tuning: prefs.swipeSensitivity.tuning, shot: $shot, live: $padLive,
                verdict: verdict(prefs.swipeSensitivity), accent: g.accent(accent), g: g)

            Text(verbatim: verdictLine)
                .font(.footnote)
                .foregroundStyle(verdict(prefs.swipeSensitivity) == nil ? g.explanation : g.ink)
                .frame(maxWidth: .infinity, minHeight: 18, alignment: .leading)
                .padding(.horizontal, 2)
                .accessibilityAddTraits(.updatesFrequently)
        }
    }
}

/// Replay, over each of the page's pictures: one look, one place, one word.
@available(iOS 17.0, macOS 14.0, *)
struct SolvingReplayButton: View {
    let g: SettingsGround
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 5) {
                Image(systemName: "arrow.counterclockwise")
                    .accessibilityHidden(true)
                Text(verbatim: Copy.settings.solving.replay)
            }
            .font(.system(size: 13, weight: .semibold))
            .foregroundStyle(g.explanation)
            .frame(minHeight: 32)
            .padding(.horizontal, 4)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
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
