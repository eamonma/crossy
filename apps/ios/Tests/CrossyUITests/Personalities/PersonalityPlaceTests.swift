import CoreGraphics
import CrossyDesign
import SwiftUI
import XCTest

@testable import CrossyUI

// Pressing the words (design/post-game/PERSONALITIES.md): in the open sentence every line is as tall as a
// finger needs, with nothing dead between the lines or beside a part. What is seen and what is pressed
// agree, because the lines themselves stand that far apart.

final class PersonalityPressTests: XCTestCase {
    /// Two lines 44 apart and the button under them, as they are drawn: a's part runs onto the second line.
    private let targets: [PersonalityTarget.Kind: [CGRect]] = [
        .person("a"): [CGRect(x: 0, y: 0, width: 200, height: 24), CGRect(x: 0, y: 44, width: 40, height: 24)],
        .person("b"): [CGRect(x: 90, y: 44, width: 60, height: 24)],
        .everyone: [CGRect(x: 0, y: 130, width: 90, height: 44)],
    ]

    private func hit(_ x: CGFloat, _ y: CGFloat) -> PersonalityTarget.Kind? {
        PersonalityTarget.hit(CGPoint(x: x, y: y), in: targets)
    }

    func test_betweenTwoLinesThereIsNoDeadGround() {
        for y in stride(from: -9, through: 77, by: 1) as StrideThrough<CGFloat> {
            for x in [-40, 0, 45, 88, 150, 330] as [CGFloat] { XCTAssertNotNil(hit(x, y), "\(x), \(y)") }
        }
        XCTAssertEqual(hit(100, 33), .person("a"), "the upper line has its half")
        XCTAssertEqual(hit(100, 35), .person("b"), "and the lower its own")
    }

    func test_besideAPartAPressIsTheNearestOnThatLine() {
        XCTAssertEqual(hit(330, 12), .person("a"), "the end of the first line")
        XCTAssertEqual(hit(330, 56), .person("b"), "past the last part")
        XCTAssertEqual(hit(60, 56), .person("a"), "the words between, nearer to a")
        XCTAssertEqual(hit(75, 56), .person("b"))
    }

    func test_theButtonIsItsOwn_andTheLineOverItNobodys() {
        XCTAssertEqual(hit(20, 150), .everyone)
        XCTAssertEqual(hit(100, 131), .everyone)
        XCTAssertNil(hit(300, 150), "beside the button")
        XCTAssertNil(hit(20, 100), "the line that says why")
        XCTAssertNil(hit(20, 190))
        XCTAssertNil(PersonalityTarget.hit(.zero, in: [:]))
    }

    func test_aLineInTheFadeOverTheBarTakesNoPress_norDoesTheOneOverIt_inItsPlace() {
        func hit(_ y: CGFloat, floor: CGFloat) -> PersonalityTarget.Kind? {
            PersonalityTarget.hit(CGPoint(x: 100, y: y), in: targets, floor: floor)
        }
        XCTAssertEqual(hit(56, floor: 66), .person("b"))
        XCTAssertNil(hit(56, floor: 60), "its letters are in the fade")
        XCTAssertEqual(hit(20, floor: 60), .person("a"))
        XCTAssertNil(hit(150, floor: 155))
        XCTAssertEqual(hit(150, floor: 162), .everyone)
    }
}

// MARK: - The next puzzle's row

final class FinishNextTargetTests: XCTestCase {
    private let row = CGRect(x: 0, y: 200, width: 300, height: 66)

    func test_withOneThingToPressTheWholeRowIsIt() {
        let one: [(press: FinishNext.Press, frame: CGRect)] = [(.next, CGRect(x: 0, y: 222, width: 150, height: 44))]
        for at in [CGPoint(x: 280, y: 205), CGPoint(x: 5, y: 260), CGPoint(x: 290, y: 262)] {
            XCTAssertEqual(FinishNextTarget.hit(at, row: row, choices: one), .next)
        }
        XCTAssertNil(FinishNextTarget.hit(CGPoint(x: 5, y: 180), row: row, choices: one))
    }

    func test_theQuestionIsNoPressWhileWhatItWouldDoIsOutOfSight() {
        let one: [(press: FinishNext.Press, frame: CGRect)] = [(.next, CGRect(x: 0, y: 222, width: 150, height: 44))]
        XCTAssertNil(FinishNextTarget.hit(CGPoint(x: 50, y: 208), row: row, choices: one, floor: 230))
        XCTAssertEqual(FinishNextTarget.hit(CGPoint(x: 50, y: 208), row: row, choices: one, floor: 260), .next)
    }

    func test_withMoreTheNearestIs_andTheQuestionIsTheFirsts() {
        let two: [(press: FinishNext.Press, frame: CGRect)] = [
            (.make, CGRect(x: 0, y: 222, width: 90, height: 44)), (.next, CGRect(x: 114, y: 222, width: 150, height: 44)),
        ]
        XCTAssertEqual(FinishNextTarget.hit(CGPoint(x: 200, y: 208), row: row, choices: two), .make)
        XCTAssertEqual(FinishNextTarget.hit(CGPoint(x: 95, y: 240), row: row, choices: two), .make)
        XCTAssertEqual(FinishNextTarget.hit(CGPoint(x: 290, y: 240), row: row, choices: two), .next)
    }
}

// MARK: - Set in type

@MainActor
final class PersonalitySetTests: XCTestCase {
    /// The columns of an iPhone SE and a 17 Pro Max.
    private static let columns: [CGFloat] = [282, 347]

    private func image(_ view: some View, width: CGFloat) -> CGSize {
        let renderer = ImageRenderer(content: view.frame(width: width, alignment: .leading))
        renderer.proposedSize = ProposedViewSize(width: width, height: nil)
        renderer.scale = 1
        return CGSize(width: renderer.cgImage?.width ?? 0, height: renderer.cgImage?.height ?? 0)
    }

    private func told(_ count: Int, name: (Int) -> String = { "Person \($0)" }) -> (PersonalitiesTold, EndgamePeople) {
        let kinds = ["a late bloomer", "an all-rounder", "a metronome", "a homebody"]
        let people = (0..<count).map {
            PersonalitySaid(
                userId: "u\($0)", name: kinds[$0 % kinds.count],
                line: "Placed 20 of 40 squares after the grid was two thirds done.")
        }
        let members = (0..<count).map {
            EndgameMember(userId: "u\($0)", name: name($0), wireColor: "#00000\($0 % 10)")
        }
        return (
            PersonalitiesTold(people, me: "u0", tonight: false)!, EndgamePeople(members: members, ground: .studio)
        )
    }

    private func words(
        _ told: PersonalitiesTold, _ people: EndgamePeople, open: Bool, lit: String? = nil, scale: CGFloat = 1,
        onTargets: (([PersonalityTarget.Kind: [CGRect]]) -> Void)? = nil
    ) -> some View {
        PersonalityWordsView(
            told: told, open: open, lit: lit, people: people, ground: .studio, scale: scale, onTargets: onTargets
        )
        .coordinateSpace(.named(PersonalityType.space))
    }

    /// The parts as they are drawn, a press on every point of the sentence, and the lines' own distance.
    func test_everyLineOfTheOpenSentenceIsAFingerTall_atEveryTextSize() throws {
        guard #available(macOS 15, iOS 18, *) else { throw XCTSkip("the parts are found from iOS 18") }
        let (told, people) = told(6)
        for width in Self.columns {
            for scale in [0.85, 1, 1.2, 1.35] as [CGFloat] {
                var found: [PersonalityTarget.Kind: [CGRect]] = [:]
                _ = image(words(told, people, open: true, scale: scale) { found = $0 }, width: width)
                let mids = found.filter { $0.key != .everyone }.values.joined().map(\.midY).sorted()
                let lines = mids.reduce(into: [CGFloat]()) { if $1 - ($0.last ?? -100) > 4 { $0.append($1) } }
                XCTAssertGreaterThan(lines.count, 3)
                for (a, b) in zip(lines, lines.dropFirst()) {
                    XCTAssertGreaterThanOrEqual(b - a, 43.99, "\(width) at \(scale)")
                }
                for y in stride(from: lines[0] - 21, through: lines[lines.count - 1] + 21, by: 3) {
                    for x in [2, width / 2, width - 2] {
                        XCTAssertNotNil(PersonalityTarget.hit(CGPoint(x: x, y: y), in: found), "\(x), \(y)")
                    }
                }
            }
        }
    }

    func test_everyPartAndTheButtonReportWhereTheyStand_openAndClosed() throws {
        guard #available(macOS 15, iOS 18, *) else { throw XCTSkip("the parts are found from iOS 18") }
        let (told, people) = told(4)
        var found: [PersonalityTarget.Kind: [CGRect]] = [:]
        for open in [false, true] {
            _ = image(words(told, people, open: open) { found = $0 }, width: 282)
            let want: Set<PersonalityTarget.Kind> =
                open
                ? [.person("u0"), .person("u1"), .person("u2"), .person("u3"), .everyone]
                : [.person("u0"), .everyone]
            XCTAssertEqual(Set(found.keys), want)
            let button = try XCTUnwrap(found[.everyone]?.first)
            XCTAssertGreaterThanOrEqual(button.height, 44)
            XCTAssertGreaterThanOrEqual(button.width, 44)
            XCTAssertEqual(button.minX, 0, "it stands at the start of the column, under the words")
            for (kind, rects) in found where kind != .everyone {
                for r in rects { XCTAssertLessThan(r.maxY, button.minY + 1) }
            }
        }
    }

    /// Two lines are kept for whoever is pressed.
    func test_pressingSomebodyMovesNothingUnderThem() {
        let (told, people) = told(4)
        let nobody = image(words(told, people, open: true), width: 282).height
        XCTAssertEqual(image(words(told, people, open: true, lit: "u2"), width: 282).height, nobody)
    }

    func test_somebodyWhoPlacedNothingHasNoButton() throws {
        guard #available(macOS 15, iOS 18, *) else { throw XCTSkip("the parts are found from iOS 18") }
        let (_, people) = told(3)
        let said = (0..<3).map { PersonalitySaid(userId: "u\($0)", name: "a homebody", line: "Placed 2 squares.") }
        let told = try XCTUnwrap(PersonalitiesTold(said, me: "watcher", tonight: false))
        var found: [PersonalityTarget.Kind: [CGRect]] = [:]
        _ = image(words(told, people, open: false) { found = $0 }, width: 282)
        XCTAssertEqual(Set(found.keys), [.person("u0"), .person("u1"), .person("u2")])
    }

    func test_longNamesAndLargeTextStayInTheirColumn() {
        let (told, people) = told(3) { _ in "Maximiliana Oyelaran-Whitcombe" }
        for scale in [1, 1.35] as [CGFloat] {
            XCTAssertLessThanOrEqual(
                image(words(told, people, open: true, lit: "u1", scale: scale), width: 282).width, 284, "at \(scale)")
        }
    }
}
