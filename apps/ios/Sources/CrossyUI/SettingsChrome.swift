// The Settings tree's shared joinery (design/settings/UX.md: "Ledger. A native settings
// list."). Every page is a system grouped list dressed in the ground's paper tokens:
// the canvas behind, each group a `cell`-white card hairlined in `gridLine`, ink for
// what you read first and the number ink for explanations and footers. The list, its
// push chevrons, its separators, and its row highlight stay the system's own; only the
// colors are ours, and the chrome stays achromatic (the tint is ink). Every switch is
// the ink switch (`.toggleStyle(.ink)`, InkSwitch.swift): a system switch tinted ink
// hides its white knob on Observatory's bone track.

import CrossyDesign
import SwiftUI

/// The ground the Settings pages draw on: the chosen theme in the system's light or dark
/// (`\.gridGround`; ID-3: the mode is system-driven, so there is no Appearance row on iOS).
@available(iOS 17.0, macOS 14.0, *)
struct SettingsGround {
    let ground: GridGround

    init(_ ground: GridGround) {
        self.ground = ground
    }

    var canvas: Color { Color(rgb: ground.tokens.canvas) }
    var cell: Color { Color(rgb: ground.tokens.cell) }
    var ink: Color { Color(rgb: ground.tokens.ink) }
    var rule: Color { Color(rgb: ground.tokens.gridLine) }
    /// The quiet ink for explanations and footers (the number token, the app's one
    /// secondary voice).
    var explanation: Color { Color(rgb: ground.tokens.number) }
    /// The cursor's color on the trace and the swipe pad: the person's own roster color
    /// in this ground, as their cursor wears it in a room (people are the only color).
    func accent(_ color: IdentityColor) -> Color {
        Color(rgb: ground.isDark ? color.darkGround : color.lightGround)
    }
}

@available(iOS 17.0, macOS 14.0, *)
extension View {
    /// A Settings page's list: the system grouped style over the ground's canvas.
    func settingsList(_ g: SettingsGround) -> some View {
        self
            #if os(iOS)
                .listStyle(.insetGrouped)
            #else
                .listStyle(.inset)
            #endif
            .scrollContentBackground(.hidden)
            .background(g.canvas.ignoresSafeArea())
            .environment(\.defaultMinListRowHeight, 48)
    }

    /// One row of a Settings group: paper fill, the grid's hairline between rows.
    func settingsRow(_ g: SettingsGround) -> some View {
        self
            .listRowBackground(g.cell)
            .listRowSeparatorTint(g.rule)
    }

    /// A pushed page's title, large like the root (the mockups' grammar).
    func settingsPageTitle(_ title: String) -> some View {
        self
            .navigationTitle(title)
            #if os(iOS)
                .navigationBarTitleDisplayMode(.large)
            #endif
    }
}

/// A group footer in the list's own voice: the quiet ink, 13 pt, wrapping.
@available(iOS 17.0, macOS 14.0, *)
struct SettingsFooter: View {
    let text: String
    let g: SettingsGround

    var body: some View {
        Text(verbatim: text)
            .font(.footnote)
            .foregroundStyle(g.explanation)
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// An inline failure line under a row: the destructive tone, never silent, and read
/// out as static text (the arrival error voice).
@available(iOS 17.0, macOS 14.0, *)
struct SettingsErrorLine: View {
    let text: String

    var body: some View {
        Text(verbatim: text)
            .font(.footnote)
            .foregroundStyle(.red)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isStaticText)
    }
}

/// The two- or three-way choice the Solving page uses for both of its pickers, one
/// grammar so they read as siblings: the iOS segmented shape (a recessed track, the
/// selected segment lifted on paper), with an optional second line per segment for the
/// swipe pad's per-preset mark. Custom only because the system segmented control
/// cannot carry that second line; each segment keeps the button and selected traits.
@available(iOS 17.0, macOS 14.0, *)
struct SettingsSegments<Value: Hashable>: View {
    struct Option {
        let value: Value
        let label: String
        /// The second line ("Counts" / "Ignored"), nil for none.
        let mark: String?
        /// Whether the mark reads as a yes (ink) or a no (quiet).
        let markStrong: Bool

        init(_ value: Value, _ label: String, mark: String? = nil, markStrong: Bool = false) {
            self.value = value
            self.label = label
            self.mark = mark
            self.markStrong = markStrong
        }
    }

    /// The control's name, spoken for the group (the segments keep their own labels).
    let label: String
    let options: [Option]
    @Binding var selection: Value
    /// Reserve the second line's height even before any mark arrives, so the first
    /// swipe on the pad never shifts the page.
    var reservesMarks = false
    let g: SettingsGround

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var height: CGFloat { reservesMarks ? 50 : 40 }

    var body: some View {
        HStack(spacing: 3) {
            ForEach(options.indices, id: \.self) { i in
                segment(options[i])
            }
        }
        .padding(3)
        .background(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .fill(g.ink.opacity(g.ground.isDark ? 0.10 : 0.06)))
        .accessibilityElement(children: .contain)
        .accessibilityLabel(Text(verbatim: label))
    }

    private func segment(_ option: Option) -> some View {
        let selected = option.value == selection
        return Button {
            withAnimation(reduceMotion ? nil : .snappy(duration: 0.2)) {
                selection = option.value
            }
        } label: {
            VStack(spacing: 1) {
                Text(verbatim: option.label)
                    .font(.system(size: 14, weight: selected ? .semibold : .regular))
                    .foregroundStyle(selected ? g.ink : g.explanation)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                if let mark = option.mark {
                    Text(verbatim: mark)
                        .font(.system(size: 11, weight: .medium))
                        .foregroundStyle(option.markStrong ? g.ink : g.explanation)
                        .transition(.opacity)
                }
            }
            .frame(maxWidth: .infinity)
            .frame(height: height)
            .background {
                if selected {
                    RoundedRectangle(cornerRadius: 9, style: .continuous)
                        .fill(g.cell)
                        .shadow(color: .black.opacity(0.12), radius: 1.5, y: 1)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: option.label))
        .accessibilityValue(Text(verbatim: option.mark ?? ""))
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}
