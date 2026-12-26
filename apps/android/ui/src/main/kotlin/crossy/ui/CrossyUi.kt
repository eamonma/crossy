// The :ui edge maps :design's plain values to Compose types (ARCHITECTURE.md: ":design stays
// JVM-pure by holding values; :ui maps values to Compose types at the edge"). This file owns the
// two mappings every surface here shares: an RGBColor to a Compose Color, and the ground selection
// (Studio / Observatory) that pairs a token set with the roster-color side it reads. Twin of the
// iOS GridGround; the tokens themselves live in :design and are never restated.

package crossy.ui

import androidx.compose.ui.graphics.Color
import crossy.design.BoardTokens
import crossy.design.GroundTokens
import crossy.design.IdentityColor
import crossy.design.RGBColor
import crossy.design.SilhouetteTokens
import crossy.design.Theme
import crossy.design.TypeScale

/** The one color conversion: an opaque sRGB token to a Compose Color via the packed ARGB int
 *  :design already computes (RGBColor.argb, alpha fixed at 0xFF). Defined once so no surface
 *  hand-rolls a channel split. */
fun RGBColor.toColor(): Color = Color(argb)

/**
 * The board ground (DESIGN.md §5, ID-6): one theme (vectors/themes, :design Themes) in one mode.
 * Studio's light ground is the chassis, its dark ground Observatory, the night; every other theme is
 * two more grounds drawn the same way. Renders of one drawing, driven by tokens, never a code path per
 * theme. Carries the token sets plus the one bit the tokens do not: which side of the identity-color
 * pairs this ground reads (ID-8). Twin of the iOS GridGround.
 */
class GridGround(val theme: Theme, val isDark: Boolean) {
    private val look = theme.look(isDark)

    /** The paper tokens for this ground (:design Grounds). */
    val tokens: GroundTokens get() = look.ground

    /** The room-card face's own tones (:design Grounds, iOS GridGround.silhouette): apart from the
     *  board's so the dark card can light the open squares without moving the board. */
    val silhouette: SilhouetteTokens get() = look.silhouette

    /** The solving board's paper (:design Grounds, iOS GridGround.board), apart from the surfaces: the
     *  board draws its squares, blocks, lattice, numbers and check coat from here, and only ink and
     *  canvas from [tokens]. */
    val board: BoardTokens get() = look.board

    /** The room and library cards' face, the filled Card container (Android's own theme token;
     *  CrossyTheme sets surfaceContainerHighest from it). */
    val cardFace: RGBColor get() = look.cardFace

    /**
     * The stroke color for an identity rim on this board in the outlined mark style: your cursor, your
     * word, a friend's cursor and word (BoardMarkStyle.OUTLINED; iOS GridGround.rim). The person's
     * color, full strength, wherever that already clears WCAG 1.4.11's 3:1 non-text floor against the
     * paper the rim meets (the open square, and your word's tinted paper, the worse of the two). Where
     * it does not (gold on bone), it deepens toward ink in 1% steps, only as far as the floor needs,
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

    /** The ink of an initial (or a count) drawn on a person's colour (iOS GridGround.initialInk): the
     *  paper, white by day and dark by night, or the ground's ink on a colour too light for the paper to
     *  reach the floor (orange, gold and sky by day). */
    fun initialInk(on: RGBColor): RGBColor =
        if (tokens.cell.contrast(on) >= BoardPaint.INITIAL_FLOOR) tokens.cell else tokens.ink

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

    override fun equals(other: Any?): Boolean =
        other is GridGround && other.theme.id == theme.id && other.isDark == isDark

    override fun hashCode(): Int = theme.id.hashCode() * 31 + isDark.hashCode()

    /** Studio's two keep their names, STUDIO and OBSERVATORY; any other reads as its id and mode. */
    override fun toString(): String = when {
        theme.id == Theme.studio.id -> if (isDark) "OBSERVATORY" else "STUDIO"
        else -> theme.id + if (isDark) "/dark" else "/light"
    }

    companion object {
        /** Studio by day: bone paper, ink glyphs. */
        val STUDIO = GridGround(Theme.studio, isDark = false)

        /** Studio by night: Observatory, the Moonlight room. */
        val OBSERVATORY = GridGround(Theme.studio, isDark = true)

        /** Every theme in each mode it offers, light first, in [Theme.all] order: what the contrast
         *  suites walk, so a new theme meets every floor the moment it lands. */
        val entries: List<GridGround> =
            Theme.all.flatMap { theme -> listOf(false, true).filter(theme::offers).map { GridGround(theme, it) } }
    }
}
