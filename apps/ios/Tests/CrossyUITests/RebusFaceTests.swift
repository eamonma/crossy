import CoreGraphics
import XCTest

#if canImport(AppKit)
    import AppKit
#endif

@testable import CrossyUI

// The type ladder (design/solve/REBUS.md R20 to R24): how a square's letters sit at rest, in the
// board's 36-unit square, the Swift twin of apps/web/src/ui/rebusFace.ts. One reader for every
// iOS surface that draws a square: the solve board, the endgame's stage, its word view and its
// replay, and the kiln.

final class RebusFaceTests: XCTestCase {
    private let max = "ABCDEFGHIJ"
    /// A narrow, even capital: every length of it reaches its rung's full size.
    private let even = "EEEEEEEEEE"
    /// Values that stress the fit: wide capitals, digits, real rebus answers.
    private let hard = [
        "MOON", "WWWW", "WWWWWWWWWW", "MMMMM", "EIGHTY", "SEVENTY", "0123456789", "HEART",
        "QUEEN", "ABCDEFGHIJ",
    ]

    // MARK: - R20 the ladder

    /// R20 lets a platform keep its own single glyph's centre if every rung shares it and
    /// clears the number and the pencil underline. iOS raises it from the 32 baseline's 23.36
    /// to 22, the highest centre at which the two-line rungs clear the underline.
    func test_R20_aSingleLetterIs24Units_onThePlatformsSharedCentre() {
        let face = RebusFace.of("A")
        XCTAssertEqual(face.lines, ["A"])
        XCTAssertEqual(face.size, 24)
        XCTAssertEqual(RebusFace.centreY, 22)
        XCTAssertEqual(face.centres[0], 22, accuracy: 0.0001)
        XCTAssertEqual(face.baselines[0], 22 + 24 * RebusFace.capHeight / 2, accuracy: 0.0001)
        XCTAssertEqual(face.x, 18)
        XCTAssertEqual(face.tracking, 0)
    }

    func test_R20_twoToFourLettersStayOnOneLine_eachStepSmaller() {
        let faces = ["EE", "EEE", "EEEE"].map { RebusFace.of($0) }
        for face in faces { XCTAssertEqual(face.lines.count, 1) }
        XCTAssertEqual(faces.map(\.size), [17, 14, 11.5])
    }

    func test_R20_fiveToTenLettersBreakOntoTwoLines_theLongerOnTop() {
        XCTAssertEqual(RebusFace.of("HEART").lines, ["HEA", "RT"])
        XCTAssertEqual(RebusFace.of("ABCDEF").lines, ["ABC", "DEF"])
        XCTAssertEqual(RebusFace.of("ABCDEFG").lines, ["ABCD", "EFG"])
        XCTAssertEqual(RebusFace.of(max).lines, ["ABCDE", "FGHIJ"])
    }

    func test_R20_theRungsArePinned_fiveToTen() {
        let sizes = (5...10).map { RebusFace.of(String(even.prefix($0))).size }
        XCTAssertEqual(sizes, [11, 11, 10, 10, 9.2, 9.2])
        XCTAssertEqual(RebusFace.ladder, [0, 24, 17, 14, 11.5, 11, 11, 10, 10, 9.2, 9.2])
    }

    func test_R20_theRungsNeverGrowAsAValueLengthens() {
        var last = CGFloat.infinity
        for n in 1...10 {
            let size = RebusFace.of(String(even.prefix(n))).size
            XCTAssertLessThanOrEqual(size, last, "\(n) letters")
            last = size
        }
    }

    func test_R20_tenLettersStandAboutAThirdOfALetter_neverASpeck() {
        XCTAssertGreaterThanOrEqual(RebusFace.of(even).size, 9)
        XCTAssertGreaterThanOrEqual(RebusFace.of(max).size, 8)
    }

    func test_R20_aWideLineTakesLessThanItsRung_neverMore() {
        XCTAssertEqual(RebusFace.of("HEART").size, 11)
        XCTAssertLessThan(RebusFace.of("MOON").size, 11.5)
        for value in hard {
            let rung = RebusFace.ladder[value.count]
            XCTAssertLessThanOrEqual(RebusFace.of(value).size, rung, value)
        }
    }

    func test_R20_everyRungSharesTheSingleGlyphsVisualCentre() {
        let single = RebusFace.of("A").centres[0]
        for n in 2...10 {
            let face = RebusFace.of(String(max.prefix(n)))
            let middle = (face.centres.first! + face.centres.last!) / 2
            XCTAssertEqual(middle, single, accuracy: 0.001, "\(n) letters")
        }
    }

    func test_R20_smallCapitalsTakeAbout3PercentTracking() {
        let face = RebusFace.of("HEART")
        XCTAssertEqual(face.tracking, face.size * 0.03, accuracy: 0.0001)
    }

    // MARK: - R21 it always fits

    func test_R21_everyLineFitsTheInkWidth_atEveryLengthToTen() {
        let values = (2...10).map { String(max.prefix($0)) } + hard
        for value in values {
            let face = RebusFace.of(value)
            for line in face.lines {
                XCTAssertLessThanOrEqual(
                    RebusFace.ems(line) * face.size, RebusFace.inkWidth + 0.01,
                    "\(value): \(line)")
            }
        }
    }

    func test_R21_everyLineSitsUnderTheClueNumberAndAboveTheSquaresFoot() {
        for n in 1...10 {
            let face = RebusFace.of(String(max.prefix(n)))
            let top = face.baselines.first! - RebusFace.capHeight * face.size
            let bottom = face.baselines.last!
            XCTAssertGreaterThanOrEqual(top, GridModule.numberBaseline + 1, "\(n) letters")
            XCTAssertLessThanOrEqual(bottom, 34, "\(n) letters")
        }
    }

    /// R20 lets a platform tune the sizes to its own face's advance. The fit's table must cover
    /// SF Pro's real characters at the board's weight, at the small sizes a rebus draws at (the
    /// Text cut, wider than Display), measured here with Core Text: an average measure let MOON
    /// and ten letters run past the square on the simulator.
    func test_R21_theFitsTableCoversSFProsCharacters_atTheBoardsWeightAndSizes() {
        #if canImport(AppKit)
            for size: CGFloat in [6, 7, 9, 12, 17] {
                let font = NSFont.systemFont(ofSize: size, weight: .semibold)
                for character in "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789" {
                    let width =
                        (String(character) as NSString).size(withAttributes: [.font: font]).width
                    XCTAssertLessThanOrEqual(
                        width / size, (RebusFace.advances[character] ?? 0) + 0.01,
                        "\(character) at \(size) pt")
                }
            }
        #endif
    }

    func test_R21_everyRungClearsThePencilUnderline_evenAtItsHeaviest_D33() {
        // Zoomed far out the underline's weight is capped at its room: its top is highest then.
        let underline = PencilUnderline.rect(
            in: GridModule.cellRect(0, cols: 1), scale: .leastNonzeroMagnitude)
        for n in 1...10 {
            for narrow in [false, true] {
                let face = RebusFace.of(String(max.prefix(n)), narrow: narrow)
                XCTAssertLessThanOrEqual(
                    face.baselines.last!, underline.minY, "\(n) letters, narrow \(narrow)")
            }
        }
    }

    // MARK: - R22 a friend's puck narrows it

    func test_R22_aPuckNarrowsARebusToTheNarrowWidth_setTowardTheStart() {
        for n in 2...10 {
            let face = RebusFace.of(String(max.prefix(n)), narrow: true)
            for line in face.lines {
                XCTAssertLessThanOrEqual(
                    RebusFace.ems(line) * face.size, RebusFace.narrowInkWidth + 0.01,
                    "\(n) letters")
            }
            XCTAssertEqual(face.x, 2 + RebusFace.narrowInkWidth / 2)
            XCTAssertLessThan(face.x, 18)
        }
        XCTAssertEqual(RebusFace.narrowInkWidth, 23)
        XCTAssertEqual(RebusFace.of("HEART", narrow: true).x, 13.5)
    }

    func test_R22_narrowLinesStayLeftOfTheFriendsPuck_whichStartsAtX25() {
        // The friend's initial puck: centre 30, radius 5.
        XCTAssertEqual(GridModule.avatarCenter.x - GridModule.avatarRadius, 25)
        let values = (2...10).map { String(max.prefix($0)) } + hard
        for value in values {
            let face = RebusFace.of(value, narrow: true)
            for line in face.lines {
                let right = face.x + RebusFace.ems(line) * face.size / 2
                XCTAssertLessThanOrEqual(right, 25 + 0.01, "\(value): \(line)")
            }
        }
    }

    func test_R22_aSingleLetterKeepsItsSizeWhenNarrow_theStepAsideIsTheBoards() {
        let face = RebusFace.of("A", narrow: true)
        XCTAssertEqual(face.size, 24)
        XCTAssertEqual(face.x, 18)
    }

    func test_R23_anEmptyValueDrawsNothing() {
        XCTAssertEqual(RebusFace.of("").lines, [])
    }

    // MARK: - R24 every square, scaled to its square

    func test_R24_aSingleLetterDrawsOnTheSharedCentre_andEachBoardKeepsItsOwnPlace() {
        // The solve board's glyph centre in module units, and a 54 pt chip centred on its middle.
        let board = SquareText.lines(
            "A", side: GridModule.unit, centre: SquareText.boardCentre(origin: .zero),
            singleShift: GridModule.glyphPresenceShift, narrow: true)
        XCTAssertEqual(board.count, 1)
        XCTAssertEqual(board[0].at.x, 18 + GridModule.glyphPresenceShift, accuracy: 0.001)
        XCTAssertEqual(board[0].at.y, RebusFace.centreY, accuracy: 0.001)
        XCTAssertEqual(board[0].size, 24)

        let chip = SquareText.lines("A", side: 54, centre: CGPoint(x: 27, y: 27))
        XCTAssertEqual(chip[0].at, CGPoint(x: 27, y: 27))
        XCTAssertEqual(chip[0].size, 36, accuracy: 0.001)
    }

    func test_R24_aRebusIsTheLadderScaledToItsSquare_neverOneLinePastFour() {
        let side: CGFloat = 72
        let scale = side / GridModule.unit
        let placed = SquareText.lines("HEART", side: side, centre: CGPoint(x: 36, y: 36))
        let face = RebusFace.of("HEART")
        XCTAssertEqual(placed.map(\.text), ["HEA", "RT"])
        XCTAssertEqual(placed[0].size, face.size * scale, accuracy: 0.001)
        XCTAssertEqual(placed[0].tracking, face.tracking * scale, accuracy: 0.001)
        // The lines straddle the single glyph's centre, a pitch apart.
        XCTAssertEqual((placed[0].at.y + placed[1].at.y) / 2, 36, accuracy: 0.001)
        XCTAssertLessThan(placed[0].at.y, placed[1].at.y)
    }

    func test_R24_R22_aNarrowRebusStepsTowardTheStart_insteadOfTheSingleLettersShift() {
        let placed = SquareText.lines(
            "HEART", side: GridModule.unit, centre: CGPoint(x: 18, y: 23.36),
            singleShift: GridModule.glyphPresenceShift, narrow: true)
        XCTAssertEqual(placed[0].at.x, 2 + RebusFace.narrowInkWidth / 2, accuracy: 0.001)
    }
}
