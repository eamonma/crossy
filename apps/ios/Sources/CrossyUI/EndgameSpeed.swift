// The play's speed (design/post-game/ENDGAME-SURFACE.md section 2.6) and the stamp's words
// (sections 2.5 and 3). Pure apart from the remembered choice, which takes its UserDefaults.
//
// A tap on the control steps up one of five speeds, round to the slowest after the fastest. A
// still touch on the board or the page during play, or while a word replays, holds the play at
// twice the chosen speed, never past 4x, for as long as it lasts. Speed scales play seconds
// (keystrokes, beats, glides, the time left, a word's replay); what is read stays in wall seconds.

import CrossyCopy
import Foundation

public enum EndgameSpeed {
    /// SPEEDS: the control's steps, in the order a tap walks them.
    public static let steps: [Double] = [0.5, 0.75, 1, 1.5, 2]
    /// Until the viewer changes it.
    public static let standard = 1.0
    /// HOLD: the most a hold may reach.
    public static let most = 4.0
    /// Where the choice is remembered on the device.
    public static let key = "endgame.play.speed"

    /// The step a tap moves to: up one, round to the slowest after the fastest.
    public static func next(after s: Double) -> Double {
        steps.first { $0 > s + 1e-9 } ?? steps[0]
    }

    /// A hold plays at twice the chosen speed, never past `most`.
    public static func boosted(_ chosen: Double) -> Double { min(most, chosen * 2) }

    /// What the control reads: the chosen speed, or twice it while a finger holds. Quiet only at
    /// an unheld 1x; a hold is full ink whatever it comes to.
    public static func reading(chosen: Double, held: Bool) -> (speed: Double, quiet: Bool) {
        held ? (boosted(chosen), false) : (chosen, abs(chosen - standard) < 1e-9)
    }

    /// "1.5×": the rate as the locale writes a decimal, in `endgame.play.speedValue`.
    public static func label(_ s: Double, locale: Locale = .current) -> String {
        let number = s.formatted(.number.precision(.fractionLength(0...2)).locale(locale))
        return Copy.endgame.play.speedValue(speed: number)
    }

    /// The widest step's label, for a slot that never changes width.
    public static func widest(locale: Locale = .current) -> String {
        (steps + [most]).map { label($0, locale: locale) }.max { $0.count < $1.count } ?? label(1)
    }

    /// What a screen reader says for the control: "Playback speed" and its value, "1.5×", or
    /// "Playing at 2×" while a hold lasts. A value, so a swipe that steps it says the new one.
    public static func spoken(chosen: Double, held: Bool, locale: Locale = .current)
        -> (label: String, value: String)
    {
        (
            Copy.endgame.play.speed,
            held
                ? Copy.endgame.play.boosted(speed: label(boosted(chosen), locale: locale))
                : label(chosen, locale: locale)
        )
    }

    /// A screen reader's swipe: one step up or down, stopping at either end. A hold is no gesture
    /// a screen reader can make, so this is its way to 2x.
    public static func adjusted(_ s: Double, by delta: Int) -> Double {
        if delta > 0 { return steps.first { $0 > s + 1e-9 } ?? steps[steps.count - 1] }
        if delta < 0 { return steps.last { $0 < s - 1e-9 } ?? steps[0] }
        return s
    }

    /// The remembered choice; 1x until changed, and 1x for anything that is not a step.
    public static func stored(_ defaults: UserDefaults = .standard) -> Double {
        guard let value = defaults.object(forKey: key) as? Double,
            steps.contains(where: { abs($0 - value) < 1e-9 })
        else { return standard }
        return value
    }

    public static func store(_ s: Double, _ defaults: UserDefaults = .standard) {
        defaults.set(s, forKey: key)
    }
}

/// The "+M:SS" stamp a beat wears, and what a screen reader says for it. Floored to the second,
/// never under one: the digits and the words agree.
public enum EndgameStamp {
    public static func text(_ seconds: Double) -> String {
        Copy.endgame.play.stamp(time: EndgameSentences.spanDigits(seconds))
    }

    /// "Skipped 2 minutes 40 seconds of quiet": each unit said only when there is one of it. A
    /// gap is under 30 minutes on the active clock (D29), so there are no hours.
    public static func spoken(_ seconds: Double) -> String {
        let total = max(1, Int(seconds.rounded(.down)))
        let minutes = total / 60
        let rest = total % 60
        let span: String
        switch (minutes, rest) {
        case (0, _): span = Copy.endgame.play.cutSeconds(count: rest)
        case (_, 0): span = Copy.endgame.play.cutMinutes(count: minutes)
        default:
            span = Copy.endgame.play.cutSpan(
                minutes: Copy.endgame.play.cutMinutes(count: minutes),
                seconds: Copy.endgame.play.cutSeconds(count: rest))
        }
        return Copy.endgame.play.cut(span: span)
    }
}
