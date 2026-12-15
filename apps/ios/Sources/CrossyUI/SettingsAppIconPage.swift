// Settings > App icon (iOS only): choosing a room for Crosstopher. Not a list of rows: the icons
// stand on the page's canvas the way they stand on a Home Screen, at their true shape (the
// continuous rounded square) and large, two to a row, each with its name under it. The default
// comes first. The icon showing now wears a check: a small ink disc on its lower trailing corner,
// cut out of the canvas by a rim of it. Nothing travels between tiles: the old check shrinks away
// and the new one springs in, in place; under Reduce Motion they fade instead (owner ruling
// 2026-12-15, over a ring that glided across the grid).
//
// A tap asks iOS for the change, and iOS answers with its own alert ("You have changed the icon
// for Crossy"). The page adds nothing over it: no toast, no confirmation, and a tap on the icon
// already showing does nothing, so the alert never appears for no change. If iOS refuses, the
// check goes back and one line says so (AppIconStore).
//
// The pictures are CrossyUI's preview catalog (AppIconCatalog), light and dark, so the page shows
// what the Home Screen shows in this appearance.

import CrossyCopy
import CrossyDesign
import SwiftUI

@available(iOS 17.0, macOS 14.0, *)
struct SettingsAppIconPage: View {
    let store: AppIconStore

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    private var g: SettingsGround { SettingsGround(colorScheme) }

    /// Two to a row; one at the accessibility text sizes, where a name needs the width.
    private var columns: [GridItem] {
        let count = dynamicTypeSize.isAccessibilitySize ? 1 : 2
        return Array(
            repeating: GridItem(.flexible(), spacing: AppIconTileMetrics.columnGap, alignment: .top),
            count: count)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 28) {
                LazyVGrid(columns: columns, spacing: AppIconTileMetrics.rowGap) {
                    ForEach(AppIconCatalog.all) { choice in
                        tile(choice)
                    }
                }
                .frame(maxWidth: dynamicTypeSize.isAccessibilitySize ? 260 : nil)
                .frame(maxWidth: .infinity)
                .animation(
                    reduceMotion
                        ? .easeOut(duration: 0.2) : .spring(duration: 0.3, bounce: 0.2),
                    value: store.current)

                VStack(alignment: .leading, spacing: 8) {
                    if store.failed {
                        SettingsErrorLine(text: Copy.settings.appIcon.error)
                    }
                    SettingsFooter(text: Copy.settings.appIcon.footer, g: g)
                }
                .padding(.horizontal, 4)
            }
            .padding(.horizontal, AppIconTileMetrics.margin)
            .padding(.top, 12)
            .padding(.bottom, 32)
        }
        .background(g.canvas.ignoresSafeArea())
        .settingsPageTitle(Copy.settings.appIcon.title)
        .sensoryFeedback(.selection, trigger: store.current)
    }

    private func tile(_ choice: AppIconChoice) -> some View {
        let selected = choice == store.current
        return Button {
            Task { await store.choose(choice) }
        } label: {
            VStack(spacing: 14) {
                AppIconPicture(choice: choice, dark: g.ground.isDark)
                    .overlay(alignment: .bottomTrailing) {
                        if selected {
                            AppIconCheck(g: g)
                                .transition(
                                    reduceMotion
                                        ? .opacity : .scale(scale: 0.6).combined(with: .opacity))
                        }
                    }
                Text(verbatim: choice.name)
                    .font(.system(.subheadline, weight: .medium))
                    .foregroundStyle(g.ink)
                    .multilineTextAlignment(.center)
                    .lineLimit(2)
            }
            .padding(AppIconTileMetrics.checkOverhang)
            .contentShape(Rectangle())
        }
        .buttonStyle(AppIconPressStyle(reduceMotion: reduceMotion))
        // One element per icon: the button, named, the current one selected. The picture is
        // hidden from VoiceOver, so the name is not read twice.
        .accessibilityLabel(Text(verbatim: choice.name))
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

/// The mark on the icon showing now: an ink disc with a canvas check, ringed in canvas so it
/// reads apart from any art under it. It hangs just past the icon's lower trailing corner.
@available(iOS 17.0, macOS 14.0, *)
struct AppIconCheck: View {
    let g: SettingsGround

    var body: some View {
        let m = AppIconTileMetrics.self
        ZStack {
            Circle().fill(g.canvas)
            Circle().fill(g.ink).padding(m.checkRim)
            Image(systemName: "checkmark")
                .font(.system(size: m.checkGlyph, weight: .bold))
                .foregroundStyle(g.canvas)
        }
        .frame(width: m.checkDiameter + 2 * m.checkRim, height: m.checkDiameter + 2 * m.checkRim)
        .offset(x: m.checkOverhang, y: m.checkOverhang)
        .accessibilityHidden(true)
    }
}

/// The selector's dimensions, points.
enum AppIconTileMetrics {
    static let margin: CGFloat = 16
    static let columnGap: CGFloat = 12
    static let rowGap: CGFloat = 20
    /// The check's ink disc, its canvas rim, and the glyph inside.
    static let checkDiameter: CGFloat = 28
    static let checkRim: CGFloat = 2.5
    static let checkGlyph: CGFloat = 13
    /// How far the check hangs past the icon's corner, and the room kept around each picture
    /// for it, so a check never touches a neighbour.
    static let checkOverhang: CGFloat = 6
    /// The Home Screen's corner: a continuous corner at this fraction of the side.
    static let cornerFraction: CGFloat = 0.2237
}

/// The Home Screen's icon shape: a continuous rounded square. `outset` grows the radius by that
/// much over the icon's, for a shape drawn that far outside it, so corners stay concentric.
struct AppIconShape: InsettableShape {
    var outset: CGFloat = 0
    var inset: CGFloat = 0

    func path(in rect: CGRect) -> Path {
        let r = rect.insetBy(dx: inset, dy: inset)
        let iconSide = min(rect.width, rect.height) - 2 * outset
        let radius = max(0, iconSide * AppIconTileMetrics.cornerFraction + outset - inset)
        return RoundedRectangle(cornerRadius: radius, style: .continuous).path(in: r)
    }

    func inset(by amount: CGFloat) -> AppIconShape {
        AppIconShape(outset: outset, inset: inset + amount)
    }
}

/// One icon at its true shape: the preview picture clipped to the Home Screen's corner, a
/// hairline edge so a bone icon holds its outline on the bone canvas, and a soft lift.
@available(iOS 17.0, macOS 14.0, *)
struct AppIconPicture: View {
    let choice: AppIconChoice
    let dark: Bool
    /// The soft lift under a selector tile; a row's small picture sits flat.
    var lifted = true

    var body: some View {
        Image(choice.previewAssetName, bundle: AppIconCatalog.bundle)
            .resizable()
            .interpolation(.high)
            .aspectRatio(1, contentMode: .fit)
            .clipShape(AppIconShape())
            .overlay {
                AppIconShape()
                    .strokeBorder(
                        dark ? Color.white.opacity(0.12) : Color.black.opacity(0.08),
                        lineWidth: 0.5)
            }
            .shadow(color: .black.opacity(lifted && !dark ? 0.06 : 0), radius: 1, y: 1)
            .shadow(color: .black.opacity(lifted ? (dark ? 0.35 : 0.10) : 0), radius: 10, y: 6)
            .accessibilityHidden(true)
    }
}

/// The press: a slight sink on the tile, or a dim under Reduce Motion.
private struct AppIconPressStyle: ButtonStyle {
    let reduceMotion: Bool

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.97 : 1)
            .opacity(configuration.isPressed && reduceMotion ? 0.7 : 1)
            .animation(.easeOut(duration: 0.15), value: configuration.isPressed)
    }
}

// MARK: - Previews

@available(iOS 17.0, macOS 14.0, *)
@MainActor
private final class PreviewIconPort: AppIconPort {
    var alternateIconName: String? = "AppIcon-Orbit"
    var supportsAlternateIcons: Bool { true }
    func setAlternateIconName(_ name: String?) async throws { alternateIconName = name }
}

#Preview("App icon, Studio") {
    if #available(iOS 17.0, macOS 14.0, *) {
        NavigationStack {
            SettingsAppIconPage(store: AppIconStore(port: PreviewIconPort()))
        }
    }
}

#Preview("App icon, Observatory") {
    if #available(iOS 17.0, macOS 14.0, *) {
        NavigationStack {
            SettingsAppIconPage(store: AppIconStore(port: PreviewIconPort()))
        }
        .preferredColorScheme(.dark)
    }
}
