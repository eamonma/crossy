import CoreText
import CrossySlop
import Foundation
import XCTest

@testable import CrossyUI

/// SLOP NEWS: the website's lines, dealt as the website deals them, and how one headline stands on a phone.
final class SlopNewsTests: XCTestCase {
    private static let repo = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .deletingLastPathComponent().deletingLastPathComponent()
    private static let steps = SlopSuit.allCases.filter { $0 != .quiet }
    private static let seeds = (0..<60).map { UInt32($0 * 7_368_787) }

    // MARK: The lines

    /// The website's file is where a line is written, changed or taken out. This copy follows.
    func test_everyLineIsTheWebs_wordForWord_andInItsOrder() throws {
        let file = Self.repo.appendingPathComponent("apps/web/src/slop/looks/kit/news/lines.ts")
        let web = try WebLines(String(contentsOf: file, encoding: .utf8))
        XCTAssertEqual(Set(web.news.map(\.name)), Set(SlopSuit.allCases.map(\.rawValue)))
        for (name, lines) in web.news {
            let suit = try XCTUnwrap(SlopSuit(rawValue: name), name)
            XCTAssertEqual(SlopNews.lines[suit], lines, name)
        }
        XCTAssertEqual(SlopNews.stories.map(\.name), web.stories.map(\.name))
        for (ours, theirs) in zip(SlopNews.stories, web.stories) {
            let chapters = Dictionary(uniqueKeysWithValues: ours.chapters.map { ($0.key.rawValue, $0.value) })
            XCTAssertEqual(chapters, theirs.chapters, theirs.name)
            XCTAssertEqual(Set(chapters.keys), Set(Self.steps.map(\.rawValue)), theirs.name)
        }
    }

    // MARK: The dealing

    /// What apps/web/src/slop/looks/kit/news/dealing.ts answers for these asks. A sum stands for a step's whole
    /// news, in its order.
    func test_anAskDealsTheNewsItDealsOnTheWeb() {
        let web: [(ask: String, story: String, sums: [UInt32])] = [
            ("a1", "octopus", [98_828_662, 3_560_681_171, 1_567_751_210, 1_238_155_729, 3_775_545_628, 1_221_991_517, 1_321_906_619]),
            ("ask-1", "comma", [1_117_321_924, 1_925_615_019, 3_668_924_668, 2_952_032_184, 1_635_034_072, 2_373_606_195, 3_362_239_636]),
            (
                "0197a2f0-5c1e-7b3a-9d42-6f1e8c0b7a55", "pig",
                [3_916_578_532, 2_750_455_343, 892_286_695, 3_445_728_198, 629_289_186, 2_107_156_860, 2_335_377_318]
            ),
            ("shrimp", "pig", [3_352_813_364, 868_733_863, 174_501_156, 3_328_650_440, 3_933_805_199, 1_328_574_190, 967_831_474]),
        ]
        let steps: [SlopSuit] = [.ahead, .finding, .placing, .writing, .checking, .ready, .over]
        for (ask, story, sums) in web {
            let seed = SlopDeal.seed(ask)
            XCTAssertEqual(SlopNews.story(seed).name, story, ask)
            for (step, sum) in zip(steps, sums) {
                XCTAssertEqual(Self.sum(SlopNews.all(step, seed)), sum, "\(ask), \(step)")
            }
        }
        XCTAssertEqual(
            Array(SlopNews.all(.writing, SlopDeal.seed("a1")).prefix(5)),
            [
                "Octopus asks intern to hold ninth typewriter", "Pencil shortage blamed on one cherub", "Brackets hold meeting (closed)",
                "Interview with a wall enters second hour", "Pun escorted from building",
            ])
        XCTAssertEqual(
            Array(SlopNews.all(.checking, SlopDeal.seed("ask-1")).prefix(5)),
            [
                "Comma awaits sentence", "Lobster to testify about a hyphen", "Swordfish searches clue, finds second meaning",
                "Interview with a wall enters second hour", "Judge asks clue to speak up",
            ])
    }

    func test_everyStepOpensWithTheNextChapterOfOneStory_andSaysNothingTwice() {
        for seed in Self.seeds {
            for step in Self.steps {
                let all = SlopNews.all(step, seed)
                XCTAssertEqual(all.first, SlopNews.story(seed).chapters[step])
                XCTAssertEqual(SlopNews.headline(step, seed), all.first)
                XCTAssertEqual(Set(all).count, all.count)
            }
        }
        XCTAssertEqual(Set(Self.seeds.map { SlopNews.story($0).name }).count, SlopNews.stories.count)
    }

    // MARK: One headline at a time

    func test_theNextStepStartsAtItsChapter_andAStepGoesRoundItsOwnNews() {
        let all = SlopNews.all(.finding, 5)
        var reel = SlopNewsReel(.finding, seed: 5)
        for line in all + [all[0]] {
            XCTAssertEqual(reel.line, line)
            reel.next()
        }
        reel.hear(.placing)
        XCTAssertEqual(reel.line, SlopNews.headline(.placing, 5))
        reel.next()
        let second = reel
        reel.hear(.placing)
        XCTAssertEqual(reel, second, "a step that goes on is not a new step")
    }

    func test_whatStandsStill() {
        XCTAssertTrue(SlopNewsReel.goesOn(.writing, isStill: false, isAsleep: false))
        XCTAssertTrue(SlopNewsReel.goesOn(.over, isStill: false, isAsleep: false))
        XCTAssertFalse(SlopNewsReel.goesOn(.ready, isStill: false, isAsleep: false), "the chapter stands alone")
        XCTAssertFalse(SlopNewsReel.goesOn(.writing, isStill: true, isAsleep: false), "less motion")
        XCTAssertFalse(SlopNewsReel.goesOn(.writing, isStill: false, isAsleep: true), "nobody is looking")
    }

    func test_everyHeadlineIsWhole_onTheNarrowestPhone_andALongOneIsOnlyALittleSmaller() {
        let every = SlopNews.lines.values.flatMap(\.self) + SlopNews.stories.flatMap(\.chapters.values)
        for screen in [320.0, 375, 402, 440] as [CGFloat] {
            let strip = SlopNews.Strip(screen: screen)
            for line in every {
                let size = strip.size(of: line)
                XCTAssertLessThanOrEqual(SlopNews.wide(line, size), strip.room + 0.01, "\(line) at \(screen)")
                XCTAssertGreaterThanOrEqual(size, strip.most * 0.7, "\(line) at \(screen)")
                XCTAssertGreaterThanOrEqual(size, 11.5, "\(line) at \(screen)")
            }
            XCTAssertEqual(strip.size(of: "Clue has alibi"), strip.most)
        }
    }

    /// However large the reader's text is and however tall the stub wants to be.
    func test_theNewsStandsBetweenTheLineAndTheStub_andCoversNeither_onEveryPhoneAndAtEveryTextSize() {
        let phones: [(CGSize, SolveSafeArea)] = [
            (CGSize(width: 320, height: 568), SolveSafeArea(top: 64, bottom: 0)),
            (CGSize(width: 375, height: 667), SolveSafeArea(top: 64, bottom: 0)),
            (CGSize(width: 375, height: 812), SolveSafeArea(top: 94, bottom: 34)),
            (CGSize(width: 402, height: 874), SolveSafeArea(top: 106, bottom: 34)),
            (CGSize(width: 440, height: 956), SolveSafeArea(top: 106, bottom: 34)),
        ]
        for (screen, safeArea) in phones {
            for text in SlotTextSize.allCases {
                let layout = SolveLayout.make(screen: screen, safeArea: safeArea, textSize: text)
                let strip = SlopNews.Strip(screen: screen.width)
                let most = strip.stubMost(under: layout.clueSlot, on: screen)
                XCTAssertGreaterThan(most, 140, "\(screen) \(text)")
                for tall in [most, most * 0.7] {
                    let top = screen.height - tall
                    let place = strip.place(under: layout.clueSlot, over: top)
                    XCTAssertGreaterThanOrEqual(place.minY - layout.clueSlot.maxY, SlopNews.Strip.air - 0.01, "\(screen) \(text)")
                    XCTAssertGreaterThanOrEqual(top - place.maxY, SlopNews.Strip.air - 0.01, "\(screen) \(text)")
                    XCTAssertEqual(place.width, screen.width)
                    for size in [9, 15] {
                        XCTAssertFalse(place.intersects(layout.boardFrame(rows: size, cols: size)), "\(screen) \(text)")
                    }
                }
            }
        }
    }

    /// The text of the row on Puzzles has a little over half of the card (SlopRow).
    func test_theRowOnPuzzles_hasAWholeHeadlineInTwoRows_andInThreeOnTheNarrowestPhones() {
        _ = SlopFace.ready
        let font = CTFontCreateWithName(SlopFace.saira.postScript as CFString, SlopNews.rowSize, nil)
        for (screen, most) in [(320, 3), (375, 3), (402, 2), (440, 2)] as [(CGFloat, Int)] {
            let wide = (screen - 32) * 0.58 - 28
            for line in SlopNews.stories.flatMap(\.chapters.values) {
                let text = NSAttributedString(
                    string: "\(SlopNews.name.first) \(SlopNews.name.second) \(SlopLetters.capitals(line))",
                    attributes: [NSAttributedString.Key(kCTFontAttributeName as String): font])
                for word in text.string.split(separator: " ") { XCTAssertLessThan(SlopNews.wide(String(word), SlopNews.rowSize), wide) }
                let path = CGPath(rect: CGRect(x: 0, y: 0, width: wide, height: 1000), transform: nil)
                let set = CTFramesetterCreateFrame(CTFramesetterCreateWithAttributedString(text), CFRange(), path, nil)
                XCTAssertLessThanOrEqual(CFArrayGetCount(CTFrameGetLines(set)), most, "\(line) at \(screen)")
            }
        }
    }

    // MARK: - Reading the web

    /// FNV-1a over the lines, a line to a row.
    private static func sum(_ lines: [String]) -> UInt32 {
        lines.joined(separator: "\n").utf8.reduce(0x811c_9dc5) { ($0 ^ UInt32($1)) &* 0x0100_0193 }
    }

    /// The two tables of lines.ts: names, brackets and strings, and nothing else of the language.
    private struct WebLines {
        var news: [(name: String, lines: [String])] = []
        var stories: [(name: String, chapters: [String: String])] = []

        init(_ source: String) throws {
            let code = source.split(separator: "\n").filter { !$0.trimmingCharacters(in: .whitespaces).hasPrefix("//") }
                .joined(separator: "\n")
            let parts = code.components(separatedBy: "export const STORIES")
            XCTAssertEqual(parts.count, 2, "lines.ts is not two tables")
            let string = #/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/#
            func strings(_ text: Substring) -> [String] {
                text.matches(of: string).map { String($0.output.1 ?? $0.output.2 ?? "").replacing("\\", with: "") }
            }
            for table in parts[0].matches(of: #/(\w+): \[(.*?)\n  \]/#.dotMatchesNewlines()) {
                news.append((String(table.output.1), strings(table.output.2)))
            }
            for story in (parts.last ?? "").matches(of: #/\n  (\w+): \{(.*?)\n  \}/#.dotMatchesNewlines()) {
                var chapters: [String: String] = [:]
                for one in story.output.2.matches(of: #/\n    (\w+):\s+(.*?),(?=\n|$)/#.dotMatchesNewlines()) {
                    chapters[String(one.output.1)] = strings(one.output.2).first
                }
                stories.append((String(story.output.1), chapters))
            }
            // Nothing in the file was passed over.
            let read = news.reduce(0) { $0 + $1.lines.count } + stories.reduce(0) { $0 + $1.chapters.count }
            let there = code.split(separator: "\n").filter { !$0.hasPrefix("import") }.joined(separator: "\n").matches(of: string).count
            XCTAssertEqual(read, there, "lines.ts has a line this reader did not see")
        }
    }
}
