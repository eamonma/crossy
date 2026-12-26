import CoreGraphics
import CoreText
import CrossyCopy
import CrossyProtocol
import CrossySlop
import Foundation
import XCTest

@testable import CrossyUI

/// The example on an empty poster: which one, and how it is set in the poster's own letters.
final class SlopExampleTests: XCTestCase {
    /// What the prompt has over the keyboard, on the narrowest phone the app is on and up.
    private static let fields: [(name: String, size: CGSize)] = [
        ("SE, zoomed", CGSize(width: 288, height: 200)), ("SE", CGSize(width: 343, height: 285)),
        ("17e", CGSize(width: 354, height: 330)), ("17", CGSize(width: 366, height: 350)),
        ("17 Pro Max", CGSize(width: 404, height: 420)),
    ]

    private func font(_ face: SlopPoster.Face) -> CTFont {
        _ = SlopFace.ready
        return CTFontCreateWithName((face == .wide ? SlopFace.bowlby : .anton).postScript as CFString, 100, nil)
    }
    private func advance(_ face: SlopPoster.Face, _ character: Character) -> CGFloat {
        let line = CTLineCreateWithAttributedString(
            NSAttributedString(
                string: String(SlopPoster.capital(character) ?? character),
                attributes: [NSAttributedString.Key(kCTFontAttributeName as String): font(face)]))
        return CTLineGetTypographicBounds(line, nil, nil, nil) / 100
    }
    private func set(_ words: String, _ size: CGSize) -> SlopExample {
        SlopExample(SlopWords.typeset(words), in: size, advance: advance) { CTFontGetCapHeight(self.font($0)) / 100 }
    }

    // MARK: Which

    func test_theExamplesAreAllOfTheCopys_inItsOrder() throws {
        let file = URL(fileURLWithPath: #filePath)
            .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent("copy/slop.yaml")
        let copy = try String(contentsOf: file, encoding: .utf8)
        let there = copy.matches(of: #/slop\.ask\.example(?:s\.\w+)?:\n    text: (.+)\n/#).map { String($0.output.1) }
        XCTAssertEqual(SlopExamples.all, there)
        XCTAssertEqual(there.count, 11)
    }

    func test_oneToAVisit_theWebsForThatNumber_andEveryOneOfThemComes() {
        XCTAssertEqual(Set((0..<200).map { SlopExamples.words(UInt32($0 * 7_368_787)) }), Set(SlopExamples.all))
        // What apps/web/src/slop/poster/examples.ts answers for these.
        for (visit, words) in [
            (0, "things lost in the sofa"), (7, "one star reviews of the sea"), (4_000_000_000, "a wedding with too many geese"),
            (2_759_562_965, "a pigeon's five year plan"),
        ] as [(UInt32, String)] {
            XCTAssertEqual(SlopExamples.words(visit), words)
        }
    }

    /// Any of them could be sent as it stands.
    func test_everyExampleIsAPromptOfItsOwn_andAllOfItIsMetal() {
        for words in SlopExamples.all {
            XCTAssertEqual(AskedWords(words), .words(words))
            XCTAssertFalse(AskedWords.isVague(words), words)
            for letter in SlopWords.typeset(words) { XCTAssertNotNil(SlopPoster.capital(letter), "\(letter) in \(words)") }
        }
    }

    // MARK: Never taken for words

    func test_aScreenReaderHearsThatItIsAnExample_andOnlyWhileNothingIsTyped() {
        let label = Copy.slop.ask.words
        XCTAssertEqual(
            SlopExamples.label(label, example: "a moth in a lamp shop", words: ""),
            "\(label) \(Copy.slop.ask.exampleSaid(words: "a moth in a lamp shop"))")
        XCTAssertTrue(Copy.slop.ask.exampleSaid(words: "a moth").contains("a moth"))
        XCTAssertEqual(SlopExamples.label(label, example: "a moth in a lamp shop", words: "h"), label)
        XCTAssertEqual(SlopExamples.label(label, example: nil, words: ""), label)
    }

    func test_itStandsOnlyOnAnEmptyPoster_thatSomebodyCanTypeOn() {
        XCTAssertNotNil(SlopExamples.shown(7, words: "", isBlocked: false))
        XCTAssertNil(SlopExamples.shown(7, words: "h", isBlocked: false))
        XCTAssertNil(SlopExamples.shown(7, words: " ", isBlocked: false))
        XCTAssertNil(SlopExamples.shown(7, words: "", isBlocked: true))
    }

    // MARK: How it is set

    func test_allOfItStands_inTheRoomThatIsKeptForTheFirstLetter() {
        for field in Self.fields {
            let low = SlopPoster.low(field.size)
            for words in SlopExamples.all {
                let example = set(words, field.size)
                let name = "\(words), \(field.name)"
                XCTAssertFalse(example.setting.scrolls, name)
                XCTAssertGreaterThanOrEqual(example.setting.em, field.size.height < 250 ? 27 : 34, name)
                XCTAssertEqual(
                    String(example.letters.map(\.letter)),
                    SlopLetters.capitals(SlopWords.typeset(words)).filter { $0 != " " }, name)
                let cap = CTFontGetCapHeight(font(example.setting.face)) / 100 * example.setting.em
                let edge = example.setting.em * 0.065
                for one in example.letters {
                    let wide = advance(example.setting.face, one.letter) * example.setting.em
                    XCTAssertGreaterThanOrEqual(one.pen.x - edge, 0, name)
                    XCTAssertLessThanOrEqual(one.pen.x + wide + edge, field.size.width, name)
                    XCTAssertGreaterThanOrEqual(one.pen.y - cap - edge, field.size.height - low, name)
                    XCTAssertLessThanOrEqual(one.pen.y + edge, field.size.height, name)
                }
            }
        }
    }

    /// FIVE does not read FVE: the I has its own edge on both sides.
    func test_thereIsRoomBetweenTheLetters() {
        for field in Self.fields {
            for words in SlopExamples.all {
                let example = set(words, field.size)
                let font = font(example.setting.face)
                func ink(_ letter: Character) -> CGRect {
                    var (unit, glyph) = (letter.utf16.first!, CGGlyph(0))
                    CTFontGetGlyphsForCharacters(font, &unit, &glyph, 1)
                    return CTFontGetBoundingRectsForGlyphs(font, .horizontal, &glyph, nil, 1)
                }
                for (one, next) in zip(example.letters, example.letters.dropFirst()) where one.pen.y == next.pen.y {
                    let em = example.setting.em
                    let bare = (ink(one.letter).maxX, ink(next.letter).minX)
                    let gap = (next.pen.x - one.pen.x) / em + (bare.1 - bare.0) / 100
                    let isBesideAnI = one.letter == "I" || next.letter == "I"
                    XCTAssertGreaterThanOrEqual(gap, isBesideAnI ? 0.07 : 0.03, "\(one.letter)\(next.letter) in \(words)")
                }
            }
        }
    }

    /// The caret stands before the first letter, over nothing.
    func test_theCaretStandsBeforeIt() throws {
        for field in Self.fields {
            for words in SlopExamples.all {
                let example = set(words, field.size)
                let first = try XCTUnwrap(example.letters.first)
                XCTAssertLessThan(example.caret.maxX, first.pen.x)
                XCTAssertGreaterThanOrEqual(example.caret.minX, 0)
                XCTAssertGreaterThan(first.pen.y, example.caret.minY)
                XCTAssertLessThan(first.pen.y, example.caret.maxY)
            }
        }
    }
}
