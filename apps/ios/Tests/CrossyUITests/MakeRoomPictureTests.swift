// The picture over "Make room for cross-references" (design/settings/UX.md, "Board") against the
// facts every client draws, vectors/settings/makeRoom.json: the squares, the friends' colours by
// name, the finished pictures, and Replay's steps and times. Then what the picture is for: one
// thing is seen first, on every ground and for every person's colour. Time arrives as data.

import CrossyCopy
import CrossyDesign
import XCTest

@testable import CrossyUI

private typealias RGBColor = CrossyDesign.RGBColor

final class MakeRoomPictureTests: XCTestCase {
    private static let vector = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .deletingLastPathComponent()  // apps
        .deletingLastPathComponent()  // repo root
        .appendingPathComponent("vectors/settings/makeRoom.json")

    private func facts() throws -> [String: Any] {
        let object = try XCTUnwrap(
            JSONSerialization.jsonObject(with: Data(contentsOf: Self.vector)) as? [String: Any])
        XCTAssertEqual(
            Set(object.keys),
            [
                "grid", "you", "before", "clue", "named", "friends", "friendsLeft", "legs",
                "replay", "rest",
            ], "a fact this reader does not know")
        return object
    }

    /// A frame in the vector's words.
    private func told(_ frame: MakeRoomPicture.Frame) -> [String: AnyHashable] {
        let named: String
        switch frame.named {
        case .plain: named = "plain"
        case .tinted(0): named = "light"
        case .tinted(1): named = "full"
        case .tinted: named = "between"
        }
        return [
            "you": frame.you == MakeRoomPicture.you
                ? "you" : frame.you == MakeRoomPicture.before ? "before" : "lost",
            "clue": frame.showsClue,
            "named": named,
            "friends": frame.friends == 1
                ? "strong" : frame.friends == MakeRoomPicture.friendsLeft ? "faint" : "between",
        ]
    }

    // MARK: - The facts

    func test_theSquaresAndColoursAreTheVectors() throws {
        let facts = try facts()
        XCTAssertEqual(
            facts["grid"] as? [String: Int],
            ["columns": MakeRoomPicture.columns, "rows": MakeRoomPicture.rows])
        XCTAssertEqual(facts["you"] as? Int, MakeRoomPicture.you)
        XCTAssertEqual(facts["before"] as? Int, MakeRoomPicture.before)
        XCTAssertEqual(facts["clue"] as? String, Copy.settings.solving.board.makeRoom.clue)
        let named = try XCTUnwrap(facts["named"] as? [String: Any])
        XCTAssertEqual(named["number"] as? Int, MakeRoomPicture.number)
        XCTAssertEqual(named["squares"] as? [Int], MakeRoomPicture.named)
        XCTAssertEqual(
            try XCTUnwrap(facts["friends"] as? [[String: Any]]).map {
                "\($0["color"] ?? "") \($0["square"] ?? "")"
            },
            MakeRoomPicture.friends.map { "\($0.color.name) \($0.square)" })
        XCTAssertEqual(facts["friendsLeft"] as? Double, MakeRoomPicture.friendsLeft)
        let legs = try XCTUnwrap(facts["legs"] as? [String: Double])
        XCTAssertEqual(try XCTUnwrap(legs["on"]) / 1000, MakeRoomPicture.leg(on: true))
        XCTAssertEqual(try XCTUnwrap(legs["off"]) / 1000, MakeRoomPicture.leg(on: false))
    }

    func test_atRestThePictureIsTheFinishedOne_forEachValue() throws {
        let rest = try XCTUnwrap(facts()["rest"] as? [String: [String: AnyHashable]])
        XCTAssertEqual(Set(rest.keys), ["on", "off"])
        for (value, want) in rest {
            let play = MakeRoomPlay(isOn: value == "on")
            XCTAssertEqual(told(play.frame(at: 50)), want, value)
            XCTAssertNil(play.restsAt, value)
        }
    }

    func test_replayShowsEachStepFromItsMoment_andRestsFinished() throws {
        let steps = try XCTUnwrap(facts()["replay"] as? [[String: Any]])
        for isOn in [true, false] {
            var play = MakeRoomPlay(isOn: isOn)
            play.replay(at: 10)
            var end: TimeInterval = 0
            var last: [String: AnyHashable] = [:]
            for step in steps where step["only"] == nil || (step["only"] as? String == "on") == isOn {
                XCTAssertEqual(
                    Set(step.keys).subtracting([
                        "at", "only", "leg", "you", "clue", "named", "friends",
                    ]), [], "a step this reader does not know")
                let at = try XCTUnwrap(step["at"] as? Double) / 1000
                if at > 0 {
                    let before = told(play.frame(at: 10 + at - 0.001))
                    XCTAssertEqual(before, last, "\(isOn): nothing changes before \(at)")
                }
                // A step with a leg arrives at the leg's end; the others at once.
                let leg = step["leg"] == nil ? 0 : MakeRoomPicture.leg(on: true)
                let shown = told(play.frame(at: 10 + at + leg + 0.000_001))
                for key in ["you", "clue", "named", "friends"] {
                    guard let want = step[key] as? AnyHashable else { continue }
                    XCTAssertEqual(shown[key], want, "\(isOn): \(key) at \(at)")
                }
                last = shown
                end = at + leg
            }
            XCTAssertEqual(try XCTUnwrap(play.restsAt), 10 + end, accuracy: 1e-9, "\(isOn)")
            XCTAssertEqual(
                play.frame(at: 60), MakeRoomPlay(isOn: isOn).frame(at: 60), "\(isOn): finished")
        }
    }

    // MARK: - The switch

    func test_thePressStartsTheChangeAtOnce_andAPressHalfwayTurnsItRound() {
        var play = MakeRoomPlay(isOn: false)
        play.press(isOn: true, at: 5, reduceMotion: false)
        func level(_ now: TimeInterval) -> Double {
            guard case .tinted(let level) = play.frame(at: now).named else { return -1 }
            return level
        }
        XCTAssertEqual(level(5), 0)
        XCTAssertGreaterThan(level(5.02), 0, "no wait: the press itself moves it")
        let halfway = level(5.08)
        XCTAssertLessThan(halfway, 1)
        play.press(isOn: false, at: 5.08, reduceMotion: false)
        XCTAssertEqual(level(5.08), halfway, accuracy: 1e-9, "from wherever the picture is")
        XCTAssertLessThan(level(5.2), halfway)
        XCTAssertEqual(level(5.08 + MakeRoomPicture.leg(on: false)), 0, accuracy: 1e-9)
    }

    func test_aPressDuringReplayLandsOnTheClueAndMovesFromThere() {
        var play = MakeRoomPlay(isOn: true)
        play.replay(at: 0)
        XCTAssertEqual(play.frame(at: 0.3).you, MakeRoomPicture.before)
        play.press(isOn: false, at: 0.3, reduceMotion: false)
        XCTAssertEqual(play.frame(at: 0.3).you, MakeRoomPicture.you)
        XCTAssertEqual(play.frame(at: 1), MakeRoomPlay(isOn: false).frame(at: 1))
    }

    func test_underReduceMotionTheSwitchCuts() {
        var play = MakeRoomPlay(isOn: false)
        play.press(isOn: true, at: 5, reduceMotion: true)
        XCTAssertEqual(play.frame(at: 5), MakeRoomPlay(isOn: true).frame(at: 5))
        XCTAssertNil(play.restsAt)
    }

    // MARK: - One thing is seen first

    /// How strongly a square stands off the plain one: its ground, and a friend's dot by its
    /// share of the square. OKLab distance times 100, as SALIENCE.md measures.
    private func weight(_ square: Int, _ frame: MakeRoomPicture.Frame, _ paint: MakeRoomPaint)
        -> Double
    {
        let plain = paint.ground.board.cell
        let ground = distance(paint.square(square, frame), plain)
        guard let dot = paint.dot(square, frame) else { return ground }
        let share = Double.pi * pow(MakeRoomPaint.dotRadius, 2)
        return ground * (1 - share) + distance(dot, plain) * share
    }

    private func everyPaint(_ body: (MakeRoomPaint, String) -> Void) {
        for ground in GridGround.allCases {
            for you in IdentityRoster.colors {
                for style in BoardMarkStyle.allCases {
                    body(
                        MakeRoomPaint(ground: ground, you: ground.rosterColor(you), style: style),
                        "\(ground) \(you.name) \(style)")
                }
            }
        }
    }

    func test_on_theNamedWordIsSeenFirst_off_theFriendsAre() {
        let on = MakeRoomPlay(isOn: true).frame(at: 0)
        let off = MakeRoomPlay(isOn: false).frame(at: 0)
        everyPaint { paint, name in
            for friend in MakeRoomPicture.friends {
                XCTAssertGreaterThan(
                    weight(4, on, paint), 1.5 * weight(friend.square, on, paint), "\(name): on")
                XCTAssertGreaterThan(
                    weight(friend.square, off, paint), 1.15 * weight(4, off, paint), "\(name): off")
            }
            // Off, the light tint can be seen; on, nobody vanishes.
            XCTAssertGreaterThan(weight(4, off, paint), 2.5, "\(name): the light tint")
            for friend in MakeRoomPicture.friends {
                XCTAssertGreaterThan(
                    distance(paint.dot(friend.square, on)!, paint.ground.board.cell), 8,
                    "\(name): \(friend.color.name) is still there")
            }
        }
    }

    func test_theNumberReadsOnTheWordInBothPictures() {
        everyPaint { paint, name in
            for isOn in [true, false] {
                let square = paint.square(4, MakeRoomPlay(isOn: isOn).frame(at: 0))
                XCTAssertGreaterThanOrEqual(
                    contrast(paint.number(on: square), square), 4.5, "\(name) \(isOn)")
            }
        }
    }

    // MARK: - Metrics, restated so the tests do not grade production helpers

    private func linear(_ component: UInt8) -> Double {
        let c = Double(component) / 255
        return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
    }

    private func contrast(_ a: RGBColor, _ b: RGBColor) -> Double {
        func luminance(_ c: RGBColor) -> Double {
            0.2126 * linear(c.red) + 0.7152 * linear(c.green) + 0.0722 * linear(c.blue)
        }
        let (la, lb) = (luminance(a), luminance(b))
        return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)
    }

    private func distance(_ a: RGBColor, _ b: RGBColor) -> Double {
        func lab(_ c: RGBColor) -> [Double] {
            let (r, g, b) = (linear(c.red), linear(c.green), linear(c.blue))
            let l = cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
            let m = cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
            let s = cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
            return [
                0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
                1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
                0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
            ]
        }
        return 100 * zip(lab(a), lab(b)).map { pow($0 - $1, 2) }.reduce(0, +).squareRoot()
    }
}
