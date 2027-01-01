// A little picture of a layout: the window, the board in it, and lines where its clues are. Drawn from unit places, so
// that a menu's picture and the bar's are one drawing.

import SwiftUI

#if canImport(UIKit)
    import UIKit
#endif

struct WidePicture: Sendable {
    /// In a window one unit wide and one tall.
    let board: CGRect
    /// The lines of clues: where each begins, how long it is, and how far down.
    let lines: [(x: CGFloat, y: CGFloat, width: CGFloat)]

    static let lists = WidePicture(
        board: CGRect(x: 0.12, y: 0.24, width: 0.4, height: 0.52),
        lines: [0.28, 0.43, 0.58, 0.73].map { (0.62, $0, 0.26) })

    static let ways = WidePicture(
        board: CGRect(x: 0.27, y: 0.2, width: 0.46, height: 0.6),
        lines: [(0.09, 0.38, 0.1), (0.09, 0.53, 0.1), (0.81, 0.38, 0.1)])

    /// As an image in the colour of the words beside it.
    @MainActor var image: Image {
        #if canImport(UIKit)
            let size = CGSize(width: 26, height: 20)
            let drawn = UIGraphicsImageRenderer(size: size).image { context in
                let canvas = context.cgContext
                canvas.setLineWidth(1.5)
                canvas.addPath(
                    CGPath(
                        roundedRect: CGRect(origin: .zero, size: size).insetBy(dx: 1, dy: 1), cornerWidth: 4,
                        cornerHeight: 4, transform: nil))
                canvas.strokePath()
                canvas.fill(
                    CGRect(
                        x: board.minX * size.width, y: board.minY * size.height, width: board.width * size.width,
                        height: board.height * size.height))
                for line in lines {
                    canvas.fill(
                        CGRect(
                            x: line.x * size.width, y: line.y * size.height - 0.75, width: line.width * size.width,
                            height: 1.5))
                }
            }
            return Image(uiImage: drawn.withRenderingMode(.alwaysTemplate))
        #else
            return Image(systemName: "rectangle")
        #endif
    }
}
