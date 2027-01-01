// When each square is reached, for everything that comes over the squares and for the letters in a list.

import CrossyProtocol
import Foundation

public struct BoardGrid: Sendable, Hashable {
    public let cols: Int
    public let rows: Int

    public init(cols: Int, rows: Int) {
        self.cols = cols
        self.rows = rows
    }

    /// How much of the time one square takes.
    private static let each = 0.28

    /// Looks like chance and is a rule: whole numbers of 32 bits, so that every platform has the same.
    private static func scattered(_ column: Int, _ row: Int) -> Double {
        var n = UInt32(truncatingIfNeeded: (row + 128) * 256 + column + 128)
        for _ in 0..<2 { n = (n ^ (n >> 16)) &* 73_244_475 }
        return Double(n ^ (n >> 16)) / 4_294_967_296
    }

    private func late(_ column: Int, _ row: Int, _ way: BoardWay) -> Double {
        let x = cols > 1 ? clamp(Double(column) / Double(cols - 1)) : 0.5
        let y = rows > 1 ? clamp(Double(row) / Double(rows - 1)) : 0.5
        switch way {
        case .once: return 0
        case .top: return 0.86 * y + 0.14 * x
        case .foot: return 0.86 * (1 - y) + 0.14 * x
        case .left: return 0.86 * x + 0.14 * y
        case .right: return 0.86 * (1 - x) + 0.14 * y
        case .centre: return hypot(x - 0.5, y - 0.5) / 0.5.squareRoot()
        case .scatter: return Self.scattered(column, row)
        }
    }

    /// How much of one square has come when the whole is `p` of the way.
    public func square(_ column: Int, _ row: Int, _ way: BoardWay, _ p: Double) -> Double {
        way == .once
            ? BoardEasing.gentle(clamp(p))
            : BoardEasing.settle(clamp((p - late(column, row, way) * (1 - Self.each)) / Self.each))
    }

    /// The same for a square in a list: in its turn, unless a way is said.
    func listed(_ cells: [Int], _ i: Int, _ way: BoardWay?, _ p: Double) -> Double {
        guard let way else { return BoardEasing.settle(clamp(p * Double(cells.count) - Double(i))) }
        return square(cells[i] % cols, cells[i] / cols, way, p)
    }
}
