// A room row as a card (iOS RoomCard / FeaturedRoomCard): the puzzle's black-square silhouette
// (from the INV-6-safe mask, never the solution), the headline (name -> title -> geometry), an
// optional subline, and a row of member dots. Cards sell people, not progress: no fill fraction and
// no lifecycle chip on the card face (a terminal room's quiet is the section's to tell). The compact
// PuzzleCard leads the shelves; FeaturedRoomCard stands the silhouette up large for the featured
// wall. Both are pure functions of one GameSummary. The silhouette is a small Canvas drawing the
// mask's `#`/`.` pattern. Each card has a loading form for the list's first load
// (docs/design/loading.md) that draws inside the same frame function, so the two cannot drift.

package crossy.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.design.IdentityRoster
import crossy.protocol.GameSummary
import crossy.ui.copy.Copy

@Composable
fun PuzzleCard(
    game: GameSummary,
    ground: GridGround,
    modifier: Modifier = Modifier,
    onOpen: () -> Unit = {},
    inviteLink: String? = null,
    onCopyInvite: (String) -> Unit = {},
) {
    CompactRoomFrame(modifier, onOpen) {
        // A terminal room (solved or host-ended) dims its silhouette, the smallest honest
        // signal that it is done so the trailing shelf reads finished without a loud badge (iOS
        // RoomCard solvedFingerprintOpacity, main 760e6e4). Only the fingerprint dims; the name
        // and people stay full ink. The dim is per ground, set with the silhouette's own tones
        // (SilhouetteTokens.terminalOpacity: 0.45 on Studio, 0.5 on Observatory), a layer alpha.
        // Decorative geometry, hidden from the reader (iOS PuzzleSilhouette accessibilityHidden);
        // the headline and people carry the card's spoken content.
        Silhouette(
            game.puzzle.mask, game.puzzle.rows, game.puzzle.cols, ground,
            CompactFace.alpha(if (game.isTerminal) ground.silhouette.terminalOpacity.toFloat() else 1f)
                .clearAndSetSemantics {},
        )
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(
                game.headline,
                style = LocalTextStyle.current.merge(CardType.headline),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                color = MaterialTheme.colorScheme.onSurface,
            )
            game.subline?.let {
                Text(
                    it,
                    style = LocalTextStyle.current.merge(CardType.subline),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            // People are the only color on the card (iOS RoomCard): each one's puck, then the
            // room's age, or Copy invite on a live room you are alone in.
            Box(Modifier.padding(top = 2.dp)) { CardFooter(game, ground, inviteLink, onCopyInvite) }
        }
    }
}

/** A compact room card before its room arrives (docs/design/loading.md): the same frame, a plain
 *  block at the silhouette's footprint (the mask is not known yet), a bar in the headline's line
 *  box and two quiet dots where the people will be: the lines a typical room card carries. Not
 *  tappable. [modifier] is where a list puts its loading label. */
@Composable
fun PuzzleCardLoading(ground: GridGround, modifier: Modifier = Modifier) {
    CompactRoomFrame(modifier, onOpen = null) {
        SkeletonBlock(ground, CompactFace, SilhouetteShape)
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            SkeletonLine(CardType.headline, ground, Modifier.fillMaxWidth(0.62f))
            MemberDotsLoading(ground, Modifier.padding(top = 2.dp))
        }
    }
}

/** The compact room card's frame, shared by [PuzzleCard] and [PuzzleCardLoading] so the two cannot
 *  drift: the filled card, its padding, and the face-then-text row. A null [onOpen] is not tappable. */
@Composable
private fun CompactRoomFrame(
    modifier: Modifier,
    onOpen: (() -> Unit)?,
    content: @Composable RowScope.() -> Unit,
) {
    Card(modifier = modifier.fillMaxWidth().then(if (onOpen != null) Modifier.clickable { onOpen() } else Modifier)) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(14.dp),
            horizontalArrangement = Arrangement.spacedBy(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            content = content,
        )
    }
}

/** The compact card's silhouette footprint. */
private val CompactFace = Modifier.size(56.dp)

/** A featured room card (iOS FeaturedRoomCard, EXPERIENCE.md §3 Rooms): the same paper grammar stood
 *  up vertically so the silhouette leads as a large square face, the way the web home leads its live
 *  rooms with a real grid. The featured wall renders the few most-recently-active LIVE rooms this way
 *  (a 2x2 grid, RoomsListScreen); featured rooms are live by construction, so no muted-silhouette
 *  branch here. Headline plus member dots, no subline: the face reads large and the people carry it. */
@Composable
fun FeaturedRoomCard(
    game: GameSummary,
    ground: GridGround,
    modifier: Modifier = Modifier,
    onOpen: () -> Unit = {},
    inviteLink: String? = null,
    onCopyInvite: (String) -> Unit = {},
) {
    FeaturedRoomFrame(modifier, onOpen) {
        // A square face fits the common 15x15 exactly and centers an oblong grid (the silhouette
        // keeps true aspect inside the square), filling the card's width: the featured card's
        // whole point is the puzzle read large.
        // Decorative geometry, hidden from the reader (iOS PuzzleSilhouette accessibilityHidden).
        Silhouette(
            game.puzzle.mask, game.puzzle.rows, game.puzzle.cols, ground,
            FeaturedFace.clearAndSetSemantics {},
        )
        Text(
            game.headline,
            style = LocalTextStyle.current.merge(CardType.headline),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            color = MaterialTheme.colorScheme.onSurface,
        )
        CardFooter(game, ground, inviteLink, onCopyInvite)
    }
}

/** A featured card before its room arrives: the same frame, a plain square at the face's footprint,
 *  a bar in the headline's line box, and quiet dots. Not tappable. */
@Composable
fun FeaturedRoomCardLoading(ground: GridGround, modifier: Modifier = Modifier) {
    FeaturedRoomFrame(modifier, onOpen = null) {
        SkeletonBlock(ground, FeaturedFace, SilhouetteShape)
        SkeletonLine(CardType.headline, ground, Modifier.fillMaxWidth(0.7f))
        MemberDotsLoading(ground)
    }
}

/** The featured card's frame, shared by [FeaturedRoomCard] and [FeaturedRoomCardLoading]. */
@Composable
private fun FeaturedRoomFrame(
    modifier: Modifier,
    onOpen: (() -> Unit)?,
    content: @Composable ColumnScope.() -> Unit,
) {
    Card(modifier = modifier.fillMaxWidth().then(if (onOpen != null) Modifier.clickable { onOpen() } else Modifier)) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            content = content,
        )
    }
}

/** The featured card's face: the card's full width, square. */
private val FeaturedFace = Modifier.fillMaxWidth().aspectRatio(1f)

/** The silhouette's corners, worn by its loading block too. */
private val SilhouetteShape = RoundedCornerShape(6.dp)

/** The room and library cards' type, shared by each loaded line and the bar that stands in for it,
 *  so the bar sits in the loaded line's exact box. */
internal object CardType {
    val headline = TextStyle(fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
    val subline = TextStyle(fontSize = 13.sp)
}

/** The headline: the game's own name when it has one, else the puzzle title, else the honest
 *  geometry, width first (iOS RoomCardModel.headline, the same key). Internal so LobbyCopyLogicTests
 *  can pin the fallback. */
internal val GameSummary.headline: String
    get() = name?.takeIf { it.isNotBlank() }
        ?: puzzle.title?.takeIf { it.isNotBlank() }
        ?: Copy.common.untitledRoom(cols = puzzle.cols, rows = puzzle.rows)

/** The subline under a named game: the puzzle title, absent when it would repeat the headline (iOS
 *  RoomCardModel.subline). */
private val GameSummary.subline: String?
    get() {
        val n = name?.takeIf { it.isNotBlank() } ?: return null
        val title = puzzle.title?.takeIf { it.isNotBlank() } ?: return null
        return title.takeIf { it != n }
    }

/** The member-dot arithmetic, pure so it pins headlessly (iOS RoomCardDots): at most [cap] dots, the
 *  rest a +N (the count-badge vocabulary the board already speaks, root DESIGN.md §10). */
object RoomCardDots {
    const val cap = 4

    /** [Pair.first] painted circles and [Pair.second] the overflow the +N carries. A negative count
     *  clamps to zero. */
    fun counts(memberCount: Int, cap: Int = RoomCardDots.cap): Pair<Int, Int> {
        val members = maxOf(memberCount, 0)
        return if (members <= cap) members to 0 else cap to (members - cap)
    }
}

/** Member dots, shared by the compact and featured cards (iOS MemberDotsRow). The list row names one
 *  member (the creator), so one dot carries that person's roster color and the rest stay quiet;
 *  painting invented colors on unknown members would be dressing (people are the only color, and only
 *  real people earn it). The +N overflow speaks the count-badge vocabulary the board already speaks. */
@Composable
fun MemberDotsRow(
    memberCount: Int,
    createdBy: String,
    ground: GridGround,
    modifier: Modifier = Modifier,
) {
    val (count, overflow) = RoomCardDots.counts(memberCount)
    val creatorColor = ground.rosterColor(IdentityRoster.color(createdBy)).toColor()
    val quiet = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.45f)
    MemberDotsFrame(modifier) {
        repeat(count) { index ->
            Canvas(Modifier.size(MemberDotSize)) {
                drawCircle(if (index == 0) creatorColor else quiet)
            }
        }
        if (overflow > 0) {
            Text(
                Copy.rooms.card.moreMembers(count = overflow),
                fontSize = 11.sp,
                fontWeight = FontWeight.Medium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

/** The people row before the room arrives: two quiet dots, the common room of two, in the row's own
 *  frame. */
@Composable
private fun MemberDotsLoading(ground: GridGround, modifier: Modifier = Modifier) {
    MemberDotsFrame(modifier) {
        repeat(2) { SkeletonBlock(ground, Modifier.size(MemberDotSize), CircleShape) }
    }
}

/** The people row's frame, shared by [MemberDotsRow] and its loading form. */
@Composable
private fun MemberDotsFrame(modifier: Modifier, content: @Composable RowScope.() -> Unit) {
    Row(
        modifier,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
        verticalAlignment = Alignment.CenterVertically,
        content = content,
    )
}

private val MemberDotSize = 8.dp

/** The room's silhouette at [modifier]'s size, hidden from the reader (the recent card's face). */
@Composable
internal fun RoomSilhouette(game: GameSummary, ground: GridGround, modifier: Modifier) =
    Silhouette(game.puzzle.mask, game.puzzle.rows, game.puzzle.cols, ground, modifier.clearAndSetSemantics {})

/** The black-square silhouette from the mask (`#` block, `.` playable). A geometry-only render, so
 *  INV-6 holds structurally: there is no value to draw. Rows/cols bound the draw when the mask is
 *  absent (an older server), which yields an empty grid. Painted in the silhouette's own tones
 *  (SilhouetteTokens, iOS PuzzleSilhouetteView), not the board's, so the face reads on a dark card. */
@Composable
internal fun Silhouette(
    mask: List<String>,
    rows: Int,
    cols: Int,
    ground: GridGround,
    modifier: Modifier = Modifier,
    shape: Shape = SilhouetteShape,
) {
    val tones = ground.silhouette
    val block = tones.block.toColor()
    val cell = tones.open.toColor()
    val line = tones.line.toColor()
    Canvas(modifier = modifier.clip(shape)) {
        val r = if (mask.isNotEmpty()) mask.size else rows
        val c = if (mask.isNotEmpty()) mask.maxOf { it.length } else cols
        if (r <= 0 || c <= 0) return@Canvas
        val step = minOf(size.width / c, size.height / r)
        for (row in 0 until r) {
            val lineStr = mask.getOrNull(row)
            for (col in 0 until c) {
                val isBlock = lineStr?.getOrNull(col) == '#'
                drawRect(
                    color = if (isBlock) block else cell,
                    topLeft = Offset(col * step, row * step),
                    size = Size(step, step),
                )
            }
        }
        drawRect(color = line, topLeft = Offset(0f, 0f), size = Size(c * step, r * step), style = androidx.compose.ui.graphics.drawscope.Stroke(1f))
    }
}
