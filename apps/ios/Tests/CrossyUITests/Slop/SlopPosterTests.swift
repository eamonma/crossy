import CoreGraphics
import CoreText
import XCTest

@testable import CrossyUI

/// How a prompt is set on the poster while it is typed, measured with the poster's own letters.
final class SlopPosterTests: XCTestCase {
    /// What the prompt has over the keyboard, on the phones it is drawn for.
    private static let phones: [(name: String, size: CGSize)] = [
        ("17e", CGSize(width: 354, height: 330)), ("17", CGSize(width: 366, height: 350)),
        ("17 Pro Max", CGSize(width: 404, height: 420)),
    ]
    private static let lighthouse =
        "a retired lighthouse keeper who opens a disco for herons, loses the keys, and has to win the building back at a pub quiz run by his former boss"

    private func advance(_ face: SlopPoster.Face, _ character: Character) -> CGFloat {
        _ = SlopFace.ready
        let font = CTFontCreateWithName((face == .wide ? SlopFace.bowlby : .anton).postScript as CFString, 100, nil)
        let line = CTLineCreateWithAttributedString(
            NSAttributedString(
                string: String(SlopPoster.capital(character) ?? character),
                attributes: [NSAttributedString.Key(kCTFontAttributeName as String): font]))
        return CTLineGetTypographicBounds(line, nil, nil, nil) / 100
    }
    private func set(_ text: String, _ size: CGSize, scale: CGFloat = 1, was: SlopPoster.Setting? = nil) -> SlopPoster.Setting {
        SlopPoster.setting(text, in: SlopPoster.Room(size, scale: scale), was: was, advance: advance)
    }

    func test_aPromptIsWideAndLarge_andALongOneIsNarrow_beforeItIsSmall() {
        for phone in Self.phones {
            let short = set("shrimp law", phone.size)
            XCTAssertEqual(short.face, .wide, phone.name)
            XCTAssertGreaterThan(short.em, 60, phone.name)
            let sixty = set(String(Self.lighthouse.prefix(60)), phone.size)
            XCTAssertEqual(sixty.face, .wide, phone.name)
            XCTAssertGreaterThanOrEqual(sixty.em, 41.9, phone.name)
            let all = set(String(Self.lighthouse.prefix(140)), phone.size)
            XCTAssertEqual(all.face, .narrow, phone.name)
            XCTAssertGreaterThan(all.em, 33, phone.name)
            XCTAssertFalse(all.scrolls, phone.name)
        }
    }

    func test_lettersNeverGetLarger_asAPromptIsTyped() {
        for phone in Self.phones {
            var was: SlopPoster.Setting?
            var changes = 0
            for end in Self.lighthouse.indices {
                let now = set(String(Self.lighthouse[...end]), phone.size, was: was)
                if let was {
                    if was != now { changes += 1 }
                    if was.face == now.face { XCTAssertLessThanOrEqual(now.em, was.em) } else { XCTAssertEqual(now.face, .narrow) }
                }
                was = now
            }
            XCTAssertLessThan(changes, 12, "\(phone.name): the size changes too often")
        }
    }

    func test_oneKeyBackAndForthAtAnEdge_doesNotChangeTheSize() {
        let size = Self.phones[2].size
        var was: SlopPoster.Setting?
        for end in Self.lighthouse.indices {
            let now = set(String(Self.lighthouse[...end]), size, was: was)
            if let was, was != now {
                let back = set(String(Self.lighthouse[..<end]), size, was: now)
                XCTAssertEqual(back, now, "grew again after \(Self.lighthouse[..<end])")
            }
            was = now
        }
    }

    func test_anEmptiedPosterStartsLargeAgain() {
        let small = set(Self.lighthouse, Self.phones[2].size)
        XCTAssertGreaterThan(set("h", Self.phones[2].size, was: small).em, 100)
    }

    func test_aWordTooWideForThePoster_isMadeSmallerBeforeItIsBroken() {
        let word = "Rindfleischetikettierung"
        let now = set(word, Self.phones[0].size)
        XCTAssertFalse(now.scrolls)
        XCTAssertLessThan(word.reduce(0) { $0 + advance(now.face, $1) } * now.em, 354)
    }

    func test_largerText_isNeverSetSmall_andScrolls() {
        let now = set(Self.lighthouse, CGSize(width: 354, height: 300), scale: 3)
        XCTAssertGreaterThan(now.em, 55)
        XCTAssertTrue(now.scrolls)
    }

    func test_aShortFirstWord_staysBesideTheNext() {
        for phone in Self.phones {
            let words = "a pigeon's five year plan"
            let now = set(words, phone.size)
            XCTAssertLessThan("a pigeon's".reduce(0) { $0 + advance(now.face, $1) } * now.em, phone.size.width, phone.name)
        }
        XCTAssertEqual(SlopPoster.tied("a pigeon"), "a pigeon".index("a pigeon".startIndex, offsetBy: 2))
        XCTAssertNil(SlopPoster.tied("a "))
        XCTAssertNil(SlopPoster.tied("the pigeon"))
        XCTAssertNil(SlopPoster.tied("ham"))
    }

    func test_aPromptAtRest_hasRowsAboutAsLongAsEachOther() {
        let size = Self.phones[2].size
        let room = SlopPoster.Room(size)
        let text = "a pigeon's five year plan to retire by the sea with a harbour seal called Gary who owes money to the whole town and its mayor"
        let now = set(text, size)
        XCTAssertLessThan(SlopPoster.balanced(text, now, in: room, advance: advance), size.width - 10)
        XCTAssertEqual(SlopPoster.balanced("ham", set("ham", size), in: room, advance: advance), size.width)
    }

    func test_latinIsMetal_andNothingElseIs() {
        XCTAssertEqual(SlopPoster.capital("a"), "A")
        XCTAssertEqual(SlopPoster.capital("é"), "É")
        XCTAssertEqual(SlopPoster.capital("ß"), "ß")
        XCTAssertEqual(SlopPoster.capital("’"), "’")
        for other: Character in ["猫", "ク", "م", "🦐", "ш", "👩‍🍳", "e\u{301}\u{302}"] { XCTAssertNil(SlopPoster.capital(other)) }
    }

    func test_whatIsPast140_isNotPartOfThePrompt() {
        let long = Self.lighthouse + " and his seven brothers"
        XCTAssertEqual(long[..<SlopPoster.end(of: long)].count, 140)
        XCTAssertEqual(SlopPoster.end(of: "ham"), "ham".endIndex)
    }

    func test_thePromiseIsWhole_untilTheFirstLetter_andComesBack() {
        XCTAssertEqual(SlopPoster.promise(""), .whole)
        XCTAssertEqual(SlopPoster.promise("h"), .line)
        XCTAssertEqual(SlopPoster.promise("ham"), .line)
        XCTAssertEqual(SlopPoster.promise(""), .whole)
    }

    func test_oneThingAtTheFoot_andMostlyNothing() {
        XCTAssertEqual(SlopPoster.foot("", problem: nil, hasPaused: true), .about)
        XCTAssertEqual(SlopPoster.foot("", problem: nil, left: "1 left.", hasPaused: true), .left("1 left."))
        XCTAssertEqual(SlopPoster.foot("", problem: "No", left: "1 left.", hasPaused: true), .problem("No"))
        XCTAssertEqual(SlopPoster.foot("ham", problem: nil, left: "1 left.", hasPaused: false), .nothing)
        XCTAssertEqual(SlopPoster.foot("ham", problem: nil, hasPaused: false), .nothing)
        XCTAssertEqual(SlopPoster.foot("ham", problem: nil, hasPaused: true), .more("ham"))
        XCTAssertEqual(SlopPoster.foot("a pigeon's five year plan", problem: nil, hasPaused: true), .nothing)
        XCTAssertEqual(SlopPoster.foot("猫", problem: nil, hasPaused: true), .nothing)
        XCTAssertEqual(SlopPoster.foot("ham", problem: "No", hasPaused: true), .problem("No"))
        XCTAssertEqual(SlopPoster.foot("", problem: "No", hasPaused: false), .problem("No"))
        XCTAssertEqual(SlopPoster.foot(String(Self.lighthouse.prefix(126)), problem: nil, hasPaused: true), .count(126))
    }
}
