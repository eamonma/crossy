// Clues filled into columns, one after another. Pure.

import CoreGraphics

enum PageColumns {
    struct Place: Equatable, Sendable {
        let column: Int
        let y: CGFloat
    }

    /// Items down columns of these lengths; nil where they do not all go in. A heading goes with what comes after it.
    static func fill(
        _ heights: [CGFloat], into lengths: [CGFloat], gap: CGFloat, headings: Set<Int> = []
    ) -> [Place]? {
        var (places, column, y) = ([Place](), 0, CGFloat(0))
        for (at, height) in heights.enumerated() {
            let need = height + (headings.contains(at) && at + 1 < heights.count ? gap + heights[at + 1] : 0)
            while column < lengths.count, y + need > lengths[column] + 0.01 {
                column += 1
                y = 0
            }
            guard column < lengths.count else { return nil }
            places.append(Place(column: column, y: y))
            y += height + gap
        }
        return places
    }
}
