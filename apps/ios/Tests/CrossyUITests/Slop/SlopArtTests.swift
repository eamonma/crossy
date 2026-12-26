import CrossySlop
import Foundation
import XCTest

@testable import CrossyUI

#if canImport(Metal)
    import Metal
#endif

/// The jokes, the pictures and the drawing, as far as they can be held to anything without a screen.
final class SlopArtTests: XCTestCase {
    private static let iosRoot = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()

    func test_everyPartOfTheWaitHasJokesAndPictures() {
        for suit in SlopSuit.allCases {
            XCTAssertGreaterThan(SlopDecks.boasts[suit]?.count ?? 0, 5, "\(suit)")
            XCTAssertGreaterThan(SlopDecks.shots[suit]?.count ?? 0, 5, "\(suit)")
        }
    }

    /// The same words Slop leaves out of everything it says (copy/slop.yaml, `banned`).
    func test_noJokeUsesABannedWord() throws {
        let yaml = try String(
            contentsOf: Self.iosRoot.deletingLastPathComponent().deletingLastPathComponent()
                .appendingPathComponent("copy/slop.yaml"), encoding: .utf8)
        let block = try XCTUnwrap(yaml.components(separatedBy: "\nbanned:\n").last?.components(separatedBy: "\nmessages:").first)
        let banned = block.split(separator: "\n").compactMap {
            $0.split(separator: ":").first.map { $0.trimmingCharacters(in: .whitespaces).lowercased() }
        }
        XCTAssertGreaterThan(banned.count, 8)
        let news = SlopNews.lines.values.flatMap(\.self) + SlopNews.stories.flatMap(\.chapters.values)
        let jokes = SlopDecks.boasts.values.flatMap(\.self) + SlopDecks.promises + news
        for joke in jokes {
            let words = " " + joke.lowercased().map { $0.isLetter ? String($0) : " " }.joined() + " "
            for word in banned { XCTAssertFalse(words.contains(" \(word) "), "\(joke): \(word)") }
        }
    }

    func test_everyPictureNamedIsInTheApp() {
        let named = Set(SlopDecks.shots.values.flatMap(\.self).compactMap { $0.split(separator: "|").first.map(String.init) })
        XCTAssertGreaterThan(named.count, 10)
        for name in named.sorted() {
            let file = Self.iosRoot.appendingPathComponent("Sources/CrossyUI/Resources/Slop/\(name).webp")
            XCTAssertTrue(FileManager.default.fileExists(atPath: file.path), "no picture \(name)")
        }
    }

    func test_reduceMotionIsStill_andLowPowerModeHoldsTheLight() {
        XCTAssertEqual(SlopLight(reducesMotion: false, savesPower: false), .moving)
        XCTAssertEqual(SlopLight(reducesMotion: false, savesPower: true), .steady)
        XCTAssertEqual(SlopLight(reducesMotion: true, savesPower: true), .still)
    }

    #if canImport(Metal)
        /// The shaders are compiled on the phone from their text, so a mistake in them would show as no art and
        /// no error.
        func test_theShadersCompile() throws {
            guard let device = MTLCreateSystemDefaultDevice() else { throw XCTSkip("no Metal device") }
            let library = try device.makeLibrary(source: SlopShaders.source, options: nil)
            XCTAssertFalse(library.functionNames.isEmpty)
        }
    #endif
}
