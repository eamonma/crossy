import CoreGraphics
import Foundation
import XCTest

@testable import CrossyUI

#if canImport(AppKit)
    import AppKit
#endif

// The name on Welcome is the brand wordmark: Harfang Pro outlined by docs/design/logo/generate.py
// and bundled as an asset catalog image set, never a system serif standing in for it. These hold
// the image set (both appearances, vector data kept), the size it is drawn at, and what
// VoiceOver hears.

final class BrandWordmarkTests: XCTestCase {
    private static let imageSet: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent()  // CrossyUITests
        .deletingLastPathComponent()  // Tests
        .deletingLastPathComponent()  // apps/ios
        .appendingPathComponent("Sources/CrossyUI/Resources/Brand.xcassets")
        .appendingPathComponent("\(BrandWordmark.assetName).imageset")

    private struct Contents: Decodable {
        struct Image: Decodable {
            struct Appearance: Decodable {
                let appearance: String
                let value: String
            }
            let filename: String
            let appearances: [Appearance]?
        }
        struct Properties: Decodable {
            let preservesVectorRepresentation: Bool
            enum CodingKeys: String, CodingKey {
                case preservesVectorRepresentation = "preserves-vector-representation"
            }
        }
        let images: [Image]
        let properties: Properties
    }

    private func contents() throws -> Contents {
        let data = try Data(contentsOf: Self.imageSet.appendingPathComponent("Contents.json"))
        return try JSONDecoder().decode(Contents.self, from: data)
    }

    func test_theImageSetCarriesALightAndADarkAppearance() throws {
        let set = try contents()
        XCTAssertEqual(set.images.count, 2)
        let any = try XCTUnwrap(set.images.first { $0.appearances == nil }, "no Any appearance")
        let dark = try XCTUnwrap(
            set.images.first {
                $0.appearances?.contains { $0.appearance == "luminosity" && $0.value == "dark" }
                    ?? false
            }, "no Dark appearance")
        XCTAssertNotEqual(any.filename, dark.filename)
        for image in [any, dark] {
            XCTAssertTrue(image.filename.hasSuffix(".svg"), "\(image.filename) is not vector")
            XCTAssertTrue(
                FileManager.default.fileExists(
                    atPath: Self.imageSet.appendingPathComponent(image.filename).path),
                "\(image.filename) is missing")
        }
        XCTAssertTrue(set.properties.preservesVectorRepresentation, "single scale needs vector data")
    }

    func test_bothAppearancesShareTheNominalSize() throws {
        for image in try contents().images {
            let svg = try String(
                contentsOf: Self.imageSet.appendingPathComponent(image.filename), encoding: .utf8)
            let width = try XCTUnwrap(Self.attribute("width", in: svg))
            let height = try XCTUnwrap(Self.attribute("height", in: svg))
            XCTAssertEqual(width, BrandWordmark.size.width, accuracy: 0.0001, image.filename)
            XCTAssertEqual(height, BrandWordmark.size.height, accuracy: 0.0001, image.filename)
        }
    }

    func test_itIsSetAtWelcomesSizeWithItsBaselineInsideTheInk() {
        XCTAssertEqual(BrandWordmark.typeSize, WelcomeWake.wordmarkSize)
        let baseline = BrandWordmark.baselineFromTop
        XCTAssertEqual(baseline, 0.7 * BrandWordmark.typeSize, accuracy: 0.0001)
        XCTAssertGreaterThan(baseline, 0)
        XCTAssertLessThan(baseline, BrandWordmark.size.height, "the y's tail hangs below it")
    }

    func test_theBundleResolvesTheImageSet() throws {
        let bundle = BrandWordmark.bundle
        // SwiftPM's native build system copies an asset catalog without compiling it (CI's
        // `swift test`); the newer one and Xcode compile it to Assets.car. Either way the image
        // set must ship. Compiled, it must resolve as an image at about its nominal size.
        if let raw = bundle.url(forResource: "Brand", withExtension: "xcassets") {
            let set = raw.appendingPathComponent("\(BrandWordmark.assetName).imageset")
            for name in ["Contents.json", "wordmark-light.svg", "wordmark-dark.svg"] {
                XCTAssertTrue(
                    FileManager.default.fileExists(atPath: set.appendingPathComponent(name).path),
                    "the copied catalog carries \(name)")
            }
            return
        }
        #if canImport(AppKit)
            // The catalog rounds a vector's nominal size up to whole points; Welcome sets the
            // exact frame, so the image need only be the asset, at about its size.
            let image = try XCTUnwrap(bundle.image(forResource: BrandWordmark.assetName))
            XCTAssertEqual(image.size.width, BrandWordmark.size.width, accuracy: 1)
            XCTAssertEqual(image.size.height, BrandWordmark.size.height, accuracy: 1)
        #endif
    }

    func test_voiceOverHearsTheName() {
        XCTAssertEqual(BrandWordmark.accessibilityLabel, "Crossy")
    }

    private static func attribute(_ name: String, in svg: String) -> CGFloat? {
        guard let open = svg.range(of: "<svg "),
            let close = svg.range(of: ">", range: open.upperBound..<svg.endIndex),
            let start = svg.range(of: " \(name)=\"", range: open.upperBound..<close.lowerBound),
            let end = svg.range(of: "\"", range: start.upperBound..<close.lowerBound),
            let value = Double(svg[start.upperBound..<end.lowerBound])
        else { return nil }
        return CGFloat(value)
    }
}
