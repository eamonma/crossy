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

    /// The page runs on under the room's bar, so the page's own middle reads low. The line asks
    /// for the middle of what shows: from the page's top, under the board, to the bar's glass.
    func test_line_theMiddleOfWhatShows_isHalfwayFromThePagesTopToTheBar() {
        XCTAssertEqual(EndgamePaperPage.middle(height: 355, barInset: 88), 133.5)
        XCTAssertEqual(EndgamePaperPage.middle(height: 394, barInset: 88), 153)
        // No home indicator: the bar sits lower, and the middle with it.
        XCTAssertEqual(EndgamePaperPage.middle(height: 355, barInset: 54), 150.5)
        XCTAssertEqual(EndgamePaperPage.middle(height: 40, barInset: 88), 0, "never above the page")
    }

    /// The bar's inset is read from the layout: the home indicator's band the page is handed, the
    /// lift and the glass, the frame the bar itself is drawn in.
    func test_line_theBarsInset_isTheFrameTheBarIsDrawnIn() {
        for safeBottom: CGFloat in [0, 21, 34] {
            let place = EndgamePageFrame(
                frame: CGRect(x: 0, y: 497, width: 393, height: 355), safeBottom: safeBottom)
            let p = EndgamePaperPage(
                numbers: Self.n, width: 393, height: 355, safeBottom: safeBottom, margin: 60,
                textScale: 1, wideTags: false)
            let bar = EndgameDock(page: place, numbers: Self.n).bar
            XCTAssertEqual(p.barInset, place.frame.maxY - bar.minY, accuracy: 1e-9)
            XCTAssertEqual(p.glassTop, p.height - p.barInset, accuracy: 1e-9)
        }
    }

    func test_line_sitsInTheMiddleOfWhatShows_notOfThePageUnderTheBar() {
        let p = Self.page(height: 600)
        let line = p.line(longest: 60, sentence: 22)
        XCTAssertEqual(line, (600 - 34 - 2 - 52) / 2, accuracy: 1e-9)
        XCTAssertEqual(line, p.glassTop / 2, accuracy: 1e-9)
    }

    /// On a phone, in the room's own layout: the middle of what shows, or as near it as three
    /// caption lines above the line allow. The 16 Pro Max has the room; the 16 stops at three lines.
    func test_line_onAPhone_isTheMiddleOfWhatShows_orAsNearAsThreeCaptionLinesAllow() {
        let phones: [(CGSize, SolveSafeArea)] = [
            (CGSize(width: 393, height: 852), SolveSafeArea(top: 59, bottom: 34)),
            (CGSize(width: 440, height: 956), SolveSafeArea(top: 62, bottom: 34)),
        ]
        for (screen, safe) in phones {
            let place = EndgameSurface.page(in: SolveLayout.make(screen: screen, safeArea: safe))
            let p = EndgamePaperPage(
                numbers: Self.n, width: place.frame.width, height: place.frame.height,
                safeBottom: place.safeBottom, margin: 60, textScale: 1, wideTags: false)
            let three = p.captionTop + p.pitch * 0.62
                + EndgamePaperPage.captionCap(base: 22, scale: 1, deck: false)
            let at = "\(screen.width) wide"
            XCTAssertEqual(p.line(longest: 60, sentence: 22), max(p.glassTop / 2, three), accuracy: 1e-9, at)
        }
    }

    /// The row that is now sits exactly on the line: the log is drawn from the line, so the
    /// anchor moves with the mark, and the mark is centred on the line.
    func test_line_theRowThatIsNowSitsOnTheLine_whereverTheLineIs() {
        for line: CGFloat in [133.5, 153, 184.6] {
            for (centre, hang) in [(22.0, CGFloat(22)), (512.0, CGFloat(26.84))] {
                let top = EndgamePaperPage.rowTop(line: line, centre: centre, y: centre, hang: hang)
                XCTAssertEqual(top + hang, line, accuracy: 1e-9)
                // The next row down the log sits as far below.
                XCTAssertEqual(
                    EndgamePaperPage.rowTop(line: line, centre: centre + 44, y: centre, hang: hang),
                    top + 44, accuracy: 1e-9)
            }
            let mark = EndgamePaperPage.mark(line: line, tick: 9, stroke: 2)
            XCTAssertEqual(mark.midY, line, accuracy: 1e-9)
            XCTAssertEqual(mark.minX, 0)
            XCTAssertEqual(mark.size, CGSize(width: 9, height: 2))
            // A tap reads the log from the same line.
            XCTAssertEqual(EndgameTouch.logPoint(CGPoint(x: 30, y: line), lineY: line, logY: 700).y, 700)
        }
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

    func test_line_rule_isTheAskedPlace_neverAboveThreeCaptionLines() {
        XCTAssertEqual(EndgamePaperPage.line(asked: 150, three: 120), 150)
        XCTAssertEqual(EndgamePaperPage.line(asked: 100, three: 120), 120)
        XCTAssertEqual(EndgamePaperPage.line(asked: 180, three: 120), 180)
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

    // MARK: - The log's top edge

    func test_logTop_withNoStamp_thePageRunsToItsTopEdge_underAShortFade() {
        let top = Self.page().logTop(open: 0)
        XCTAssertEqual(top.clear, 0)
        XCTAssertEqual(top.fade, EndgamePaperPage.restFade)
        XCTAssertLessThan(top.fade, EndgamePaperPage.runningFade)
    }

    func test_logTop_whileAStampStands_theRunningLineIsClear_soTheStampNeverSitsOverInk() {
        let top = Self.page().logTop(open: 1)
        XCTAssertEqual(top.clear, Self.n.runningLine)
        XCTAssertEqual(top.fade, EndgamePaperPage.runningFade)
    }

    func test_logTop_betweenTheTwo_movesWithoutAJump() {
        let p = Self.page()
        let half = p.logTop(open: 0.5)
        XCTAssertEqual(half.clear, Self.n.runningLine / 2, accuracy: 1e-9)
        XCTAssertGreaterThan(half.fade, EndgamePaperPage.restFade)
        XCTAssertLessThan(half.fade, EndgamePaperPage.runningFade)
        XCTAssertEqual(p.logTop(open: -1), p.logTop(open: 0))
        XCTAssertEqual(p.logTop(open: 2), p.logTop(open: 1))
    }

    func test_logTop_withNoStamp_aTapAnywhereOnThePageLands() {
        let top = Self.page().logTop(open: 0)
        XCTAssertTrue(top.takesTap(at: 0))
        XCTAssertTrue(top.takesTap(at: 5))
        XCTAssertTrue(top.takesTap(at: 30))
    }

    func test_logTop_whileAStampStands_aTapInTheClearBandIsIgnored_andOneBelowItLands() {
        let top = Self.page().logTop(open: 1)
        XCTAssertFalse(top.takesTap(at: 5))
        XCTAssertFalse(top.takesTap(at: Self.n.runningLine))
        XCTAssertTrue(top.takesTap(at: Self.n.runningLine + 1))
        // Half open, only the half that is clear refuses.
        let half = Self.page().logTop(open: 0.5)
        XCTAssertFalse(half.takesTap(at: Self.n.runningLine / 2 - 1))
        XCTAssertTrue(half.takesTap(at: Self.n.runningLine / 2 + 1))
    }

    func test_band_opensAsAStampLands_standsWithIt_andClosesAsItDissolves() {
        let (life, press) = (1.2, 0.12)
        func band(_ age: Double?) -> Double {
            EndgamePaperPage.band(stampAge: age, life: life, press: press, still: false)
        }
        XCTAssertEqual(band(nil), 0)
        // No pop: it starts from nothing as the stamp appears, and ends at nothing as it goes.
        XCTAssertEqual(band(0), 0, accuracy: 1e-9)
        XCTAssertGreaterThan(band(0.06), 0)
        XCTAssertLessThan(band(0.06), 1)
        XCTAssertEqual(band(press), 1, accuracy: 1e-9)
        XCTAssertEqual(band(0.85), 1, accuracy: 1e-9)
        XCTAssertLessThan(band(1.05), 1)
        XCTAssertEqual(band(life - 1e-9), 0, accuracy: 1e-6)
    }

    func test_band_underReduceMotion_isWholeWhileAStampStands_andNoneWithout() {
        XCTAssertEqual(EndgamePaperPage.band(stampAge: nil, life: 1.2, press: 0.12, still: true), 0)
        XCTAssertEqual(EndgamePaperPage.band(stampAge: 0, life: 1.2, press: 0.12, still: true), 1)
        XCTAssertEqual(EndgamePaperPage.band(stampAge: 1.1, life: 1.2, press: 0.12, still: true), 1)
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
