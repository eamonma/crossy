// Settings > Colors: the looks this app carries (Themes.swift, vectors/themes), one row each,
// the current one checked. Each row leads with its swatch: the theme's paper by day and by
// night side by side, a corner of the board on each (three open squares and a block on the
// canvas), so the choice is visible before it is made. A tap writes the theme's id to this
// device (ThemePreference) and every screen repaints at once, this page first; the system
// still picks light or dark (the footer says so).

import CrossyCopy
import CrossyDesign
import SwiftUI

@available(iOS 17.0, macOS 14.0, *)
struct SettingsColorsPage: View {
    @AppStorage(ThemePreference.key) private var themeID = Theme.studio.id
    @Environment(\.gridGround) private var ground

    private var g: SettingsGround { SettingsGround(ground) }
    private var current: Theme { Theme.resolve(id: themeID) }

    var body: some View {
        List {
            Section {
                ForEach(Theme.all) { theme in
                    row(theme)
                }
            } footer: {
                SettingsFooter(text: Copy.settings.appearance.colorsFooter, g: g)
            }
        }
        .settingsList(g)
        .settingsPageTitle(Copy.settings.appearance.palette)
        .sensoryFeedback(.selection, trigger: themeID)
    }

    private func row(_ theme: Theme) -> some View {
        let selected = theme == current
        return Button {
            themeID = theme.id
        } label: {
            HStack(spacing: 14) {
                ThemeSwatch(theme: theme, rim: g.rule)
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
        }
        .buttonStyle(.plain)
        .settingsRow(g)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: theme.name))
        .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
    }
}

/// A theme at a glance: its day paper and its night paper side by side, each holding a corner
/// of its board (three open squares and a block on the lattice), in one continuous rounded
/// tile ringed by the current ground's hairline.
@available(iOS 17.0, macOS 14.0, *)
struct ThemeSwatch: View {
    let theme: Theme
    let rim: Color

    /// The tile and its board corner, points.
    static let size = CGSize(width: 56, height: 36)
    static let square: CGFloat = 8
    static let line: CGFloat = 1
    static let corner: CGFloat = 8

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: Self.corner, style: .continuous)
        HStack(spacing: 0) {
            half(theme.light)
            half(theme.dark)
        }
        .frame(width: Self.size.width, height: Self.size.height)
        .clipShape(shape)
        .overlay(shape.strokeBorder(rim, lineWidth: 0.5))
        .accessibilityHidden(true)
    }

    private func half(_ paper: ThemePaper) -> some View {
        let (s, l) = (Self.square, Self.line)
        return ZStack {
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
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

#Preview("Colors, Studio") {
    if #available(iOS 17.0, macOS 14.0, *) {
        NavigationStack {
            SettingsColorsPage()
        }
    }
}

#Preview("Colors, Crossy pink at night") {
    if #available(iOS 17.0, macOS 14.0, *) {
        NavigationStack {
            SettingsColorsPage()
        }
        .environment(\.crossyTheme, .pink)
        .preferredColorScheme(.dark)
    }
}
