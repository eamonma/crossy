// The switch's paint (apps/ios/DESIGN.md §5, "The switch"; owner, 2026-12-06: "why are
// the switches white in the settings?"). Chrome is achromatic, so a switch is ink, never
// system green. The system knob is always white, and Observatory's ink is bone, so a
// tinted system switch drew a white knob on a white track. These tokens give each state
// its own knob, the Android twin's grammar (SettingsSolvingPage.kt `SolvingSwitch`):
//
// - On: an ink track, a knob in the card's own surface (dark on bone at night, white on
//   ink by day).
// - Off: a faint track of ink over the card, a muted knob of deeper ink over the card.
//
// Every tone is the ground's ink laid over its card, so a surface retune carries the
// switch with it. Floors (SwitchContrastTests): knob to track 3:1 in both states, track
// to card 1.5:1 off and 3:1 on. Under Increase Contrast the off state firms up.

/// One ground's switch, in both states.
public struct SwitchTokens: Hashable, Sendable {
    /// The surface the switch sits on (every Settings row is the ground's `cell`).
    public let card: RGBColor
    public let onTrack: RGBColor
    public let onKnob: RGBColor
    public let offTrack: RGBColor
    public let offKnob: RGBColor

    /// How far toward ink the off track and off knob sit over the card. Studio needs a
    /// deeper coat than Observatory for the same separation: white paper is a long way
    /// from the 1.5:1 floor.
    struct OffCoats: Equatable {
        let track: Double
        let knob: Double
    }

    static func offCoats(dark: Bool, increasedContrast: Bool) -> OffCoats {
        switch (dark, increasedContrast) {
        case (false, false): return OffCoats(track: 0.22, knob: 0.70)  // 1.59:1, 4.0:1
        case (false, true): return OffCoats(track: 0.30, knob: 0.82)  // 1.92:1, 5.1:1
        case (true, false): return OffCoats(track: 0.18, knob: 0.60)  // 1.69:1, 3.4:1
        case (true, true): return OffCoats(track: 0.26, knob: 0.80)  // 2.17:1, 4.1:1
        }
    }

    /// The switch for a ground. A ground is dark when its ink is the lighter of the pair.
    public static func make(_ ground: GroundTokens, increasedContrast: Bool = false)
        -> SwitchTokens
    {
        let card = ground.cell
        let ink = ground.ink
        let dark = ink.relativeLuminance > card.relativeLuminance
        let coats = offCoats(dark: dark, increasedContrast: increasedContrast)
        return SwitchTokens(
            card: card,
            onTrack: ink,
            onKnob: card,
            offTrack: card.mixed(toward: ink, amount: coats.track),
            offKnob: card.mixed(toward: ink, amount: coats.knob))
    }
}
