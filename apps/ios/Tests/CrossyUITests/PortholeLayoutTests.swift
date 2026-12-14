// Welcome's Porthole (docs/design/brand.md, 2026-12-14): his portrait behind a round window, the
// ways in as round keys set into the window's lower rim, the wordmark under them, Privacy and Terms
// at the foot. These hold where things sit, on a 17e and a Pro Max, from the default text size to
// the largest accessibility size, and what VoiceOver reads, in which order.

import CrossyCopy
import XCTest

@testable import CrossyUI

final class PortholeLayoutTests: XCTestCase {
    /// The phones Welcome is judged on: points and safe areas.
    static let phones: [(String, CGSize, CGFloat, CGFloat)] = [
        ("17e", CGSize(width: 390, height: 844), 47, 34),
        ("Pro Max", CGSize(width: 440, height: 956), 62, 34),
    ]
    /// The key's size at the default text size, and at the largest accessibility size (its cap).
    static let keySizes: [CGFloat] = [PortholeLayout.baseKey, PortholeLayout.maxKey]

    private func layouts() -> [(String, PortholeLayout, CGSize, CGFloat, CGFloat)] {
        var out: [(String, PortholeLayout, CGSize, CGFloat, CGFloat)] = []
        for (name, size, top, bottom) in Self.phones {
            for key in Self.keySizes {
                out.append((
                    "\(name) key \(key)",
                    PortholeLayout.make(size: size, top: top, bottom: bottom, key: key),
                    size, top, bottom
                ))
            }
        }
        return out
    }

    func test_theWindowIsARoundWindowAcrossThePhone_centredAboveTheMiddle() {
        for (tag, l, size, top, bottom) in layouts() {
            XCTAssertEqual(l.window.width, l.window.height, tag)
            XCTAssertEqual(l.window.midX, size.width / 2, accuracy: 0.001, tag)
            // 28 pt of wall each side on a phone, never more than half the screen tall.
            XCTAssertEqual(l.window.width, min(size.width - 56, (size.height - top - bottom) / 2), tag)
            XCTAssertLessThan(l.window.midY, top + (size.height - top - bottom) / 2, tag)
            XCTAssertGreaterThan(l.window.minY, top, tag)
        }
    }

    func test_theKeysSitOnTheRim_appleAtTheFoot_theOthersFortyDegreesEitherSide() {
        for (tag, l, _, _, _) in layouts() {
            let c = CGPoint(x: l.window.midX, y: l.window.midY)
            let r = l.window.width / 2
            for key in PortholeLayout.Key.allCases {
                let p = l.centre(key)
                XCTAssertEqual(hypot(p.x - c.x, p.y - c.y), r, accuracy: 0.001, "\(tag) \(key)")
            }
            XCTAssertEqual(l.centre(.apple).x, c.x, accuracy: 0.001, tag)
            XCTAssertEqual(l.centre(.apple).y, c.y + r, accuracy: 0.001, tag)
            let spread = 40.0 * Double.pi / 180
            XCTAssertEqual(l.centre(.discord).x, c.x + r * sin(spread), accuracy: 0.001, tag)
            XCTAssertEqual(l.centre(.anotherWay).x, c.x - r * sin(spread), accuracy: 0.001, tag)
        }
    }

    /// Apple is never smaller than another sign-in button (HIG, Sign in with Apple: "Make a Sign
    /// in with Apple button no smaller than other sign-in buttons"), and every key is a 44 pt
    /// target at least.
    func test_appleIsTheLargestKey_andEveryKeyIsA44PointTarget() {
        for (tag, l, _, _, _) in layouts() {
            for key in PortholeLayout.Key.allCases {
                XCTAssertLessThanOrEqual(l.size(key), l.size(.apple), "\(tag) \(key)")
                XCTAssertGreaterThanOrEqual(l.size(key), 44, "\(tag) \(key)")
            }
        }
    }

    /// Neighbouring keys never touch, rings included, even at the largest text size.
    func test_theKeysNeverOverlap() {
        for (tag, l, _, _, _) in layouts() {
            for (a, b) in [(PortholeLayout.Key.anotherWay, PortholeLayout.Key.apple), (.apple, .discord)] {
                let gap = hypot(l.centre(a).x - l.centre(b).x, l.centre(a).y - l.centre(b).y)
                let reach = (l.size(a) + l.size(b)) / 2 + 2 * PortholeLayout.ring
                XCTAssertGreaterThan(gap, reach, "\(tag) \(a) \(b)")
            }
        }
    }

    /// Top to bottom: the window, the keys, the name, then Privacy and Terms above the home
    /// indicator.
    func test_theNameSitsUnderTheKeys_andTheLegalLinksAtTheFoot() {
        for (tag, l, size, _, bottom) in layouts() {
            let keysFoot = l.centre(.apple).y + l.size(.apple) / 2 + PortholeLayout.ring
            XCTAssertGreaterThan(l.wordmarkTop, keysFoot, tag)
            XCTAssertGreaterThan(l.legalCentre.y, l.wordmarkTop + 40, tag)
            XCTAssertLessThan(l.legalCentre.y, size.height - bottom, tag)
        }
    }

    // MARK: - VoiceOver

    /// The name is the heading; then the keys, Apple first; then the legal links.
    func test_voiceOverReadsTheKeysInOrder_appleFirst() {
        XCTAssertEqual(PortholeLayout.Key.allCases, [.apple, .discord, .anotherWay])
        let priorities = PortholeLayout.Key.allCases.map(\.readingPriority)
        XCTAssertEqual(priorities, priorities.sorted(by: >), "read in this order")
        XCTAssertLessThan(PortholeLayout.Key.anotherWay.readingPriority, PortholeLayout.headingPriority)
        XCTAssertGreaterThan(PortholeLayout.Key.anotherWay.readingPriority, PortholeLayout.legalPriority)
    }

    func test_everyKeyIsLabelledWithItsFullTitle() {
        XCTAssertEqual(
            PortholeLayout.Key.apple.label, Copy.arrival.welcome.continueWith(provider: "apple"))
        XCTAssertEqual(
            PortholeLayout.Key.discord.label, Copy.arrival.welcome.continueWith(provider: "discord"))
        XCTAssertEqual(PortholeLayout.Key.anotherWay.label, Copy.arrival.welcome.anotherWay)
        XCTAssertEqual(PortholeLayout.Key.apple.label, "Continue with Apple")
    }
}
