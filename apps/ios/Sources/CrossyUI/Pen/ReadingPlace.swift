// Where the letters a written square may be stand: in a row over it, or under it where there is no room, and never out of
// the board's window. Pure, since the pen has to know which touches are theirs.

import CoreGraphics

enum ReadingPlace {
    static let key = CGSize(width: 44, height: 44)
    private static let inset: CGFloat = 4
    private static let air: CGFloat = 8

    static func frame(count: Int, square: CGRect, window: CGRect) -> CGRect {
        let size = CGSize(width: CGFloat(count) * key.width + 2 * inset, height: key.height + 2 * inset)
        let over = square.minY - air - size.height
        let y = over >= window.minY ? over : square.maxY + air
        let x = min(max(window.minX + inset, square.midX - size.width / 2), window.maxX - inset - size.width)
        return CGRect(origin: CGPoint(x: x, y: y), size: size)
    }
}
