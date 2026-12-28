import CoreGraphics
import CrossyDesign
import SwiftUI
import XCTest

@testable import CrossyUI

// Pressing what everyone was like (design/post-game/PERSONALITIES.md): each person is a row a finger tall and
// as wide as the page, with nothing dead between two of them. What is seen and what is pressed agree.

final class PersonalityPressTests: XCTestCase {
    /// Two rows and the button under the line about whoever is lit, as they are drawn.
    private let targets: [PersonalityTarget.Kind: CGRect] = [
        .person("a"): CGRect(x: 0, y: 0, width: 340, height: 44),
        .person("b"): CGRect(x: 0, y: 44, width: 340, height: 60),
        .everyone: CGRect(x: 0, y: 160, width: 90, height: 44),
    ]

    private func hit(_ x: CGFloat, _ y: CGFloat, floor: CGFloat = .infinity) -> PersonalityTarget.Kind? {
        PersonalityTarget.hit(CGPoint(x: x, y: y), in: targets, floor: floor)
    }

    func test_aRowIsPressedAnywhereOnIt_theMarginIncluded() {
        for x in [-70, 0, 170, 360] as [CGFloat] {
            for y in stride(from: 0, to: 44, by: 1) as StrideTo<CGFloat> { XCTAssertEqual(hit(x, y), .person("a")) }
            for y in stride(from: 44, to: 104, by: 1) as StrideTo<CGFloat> { XCTAssertEqual(hit(x, y), .person("b")) }
        }
    }

    func test_theButtonIsItsOwn_andTheLineOverItNobodys() {
        XCTAssertEqual(hit(20, 180), .everyone)
        XCTAssertEqual(hit(100, 161), .everyone)
        XCTAssertNil(hit(300, 180), "beside the button")
        XCTAssertNil(hit(20, 130), "the line that says why")
        XCTAssertNil(hit(20, 220))
        XCTAssertNil(PersonalityTarget.hit(.zero, in: [:]))
    }

    func test_aRowInTheFadeOverTheBarTakesNoPress_norDoesTheOneOverIt_inItsPlace() {
        XCTAssertEqual(hit(100, 80, floor: 84), .person("b"))
        XCTAssertNil(hit(100, 80, floor: 80), "its letters are in the fade")
        XCTAssertEqual(hit(100, 20, floor: 80), .person("a"))
        XCTAssertNil(hit(20, 180, floor: 185))
        XCTAssertEqual(hit(20, 180, floor: 192), .everyone)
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

    private func page(_ width: CGFloat, _ scale: CGFloat) -> EndgamePaperPage {
        EndgamePaperPage(
            width: width + 60 + EndgamePaperNumbers.ios.gutter + EndgamePaperNumbers.ios.trailing, height: 300,
            safeBottom: 34, margin: 60, textScale: scale, wideTags: false)
    }

    private func words(
        _ told: PersonalitiesTold, _ people: EndgamePeople, open: Bool, lit: String? = nil, scale: CGFloat = 1,
        width: CGFloat = 282, onTargets: (([PersonalityTarget.Kind: CGRect]) -> Void)? = nil
    ) -> some View {
        PersonalityWordsView(
            told: told, open: open, lit: lit, people: people, ground: .studio, page: page(width, scale),
            onTargets: onTargets
        )
        .coordinateSpace(.named(TailSpace.name))
    }

    func test_everyRowIsAFingerTallAndMeetsTheNext_atEveryTextSize() {
        let (told, people) = told(6)
        for width in Self.columns {
            for scale in [0.85, 1, 1.2, 1.35] as [CGFloat] {
                var found: [PersonalityTarget.Kind: CGRect] = [:]
                _ = image(words(told, people, open: true, scale: scale, width: width) { found = $0 }, width: width)
                let rows = (0..<6).compactMap { found[.person("u\($0)")] }
                XCTAssertEqual(rows.count, 6)
                for row in rows { XCTAssertGreaterThanOrEqual(row.height, 44, "\(width) at \(scale)") }
                for (a, b) in zip(rows, rows.dropFirst()) { XCTAssertEqual(a.maxY, b.minY, accuracy: 0.01) }
            }
        }
    }

    func test_everybodyAndTheButtonReportWhereTheyStand_openAndClosed() throws {
        let (told, people) = told(4)
        var found: [PersonalityTarget.Kind: CGRect] = [:]
        for open in [false, true] {
            _ = image(words(told, people, open: open) { found = $0 }, width: 282)
            let want: Set<PersonalityTarget.Kind> =
                open
                ? [.person("u0"), .person("u1"), .person("u2"), .person("u3"), .everyone]
                : [.person("u0"), .everyone]
            XCTAssertEqual(Set(found.keys), want)
            let button = try XCTUnwrap(found[.everyone])
            XCTAssertGreaterThanOrEqual(button.height, 44)
            XCTAssertGreaterThanOrEqual(button.width, 44)
            XCTAssertEqual(button.minX, 0, "it stands at the start of the column, under the rows")
            for (kind, row) in found where kind != .everyone { XCTAssertLessThan(row.maxY, button.minY) }
        }
    }

    /// One person's line is on the page at a time: the reader's until somebody is lit, and then theirs.
    func test_theLineIsUnderWhoeverIsLit_andNobodyElse() {
        let (told, people) = told(4)
        func rows(_ open: Bool, _ lit: String?) -> [CGFloat] {
            var found: [PersonalityTarget.Kind: CGRect] = [:]
            _ = image(words(told, people, open: open, lit: lit) { found = $0 }, width: 282)
            return (0..<4).compactMap { found[.person("u\($0)")]?.height.rounded() }
        }
        let nobody = rows(true, nil)
        XCTAssertEqual(rows(true, "u0"), nobody, "the reader's is there already")
        let lit = rows(true, "u2")
        XCTAssertLessThan(lit[0], nobody[0])
        XCTAssertGreaterThan(lit[2], nobody[2])
        XCTAssertEqual([lit[1], lit[3]], [nobody[1], nobody[3]])
        XCTAssertEqual(rows(false, "u2"), rows(false, nil), "with everyone put away the reader's stays")
    }

    func test_somebodyWhoPlacedNothingHasNoButton() throws {
        let (_, people) = told(3)
        let said = (0..<3).map { PersonalitySaid(userId: "u\($0)", name: "a homebody", line: "Placed 2 squares.") }
        let told = try XCTUnwrap(PersonalitiesTold(said, me: "watcher", tonight: false))
        var found: [PersonalityTarget.Kind: CGRect] = [:]
        _ = image(words(told, people, open: false) { found = $0 }, width: 282)
        XCTAssertEqual(Set(found.keys), [.person("u0"), .person("u1"), .person("u2")])
    }

    func test_longNamesAndLargeTextStayInTheirColumn() {
        let (told, people) = told(3) { _ in "Maximiliana Oyelaran-Whitcombe" }
        for scale in [1, 1.35] as [CGFloat] {
            var found: [PersonalityTarget.Kind: CGRect] = [:]
            _ = image(words(told, people, open: true, lit: "u1", scale: scale) { found = $0 }, width: 282)
            for row in found.values { XCTAssertLessThanOrEqual(row.maxX, 283, "at \(scale)") }
        }
    }
}
