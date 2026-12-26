import CoreGraphics
import CrossyDesign
import SwiftUI
import XCTest

@testable import CrossyUI

// Where the sentence stands (design/post-game/PERSONALITIES.md, Where they show): between the running
// line and the room's bar, on every iPhone, with the finish's offer under them. It never covers the
// board or the bar, it steps down the type scale before it runs over, and what still runs over is
// drawn along by the finger that would otherwise bring the log back.

final class PersonalityPlaceTests: XCTestCase {
    func test_itStandsUnderTheRunningLineAndStopsShortOfTheBar() {
        let p = PersonalityPlace(glassTop: 222, band: 44, bandIsCredits: true, least: 100)
        XCTAssertEqual(p.top, 44)
        XCTAssertEqual(p.top + p.height, 222 - PersonalityPlace.air)
        XCTAssertTrue(p.keepsCredits)
    }

    func test_withNothingInTheRunningLineItTakesThatSpaceToo() {
        let p = PersonalityPlace(glassTop: 222, band: 0, bandIsCredits: false, least: 100)
        XCTAssertEqual(p.top, PersonalityPlace.air)
    }

    func test_onAPageTooShortForBothTheCreditsStepAside_andACaptionNever() {
        func place(least: CGFloat, isCredits: Bool = true) -> PersonalityPlace {
            PersonalityPlace(glassTop: 130, band: 44, bandIsCredits: isCredits, least: least)
        }
        XCTAssertFalse(place(least: 100).keepsCredits)
        XCTAssertEqual(place(least: 100).top, PersonalityPlace.air)
        XCTAssertTrue(place(least: 60).keepsCredits, "both fit")
        XCTAssertEqual(place(least: 100, isCredits: false).top, 44, "a finish caption stays")
    }

    func test_theLargestSizeThatFits_andTheSmallestWhereNoneDoes() {
        XCTAssertEqual(PersonalityPlace.size([120, 100, 80], in: 130), 0)
        XCTAssertEqual(PersonalityPlace.size([120, 100, 80], in: 100), 1)
        XCTAssertEqual(PersonalityPlace.size([120, 100, 80], in: 40), 2)
        XCTAssertEqual(PersonalityPlace.size([], in: 40), 0)
    }

    // MARK: - One drag, the sentence and then the log

    func test_aDragDownBringsTheLogBackAtOnce_whereTheSentenceFits() {
        let d = PersonalityPlace.drag(30, from: 0, over: 0)
        XCTAssertEqual(d.pan, 0)
        XCTAssertEqual(d.log, 30)
    }

    func test_aLongSentenceIsDrawnAlongFirst_andTheLogTakesWhatIsLeft() {
        XCTAssertEqual(PersonalityPlace.drag(-50, from: 0, over: 120).pan, 50)
        XCTAssertEqual(PersonalityPlace.drag(-50, from: 0, over: 120).log, 0)
        XCTAssertEqual(PersonalityPlace.drag(-500, from: 0, over: 120).pan, 120, "and stops at its end")
        XCTAssertEqual(PersonalityPlace.drag(-500, from: 0, over: 120).log, 0, "with no log past the finish")
        let back = PersonalityPlace.drag(70, from: 50, over: 120)
        XCTAssertEqual(back.pan, 0)
        XCTAssertEqual(back.log, 20)
    }

    // MARK: - The hit

    func test_aTapTakesTheNearestPart_withinAFingersReach() {
        let targets: [PersonalityTarget.Kind: [CGRect]] = [
            .person("a"): [CGRect(x: 0, y: 0, width: 100, height: 20), CGRect(x: 0, y: 30, width: 40, height: 20)],
            .person("b"): [CGRect(x: 50, y: 30, width: 60, height: 20)],
            .everyone: [CGRect(x: 0, y: 60, width: 80, height: 20)],
        ]
        func hit(_ x: CGFloat, _ y: CGFloat) -> PersonalityTarget.Kind? {
            PersonalityTarget.hit(CGPoint(x: x, y: y), in: targets)
        }
        XCTAssertEqual(hit(10, 10), .person("a"))
        XCTAssertEqual(hit(20, 40), .person("a"), "a part that runs onto a second line is one part")
        XCTAssertEqual(hit(60, 40), .person("b"))
        XCTAssertEqual(hit(60, 27), .person("b"), "between two lines, the nearer")
        XCTAssertEqual(hit(40, 90), .everyone, "a finger's reach past the words")
        XCTAssertNil(hit(300, 10))
    }
}

// MARK: - Set in type, on the phones the app supports

@MainActor
final class PersonalitySetTests: XCTestCase {
    /// iPhone SE, 12 mini, 15, 17 Pro and 17 Pro Max: the screen and its bars.
    private static let phones: [(name: String, layout: SolveLayout)] = [
        ("SE", 375.0, 667.0, 64.0, 0.0), ("mini", 375, 812, 94, 34), ("15", 393, 852, 103, 34),
        ("Pro", 402, 874, 106, 34), ("Pro Max", 440, 956, 106, 34),
    ].map {
        (
            $0.0,
            SolveLayout.make(
                screen: CGSize(width: $0.1, height: $0.2), safeArea: SolveSafeArea(top: $0.3, bottom: $0.4))
        )
    }

    private func height(_ view: some View, width: CGFloat) -> CGFloat {
        let renderer = ImageRenderer(content: view.frame(width: width, alignment: .leading))
        renderer.proposedSize = ProposedViewSize(width: width, height: nil)
        renderer.scale = 1
        return CGFloat(renderer.cgImage?.height ?? 0)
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

    private func page(_ layout: SolveLayout, offer: CGFloat) -> EndgamePaperPage {
        let page = EndgameSurface.page(in: layout)
        return EndgamePaperPage(
            width: page.frame.width, height: page.frame.height - offer,
            safeBottom: offer > 0 ? 0 : page.safeBottom, margin: 60, textScale: 1, wideTags: false)
    }

    private func heights(
        _ told: PersonalitiesTold, _ people: EndgamePeople, open: Bool, lit: String?, width: CGFloat,
        scale: CGFloat = 1
    ) -> [CGFloat] {
        PersonalitySizes.of(open: open).map { size in
            height(
                PersonalityWordsView(
                    told: told, open: open, lit: lit, people: people, ground: .studio, size: size, scale: scale),
                width: width)
        }
    }

    /// The offer as a short page has it (FinishOfferCard.isTight), at its tallest: a question of two
    /// lines, its buttons, its padding and the space round it.
    private func offer(_ layout: SolveLayout) -> CGFloat {
        let page = EndgameSurface.page(in: layout)
        let card: CGFloat = FinishOfferCard.isTight(page: page, says: true) ? 18 + 40 + 8 + 34 : 24 + 56 + 10 + 34
        return card + FinishOfferCard.above(isTight: true) + max(12, page.safeBottom)
    }

    func test_theReadersOwnFitsOnEveryPhone_withTheOfferUp() {
        let (told, people) = told(4)
        for (name, layout) in Self.phones {
            let p = page(layout, offer: offer(layout))
            let sizes = heights(told, people, open: false, lit: nil, width: p.column)
            let place = PersonalityPlace(
                glassTop: p.glassTop, band: p.numbers.runningLine, bandIsCredits: true, least: sizes.last ?? 0)
            XCTAssertLessThanOrEqual(sizes.last ?? .infinity, place.height, "\(name): \(sizes) in \(place.height)")
        }
    }

    func test_fourPeopleFitWithNoOffer_onEveryPhone() {
        for (name, layout) in Self.phones {
            let p = page(layout, offer: 0)
            let (told, people) = told(4)
            let sizes = heights(told, people, open: true, lit: "u2", width: p.column)
            let place = PersonalityPlace(
                glassTop: p.glassTop, band: p.numbers.runningLine, bandIsCredits: true, least: sizes.last ?? 0)
            XCTAssertLessThanOrEqual(sizes.last ?? .infinity, place.height, "\(name): \(sizes) in \(place.height)")
        }
    }

    func test_twelvePeopleAreSeenThroughAWindow_withWhoeverIsLitInSightUnderIt() {
        let measured = PersonalityMeasured(line: 40)
        let window = measured.window(least: 300, in: 150, open: true, reserved: 40, pan: 500)
        XCTAssertEqual(window?.height, 150 - 40 - PersonalityWordsView.gap)
        XCTAssertEqual(window?.over, 300 - 40 - PersonalityWordsView.gap - 104)
        XCTAssertEqual(window?.pan, window?.over, "drawn no further than its end")
        XCTAssertNil(measured.window(least: 150, in: 150, open: true, reserved: 40, pan: 0))
        XCTAssertEqual(
            PersonalityMeasured(line: 0).window(least: 300, in: 150, open: true, reserved: 40, pan: 0)?.height, 150,
            "with nobody lit the sentence has it all")
    }

    func test_longNamesAndLargeTextStayInTheirColumn() {
        let (told, people) = told(3) { _ in "Maximiliana Oyelaran-Whitcombe" }
        for scale in [1, 1.35] as [CGFloat] {
            let renderer = ImageRenderer(
                content: PersonalityWordsView(
                    told: told, open: true, lit: "u1", people: people, ground: .studio, size: 17, scale: scale))
            renderer.proposedSize = ProposedViewSize(width: 282, height: nil)
            renderer.scale = 1
            XCTAssertLessThanOrEqual(renderer.cgImage?.width ?? .max, 284, "at \(scale)")
        }
    }

    func test_everyPartAndTheWayToEveryoneReportWhereTheyStand() throws {
        guard #available(macOS 15, iOS 18, *) else { throw XCTSkip("the parts are found from iOS 18") }
        let (told, people) = told(4)
        var found: [PersonalityTarget.Kind: [CGRect]] = [:]
        for open in [false, true] {
            _ = height(
                PersonalityWordsView(
                    told: told, open: open, lit: nil, people: people, ground: .studio, size: 17, scale: 1,
                    onTargets: { found = $0 }), width: 282)
            let want: Set<PersonalityTarget.Kind> =
                open
                ? [.person("u0"), .person("u1"), .person("u2"), .person("u3"), .everyone]
                : [.person("u0"), .everyone]
            XCTAssertEqual(Set(found.keys), want)
            for rects in found.values {
                for r in rects {
                    XCTAssertGreaterThan(r.width, 4)
                    XCTAssertTrue(CGRect(x: -6, y: -6, width: 294, height: 400).contains(r), "\(r)")
                }
            }
        }
    }
}
