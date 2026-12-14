import CoreGraphics
import CrossyProtocol
import Foundation
import XCTest

@testable import CrossyUI

// Paper, iOS's look for the endgame (ENDGAME-SURFACE.md sections 6 and 8): the type scale, the
// page's measures, where rows sit and where the line sits, a caption's step down the scale, and
// what a tap on the page lands on. Pure arithmetic; the drawing is checked in simulator stills.

final class EndgamePaperTests: XCTestCase {
    static let n = EndgamePaperNumbers.ios

    /// A 17e-sized page: 390 wide, 300 under the board, 34 of home indicator.
    static func page(width: CGFloat = 390, height: CGFloat = 300, scale: CGFloat = 1) -> EndgamePaperPage {
        EndgamePaperPage(
            numbers: n, width: width, height: height, safeBottom: 34, margin: 60, textScale: scale,
            wideTags: false)
    }

    static func word(_ number: Int, _ length: Int) -> EndgameRowWord {
        EndgameRowWord(
            clue: EndgameClue(number: number, direction: .across), cells: Array(0..<length),
            chips: (0..<length).map { _ in EndgameChip(letter: "A", owner: nil) })
    }

    // MARK: - The type scale (section 8)

    func test_type_oneScale_theSystemsStepsAndNothingBetween() {
        XCTAssertEqual(EndgameType.ladder, [12, 13, 15, 17, 20, 22, 28, 34])
        XCTAssertEqual(EndgameType.step(atMost: 21.9), 20)
        XCTAssertEqual(EndgameType.step(atMost: 22), 22)
        XCTAssertEqual(EndgameType.step(atMost: 40), 34)
        // What does not fit steps down the scale and stops at 15.
        XCTAssertEqual(EndgameType.step(atMost: 12), 15)
    }

    func test_type_aDeckSitsTwoStepsUnderItsHeadline() {
        XCTAssertEqual(EndgameType.deck(of: 22), 17)
        XCTAssertEqual(EndgameType.deck(of: 20), 15)
        XCTAssertEqual(EndgameType.deck(of: 15), 12)
    }

    func test_type_trackingAddsNothingBelowTwenty_andTightensAsDisplayTypeGrows() {
        XCTAssertEqual(EndgameType.tracking(17), 0)
        XCTAssertEqual(EndgameType.tracking(15), 0)
        XCTAssertEqual(EndgameType.tracking(20), -0.2, accuracy: 1e-9)
        XCTAssertEqual(EndgameType.tracking(22), -0.22, accuracy: 1e-9)
        XCTAssertEqual(EndgameType.tracking(28), -0.448, accuracy: 1e-9)
        XCTAssertEqual(EndgameType.tracking(34), -0.68, accuracy: 1e-9)
    }

    func test_type_leadingOpensAsTypeIsReadForLonger() {
        // A headline 1.21, a row's sentence 1.25, a deck or a clue's text 1.31.
        XCTAssertEqual(EndgameType.line(22, .headline) / 22, 1.21, accuracy: 0.005)
        XCTAssertEqual(EndgameType.line(22, .paragraph) / 22, 1.25, accuracy: 0.005)
        XCTAssertEqual(EndgameType.line(17, .prose) / 17, 1.31, accuracy: 0.005)
    }

    func test_type_noParagraphEndsOnOneWord() {
        XCTAssertEqual(EndgameType.unwidowed("Sena placed 8 squares in 0:26."), "Sena placed 8 squares in\u{00A0}0:26.")
        XCTAssertEqual(EndgameType.unwidowed("Two words"), "Two words")
        XCTAssertEqual(EndgameType.unwidowed("One"), "One")
        let parts: [SentencePart] = [.person(userId: "a", name: "Bo"), .text(" finished 4 Down.")]
        XCTAssertEqual(EndgameType.unwidowed(parts).last, .text(" finished 4\u{00A0}Down."))
    }

    // MARK: - A caption's step down (sections 2.5 and 8)

    func test_caption_descendsTheScaleFromItsStepToFifteen() {
        XCTAssertEqual(EndgameType.descent(from: 22), [22, 20, 17, 15])
        XCTAssertEqual(EndgameType.descent(from: 20), [20, 17, 15])
        XCTAssertEqual(EndgameType.descent(from: 15), [15])
    }

    func test_fit_aSentenceThatDoesNotFitStepsDownOneStep_neverByAFraction() {
        // Fits: unchanged.
        XCTAssertEqual(EndgamePaperPage.fit(1, base: 22, tallest: 100, space: 120), 1)
        // Does not fit at 22: the share that puts it on 20.
        XCTAssertEqual(EndgamePaperPage.fit(1, base: 22, tallest: 200, space: 120) * 22, 20, accuracy: 1e-9)
        // Already at 17: the next is 15.
        XCTAssertEqual(EndgamePaperPage.fit(17.0 / 22, base: 22, tallest: 200, space: 120) * 22, 15, accuracy: 1e-9)
        // At 15 there is no step left.
        XCTAssertEqual(EndgamePaperPage.fit(15.0 / 22, base: 22, tallest: 200, space: 120) * 22, 15, accuracy: 1e-9)
    }

    func test_captionCap_threeHeadlineLines_orTwoOverATwoLineDeck() {
        let three = EndgamePaperPage.captionCap(base: 22, scale: 1, deck: false)
        XCTAssertEqual(three, 3 * EndgameType.line(22, .headline) + 1, accuracy: 1e-9)
        let full = EndgamePaperPage.captionCap(base: 22, scale: 1, deck: true)
        XCTAssertEqual(
            full, 2 * EndgameType.line(22, .headline) + 22 * 0.16 + 2 * EndgameType.line(17, .prose) + 1,
            accuracy: 1e-9)
        XCTAssertGreaterThan(full, three)
    }

    // MARK: - The page's measures (section 6)

    func test_page_theMarginIsTheBoardsColumnLineNearestSixty() {
        // A board whose first column starts at 2, squares 25.8 wide: lines at 2, 27.8, 53.6, 79.4.
        XCTAssertEqual(EndgamePaperPage.columnLine(near: 60, left: 2, square: 25.8, snap: 12), 53.6, accuracy: 1e-9)
        // Squares so large no line is near: 60 stands.
        XCTAssertEqual(EndgamePaperPage.columnLine(near: 60, left: 0, square: 90, snap: 12), 60)
        XCTAssertEqual(EndgamePaperPage.columnLine(near: 60, left: 0, square: 0, snap: 12), 60)
    }

    /// The line's tick and the time beside it never meet: for any margin the board gives, any text
    /// size and any length of game, the tick yields first and then the type, so the room's
    /// longest time fits between the tick and the margin.
    func test_page_theLinesTickNeverRunsIntoTheTime_atAnyLengthOrTextSize() {
        let times = ["0:05", "9:59", "20:37", "59:59", "1:05:12", "10:00:00"]
        for margin: CGFloat in [44, 48, 52, 53.6, 60, 72] {
            for scale: CGFloat in [0.8, 1, 1.35, 2, 3.1] {
                let p = EndgamePaperPage(
                    numbers: Self.n, width: 390, height: 300, safeBottom: 34, margin: margin,
                    textScale: scale, wideTags: false)
                for time in times {
                    let c = p.timeColumn(longest: time)
                    let at = "\(time) at margin \(margin), scale \(scale)"
                    XCTAssertGreaterThanOrEqual(c.tick, Self.n.tickLeast, at)
                    XCTAssertLessThanOrEqual(c.tick, Self.n.lineStroke.width, at)
                    XCTAssertGreaterThanOrEqual(c.x, c.tick + Self.n.tickGap - 1e-9, at)
                    XCTAssertEqual(c.x + c.width, margin - Self.n.timeInset, accuracy: 1e-9, at)
                    XCTAssertLessThanOrEqual(
                        EndgameStoryRows.timeWidth(longest: time, size: c.size), c.width + 1e-9, at)
                    XCTAssertLessThanOrEqual(c.size, EndgameType.time * p.small + 1e-9, at)
                    XCTAssertGreaterThan(c.size, 0, at)
                }
            }
        }
    }

    /// The demo's hour room runs past an hour on the solve clock, so a still shows the widest time.
    func test_theHourRoom_runsPastAnHour() {
        let room = EndgameFixtures.room("hour")
        XCTAssertEqual(room.key, "hour")
        XCTAssertGreaterThan(room.keystrokes.durationSeconds, 3600)
        XCTAssertLessThan(room.keystrokes.durationSeconds, 2 * 3600)
    }

    /// Where it fits, nothing gives: the tick is whole and the time is at its size.
    func test_page_aTimeThatFits_keepsTheWholeTickAndItsSize() {
        let c = Self.page().timeColumn(longest: "20:37")
        XCTAssertEqual(c.tick, Self.n.lineStroke.width)
        XCTAssertEqual(c.size, EndgameType.time)
        // An hour-long game on the same page: the tick yields before the type does.
        let long = Self.page().timeColumn(longest: "1:05:12")
        XCTAssertLessThan(long.tick, Self.n.lineStroke.width)
    }

    func test_page_timesHangShortOfTheMargin_wordsAndSentencesSetPastIt() {
        let p = Self.page()
        XCTAssertEqual(p.textX, 60 + 13)
        XCTAssertEqual(p.column, 390 - 60 - 13 - 20)
        XCTAssertEqual(p.timeWidth, 60 - 9)
    }

    func test_page_textSize_sentencesGrowTo135_smallTypeTo12_rowsTo12() {
        let p = Self.page(scale: 2)
        XCTAssertEqual(p.type, 1.35)
        XCTAssertEqual(p.small, 1.2)
        XCTAssertEqual(p.pitch, 44 * 1.2, accuracy: 1e-9)
        XCTAssertEqual(p.side, 22 * 1.2, accuracy: 1e-9)
        XCTAssertEqual(p.sentenceAsked, 22 * 1.35, accuracy: 1e-9)
        let small = Self.page(scale: 0.8)
        XCTAssertEqual(small.pitch, 44, "a row is never shorter than ROW")
    }

    func test_page_theGlassIsFiftyTwoTall_twoAboveTheHomeIndicator() {
        let p = Self.page()
        XCTAssertEqual(p.glassTop, 300 - 34 - 2 - 52)
    }

    // MARK: - Rows

    func test_words_sitOnOneLineWhereTheyFit_oneToALineWhereTheyDoNot() {
        let p = Self.page()
        let short = [Self.word(1, 3), Self.word(4, 4)]
        XCTAssertEqual(p.wordLines(short).count, 1)
        let long = [Self.word(1, 8), Self.word(9, 7)]
        XCTAssertEqual(p.wordLines(long).map(\.count), [1, 1])
    }

    func test_words_aLongWordsSquaresShrinkBeforeItRunsPastTheEdge() {
        let p = Self.page()
        let long = [Self.word(1, 15)]
        let side = p.wordSide(long[0...0].map { $0 })
        XCTAssertLessThan(side, p.side)
        XCTAssertLessThanOrEqual(p.tag + 15 * side, p.column + 1e-9)
        XCTAssertEqual(p.wordSide([Self.word(1, 3)]), p.side)
    }

    func test_rows_aWordRowIsRowTallForEachLine_aSentenceItsSetHeight() {
        let p = Self.page()
        let rows: [EndgameRow] = [
            .word(t: 1, event: 0, words: [Self.word(1, 3)]),
            .word(t: 2, event: 1, words: [Self.word(1, 8), Self.word(9, 7)]),
            .end(t: 3),
        ]
        XCTAssertEqual(p.heights(rows, sentences: [2: 80]), [44, 88, 80])
        // A sentence not yet measured stands at a row's height.
        XCTAssertEqual(p.heights(rows, sentences: [:])[2], 44)
    }

    func test_rows_theLineMeetsAWordRowThroughItsMiddle_aSentenceThroughItsFirstLine() {
        let p = Self.page()
        let rows: [EndgameRow] = [
            .word(t: 1, event: 0, words: [Self.word(1, 3)]),
            .end(t: 3),
            .word(t: 4, event: 1, words: [Self.word(1, 3)]),
        ]
        let heights: [CGFloat] = [44, 80, 44]
        let sentence: CGFloat = 22
        let centres = p.centres(rows, heights: heights, sentence: sentence)
        XCTAssertEqual(centres[0], 22, accuracy: 1e-9)
        XCTAssertEqual(centres[1], 44 + 22 * 1.22, accuracy: 1e-9)
        XCTAssertEqual(centres[2], 44 + 80 + 22, accuracy: 1e-9)
        // Every row's span is its height, end to end.
        let spans = p.spans(rows, centres: centres, heights: heights, sentence: sentence)
        XCTAssertEqual(spans.map(\.lowerBound), [0, 44, 124])
        XCTAssertEqual(spans.map(\.upperBound), [44, 124, 168])
    }

    // MARK: - The line

    func test_line_sitsAtItsShareOfThePage_whenEverySentenceClearsTheGlass() {
        let p = Self.page(height: 400)
        let line = p.line(longest: 60, sentence: 22)
        // LINE is 0.52; a caption needs `over + full` above it.
        let over = p.captionTop + p.pitch * 0.62
        let full = over + EndgamePaperPage.captionCap(base: 22, scale: 1, deck: true)
        XCTAssertEqual(line, max(400 * 0.52, full), accuracy: 1e-9)
    }

    func test_line_risesForTheRoomsLongestSentence_butNeverAboveThreeCaptionLines() {
        let p = Self.page(height: 400)
        let low = p.line(longest: 60, sentence: 22)
        let high = p.line(longest: 230, sentence: 22)
        XCTAssertLessThan(high, low)
        let three = p.captionTop + p.pitch * 0.62 + EndgamePaperPage.captionCap(base: 22, scale: 1, deck: false)
        XCTAssertGreaterThanOrEqual(high, three - 1e-9)
        XCTAssertEqual(p.line(longest: 2000, sentence: 22), three, accuracy: 1e-9)
    }

    func test_line_rule_isTheAskedPlaceBoundedByTheCaption() {
        XCTAssertEqual(EndgamePaperPage.line(asked: 150, three: 120, full: 160, glass: 200), 160)
        XCTAssertEqual(EndgamePaperPage.line(asked: 150, three: 120, full: 160, glass: 140), 150)
        XCTAssertEqual(EndgamePaperPage.line(asked: 100, three: 120, full: 160, glass: 110), 120)
        XCTAssertEqual(EndgamePaperPage.line(asked: 180, three: 120, full: 160, glass: 300), 180)
    }

    // MARK: - The page at rest

    /// The room with the 40 character name at rest on its end row, as the lab lays it out: the
    /// finish sentence (`lines` at 26.7 a line, padded 0.6 of SENTENCE above and below, as the
    /// stills measure it) over the end row, under the room's word rows.
    static func restingRoom(screen: CGSize, safeArea: SolveSafeArea, lines: Int) -> (
        page: EndgamePaperPage, rows: [EndgameRow], heights: [CGFloat], centres: [Double],
        line: CGFloat
    ) {
        let layout = SolveLayout.make(screen: screen, safeArea: safeArea)
        let place = EndgameSurface.page(in: layout)
        let p = EndgamePaperPage(
            numbers: n, width: place.frame.width, height: place.frame.height,
            safeBottom: place.safeBottom, margin: 60, textScale: 1, wideTags: false)
        let sentence: CGFloat = 22
        let padded = 2 * sentence * 0.6
        // The end row stands in for every sentence row: only a word row is set differently.
        let rows: [EndgameRow] = [
            .word(t: 1, event: 0, words: [word(1, 5)]),
            .word(t: 2, event: 1, words: [word(6, 4)]),
            .end(t: 3),
            .end(t: 4),
        ]
        let finish = 26.7 * CGFloat(lines) + padded
        let heights: [CGFloat] = [p.pitch, p.pitch, finish, 26.7 + padded]
        let centres = p.centres(rows, heights: heights, sentence: sentence)
        return (p, rows, heights, centres, p.line(longest: finish, sentence: sentence))
    }

    /// Every row's ink on the page, from its top: a sentence inside its padding, a word row's
    /// squares in the middle of its pitch.
    static func ink(
        _ r: (page: EndgamePaperPage, rows: [EndgameRow], heights: [CGFloat], centres: [Double], line: CGFloat),
        y: Double
    ) -> [ClosedRange<CGFloat>] {
        r.rows.indices.map { i in
            let top = r.line + CGFloat(r.centres[i] - y)
                - EndgamePaperPage.hang(r.rows[i], height: r.heights[i], sentence: 22)
            let inset = r.rows[i].isWord ? (r.page.pitch - r.page.side) / 2 : 22 * 0.6
            return (top + inset)...(top + r.heights[i] - inset)
        }
    }

    func test_rest_aRowAboveTheLineIsWholeOrAbsent_neverCut_onA17eAndAProMax() {
        let phones: [(String, CGSize, SolveSafeArea, Int)] = [
            ("iPhone 17e", CGSize(width: 390, height: 844), SolveSafeArea(top: 103, bottom: 34), 5),
            ("iPhone 17 Pro Max", CGSize(width: 440, height: 956), SolveSafeArea(top: 116, bottom: 34), 4),
        ]
        for (name, screen, safe, lines) in phones {
            let r = Self.restingRoom(screen: screen, safeArea: safe, lines: lines)
            let y = r.centres[r.rows.count - 1]
            let mask = r.page.mask(
                r.rows, centres: r.centres, heights: r.heights, sentence: 22, y: y, line: r.line,
                veil: 0, resting: true)
            let ink = Self.ink(r, y: y)
            for i in r.rows.indices where ink[i].upperBound < r.line {
                // The mask only grows down the page, so a row's two ends say all of it.
                let top = mask.opacity(at: ink[i].lowerBound)
                let bottom = mask.opacity(at: ink[i].upperBound)
                XCTAssertTrue(
                    (top == 1 && bottom == 1) || bottom == 0,
                    "\(name): row \(i) above the line is cut, \(top) at its top and \(bottom) at its foot")
            }
            // Nothing is set in the running line's band at rest.
            XCTAssertEqual(mask.opacity(at: r.page.numbers.runningLine - 1), 0, name)
        }
    }

    func test_rest_theFinishSentenceIsWholeWhereItFits_andAbsentWhereItDoesNot() {
        let proMax = Self.restingRoom(
            screen: CGSize(width: 440, height: 956), safeArea: SolveSafeArea(top: 116, bottom: 34),
            lines: 4)
        let e = Self.restingRoom(
            screen: CGSize(width: 390, height: 844), safeArea: SolveSafeArea(top: 103, bottom: 34),
            lines: 5)
        for (r, whole) in [(proMax, true), (e, false)] {
            let y = r.centres[3]
            let mask = r.page.mask(
                r.rows, centres: r.centres, heights: r.heights, sentence: 22, y: y, line: r.line,
                veil: 0, resting: true)
            let finish = Self.ink(r, y: y)[2]
            XCTAssertEqual(mask.opacity(at: finish.lowerBound), whole ? 1 : 0)
            XCTAssertEqual(mask.opacity(at: finish.upperBound), whole ? 1 : 0)
            // The row on the line is always whole.
            XCTAssertEqual(mask.opacity(at: Self.ink(r, y: y)[3].lowerBound), 1)
        }
    }

    func test_motion_thePageStillRunsUnderItsRunningLineWithAFade() {
        let r = Self.restingRoom(
            screen: CGSize(width: 390, height: 844), safeArea: SolveSafeArea(top: 103, bottom: 34),
            lines: 5)
        let mask = r.page.mask(
            r.rows, centres: r.centres, heights: r.heights, sentence: 22, y: r.centres[3],
            line: r.line, veil: 0, resting: false)
        let band = r.page.numbers.runningLine
        XCTAssertEqual(mask.opacity(at: band - 1), 0)
        XCTAssertEqual(mask.opacity(at: band + 15), 0.5, accuracy: 1e-9)
        XCTAssertEqual(mask.opacity(at: band + 30), 1)
        // A caption up: the page gives way under it, down to half a row over the line.
        let veiled = r.page.mask(
            r.rows, centres: r.centres, heights: r.heights, sentence: 22, y: r.centres[3],
            line: r.line, veil: 1, resting: false)
        XCTAssertEqual(veiled.opacity(at: band + 40), 0)
        XCTAssertEqual(veiled.opacity(at: r.line), 1)
    }

    // MARK: - Ink

    func test_ink_theRowOnTheLineIsFull_rowsAwayFallToQuietOverForty() {
        XCTAssertEqual(EndgamePaperPage.ink(centre: 100, y: 100, quiet: 0.42, reach: 40), 1, accuracy: 1e-9)
        XCTAssertEqual(EndgamePaperPage.ink(centre: 140, y: 100, quiet: 0.42, reach: 40), 0.42, accuracy: 1e-9)
        XCTAssertEqual(EndgamePaperPage.ink(centre: 400, y: 100, quiet: 0.42, reach: 40), 0.42, accuracy: 1e-9)
        let mid = EndgamePaperPage.ink(centre: 120, y: 100, quiet: 0.42, reach: 40)
        XCTAssertGreaterThan(mid, 0.42)
        XCTAssertLessThan(mid, 1)
    }

    // A moment shows once: while its caption is up its row is not drawn at all, not even as a
    // trace with other line breaks. As the caption fades the row comes back in step with it, so
    // it is there at its own ink the moment the caption has gone, with no jump.
    func test_caption_itsRowIsNotDrawnWhileItIsUp_andComesBackAsItGoes() {
        XCTAssertEqual(EndgamePaperPage.underCaption(1, shown: 1), 0)
        XCTAssertEqual(EndgamePaperPage.underCaption(0.42, shown: 1), 0)
        XCTAssertEqual(EndgamePaperPage.underCaption(1, shown: 0), 1)
        XCTAssertEqual(EndgamePaperPage.underCaption(0.42, shown: 0), 0.42, accuracy: 1e-9)
        // In between it follows the caption, never ahead of it, so the two are never both whole.
        var last = 0.0
        for step in stride(from: 1.0, through: 0, by: -0.05) {
            let ink = EndgamePaperPage.underCaption(0.8, shown: step)
            XCTAssertGreaterThanOrEqual(ink, last - 1e-12)
            XCTAssertLessThanOrEqual(ink + 0.8 * step, 0.8 + 1e-9)
            last = ink
        }
    }

    func test_caption_arrivesOverArrive_andThePageGivesWayAheadOfIt() {
        XCTAssertEqual(EndgamePaperPage.shown(age: 0, out: 1, arrive: 0.22), 0)
        XCTAssertEqual(EndgamePaperPage.shown(age: 0.22, out: 1, arrive: 0.22), 1)
        XCTAssertEqual(EndgamePaperPage.shown(age: 5, out: 0, arrive: 0.22), 0)
        // The veil leads the caption in, so a caption and a row are never both half there.
        let half = EndgamePaperPage.shown(age: 0.05, out: 1, arrive: 0.22)
        XCTAssertGreaterThan(EndgamePaperPage.veil(half), half)
        XCTAssertEqual(EndgamePaperPage.veil(0), 0)
        XCTAssertEqual(EndgamePaperPage.veil(1), 1)
    }

    func test_stamp_landsPressedDownFromALittleLarge_andDissolvesInItsLastQuarterWithoutMoving() {
        let life = 1.2
        let start = EndgamePaperPage.stamp(age: 0, life: life, press: 0.12)
        XCTAssertGreaterThan(start.scale, 1)
        let landed = EndgamePaperPage.stamp(age: 0.12, life: life, press: 0.12)
        XCTAssertEqual(landed.scale, 1, accuracy: 1e-9)
        XCTAssertEqual(landed.opacity, 1, accuracy: 1e-9)
        XCTAssertEqual(EndgamePaperPage.stamp(age: 0.85, life: life, press: 0.12).opacity, 1, accuracy: 1e-9)
        XCTAssertLessThan(EndgamePaperPage.stamp(age: 1.0, life: life, press: 0.12).opacity, 1)
        XCTAssertEqual(EndgamePaperPage.stamp(age: 1.2, life: life, press: 0.12).opacity, 0, accuracy: 1e-9)
        XCTAssertEqual(EndgamePaperPage.stamp(age: 1.0, life: life, press: 0.12).scale, 1, accuracy: 1e-9)
    }

    // MARK: - A tap on the page (section 2.4, whole-row tap)

    func test_hit_aWordRowIsOneTarget_itsTimeAndGapsIncluded() {
        let p = Self.page()
        let rows: [EndgameRow] = [
            .word(t: 1, event: 0, words: [Self.word(1, 3), Self.word(4, 4)]),
            .end(t: 3),
        ]
        let heights = p.heights(rows, sentences: [1: 60])
        let centres = p.centres(rows, heights: heights, sentence: 22)
        let drawn = p.drawn(rows, centres: centres, heights: heights, sentence: 22)
        // In the time column: the first word.
        XCTAssertEqual(EndgameTouch.target(at: CGPoint(x: 10, y: 20), rows: drawn), .word(row: 0, word: 0))
        // Past the second word's squares, at the trailing edge: the second word.
        XCTAssertEqual(EndgameTouch.target(at: CGPoint(x: 380, y: 20), rows: drawn), .word(row: 0, word: 1))
        // The end row goes to its moment.
        XCTAssertEqual(EndgameTouch.target(at: CGPoint(x: 200, y: 70), rows: drawn), .moment(row: 1))
        // Past the end, nothing.
        XCTAssertNil(EndgameTouch.target(at: CGPoint(x: 200, y: 500), rows: drawn))
    }

    func test_hit_stackedWords_theTappedLineDecidesFirst() {
        let p = Self.page()
        let rows: [EndgameRow] = [.word(t: 1, event: 0, words: [Self.word(1, 8), Self.word(9, 7)])]
        let heights = p.heights(rows, sentences: [:])
        let centres = p.centres(rows, heights: heights, sentence: 22)
        let drawn = p.drawn(rows, centres: centres, heights: heights, sentence: 22)
        XCTAssertEqual(EndgameTouch.target(at: CGPoint(x: 300, y: 10), rows: drawn), .word(row: 0, word: 0))
        XCTAssertEqual(EndgameTouch.target(at: CGPoint(x: 80, y: 60), rows: drawn), .word(row: 0, word: 1))
    }
}
