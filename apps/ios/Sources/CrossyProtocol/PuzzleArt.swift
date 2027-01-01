// A picture on a puzzle's board (PROTOCOL.md section 12, "A picture on the board"). The puzzle says where each
// one goes and the hash of it; the bytes come by a route of their own. The twin of packages/protocol/src/art.ts.
// An ending's pictures are an answer, and no puzzle that is being solved says it has one (INV-6).

/// Where a picture lies, in squares from the grid's top left corner. It may pass the grid's edge.
public struct ArtFrame: Sendable, Hashable, Codable {
    public let x: Double
    public let y: Double
    public let w: Double
    public let h: Double

    public init(x: Double, y: Double, w: Double, h: Double) {
        self.x = x
        self.y = y
        self.w = w
        self.h = h
    }

    /// The furthest a picture may lie from the grid, and the longest a side of it may be.
    private static let far = 25.0
    private static let long = 75.0

    public var isSound: Bool {
        abs(x) <= Self.far && abs(y) <= Self.far && w > 0 && w <= Self.long && h > 0 && h <= Self.long
    }
}

/// A layer of what is drawn on a board that is a picture. A layer is named by what draws it, and a picture is one of
/// two things that do (BoardsWire.swift has the other). Which of a payload's layers this app can draw is for
/// CrossyBoards to read.
public struct ArtLayer: Sendable, Hashable, Codable {
    /// The SHA-256 of the picture's bytes, 64 lowercase hex digits.
    public let picture: String
    /// The maker's words for whoever cannot see the picture, or nil when there are none.
    public let alt: String?
    public let frame: ArtFrame
    /// The squares it keeps to, and how solid it is where that is not whole.
    public let on: BoardSquaresKept?
    public let strength: Double?

    public init(
        picture: String, alt: String?, frame: ArtFrame, on: BoardSquaresKept? = nil, strength: Double? = nil
    ) {
        self.picture = picture
        self.alt = alt
        self.frame = frame
        self.on = on
        self.strength = strength
    }

    public static func isHash(_ text: String) -> Bool {
        text.utf8.count == 64 && text.utf8.allSatisfy { (48...57).contains($0) || (97...102).contains($0) }
    }
}
