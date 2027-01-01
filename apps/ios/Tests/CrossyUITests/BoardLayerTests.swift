import Foundation
import XCTest

@testable import CrossyUI

// Every layer the board paints has a tier (design/solve/SALIENCE.md Y1). SalienceVectorTests holds
// BoardLayer equal to vectors/salience/layers.json; this holds the paint code to BoardLayer. A
// source scan, the CopyRatchetTests pattern: each paint call of the board's draw pass, and each
// layer laid over it, wears a `// layer:` line naming what it paints. So a new mark fails here
// until it is named, and a new name fails there until someone gives it a tier.

final class BoardLayerTests: XCTestCase {
    /// The endgame's, never on this board: the word view it once had is retired (DESIGN.md section
    /// 2), and the file still lists it for this app.
    private static let elsewhere: Set<BoardLayer> = [.wordLoupe]

    private static let board = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .appendingPathComponent("Sources/CrossyUI/CrossyGridView.swift")

    func test_Y1_everyPaintCallOfTheBoardNamesALayerWithATier() throws {
        let lines = try String(contentsOf: Self.board, encoding: .utf8)
            .components(separatedBy: "\n")
        let paint = try NSRegularExpression(
            pattern:
                #"^\s*(?:(?!Self)\w+\.(?:fill|stroke|draw|drawSquareValue|drawHand)|[A-Z]\w*Layer)\("#)
        var calls = 0
        var named: Set<BoardLayer> = []
        for (index, line) in lines.enumerated() {
            let range = NSRange(line.startIndex..., in: line)
            guard paint.firstMatch(in: line, range: range) != nil else { continue }
            calls += 1
            let above = lines[index - 1].trimmingCharacters(in: .whitespaces)
            guard above.hasPrefix("// layer: ") else {
                XCTFail("CrossyGridView.swift:\(index + 1) paints without naming its layer")
                continue
            }
            for name in above.dropFirst("// layer: ".count).components(separatedBy: ", ") {
                if let layer = BoardLayer(rawValue: name) {
                    named.insert(layer)
                } else {
                    XCTFail("CrossyGridView.swift:\(index + 1): no layer called \(name)")
                }
            }
        }
        XCTAssertGreaterThan(calls, 30, "the scan found the draw pass")
        XCTAssertEqual(
            Set(BoardLayer.allCases).subtracting(named), Self.elsewhere,
            "layers with a tier that this board never paints")
    }
}
