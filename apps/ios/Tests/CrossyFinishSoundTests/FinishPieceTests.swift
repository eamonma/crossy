import Foundation
import XCTest

@testable import CrossyFinishSound

/// The files, and the piece as it is put together from them, in numbers small enough to read. The Swift of
/// apps/web/src/finishSound/piece.test.ts.
final class FinishPieceTests: XCTestCase {
    /// Every app plays the same files. A change to one is a change to the package's, copied here whole.
    func test_theFilesAreThePackagesOwn() throws {
        let root = FinishNotesVectorTests.root
        let own = root.appendingPathComponent("packages/finish-sound/sounds", isDirectory: true)
        let copy = root.appendingPathComponent(
            "apps/ios/Sources/CrossyFinishSound/Resources/Sounds", isDirectory: true)
        let names = try FileManager.default.contentsOfDirectory(atPath: own.path).filter { !$0.hasPrefix(".") }.sorted()
        XCTAssertEqual(
            try FileManager.default.contentsOfDirectory(atPath: copy.path).filter { !$0.hasPrefix(".") }.sorted(), names)
        for name in names {
            XCTAssertEqual(
                try Data(contentsOf: copy.appendingPathComponent(name)),
                try Data(contentsOf: own.appendingPathComponent(name)),
                "cp packages/finish-sound/sounds/*.mp3 apps/ios/Sources/CrossyFinishSound/Resources/Sounds/")
        }
    }

    func test_thereIsAFileForTheChordsAndForEveryNote_andNoOther() throws {
        let urls = try XCTUnwrap(FinishPiece.urls)
        XCTAssertEqual(Set(urls.keys), Set([nil] + FinishNotes.all.map { $0 }))
        for url in urls.values { XCTAssertTrue(FileManager.default.fileExists(atPath: url.path)) }
        let folder = try XCTUnwrap(urls[nil]).deletingLastPathComponent()
        XCTAssertEqual(
            try FileManager.default.contentsOfDirectory(atPath: folder.path).filter { $0.hasSuffix(".mp3") }.count,
            urls.count)
    }

    private func flat(_ length: Int, _ l: Float, _ r: Float) -> FinishStereo {
        FinishStereo(l: Array(repeating: l, count: length), r: Array(repeating: r, count: length))
    }
    /// A thousand samples a second, so a sample is a millisecond.
    private var files: FinishFiles {
        FinishFiles(
            rate: 1000, chords: flat(5200, 0.25, 0.25),
            notes: Dictionary(uniqueKeysWithValues: FinishNotes.all.map { ($0, flat(4, 1, 0.5)) }))
    }

    func test_eachNotesFileStartsAtItsTime_asLoudInEachEarAsTheRuleSays_overTheChords() {
        let made = FinishPiece.mixed(
            files,
            [
                FinishNote(note: 74, at: 10, left: 0.5, right: 0.25, squares: [0]),
                FinishNote(note: 76, at: 12, left: 0.25, right: 0.5, squares: [1]),
            ])
        XCTAssertEqual(Array(made.l[9..<17]), [0.25, 0.75, 0.75, 1, 1, 0.5, 0.5, 0.25])
        XCTAssertEqual(Array(made.r[9..<17]), [0.25, 0.375, 0.375, 0.625, 0.625, 0.5, 0.5, 0.25])
        XCTAssertEqual(made.l.count, 5200)
    }

    func test_aNoteThatRunsPastTheEndIsCutThere() {
        let made = FinishPiece.mixed(files, [FinishNote(note: 74, at: 5198, left: 1, right: 1, squares: [0])])
        XCTAssertEqual(Array(made.l[5197...]), [0.25, 1.25, 1.25])
    }

    func test_itIsTheChordsAloneForAPuzzleThatIsAllBlack() {
        let made = FinishPiece.of(FinishGrid(cols: 2, rows: 1, blocks: [0, 1]), files)
        XCTAssertEqual(made, files.chords)
    }
}
