// The 36-unit cell module (root DESIGN.md §10, Wave 2.1d), the cross-client module contract:
// clue number top-left (+2,+10), teammate presence anchored bottom-right, direction arrow
// top-right (+27,+3), avatar puck bottom-right (center +30,+30, radius 5), count badge in the
// same bottom-right slot (center +29,+29, radius 7), which a puck with a picture takes too. Twin of the iOS GridModule; every value is
// in module units and the grid scales one module to pixels by a single unit factor. These are
// render constants (not wire types), so restating them here is the module contract, not a
// redefinition. Values in Float for Compose draw math.

package crossy.ui

object GridModule {
    /** The cell module edge, in module units (DESIGN.md §10: "a 36-unit cell module scaled to fit"). */
    const val UNIT: Float = 36f

    // Clue number, top-left (Wave 2.1d: +2,+10 baseline, 10-unit type).
    const val NUMBER_LEADING: Float = 2f
    const val NUMBER_BASELINE: Float = 10f
    const val NUMBER_FONT_SIZE: Float = 10f

    // Entry glyph, centered (web baseline parity: 24-unit type).
    const val GLYPH_FONT_SIZE: Float = 24f

    // Reaction sticker glyph (PROTOCOL.md §9; native emoji, no assets). 23/36 of the cell module,
    // the web/iOS clients' size, so all three read the same weight (iOS GridModule.stickerFontSize).
    // The square scatter (ReactionSticker.SCATTER_UNITS) keeps it mostly inside the cell with slight
    // bleed possible (owner ruling 2026-07-14, not a goal).
    const val STICKER_FONT_SIZE: Float = 23f

    // Circles (DESIGN.md §10: inset rings). Shaded circles are a soft achromatic wash.
    const val CIRCLE_RADIUS: Float = UNIT / 2.1f
    const val CIRCLE_STROKE: Float = 0.8f
    const val SHADE_ALPHA: Float = 0.18f

    // Presence, bottom-right stack (Wave 2.1d).
    const val ARROW_ORIGIN_X: Float = 27f
    const val ARROW_ORIGIN_Y: Float = 3f
    const val ARROW_SIZE: Float = 7f
    const val AVATAR_CENTER_X: Float = 30f
    const val AVATAR_CENTER_Y: Float = 30f
    const val AVATAR_RADIUS: Float = 5f
    const val AVATAR_INITIAL_FONT_SIZE: Float = 8f
    const val BADGE_CENTER_X: Float = 29f
    const val BADGE_CENTER_Y: Float = 29f
    const val BADGE_RADIUS: Float = 7f
    const val BADGE_COUNT_FONT_SIZE: Float = 9f

    // A puck with a picture takes the badge's circle, the picture inside a rim of the teammate's colour,
    // and the letter steps left so a wide capital's right stem clears it (iOS photoRadius, photoRing and
    // glyphPhotoShift). Beside an initial or a count the letter stays centred, as it always has here.
    const val PICTURE_RADIUS: Float = BADGE_RADIUS
    const val PICTURE_RIM: Float = 1f
    const val GLYPH_PICTURE_SHIFT: Float = -5f

    // Lines: cell hairline (web parity: 0.6 stroke) and the closing outer frame (2 units).
    const val HAIRLINE: Float = 0.6f
    const val FRAME_STROKE: Float = 2f

    // The cursor, word, teammate and cross-reference coats live on BoardMarkStyle: their alphas
    // depend on the mark style the person chose (tint or outlined), so they are not module constants.
}
