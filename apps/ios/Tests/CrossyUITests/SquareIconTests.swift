// Every icon the app names is a symbol in the bundle. What each looks like is packages/icons' to hold.
import XCTest

@testable import CrossyUI

final class SquareIconTests: XCTestCase {
    private let sources = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()

    func test_everyIconIsASymbolInTheCatalog_andTheCatalogHoldsNoOther() throws {
        let catalog = sources.appending(path: "Sources/CrossyUI/Resources/Squares.xcassets")
        let held = try FileManager.default.contentsOfDirectory(atPath: catalog.path)
            .filter { $0.hasSuffix(".symbolset") }
        XCTAssertEqual(Set(held), Set(SquareIcon.allCases.map { "\($0.rawValue).symbolset" }))
    }
}
