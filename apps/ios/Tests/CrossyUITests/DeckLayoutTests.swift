import CrossyCopy
import XCTest

@testable import CrossyUI

// Deck geometry (ID-4; the SP-i2 rig's numbers). The math is pure so the layout is
// pinned headlessly: the top row and the specials row fill the deck width exactly,
// the home row centers inside it, and the key set is the full alphabet plus
// backspace and the rebus key (EXPERIENCE.md baseline).

final class DeckLayoutTests: XCTestCase {
    /// iPhone-ish deck widths, including a non-integral one.
    private let widths: [CGFloat] = [366, 390, 402.5, 430]

    func test_topRow_tenKeysAndNineGapsFillTheDeckWidthExactly_ID4() {
        for width in widths {
            XCTAssertEqual(
                DeckLayout.rowWidth(row: 0, deckWidth: width), width, accuracy: 0.001)
        }
    }

    func test_specialsRow_rebusPlusSevenLettersPlusBackspaceFillsTheWidthExactly_ID4() {
        for width in widths {
            XCTAssertEqual(
                DeckLayout.rowWidth(row: 2, deckWidth: width), width, accuracy: 0.001)
        }
    }

    func test_homeRow_nineKeysSitInsideTheDeckWidth_centeredByTheView() {
        for width in widths {
            XCTAssertLessThan(DeckLayout.rowWidth(row: 1, deckWidth: width), width)
        }
    }

    /// design/solve/REBUS.md R1 and R12: the Rebus key leads the bottom letter row, opposite
    /// delete and as wide, never behind a menu; while an entry is open it is Done.
    func test_R1_theRebusKeyLeadsTheBottomRow_asWideAsDelete_R12_itsFaceIsDoneWhileOpen() {
        XCTAssertEqual(DeckLayout.keys(row: 2).first, .rebus)
        XCTAssertEqual(DeckLayout.keys(row: 2).last, .backspace)
        for width in widths {
            XCTAssertEqual(
                DeckLayout.width(of: .rebus, deckWidth: width),
                DeckLayout.width(of: .backspace, deckWidth: width))
            XCTAssertGreaterThan(
                DeckLayout.width(of: .rebus, deckWidth: width),
                DeckLayout.width(of: .letter("Q"), deckWidth: width))
        }
        XCTAssertEqual(ClueSpeech.deckKeyLabel(.rebus, rebusOpen: false), Copy.solve.rebus.start)
        XCTAssertEqual(ClueSpeech.deckKeyLabel(.rebus, rebusOpen: true), Copy.solve.rebus.commit)
        XCTAssertEqual(DeckKeyFace.of(.rebus, rebusOpen: false), .legend(Copy.solve.rebus.legend))
        XCTAssertEqual(DeckKeyFace.of(.rebus, rebusOpen: true), .symbol("checkmark"))
    }

    func test_keys_coverTheFullAlphabetOnceWithRebusLeadingAndBackspaceTrailing() {
        let rows = (0..<DeckLayout.letterRows.count).map { DeckLayout.keys(row: $0) }
        XCTAssertEqual(rows[2].first, .rebus)
        XCTAssertEqual(rows[2].last, .backspace)
        let letters = rows.flatMap { row in
            row.compactMap { key -> Character? in
                if case .letter(let character) = key { return character }
                return nil
            }
        }
        XCTAssertEqual(letters.count, 26)
        XCTAssertEqual(Set(letters), Set("ABCDEFGHIJKLMNOPQRSTUVWXYZ"))
    }

    /// Four rows since Home Row (design/solve/UX.md, 2026-12-05): three letter rows and
    /// the verb row, each a key height, on the class's row pitch.
    func test_deckHeight_isFourRowsOnThePitch_homeRow() {
        for deviceClass in [SolveDeviceClass.compact, .standard, .large] {
            let metrics = SolveClassMetrics(deviceClass)
            XCTAssertEqual(
                DeckLayout.deckHeight(metrics), metrics.rowPitch * 3 + metrics.keyHeight)
        }
        XCTAssertEqual(DeckLayout.deckHeight(SolveClassMetrics(.compact)), 194)
        XCTAssertEqual(DeckLayout.deckHeight(SolveClassMetrics(.standard)), 221)
        XCTAssertEqual(DeckLayout.deckHeight(SolveClassMetrics(.large)), 236)
    }

    /// The letter rows alone (17.1b): KeyDeck draws three rows, and the verb row is the
    /// room's instrument layer's, so the reaction key and the verb keys are one row.
    /// Their height is the layout's letter deck exactly.
    func test_letterRowsHeight_isTheLayoutsLetterDeck() {
        let screens: [(CGSize, SolveSafeArea)] = [
            (CGSize(width: 375, height: 667), SolveSafeArea(top: 64, bottom: 0)),
            (CGSize(width: 402, height: 874), SolveSafeArea(top: 116, bottom: 34)),
            (CGSize(width: 440, height: 956), SolveSafeArea(top: 116, bottom: 34)),
        ]
        for (size, safeArea) in screens {
            let layout = SolveLayout.make(screen: size, safeArea: safeArea)
            XCTAssertEqual(
                DeckLayout.letterRowsHeight(layout.metrics), layout.letterDeck.height,
                accuracy: 0.001)
        }
    }

    func test_classMetrics_keyHeightsAndPitches_homeRow() {
        XCTAssertEqual(SolveClassMetrics(.compact).keyHeight, 44)
        XCTAssertEqual(SolveClassMetrics(.compact).rowPitch, 50)
        XCTAssertEqual(SolveClassMetrics(.standard).keyHeight, 50)
        XCTAssertEqual(SolveClassMetrics(.standard).rowPitch, 57)
        XCTAssertEqual(SolveClassMetrics(.large).keyHeight, 53)
        XCTAssertEqual(SolveClassMetrics(.large).rowPitch, 61)
    }

    // MARK: - The verb row (design/solve/UX.md)

    func test_verbRow_reactionPreviousDirectionNextPencil_inOrder_D33() {
        XCTAssertEqual(
            DeckLayout.verbKeys, [.react, .previousClue, .direction, .nextClue, .pencil])
    }

    /// The verb row's proportions (owner, 2026-12-06): the reaction key and the pencil
    /// key keep the specials' width, so they stack under REBUS and backspace; previous
    /// and next are `verbArrowRatio` of it, and the bar takes what is left, so the row
    /// still fills the width exactly. The pencil key's width comes out of the bar
    /// ("direction switching does not need to be this big").
    func test_verbRow_reactionKeyArrowsBarAndPencilFillTheWidthExactly_D33() {
        XCTAssertEqual(DeckLayout.verbArrowRatio, 1.7)
        for width in widths {
            let special = DeckLayout.specialKeyWidth(deckWidth: width)
            XCTAssertEqual(DeckLayout.verbKeyWidth(deckWidth: width), special)
            XCTAssertEqual(DeckLayout.pencilKeyWidth(deckWidth: width), special)
            XCTAssertEqual(
                DeckLayout.verbArrowWidth(deckWidth: width), special * 1.7, accuracy: 0.001)
            XCTAssertEqual(
                DeckLayout.verbKeyWidth(deckWidth: width)
                    + DeckLayout.verbArrowWidth(deckWidth: width) * 2
                    + DeckLayout.directionBarWidth(deckWidth: width)
                    + DeckLayout.pencilKeyWidth(deckWidth: width)
                    + DeckLayout.keySpacing * 4,
                width, accuracy: 0.001)
        }
    }

    func test_specialKeyWidth_isOneAndAHalfUnitsPlusHalfAGap_theRigsBackspace() {
        for width in widths {
            let unit = DeckLayout.keyWidth(deckWidth: width)
            XCTAssertEqual(
                DeckLayout.specialKeyWidth(deckWidth: width),
                unit * 1.5 + DeckLayout.keySpacing * 0.5,
                accuracy: 0.001)
        }
    }
}
