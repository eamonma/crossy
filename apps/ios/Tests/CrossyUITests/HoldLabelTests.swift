// Check puzzle and the Hold beside it, where the button has to be held: both whole on a small phone at the
// largest text they take. A picture of the button is drawn where HOLD_PICTURES names a folder.

#if canImport(AppKit)
    import AppKit
    import CrossyCopy
    import CrossyDesign
    import SwiftUI
    import XCTest

    @testable import CrossyUI

    @MainActor
    final class HoldLabelTests: XCTestCase {
        /// A phone's points for the body and footnote styles. A Mac has one size for each.
        private static let sizes: [(name: String, body: CGFloat, footnote: CGFloat)] = [
            ("large", 17, 13), ("xxxLarge", 23, 19), ("accessibility1", 28, 23),
        ]
        /// The narrowest phone's window, 320 points, less the sheet's two margins.
        private static let narrowest = 320 - RoomFactsSheetLayout.horizontalPadding * 2

        private func label(
            _ size: (name: String, body: CGFloat, footnote: CGFloat), enabled: Bool = true,
            ground: GridGround = .studio
        ) -> HoldLabel {
            HoldLabel(
                title: Copy.check.action, ground: ground, enabled: enabled,
                titleFont: .system(size: size.body), cueFont: .system(size: size.footnote))
        }

        private func least(_ label: HoldLabel) -> CGSize {
            NSHostingController(rootView: label).sizeThatFits(in: .zero)
        }

        func test_bothWordsAreWholeOnTheNarrowestPhone_atEverySize() {
            for size in Self.sizes {
                let needs = least(label(size))
                XCTAssertLessThanOrEqual(needs.width, Self.narrowest, size.name)
                XCTAssertLessThanOrEqual(needs.height, RoomFactsSheetLayout.holdControlHeight, size.name)
            }
        }

        func test_holdIsSaidOnlyOfAButtonThatCanBeHeld() {
            let size = Self.sizes[0]
            let hold = NSHostingController(
                rootView: Text(verbatim: Copy.check.hold.cue).font(.system(size: size.footnote, weight: .medium))
            ).sizeThatFits(in: CGSize(width: 1000, height: 1000)).width
            XCTAssertEqual(least(label(size)).width, least(label(size, enabled: false)).width + hold, accuracy: 1)
        }

        func test_pictures() throws {
            guard let folder = ProcessInfo.processInfo.environment["HOLD_PICTURES"] else {
                throw XCTSkip("HOLD_PICTURES names no folder")
            }
            for (ground, light) in [(GridGround.studio, "day"), (.observatory, "night")] {
                for window in [320, 375, 440] as [CGFloat] {
                    for size in Self.sizes {
                        let gold = Color(rgb: AnalysisPalette.gold(ground))
                        let shape = RoundedRectangle(cornerRadius: 14, style: .continuous)
                        let button = label(size, ground: ground)
                            .background(shape.fill(Color(rgb: ground.tokens.ink).opacity(0.08)))
                            .overlay(shape.stroke(gold.opacity(0.35), lineWidth: 1.5))
                            .padding(RoomFactsSheetLayout.horizontalPadding)
                            .frame(width: window)
                            .background(Color(rgb: ground.tokens.canvas))
                        let renderer = ImageRenderer(content: button)
                        renderer.scale = 2
                        let image = try XCTUnwrap(
                            renderer.nsImage?.tiffRepresentation.flatMap(NSBitmapImageRep.init(data:)))
                        let png = try XCTUnwrap(image.representation(using: .png, properties: [:]))
                        try png.write(
                            to: URL(fileURLWithPath: folder)
                                .appendingPathComponent("iphone-\(Int(window))-\(size.name)-\(light).png"))
                    }
                }
            }
        }
    }
#endif
