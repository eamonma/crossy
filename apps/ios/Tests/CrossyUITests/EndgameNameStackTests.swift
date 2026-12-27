import CrossyDesign
import SwiftUI
import XCTest

@testable import CrossyUI

// Names in a row stay a row while it fits at full size; otherwise they stack one to a line, each at
// full size, never shrunk to fit and never cut short. The titles' stage and the clue list's Titles
// section set names this way.

/// QuickDraw also exports an `RGBColor` on the macOS test host.
private typealias RGBColor = CrossyDesign.RGBColor

final class EndgameNameStackDecisionTests: XCTestCase {
    func test_aRowThatFitsStaysARow() {
        XCTAssertFalse(EndgameNameStack.stacks([60, 40, 50], spacing: 16, within: 200))
        // Exactly the width: 60 + 40 + 50 and two gaps of 16 is 182.
        XCTAssertFalse(EndgameNameStack.stacks([60, 40, 50], spacing: 16, within: 182))
    }

    func test_aRowAPointTooWideStacks() {
        XCTAssertTrue(EndgameNameStack.stacks([60, 40, 50], spacing: 16, within: 181))
    }

    func test_oneNameWiderThanTheRoomStacks_soItWraps() {
        XCTAssertTrue(EndgameNameStack.stacks([400], spacing: 16, within: 335))
    }

    func test_noLimitNeverStacks() {
        XCTAssertFalse(EndgameNameStack.stacks([400, 400, 400], spacing: 16, within: nil))
        XCTAssertFalse(EndgameNameStack.stacks([400, 400, 400], spacing: 16, within: .infinity))
    }

    func test_noNamesIsAnEmptyRow() {
        XCTAssertFalse(EndgameNameStack.stacks([], spacing: 16, within: 0))
    }
}

// MARK: - Laid out

@MainActor
final class EndgameNameStackLayoutTests: XCTestCase {
    /// The worst case: six people with long names.
    static let six = [
        "Maximiliana Oyelaran-Whitcombe", "Bartholomew Featherstonehaugh",
        "Anastasiya Villalobos-Okonkwo", "Christabel Adeyemi-Lindqvist", "Guinevere Montgomery-Achebe",
        "Leopoldina Szczepanowska-Reyes",
    ]
    static let three = ["Mara", "Ivo", "Sena"]

    /// The laid-out size of a view at a proposed width.
    private func size<V: View>(_ view: V, width: CGFloat) -> CGSize {
        let renderer = ImageRenderer(content: view)
        renderer.proposedSize = ProposedViewSize(width: width, height: nil)
        renderer.scale = 2
        guard let image = renderer.cgImage else {
            XCTFail("render failed")
            return .zero
        }
        return CGSize(width: CGFloat(image.width) / 2, height: CGFloat(image.height) / 2)
    }

    private func names(_ names: [String], alignment: HorizontalAlignment = .center) -> some View {
        EndgameNameStack(alignment: alignment, spacing: 16, lineSpacing: 4) {
            ForEach(Array(names.enumerated()), id: \.offset) { _, name in
                Text(verbatim: name)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .font(.system(size: EndgameType.sentence, weight: .semibold))
    }

    private func line(_ text: String) -> CGSize {
        size(
            Text(verbatim: text).font(.system(size: EndgameType.sentence, weight: .semibold)).fixedSize(),
            width: 2000)
    }

    func test_threeShortNamesOnAPhone_oneRow_atFullSize() {
        let s = size(names(Self.three), width: 335)
        let one = line("Mara")
        XCTAssertEqual(s.height, one.height, accuracy: 1, "one line")
        XCTAssertEqual(s.width, line("Mara").width + line("Ivo").width + line("Sena").width + 32, accuracy: 2)
    }

    func test_sixLongNamesOnAnSE_stackOneToALine_atFullSize() {
        // An iPhone SE's band: 375 less 20 each side.
        let s = size(names(Self.six), width: 335)
        let one = line("Mara").height
        XCTAssertLessThanOrEqual(s.width, 335, "never wider than the band")
        // Every name at full size on its own line, and a name wider than the band on two: nothing
        // scaled down to squeeze in, nothing cut short.
        let lines = Self.six.map { line($0).width > 335 ? 2 : 1 }.reduce(0, +)
        XCTAssertGreaterThan(lines, 6, "the premise: some of these names are wider than an SE")
        XCTAssertEqual(s.height, one * CGFloat(lines) + 4 * 5, accuracy: 2)
    }

    func test_aNameTooLongForTheWidth_wraps_neverElides() {
        let name = "Maximiliana Oyelaran-Whitcombe"
        let s = size(names([name]), width: 200)
        XCTAssertGreaterThan(line(name).width, 200, "the premise: one line is too wide")
        XCTAssertLessThanOrEqual(s.width, 200)
        XCTAssertGreaterThanOrEqual(s.height, line(name).height * 2 - 1, "it wraps")
    }

    func test_aWideScreenKeepsTheRow() {
        let row = Self.six.map { line($0).width }.reduce(0, +) + 16 * 5
        let s = size(names(Self.six), width: row + 1)
        XCTAssertEqual(s.height, line("Mara").height, accuracy: 1)
    }
}

// MARK: - The titles' band on the stage

final class EndgameTitlesBandTests: XCTestCase {
    func test_aBandThatFitsStaysUnderTheBoard() {
        XCTAssertEqual(EndgameTitlesBand.top(under: 400, height: 200, floor: 800, ceiling: 100), 400)
    }

    func test_aBandTooTallForThePage_risesUntilItsFootClearsTheFloor() {
        XCTAssertEqual(EndgameTitlesBand.top(under: 400, height: 500, floor: 800, ceiling: 100), 300)
    }

    func test_itNeverRisesPastTheCeiling() {
        XCTAssertEqual(EndgameTitlesBand.top(under: 400, height: 900, floor: 800, ceiling: 100), 100)
    }
}

// MARK: - The running line under a tall Marquee

final class EndgameRunningLineBandTests: XCTestCase {
    func test_theLogClearsAsMuchAsTheBandTakes() {
        let p = EndgamePaperPage(
            numbers: EndgamePaperNumbers(), width: 375, height: 400, safeBottom: 0, margin: 60,
            textScale: 1, wideTags: false)
        XCTAssertEqual(p.logTop(open: 1, band: 150).clear, 150)
        XCTAssertEqual(p.logTop(open: 0.5, band: 150).clear, 75)
        XCTAssertEqual(p.logTop(open: 1).clear, EndgamePaperNumbers().runningLine, "the running line by default")
        XCTAssertEqual(p.logTop(open: 1, band: 10).clear, EndgamePaperNumbers().runningLine, "never less")
    }
}
