// The shapes of the hands on a board, each worked out once. A board is asked for all of its letters every time anything on
// it changes, and a letter's bytes never change.

import CrossyHand
import SwiftUI

@MainActor
final class HandShapes {
    static let shared = HandShapes(most: 4096)

    private struct Key: Hashable {
        let text: String
        let least: Double
    }
    /// Nil for a hand that does not read, which is not read again either.
    private var paths: [Key: Path?] = [:]
    private let most: Int
    private(set) var made = 0

    init(most: Int) { self.most = most }

    var count: Int { paths.count }

    /// To fill, in a square of side 1. Nil for a hand that does not read: the letter is printed.
    func path(_ text: String, least: Double) -> Path? {
        let key = Key(text: text, least: least)
        if let known = paths[key] { return known }
        // Far more than any board has. What is still on one is made again.
        if paths.count >= most { paths = [:] }
        made += 1
        var path: Path?
        if case .hand(let hand) = Hand.read(text: text) { path = hand.path(least: least) }
        paths.updateValue(path, forKey: key)
        return path
    }
}

extension Hand {
    /// The parts to fill, as one path.
    func path(least: Double = 0) -> Path {
        var path = Path()
        for part in outline(least: least) {
            switch part {
            case .ribbon(let places):
                path.addLines(places.map { CGPoint(x: $0.x, y: $0.y) })
                path.closeSubpath()
            case .round(let at, let radius):
                path.addEllipse(in: CGRect(x: at.x - radius, y: at.y - radius, width: 2 * radius, height: 2 * radius))
            }
        }
        return path
    }
}
