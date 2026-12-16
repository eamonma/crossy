// The 36-unit cell module (root DESIGN.md §10, Wave 2.1d): clue number top-left
// (+2,+10), teammate presence anchored bottom-right, direction arrow top-right
// (+27,+3, a 7-unit glyph), avatar circle bottom-right (center +30,+30, radius 5,
// 8 px initial), count badge in the same bottom-right slot (center +29,+29, radius 7,
// 9 px count). A puck carrying a photo takes the badge's footprint with a 1-unit ring
// of the teammate's color, and the letter steps 5 left instead of 3. Those constants are the cross-client module contract; everything here
// is in module units, scaled to points by the camera (GridCamera). Positions written
// as baselines in the spec are converted for Canvas anchor drawing by capCenterY.

import CoreGraphics

public enum GridModule {
    /// The cell module edge, in module units (root DESIGN.md §10: "a 36-unit cell
    /// module scaled to fit").
    public static let unit: CGFloat = 36

    // MARK: Clue number, top-left (Wave 2.1d: +2,+10 baseline, 10-unit type)

    public static let numberLeading: CGFloat = 2
    public static let numberBaseline: CGFloat = 10
    public static let numberFontSize: CGFloat = 10

    // MARK: Entry glyph, centered (web baseline parity: 24-unit type, baseline +32)

    public static let glyphFontSize: CGFloat = 24
    public static let glyphCenterX: CGFloat = unit / 2
    public static let glyphBaseline: CGFloat = 32
    /// The glyph steps 3 units left of center when a presence mark shares the cell,
    /// clearing the bottom-right stack (the web renderer's letterX rule).
    public static let glyphPresenceShift: CGFloat = -3

    // MARK: Circles (root DESIGN.md §10: inset rings)

    public static let circleRadius: CGFloat = unit / 2.1
    public static let circleStroke: CGFloat = 0.8
    /// Shaded circles are a render variant of circles (CrossyProtocol ClientPuzzle):
    /// a soft achromatic wash instead of a ring, alpha over the cell fill.
    public static let shadeAlpha: Double = 0.18

    // MARK: Presence, bottom-right stack (Wave 2.1d)

    public static let arrowOrigin = CGPoint(x: 27, y: 3)
    public static let arrowSize: CGFloat = 7
    public static let avatarCenter = CGPoint(x: 30, y: 30)
    public static let avatarRadius: CGFloat = 5
    public static let avatarInitialFontSize: CGFloat = 8
    public static let badgeCenter = CGPoint(x: 29, y: 29)
    public static let badgeRadius: CGFloat = 7
    public static let badgeCountFontSize: CGFloat = 9

    /// A puck carrying a teammate's photo grows into the badge's footprint: at r5 a face is a
    /// smudge at a phone's cell size, and the badge's circle is the one the slot already
    /// reserves. The photo fills the circle inside a ring of the teammate's color, because
    /// color is identity and a photo is not (apps/ios/DESIGN.md §3: the people are the color).
    public static let photoCenter = badgeCenter
    public static let photoRadius: CGFloat = badgeRadius
    public static let photoRing: CGFloat = 1
    /// The letter steps further left beside the bigger photo puck, so a wide capital's
    /// right stem (M, W) clears it (web parity: CrosswordGrid PHOTO_LETTER_SHIFT).
    public static let glyphPhotoShift: CGFloat = -5

    /// How far a cell's entry glyph steps left of center: clear of a photo puck, an initial
    /// puck or a count badge, and centered with no teammate on the cell.
    public static func glyphShift(marks: Int, photo: Bool) -> CGFloat {
        guard marks > 0 else { return 0 }
        return photo && marks == 1 ? glyphPhotoShift : glyphPresenceShift
    }

    // MARK: Reaction stickers (PROTOCOL.md §9; native emoji, no assets)

    /// The sticker glyph's type size, module units: 23/36 of the cell, the web
    /// layer's owner-retuned size (2026-07-14, apps/web styles.css), so the two
    /// clients' stickers read the same weight. The square scatter
    /// (ReactionSticker.scatterUnits) keeps it mostly inside the cell (owner
    /// ruling: bleed is possible by z-order, not a goal).
    public static let stickerFontSize: CGFloat = 23

    // MARK: Lines

    /// Cell hairline (web parity: 0.6 stroke) and the closing outer frame (2 units).
    public static let hairline: CGFloat = 0.6
    public static let frameStroke: CGFloat = 2

    // MARK: Cell geometry

    public static func cellOrigin(_ cell: Int, cols: Int) -> CGPoint {
        CGPoint(x: CGFloat(cell % cols) * unit, y: CGFloat(cell / cols) * unit)
    }

    public static func cellRect(_ cell: Int, cols: Int) -> CGRect {
        let origin = cellOrigin(cell, cols: cols)
        return CGRect(x: origin.x, y: origin.y, width: unit, height: unit)
    }

    // MARK: Text placement

    /// The vertical center of a capital glyph drawn on `baseline`. The spec writes
    /// text positions as SVG baselines; Canvas draws anchored text, so the cap-height
    /// midpoint (SF Pro cap height is ~0.72 em) converts one to the other.
    public static func capCenterY(baseline: CGFloat, fontSize: CGFloat) -> CGFloat {
        baseline - fontSize * 0.36
    }

    // MARK: Rebus scaling

    /// The ink width a rebus string may fill, and the SF Pro caps average advance
    /// (~0.62 em) used to fit it. Below `rebusMinimumFontSize` a string stops
    /// shrinking and simply runs tight; a 10-glyph rebus is the charset cap
    /// (PROTOCOL.md §3) and is unreadable at any size in a 36-unit module.
    public static let rebusInkWidth: CGFloat = 32
    public static let rebusCapAdvance: CGFloat = 0.62
    public static let rebusMinimumFontSize: CGFloat = 5

    /// Entry glyph size for a value of `length` characters: 24 units for a single
    /// glyph, longer (rebus) strings scaled to fit the ink width, floored.
    public static func glyphSize(forLength length: Int) -> CGFloat {
        guard length > 1 else { return glyphFontSize }
        let fitted = rebusInkWidth / (rebusCapAdvance * CGFloat(length))
        return min(glyphFontSize, max(rebusMinimumFontSize, fitted))
    }
}
