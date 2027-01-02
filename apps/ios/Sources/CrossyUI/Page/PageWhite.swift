// The white of a page: where there is no print, no board and nothing to press. A note that has come to a page it was not
// written on is put there, and never over a clue. Pure.

import CoreGraphics

struct PageWhite {
    /// A fine enough measure of where something may go.
    private static let step: CGFloat = 4
    /// The air round print.
    private static let air: CGFloat = 1.5

    private let paper: CGRect
    private let cols: Int
    private let rows: Int
    /// How much print there is over and left of each corner.
    private var sums: [Int32]

    /// `withSaid` keeps clear of where things are said as well.
    init(_ page: PageNow, withSaid: Bool) {
        paper = page.paper
        cols = max(0, Int(paper.width / Self.step))
        rows = max(0, Int(paper.height / Self.step))
        var print = [Int32](repeating: 0, count: (cols + 1) * (rows + 1))
        for rect in page.print + (withSaid ? page.said.map { [$0] } ?? [] : []) {
            let on = rect.insetBy(dx: -Self.air, dy: -Self.air).offsetBy(dx: -paper.minX, dy: -paper.minY)
            let (left, right) = (max(0, Int(floor(on.minX / Self.step))), min(cols, Int(ceil(on.maxX / Self.step))))
            let (top, foot) = (max(0, Int(floor(on.minY / Self.step))), min(rows, Int(ceil(on.maxY / Self.step))))
            guard left < right, top < foot else { continue }
            for row in top..<foot { for col in left..<right { print[(row + 1) * (cols + 1) + col + 1] = 1 } }
        }
        for row in 1..<(rows + 1) {
            var run: Int32 = 0
            for col in 1..<(cols + 1) {
                run += print[row * (cols + 1) + col]
                print[row * (cols + 1) + col] = print[(row - 1) * (cols + 1) + col] + run
            }
        }
        sums = print
    }

    /// The free place for a size that costs least, or nil where there is none. A place is asked about by its corner.
    func best(_ size: CGSize, avoiding others: [CGRect], cost: (CGRect) -> CGFloat?) -> (place: CGRect, cost: CGFloat)? {
        let (wide, high) = (Int(ceil(size.width / Self.step)), Int(ceil(size.height / Self.step)))
        guard wide > 0, high > 0, wide <= cols, high <= rows else { return nil }
        var best: (place: CGRect, cost: CGFloat)?
        for row in 0...(rows - high) {
            for col in 0...(cols - wide) where isWhite(col, row, wide, high) {
                let place = CGRect(
                    x: paper.minX + CGFloat(col) * Self.step, y: paper.minY + CGFloat(row) * Self.step,
                    width: size.width, height: size.height)
                guard let cost = cost(place), cost < best?.cost ?? .infinity,
                    !others.contains(where: { $0.insetBy(dx: -3, dy: -2).intersects(place) })
                else { continue }
                best = (place, cost)
            }
        }
        return best
    }

    private func isWhite(_ col: Int, _ row: Int, _ wide: Int, _ high: Int) -> Bool {
        let (top, foot) = (row * (cols + 1), (row + high) * (cols + 1))
        return sums[foot + col + wide] - sums[foot + col] - sums[top + col + wide] + sums[top + col] == 0
    }
}
