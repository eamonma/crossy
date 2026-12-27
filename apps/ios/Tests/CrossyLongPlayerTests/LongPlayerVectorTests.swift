import Foundation
import XCTest

@testable import CrossyLongPlayer

/// Every case of vectors/long-player. The numbers there outrank what is here (CLAUDE.md), and packages/long-player
/// passes the same ones.
final class LongPlayerVectorTests: XCTestCase {
    private typealias V = LongPlayerVectors

    private func near(
        _ got: Double, _ wanted: Double, _ within: Double?, _ what: String, line: UInt = #line
    ) {
        XCTAssertEqual(got, wanted, accuracy: within ?? 0, what, line: line)
    }

    /// Every app reads the same numbers. A change to one of them is a change to that file, copied here whole.
    func test_theNumbersAreThePackagesOwnFile() throws {
        let own = V.root.appendingPathComponent("packages/long-player/long-player.json")
        let copy = V.root.appendingPathComponent("apps/ios/Sources/CrossyLongPlayer/Resources/long-player.json")
        XCTAssertEqual(
            try Data(contentsOf: copy), try Data(contentsOf: own),
            "cp packages/long-player/long-player.json apps/ios/Sources/CrossyLongPlayer/Resources/")
    }

    func test_thereIsNoFileThatIsNotRead() throws {
        let files = try FileManager.default.contentsOfDirectory(atPath: V.folder.path).filter { !$0.hasPrefix(".") }
        XCTAssertEqual(
            files.sorted(),
            [
                "README.md", "baked.json", "held.json", "label.json", "letters.json", "line.json", "names.json", "winding.json",
            ])
    }

    func test_letters() throws {
        let file: V.Letters = try V.read("letters.json")
        XCTAssertEqual(file.letters.count, 22)
        for one in file.letters {
            XCTAssertEqual(canCut(one.words), one.cut, one.words)
            guard one.cut else { continue }
            let (strokes, width) = cutWords(one.words, high: 100)
            near(width, try XCTUnwrap(one.width), file.within.length, one.words)
            XCTAssertEqual(strokes.count, one.strokes, one.words)
            for end in one.ends ?? [] {
                let stroke = strokes[end.stroke]
                XCTAssertEqual(stroke.count, end.points, one.words)
                let (first, last) = (stroke[0], stroke[stroke.count - 1])
                near(first.x, end.first[0], file.within.length, "\(one.words), \(end.stroke)")
                near(first.y, end.first[1], file.within.length, "\(one.words), \(end.stroke)")
                near(last.x, end.last[0], file.within.length, "\(one.words), \(end.stroke)")
                near(last.y, end.last[1], file.within.length, "\(one.words), \(end.stroke)")
            }
        }
        XCTAssertEqual(file.fits.count, 5)
        for one in file.fits {
            XCTAssertEqual(fitWords(one.words, high: one.high, room: one.room, own: V.own), one.then)
        }
    }

    func test_names() throws {
        let file: V.Names = try V.read("names.json")
        XCTAssertEqual(file.names.count, 14)
        for one in file.names {
            let given = one.given
            let count = othersOf(people: given.people, others: given.others)
            let there = There(
                people: given.people, there: given.there, others: given.others,
                othersSaid: "\(count) other\(count == 1 ? "" : "s")")
            let (rings, said) = ringsOf(there, half: given.half, own: V.own)
            XCTAssertEqual(rings, one.then.rings, one.name)
            XCTAssertEqual(said.map(\.words), one.then.said.map(\.words), one.name)
            XCTAssertEqual(said.map(\.ring), one.then.said.map(\.ring), one.name)
            XCTAssertEqual(said.map(\.on.foot), one.then.said.map(\.foot), one.name)
            for (got, wanted) in zip(said, one.then.said) {
                near(got.on.r, wanted.r, file.within.length, "\(one.name): \(wanted.words)")
                near(got.on.at, wanted.at, file.within.degrees, "\(one.name): \(wanted.words)")
                XCTAssertEqual(got.drops.map(\.slot), wanted.drops.map(\.slot), one.name)
                for (drop, at) in zip(got.drops, wanted.drops) {
                    near(drop.at, at.at, file.within.degrees, "\(one.name): \(wanted.words), a drop")
                }
            }
        }
    }

    func test_winding() throws {
        let file: V.Windings = try V.read("winding.json")
        XCTAssertEqual(file.winding.count, 11)
        for one in file.winding {
            let given = one.given
            let got = Winding(half: given.half, rings: given.rings, placed: given.placed, unknown: given.unknown)
            near(got.disc, one.then.disc, file.within.length, one.name)
            near(got.outer, one.then.outer, file.within.length, one.name)
            near(got.pitch, one.then.pitch, file.within.length, one.name)
            near(got.label, one.then.label, file.within.length, one.name)
            XCTAssertEqual(got.n, one.then.n, one.name)
            for turn in one.then.turns {
                near(got.end(turn.end) * 180 / .pi, turn.degrees, file.within.degrees, "\(one.name), \(turn.end)")
            }
            XCTAssertEqual(got.pin == nil, one.then.pin == nil, one.name)
            if let pin = got.pin, let wanted = one.then.pin {
                near(pin.x, wanted[0], file.within.length, one.name)
                near(pin.y, wanted[1], file.within.length, one.name)
            }
        }
    }

    func test_line() throws {
        let file: V.Lines = try V.read("line.json")
        XCTAssertEqual(file.line.count, 6)
        for one in file.line {
            let given = one.given
            let (pieces, unknown) = lineOf(
                people: given.people, squares: given.squares, order: given.order, white: given.white)
            XCTAssertEqual(pieces, one.then.pieces, one.name)
            XCTAssertEqual(unknown, one.then.unknown, one.name)
        }
    }

    func test_label() throws {
        let file: V.Labels = try V.read("label.json")
        XCTAssertEqual(file.label.count, 11)
        for one in file.label {
            let got = labelOf(title: one.given.title, facts: one.given.facts, r: one.given.r, own: V.own)
            XCTAssertEqual(got.map(\.words), one.then.map(\.words), one.name)
            XCTAssertEqual(got.map(\.high), one.then.map(\.high), one.name)
            for (line, wanted) in zip(got, one.then) { near(line.y, wanted.y, file.within.length, one.name) }
        }
    }

    func test_held() throws {
        let file: V.Holds = try V.read("held.json")
        XCTAssertEqual(file.held.count, 19)
        for one in file.held {
            let (given, then) = (one.given, one.then)
            let sides = LongPlayer.sides(rows: given.tall, cols: given.wide)
            let now = LongPlayer.heldHalf(sides, eye: given.eye, turn: given.turn * .pi / 180)
            let rest = LongPlayer.heldHalf(sides, eye: given.eye, turn: .pi)
            // On the screen, and as large there as the front.
            let k = given.eye / (given.eye - LongPlayer.numbers.held.middle)
            near(sides.wide, then.sides[0], file.within.side, one.name)
            near(sides.tall, then.sides[1], file.within.side, one.name)
            near(now.wide, then.half[0], file.within.length, one.name)
            near(now.tall, then.half[1], file.within.length, one.name)
            for wanted in [then.back, then.front] {
                near(rest.wide * k, wanted[0], file.within.length, one.name)
                near(rest.tall * k, wanted[1], file.within.length, one.name)
            }
        }
    }
    func test_theBackChangesSizeWithTheAngle_neverAtOnce_andNotWhileTheFrontIsToTheReader() {
        func at(_ turn: Double) -> Double { LongPlayer.heldHalf(Sides(wide: 1000, tall: 1000), eye: 16, turn: turn).wide }
        let step = Double.pi / 1800
        for turn in stride(from: 0, to: Double.pi * 1.25, by: step) { near(at(turn + step), at(turn), 0.0005, "at \(turn)") }
        let numbers = LongPlayer.numbers
        near(at(.pi / 2), numbers.held.half, 1e-12, "edge on")
        XCTAssertEqual(at(1.2), numbers.held.half)
        // Tipped as far past its back as a hand can, it is as large as at rest.
        near(at(.pi + numbers.hand.past), at(.pi), 1e-12, "past its back")
    }

    func test_baked() throws {
        let file: V.Bakes = try V.read("baked.json")
        XCTAssertEqual(file.baked.count, 3)
        let numbers = LongPlayer.numbers
        for one in file.baked {
            let baked = LongPlayer.bake(LongPlayer.plan(one.given, own: V.own), dark: one.dark)
            XCTAssertGreaterThan(one.then.points.count, 10)
            for wanted in one.then.points {
                let i = Int((wanted.x * Double(numbers.points) / 1000).rounded(.down))
                let j = Int((wanted.y * Double(numbers.points) / 1000).rounded(.down))
                XCTAssertTrue(i < baked.wide && j < baked.tall)
                let at = (j * baked.wide + i) * 4
                func shape(_ k: Int) -> Double { Double(baked.shape[at + k]) }
                func coat(_ k: Int) -> Double { Double(baked.coat[at + k]) }
                let what = "\(one.name) at \(wanted.x), \(wanted.y)"
                let high = numbers.baked.high
                near(shape(2) / high.times - high.under, wanted.high, file.within.high, "high, \(what)")
                near(shape(3) / numbers.baked.open.times, wanted.open, file.within.open, "open, \(what)")
                for k in 0..<2 {
                    near((shape(k) - 128) / numbers.baked.facing, wanted.facing[k], file.within.facing, "facing, \(what)")
                }
                for k in 0..<3 { near(coat(k), wanted.colour[k], file.within.colour, "colour, \(what)") }
                near(coat(3) / 255, wanted.sheen, file.within.sheen, "sheen, \(what)")
            }
        }
    }
}
