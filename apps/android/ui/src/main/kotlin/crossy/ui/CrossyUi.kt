// The :ui edge maps :design's plain values to Compose types (ARCHITECTURE.md: ":design stays
// JVM-pure by holding values; :ui maps values to Compose types at the edge"). This file owns the
// two mappings every surface here shares: an RGBColor to a Compose Color, and the ground selection
// (Studio / Observatory) that pairs a token set with the roster-color side it reads. Twin of the
// iOS GridGround; the tokens themselves live in :design and are never restated.

package crossy.ui

import androidx.compose.ui.graphics.Color
import crossy.design.BoardTokens
import crossy.design.Ground
import crossy.design.GroundTokens
import crossy.design.IdentityColor
import crossy.design.RGBColor
import crossy.design.SilhouetteTokens
import crossy.design.TypeScale

/** The one color conversion: an opaque sRGB token to a Compose Color via the packed ARGB int
 *  :design already computes (RGBColor.argb, alpha fixed at 0xFF). Defined once so no surface
 *  hand-rolls a channel split. */
fun RGBColor.toColor(): Color = Color(argb)

/**
 * The board ground (DESIGN.md §5, ID-6): Studio is the light chassis, Observatory the night. Two
 * renders of one drawing, driven by tokens, never two code paths. Carries the token set plus the
 * one bit the tokens do not: which side of the identity-color pairs this ground reads (ID-8).
 * Twin of the iOS GridGround.
 */
enum class GridGround {
    STUDIO,
    OBSERVATORY,
    ;

    /** The paper tokens for this ground (:design Grounds). */
    val tokens: GroundTokens
        get() = when (this) {
            STUDIO -> Ground.studio
            OBSERVATORY -> Ground.observatory
        }

    /** The room-card face's own tones (:design Grounds, iOS GridGround.silhouette): apart from the
     *  board's so the dark card can light the open squares without moving the board. */
    val silhouette: SilhouetteTokens
        get() = when (this) {
            STUDIO -> Ground.studioSilhouette
            OBSERVATORY -> Ground.observatorySilhouette
        }

    /** The solving board's paper (:design Grounds, iOS GridGround.board), apart from the surfaces: the
     *  board draws its squares, blocks, lattice, numbers and check coat from here, and only ink and
     *  canvas from [tokens]. */
    val board: BoardTokens
        get() = when (this) {
            STUDIO -> Ground.studioBoard
            OBSERVATORY -> Ground.observatoryBoard
        }

    /**
     * The stroke color for an identity rim on this board in the outlined mark style: your cursor, your
     * word, a friend's cursor and word (BoardMarkStyle.OUTLINED; iOS GridGround.rim). The person's
     * color, full strength, wherever that already clears WCAG 1.4.11's 3:1 non-text floor against the
     * paper the rim meets (the open square, and your word's tinted paper, the worse of the two). Where
     * it does not (ochre on bone), it deepens toward ink in 1% steps, only as far as the floor needs,
     * so the slot keeps its hue and the rule holds for all twelve.
     */
    fun rim(color: RGBColor): RGBColor {
        val cell = board.cell
        val word = cell.mixed(color, BoardMarkStyle.OUTLINED.wordAlpha.toDouble())
        for (step in 0..100) {
            val candidate = color.mixed(tokens.ink, step / 100.0)
            if (candidate.contrast(cell) >= BoardPaint.RIM_FLOOR && candidate.contrast(word) >= BoardPaint.RIM_FLOOR) {
                return candidate
            }
        }
        return tokens.ink
    }

    val isDark: Boolean get() = this == OBSERVATORY

    /** The roster pair side for this ground (DESIGN.md §3: twelve colors, paired per ground). */
    fun rosterColor(identity: IdentityColor): RGBColor =
        if (isDark) identity.darkGround else identity.lightGround

    /** Grid glyph weight, CSS-axis numeric from TypeScale (600 on Studio, 500 on Observatory:
     *  dark grounds fatten type, DESIGN.md §6). Mapped to a Compose FontWeight at the draw site. */
    val glyphWeight: Int
        get() = if (isDark) TypeScale.gridGlyphWeightDarkGround else TypeScale.gridGlyphWeightLightGround

    /** A pencil letter's weight (D33): one step under [glyphWeight], same face, size and place. */
    val pencilGlyphWeight: Int
        get() = if (isDark) TypeScale.gridPencilWeightDarkGround else TypeScale.gridPencilWeightLightGround

    /** A pencil letter's colour (D33), the board's graphite role. Also the pencil key's fill when
     *  pencil is on and the current square's underline, so the key wears what it will write. */
    val graphite: RGBColor get() = board.graphite
}
