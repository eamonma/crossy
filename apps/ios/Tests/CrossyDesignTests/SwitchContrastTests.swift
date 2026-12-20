import XCTest

@testable import CrossyDesign

// The switch every Settings row wears (owner, 2026-12-06: "why are the switches white in
// the settings?"). Chrome stays achromatic, so the switch is ink, never system green; but
// the system knob is always white, and on Observatory ink is bone, so an on switch was a
// white knob on a white track. The tokens below give each state its own knob, and these
// floors keep both states legible at a glance on both grounds (ID-6). Contrast is WCAG
// 2.x; the faint off track is ink over the card, composited the way `.opacity` lands.

final class SwitchContrastTests: XCTestCase {
    /// Every theme's surfaces in each mode it offers (Themes.swift): Studio's two first.
    private let grounds: [(String, GroundTokens)] = Theme.all.flatMap { theme in
        theme.offeredPapers.map { ("\(theme.id) \($0.mode.rawValue)", $0.paper.ground) }
    }

    func test_onSwitch_isAnInkTrackWithASurfaceKnob_ID6() {
        for (name, ground) in grounds {
            let s = SwitchTokens.make(ground)
            XCTAssertEqual(s.onTrack, ground.ink, "\(name): the on track is ink")
            XCTAssertEqual(s.onKnob, ground.cell, "\(name): the on knob is the surface")
            XCTAssertEqual(s.card, ground.cell, "\(name): switches sit on the card")
        }
    }

    func test_knobStandsOffItsTrackAtLeast3To1_inBothStates_onEveryGround_ID6() {
        for (name, ground) in grounds {
            for contrast in [false, true] {
                let s = SwitchTokens.make(ground, increasedContrast: contrast)
                XCTAssertGreaterThanOrEqual(
                    s.onKnob.contrast(with: s.onTrack), 3, "\(name) ic=\(contrast): on knob")
                XCTAssertGreaterThanOrEqual(
                    s.offKnob.contrast(with: s.offTrack), 3, "\(name) ic=\(contrast): off knob")
            }
        }
    }

    func test_trackStandsOffTheCard_1_5To1Off_3To1On_onEveryGround_ID6() {
        for (name, ground) in grounds {
            for contrast in [false, true] {
                let s = SwitchTokens.make(ground, increasedContrast: contrast)
                XCTAssertGreaterThanOrEqual(
                    s.offTrack.contrast(with: s.card), 1.5, "\(name) ic=\(contrast): off track")
                XCTAssertGreaterThanOrEqual(
                    s.onTrack.contrast(with: s.card), 3, "\(name) ic=\(contrast): on track")
            }
        }
    }

    func test_onAndOffReadApart_theOnTrackOutweighsTheOffTrack_ID6() {
        // State must not hang on the knob's side alone: the on track is the strong
        // object on the card and the off track the quiet one.
        for (name, ground) in grounds {
            let s = SwitchTokens.make(ground)
            XCTAssertGreaterThan(
                s.onTrack.contrast(with: s.card), s.offTrack.contrast(with: s.card) * 3,
                "\(name): on is the loud state")
        }
    }

    func test_increasedContrast_strengthensTheOffState_ID6() {
        for (name, ground) in grounds {
            let standard = SwitchTokens.make(ground)
            let firm = SwitchTokens.make(ground, increasedContrast: true)
            XCTAssertGreaterThan(
                firm.offTrack.contrast(with: firm.card),
                standard.offTrack.contrast(with: standard.card), "\(name): off track")
            XCTAssertGreaterThan(
                firm.offKnob.contrast(with: firm.offTrack),
                standard.offKnob.contrast(with: standard.offTrack), "\(name): off knob")
            XCTAssertEqual(firm.onTrack, standard.onTrack, "\(name): on is already ink")
        }
    }

    func test_switchTokens_stayAchromatic_ID6() {
        // Color is for people: every tone is the ground's own ink over its own card, so the
        // switch carries no hue the ground does not. On Studio that is a grey; a theme's tinted
        // card (vectors/themes) may lend its knob its own tint, never more.
        func spread(_ tone: CrossyDesign.RGBColor) -> Int {
            Int(max(tone.red, tone.green, tone.blue)) - Int(min(tone.red, tone.green, tone.blue))
        }
        for (name, ground) in grounds {
            let allowed = max(12, spread(ground.cell), spread(ground.ink))
            for contrast in [false, true] {
                let s = SwitchTokens.make(ground, increasedContrast: contrast)
                for tone in [s.onTrack, s.onKnob, s.offTrack, s.offKnob] {
                    XCTAssertLessThanOrEqual(
                        spread(tone), allowed, "\(name): \(tone.hexString) adds a hue")
                }
            }
        }
        for (name, ground) in grounds.prefix(2) {
            XCTAssertLessThanOrEqual(
                max(12, spread(ground.cell), spread(ground.ink)), 12, "\(name): Studio is grey")
        }
    }
}
