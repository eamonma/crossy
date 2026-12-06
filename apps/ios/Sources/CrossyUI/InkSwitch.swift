// The app's switch (apps/ios/DESIGN.md §5, "The switch"; owner, 2026-12-06: "why are
// the switches white in the settings?"). Chrome is achromatic, so a switch is ink, not
// system green. A system Toggle can take ink as its tint, but its knob is always white:
// on Observatory, whose ink is bone, an on switch was a white knob on a white track
// (1.1:1), and its off track sat at 1.3:1 on Studio's white card. Neither can be tuned
// through the public API, so the switch is drawn here from SwitchTokens: on is an ink
// track with a knob in the card's own surface, off a faint track with a muted knob.
//
// Everything else stays the system's. Metrics are the system switch's own for the OS it
// runs on (iOS 26 and later: a 63 x 28 track, a 37 x 24 capsule knob; before: 51 x 31, a
// 27 pt round knob), the knob widens under the finger and slides on a spring, and the
// accessibility element IS a system switch (`accessibilityRepresentation`), so
// VoiceOver, Voice Control and Switch Control see the switch trait, its on or off value,
// and the row's title and explanation as its label. Reduce Motion trades the spring for
// a short ease; Increase Contrast firms the off state (SwitchTokens); "On/Off Labels"
// draws the system's I and O. A disabled switch dims like the system's.

import CrossyDesign
import SwiftUI

#if os(iOS)
    import UIKit
#endif

/// The ink switch, for every switch in the app: `.toggleStyle(.ink)`.
@available(iOS 17.0, macOS 14.0, *)
public struct InkSwitchStyle: ToggleStyle {
    public init() {}

    public func makeBody(configuration: Configuration) -> some View {
        InkSwitchRow(configuration: configuration)
    }
}

@available(iOS 17.0, macOS 14.0, *)
extension ToggleStyle where Self == InkSwitchStyle {
    /// The ink switch (InkSwitch.swift): ink on, a faint track off, on both grounds.
    public static var ink: InkSwitchStyle { InkSwitchStyle() }
}

/// The system switch's geometry, per OS generation.
struct InkSwitchMetrics: Equatable {
    let track: CGSize
    let knob: CGSize
    /// How much wider the knob grows while pressed.
    let pressStretch: CGFloat

    var inset: CGFloat { (track.height - knob.height) / 2 }

    /// iOS 26 and later: the Liquid Glass switch's 63 x 28 track and capsule knob.
    static let glass = InkSwitchMetrics(
        track: CGSize(width: 63, height: 28), knob: CGSize(width: 37, height: 24),
        pressStretch: 8)
    /// iOS 18 through 25: the classic 51 x 31 track and 27 pt round knob.
    static let classic = InkSwitchMetrics(
        track: CGSize(width: 51, height: 31), knob: CGSize(width: 27, height: 27),
        pressStretch: 7)

    static var current: InkSwitchMetrics {
        #if os(iOS)
            if #available(iOS 26.0, *) { return .glass }
        #endif
        return .classic
    }

    /// The knob's frame in the track's space: resting at its side, widened toward the
    /// travel while pressed.
    func knobFrame(isOn: Bool, pressed: Bool) -> CGRect {
        let width = knob.width + (pressed ? pressStretch : 0)
        let x = isOn ? track.width - inset - width : inset
        return CGRect(x: x, y: inset, width: width, height: knob.height)
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct InkSwitchRow: View {
    let configuration: ToggleStyleConfiguration

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            configuration.label
                .frame(maxWidth: .infinity, alignment: .leading)
            InkSwitchControl(isOn: configuration.$isOn)
        }
        // The accessibility element is a real system switch: the switch trait, the
        // on/off value, activation, Switch Control and Voice Control, all the system's.
        .accessibilityRepresentation {
            Toggle(isOn: configuration.$isOn) { configuration.label }
                .toggleStyle(.switch)
        }
    }
}

@available(iOS 17.0, macOS 14.0, *)
private struct InkSwitchControl: View {
    @Binding var isOn: Bool

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.colorSchemeContrast) private var colorSchemeContrast
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.isEnabled) private var isEnabled
    @State private var showsOnOffLabels = InkSwitchControl.systemOnOffLabels

    private var metrics: InkSwitchMetrics { .current }

    private var tokens: SwitchTokens {
        SwitchTokens.make(
            colorScheme == .dark ? Ground.observatory : Ground.studio,
            increasedContrast: colorSchemeContrast == .increased)
    }

    /// The system's spring for the knob's travel; a short ease under Reduce Motion.
    private var travel: Animation {
        reduceMotion ? .easeOut(duration: 0.12) : .spring(response: 0.32, dampingFraction: 0.78)
    }

    var body: some View {
        Button {
            withAnimation(travel) { isOn.toggle() }
        } label: {
            EmptyView()
        }
        .buttonStyle(
            InkSwitchFace(
                isOn: isOn, metrics: metrics, tokens: tokens, showsOnOffLabels: showsOnOffLabels,
                travel: travel)
        )
        .opacity(isEnabled ? 1 : 0.45)
        .sensoryFeedback(.selection, trigger: isOn)
        #if os(iOS)
            .onReceive(
                NotificationCenter.default.publisher(
                    for: UIAccessibility.onOffSwitchLabelsDidChangeNotification)
            ) { _ in showsOnOffLabels = Self.systemOnOffLabels }
        #endif
    }

    private static var systemOnOffLabels: Bool {
        #if os(iOS)
            return UIAccessibility.isOnOffSwitchLabelsEnabled
        #else
            return false
        #endif
    }
}

/// The drawn switch. A ButtonStyle so the knob can read the press and widen under the
/// finger, the way the system's does, while the Button keeps List scrolling and taps the
/// system's own.
@available(iOS 17.0, macOS 14.0, *)
private struct InkSwitchFace: ButtonStyle {
    let isOn: Bool
    let metrics: InkSwitchMetrics
    let tokens: SwitchTokens
    let showsOnOffLabels: Bool
    let travel: Animation

    func makeBody(configuration: Configuration) -> some View {
        let knob = metrics.knobFrame(isOn: isOn, pressed: configuration.isPressed)
        let track = metrics.track
        return ZStack(alignment: .topLeading) {
            Capsule()
                .fill(Color(rgb: isOn ? tokens.onTrack : tokens.offTrack))
            if showsOnOffLabels { onOffGlyph }
            Capsule()
                .fill(Color(rgb: isOn ? tokens.onKnob : tokens.offKnob))
                .shadow(color: .black.opacity(0.14), radius: 1.5, y: 1)
                .frame(width: knob.width, height: knob.height)
                .offset(x: knob.minX, y: knob.minY)
        }
        .frame(width: track.width, height: track.height)
        .animation(travel, value: isOn)
        .animation(travel, value: configuration.isPressed)
        // The system switch's touch target, taller than the track.
        .frame(minHeight: 44)
        .contentShape(Rectangle())
    }

    /// The system's On/Off Labels: a bar on the on side, a ring on the off side, each in
    /// the knob's tone, in the half of the track the knob leaves open.
    private var onOffGlyph: some View {
        let open = metrics.track.width - metrics.knob.width - metrics.inset * 2
        let centre = isOn ? metrics.inset + open / 2 : metrics.track.width - metrics.inset - open / 2
        return Group {
            if isOn {
                Capsule()
                    .fill(Color(rgb: tokens.onKnob))
                    .frame(width: 1.5, height: 10)
            } else {
                Circle()
                    .strokeBorder(Color(rgb: tokens.offKnob), lineWidth: 1.5)
                    .frame(width: 9, height: 9)
            }
        }
        .frame(width: 12, height: metrics.track.height)
        .offset(x: centre - 6)
    }
}
