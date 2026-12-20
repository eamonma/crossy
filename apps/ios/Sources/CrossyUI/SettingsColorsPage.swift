// Settings > Colours (design/settings/UX.md, Appearance). Light or dark first: System, Light or
// Dark, stored on this device (AppearancePreference). Then Colours by day and Colours by night,
// each a list of the looks that mode offers (Themes.swift, vectors/themes), the current one
// checked; with Dark set, by night leads, otherwise by day. Each row leads with its swatch, the
// theme's paper in that list's mode holding a corner of its board, so the choice is visible
// before it is made. A tap writes the id for that mode (ThemePreference) and every screen
// repaints at once, this page first.
//
// Crosstopher stands at the page's foot. Five taps on him, each within two seconds of the last
// (ThemeUnlockTaps), unlock the hidden themes on this device: he grows more uneasy with each tap
// and on the fifth looks away as their rows arrive in both lists; while they stay unlocked he
// rests looking away. A long press on either hidden row offers to hide the pair again; one already
// in use stays listed, checked, until changed. Reduce Motion: the rows simply appear.

import CrossyCopy
import CrossyDesign
import SwiftUI

@available(iOS 17.0, macOS 14.0, *)
struct SettingsColorsPage: View {
    @AppStorage(AppearancePreference.key) private var appearance = AppearancePreference.system
        .rawValue
    @AppStorage(ThemePreference.dayKey) private var dayID: String?
    @AppStorage(ThemePreference.nightKey) private var nightID: String?
    @AppStorage(ThemePreference.legacyKey) private var legacyID: String?
    @AppStorage(ThemePreference.unlockedKey) private var unlocked = false
    @Environment(\.gridGround) private var ground
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    /// The run of taps on Crosstopher, and a tick that restarts the timer settling him.
    @State private var taps = ThemeUnlockTaps()
    @State private var tick = 0
    @State private var confirmingHide = false

    private var g: SettingsGround { SettingsGround(ground) }
    private var preference: AppearancePreference { .parse(appearance) }

    private func current(dark: Bool) -> Theme {
        Theme.resolve(id: (dark ? nightID : dayID) ?? legacyID, dark: dark)
    }

    var body: some View {
        List {
            Section {
                SettingsSegments(
                    label: Copy.settings.appearance.mode,
                    options: AppearancePreference.allCases.map { .init($0.rawValue, $0.name) },
                    selection: $appearance, g: g
                )
                .settingsRow(g)
                .listRowInsets(EdgeInsets(top: 12, leading: 12, bottom: 12, trailing: 12))
            } header: {
                header(Copy.settings.appearance.mode)
            }

            // The picker that applies leads; the other stays on the page.
            ForEach(preference == .dark ? [true, false] : [false, true], id: \.self) { dark in
                Section {
                    ForEach(Theme.listed(dark: dark, unlocked: unlocked, chosen: current(dark: dark)))
                    { theme in
                        row(theme, dark: dark)
                    }
                } header: {
                    header(dark ? Copy.settings.appearance.night : Copy.settings.appearance.day)
                } footer: {
                    if dark == (preference != .dark) {
                        SettingsFooter(text: Copy.settings.appearance.colorsFooter, g: g)
                    }
                }
            }

            Section {
                crosstopher
                    .frame(maxWidth: .infinity)
                    .listRowBackground(Color.clear)
                    .listRowSeparator(.hidden)
            }
        }
        .settingsList(g)
        .settingsPageTitle(Copy.settings.appearance.palette)
        .sensoryFeedback(.selection, trigger: [dayID, nightID, appearance])
        .sensoryFeedback(.impact(weight: .light), trigger: taps.count) { _, new in new > 0 }
        .sensoryFeedback(.success, trigger: taps.unlocked) { _, new in new }
        .task(id: tick) {
            // Settle him once the run has paused past its window.
            try? await Task.sleep(for: .seconds(ThemeUnlockTaps.window + 0.05))
            guard !Task.isCancelled else { return }
            taps = taps.settled(at: .now)
        }
        .confirmationDialog(
            Copy.settings.appearance.hideHidden.title, isPresented: $confirmingHide,
            titleVisibility: .visible
        ) {
            Button(Copy.settings.appearance.hideHidden.confirm, role: .destructive) {
                withAnimation(reduceMotion ? nil : .smooth(duration: 0.35)) {
                    ThemePreference.setUnlocked(false)
                }
                taps = ThemeUnlockTaps()
            }
            Button(Copy.settings.appearance.hideHidden.cancel, role: .cancel) {}
        }
    }

    private func header(_ text: String) -> some View {
        Text(verbatim: text).foregroundStyle(g.explanation)
    }

    private func row(_ theme: Theme, dark: Bool) -> some View {
        let selected = theme == current(dark: dark)
        return HStack(spacing: 14) {
            ThemeSwatch(paper: theme.paper(dark: dark), rim: g.rule)
            Text(verbatim: theme.name)
                .foregroundStyle(g.ink)
            Spacer(minLength: 8)
            if selected {
                Image(systemName: "checkmark")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(g.ink)
                    .accessibilityHidden(true)
            }
        }
        .padding(.vertical, 4)
        .contentShape(Rectangle())
        .onTapGesture { choose(theme, dark: dark) }
        .onLongPressGesture(minimumDuration: 0.5) {
            if theme.hidden { confirmingHide = true }
        }
        .settingsRow(g)
        .transition(reduceMotion ? .identity : .opacity.combined(with: .scale(scale: 0.96)))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: theme.name))
        .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
        .accessibilityAction { choose(theme, dark: dark) }
        .modifier(HideAction(hidden: theme.hidden) { confirmingHide = true })
    }

    private func choose(_ theme: Theme, dark: Bool) {
        guard theme.offers(dark: dark) else { return }
        if dark { nightID = theme.id } else { dayID = theme.id }
    }

    /// Crosstopher at the foot: a button with a plain name and no hint.
    private var crosstopher: some View {
        Button {
            guard !unlocked else { return }
            let opens = taps.tap(at: .now)
            tick += 1
            if opens {
                withAnimation(reduceMotion ? nil : .smooth(duration: 0.45)) { unlocked = true }
            }
        } label: {
            // While the pair is unlocked he rests looking away, until it is hidden again.
            CrosstopherView(face: .plate("tile"), expression: taps.face(unlocked: unlocked))
                .frame(width: 56, height: 56)
                .shadow(color: .black.opacity(ground.isDark ? 0.4 : 0.16), radius: 2, y: 2)
                .padding(.vertical, 8)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: Copy.settings.appearance.crosstopher))
        .accessibilityRemoveTraits(.isImage)
    }
}

/// VoiceOver's way to the long press: a named action on a hidden theme's row.
@available(iOS 17.0, macOS 14.0, *)
private struct HideAction: ViewModifier {
    let hidden: Bool
    let perform: () -> Void

    func body(content: Content) -> some View {
        if hidden {
            content.accessibilityAction(
                named: Text(verbatim: Copy.settings.appearance.hideHidden.confirm), perform)
        } else {
            content
        }
    }
}

/// A theme at a glance in one mode: its paper holding a corner of its board (three open
/// squares and a block on the lattice), in a rounded tile ringed by the current ground's
/// hairline.
@available(iOS 17.0, macOS 14.0, *)
struct ThemeSwatch: View {
    let paper: ThemePaper
    let rim: Color

    /// The tile and its board corner, points.
    static let size = CGSize(width: 56, height: 36)
    static let square: CGFloat = 8
    static let line: CGFloat = 1
    static let corner: CGFloat = 8

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: Self.corner, style: .continuous)
        let (s, l) = (Self.square, Self.line)
        ZStack {
            Color(rgb: paper.ground.canvas)
            Grid(horizontalSpacing: l, verticalSpacing: l) {
                GridRow {
                    Color(rgb: paper.board.cell)
                    Color(rgb: paper.board.block)
                }
                GridRow {
                    Color(rgb: paper.board.cell)
                    Color(rgb: paper.board.cell)
                }
            }
            .frame(width: 2 * s + l, height: 2 * s + l)
            .padding(l)
            .background(Color(rgb: paper.board.gridLine))
        }
        .frame(width: Self.size.width, height: Self.size.height)
        .clipShape(shape)
        .overlay(shape.strokeBorder(rim, lineWidth: 0.5))
        .accessibilityHidden(true)
    }
}

#Preview("Colours, Studio") {
    if #available(iOS 17.0, macOS 14.0, *) {
        NavigationStack {
            SettingsColorsPage()
        }
    }
}

#Preview("Colours, Crossy pink by day and OLED by night, at night") {
    if #available(iOS 17.0, macOS 14.0, *) {
        NavigationStack {
            SettingsColorsPage()
        }
        .environment(\.themeChoice, ThemeChoice(day: .pink, night: .oled))
        .preferredColorScheme(.dark)
    }
}
