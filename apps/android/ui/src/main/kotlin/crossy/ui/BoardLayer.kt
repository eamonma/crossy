// Every layer the solve board paints and its tier (design/solve/SALIENCE.md Y1). The tests hold this
// table equal to vectors/salience/layers.json and find every paint call of the board in it
// (BoardLayerTests), so a new mark on the board fails until the rule gives it a tier.

package crossy.ui

/** What a layer does while the board makes room for a clue that names another. */
enum class LayerTier(val id: String) {
    /** Always at full strength. */
    NEVER("never"),

    /** May come forward. */
    ASKS("asks"),

    /** Gives up half its strength outside the forward squares (Y6, Y9). */
    BACK("back"),
}

/** One layer of the board, named as the rule names it. */
enum class BoardLayer(val id: String, val tier: LayerTier) {
    BLACK_SQUARE("blackSquare", LayerTier.NEVER),
    PLAIN_SQUARE("plainSquare", LayerTier.NEVER),

    /** What the maker had on the board, with the rims that keep what is written on it readable (pictures/). */
    PICTURE("picture", LayerTier.NEVER),
    LINES("lines", LayerTier.NEVER),
    FRAME("frame", LayerTier.NEVER),
    LETTER("letter", LayerTier.NEVER),
    PENCIL_LETTER("pencilLetter", LayerTier.NEVER),
    NUMBER("number", LayerTier.NEVER),
    CIRCLE("circle", LayerTier.NEVER),
    SHADING("shading", LayerTier.NEVER),
    OWN_SQUARE("ownSquare", LayerTier.NEVER),
    OWN_WORD("ownWord", LayerTier.NEVER),
    OWN_OUTLINE("ownOutline", LayerTier.NEVER),
    PENCIL_UNDERLINE("pencilUnderline", LayerTier.NEVER),
    REBUS_RING("rebusRing", LayerTier.NEVER),
    REBUS_LENS("rebusLens", LayerTier.NEVER),
    WRONG_MARK("wrongMark", LayerTier.NEVER),
    CHECK_REVEAL("checkReveal", LayerTier.NEVER),
    CONFLICT_FLASH("conflictFlash", LayerTier.NEVER),
    FRIEND_RING("friendRing", LayerTier.NEVER),
    CROSSTOPHER("crosstopher", LayerTier.NEVER),
    WORD_LOUPE("wordLoupe", LayerTier.NEVER),
    LINKED("linked", LayerTier.ASKS),
    CALLED_WORD("calledWord", LayerTier.ASKS),
    CALLED_SQUARE("calledSquare", LayerTier.ASKS),
    FRIEND_COAT("friendCoat", LayerTier.BACK),
    FRIEND_ARROW("friendArrow", LayerTier.BACK),
    FRIEND_PUCK("friendPuck", LayerTier.BACK),
    FRIEND_PHOTO("friendPhoto", LayerTier.BACK),
    FRIEND_COUNT("friendCount", LayerTier.BACK),
    FRIEND_WORD_OUTLINE("friendWordOutline", LayerTier.BACK),
    STICKER("sticker", LayerTier.BACK),

    /** Who wrote each letter, on a finished board or with one person's squares lit from round the board (around/),
     *  which the rule never meets (Y3). */
    OWNER_COLOUR("ownerColour", LayerTier.BACK),
}
