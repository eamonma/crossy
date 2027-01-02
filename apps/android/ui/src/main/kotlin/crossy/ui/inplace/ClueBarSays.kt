// A room's heading is its clue bar, and what the room has to say is said there. The clue steps aside for the words, on
// the bar's own paper, and is back at the next key: whoever types has their clue, and an Undo that is still open is
// small at the end of the bar. For what is over and done with the clue never steps aside. The twin of iOS ClueBarSays.

package crossy.ui.inplace

import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.SubcomposeLayout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import crossy.ui.ClueSlotType
import crossy.ui.GridGround
import crossy.ui.RoomCalled
import crossy.ui.RosterAvatars
import crossy.ui.RosterMember
import crossy.ui.SLOT_CORNER_RADIUS
import crossy.ui.SlotTypeScale
import crossy.ui.asks.AskFace
import crossy.ui.asks.AskWords
import crossy.ui.asks.label
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewColors
import crossy.ui.fixedLine
import crossy.ui.fixedSp
import crossy.ui.toColor
import kotlin.math.abs

/** The dynamic clue bar: the clue is its content, and everything else is a guest (design/solve/ASKING.md A27). Who has
 *  its words, and what stands small at its end. */
@Stable
internal class DynamicClueBar {
    /** Who can have the clue's place, whoever goes first first: somebody pressed round the board, a message, and what a
     *  check vote came to (vote/RoomVote.kt). */
    enum class Guest { PERSON, MESSAGE, RESULT }

    /** A message has the words. */
    var hasMessage by mutableStateOf(false)
        private set

    private var hasResult by mutableStateOf(false)
    val isSaying: Boolean get() = guest(isSomebodyPressed = false) != null

    /** Whose place the clue's is now, and nobody's where the clue has it. Everybody else waits, and is there after them. */
    fun guest(isSomebodyPressed: Boolean): Guest? = when {
        isSomebodyPressed -> Guest.PERSON
        hasMessage -> Guest.MESSAGE
        hasResult -> Guest.RESULT
        else -> null
    }

    /** How much of the bar's end a small message takes, and the vote's small pair of keys, which is outermost. */
    var tile by mutableStateOf(0.dp)
        private set
    var pair by mutableStateOf(0.dp)
        private set

    /** The message the person went on from, which stands small. */
    private var wentOnFrom by mutableStateOf<Int?>(null)

    /** The clue is under a message that a finger is taking away, and is back before it has gone. */
    private var isLeaving = false

    /** The message in the bar is another, or none. */
    fun stand(said: PlaceMessage?) {
        isLeaving = false
        tell(said)
    }

    fun isSmall(said: PlaceMessage): Boolean = said.standsAside || said.id == wentOnFrom

    /** The person pressed a key or took up something else that is said in the bar. Words with nothing to press are done;
     *  a button, or why something failed, stays small. Answers whether the message is over. */
    fun goOn(from: PlaceMessage): Boolean {
        if (isSmall(from)) return false
        if (!from.hasButton && !from.isFailure) return true
        wentOnFrom = from.id
        tell(from)
        return false
    }

    fun open(said: PlaceMessage) {
        wentOnFrom = null
        tell(said)
    }

    /** A finger has the words this far from their place, in dp. */
    fun take(said: PlaceMessage, far: Float) {
        val leaves = abs(far) >= 60
        if (leaves == isLeaving) return
        isLeaving = leaves
        tell(said)
    }

    fun sayResult(says: Boolean) {
        hasResult = says
    }

    fun standPair(width: Dp) {
        pair = width
    }

    private fun tell(said: PlaceMessage?) {
        val isSmall = said != null && isSmall(said)
        hasMessage = said != null && !isSmall && !isLeaving
        tile = if (isSmall) SMALL + 6.dp else 0.dp
    }

    companion object {
        val SMALL = 60.dp
    }
}

/** What the clue is set in, and its number, at the slot's own sizes. */
@Composable
internal fun clueType(type: SlotTypeScale): TextStyle = TextStyle(fontSize = fixedSp(type.clue), lineHeight = fixedLine(type.clue, type.clueLine), fontWeight = FontWeight.Medium)

@Composable
internal fun tagType(type: SlotTypeScale): TextStyle = TextStyle(fontSize = fixedSp(type.tag), lineHeight = fixedLine(type.tag, type.tag * 1.25f), fontWeight = FontWeight.SemiBold)

/** Over the clue slot, in its frame. [end]: what else stands at the bar's end. [isAside]: somebody's line or the clue list
 *  stands where this does. [waits]: nobody can see the message anywhere, and whoever cannot see Undo has no time to press
 *  it. [onGoOn]: the words were pressed, for the clue under them. */
@Composable
internal fun ClueBarSays(
    places: Places, gameId: String, bar: DynamicClueBar, type: SlotTypeScale, ground: GridGround, avatars: RosterAvatars, end: Dp, isAside: Boolean, waits: Boolean,
    onAsk: (RosterMember, RoomCalled) -> Unit, onGoOn: () -> Unit, modifier: Modifier = Modifier,
) {
    val now = places.heading(gameId)
    LaunchedEffect(now?.second?.id) { bar.stand(now?.second) }
    DisposableEffect(bar) { onDispose { bar.stand(null) } }
    now?.let { (place, said) ->
        DisposableEffect(place, said.id, waits) {
            places.hold(place, waits, Places.Hold.ASIDE)
            onDispose { places.hold(place, false, Places.Hold.ASIDE) }
        }
    }
    AnimatedContent(
        now to (now != null && bar.isSmall(now.second)), if (isAside) modifier.alpha(0f).clearAndSetSemantics {} else modifier, transitionSpec = placeTurn(), contentAlignment = Alignment.CenterEnd,
        contentKey = { (one, isSmall) -> one?.let { "${it.second.id} $isSmall" } }, label = "",
    ) { (one, isSmall) ->
        val (place, said) = one ?: return@AnimatedContent Box(Modifier)
        if (isSmall) {
            Box(Modifier.fillMaxSize().padding(end = 5.dp + end, top = 5.dp, bottom = 5.dp), contentAlignment = Alignment.CenterEnd) { Tile(places, place, said, bar, type, ground) }
        } else {
            Words(places, place, said, bar, type, ground, avatars, onAsk, onGoOn)
        }
    }
}

@Composable
private fun Words(
    places: Places, place: Place, said: PlaceMessage, bar: DynamicClueBar, type: SlotTypeScale, ground: GridGround, avatars: RosterAvatars, onAsk: (RosterMember, RoomCalled) -> Unit,
    onGoOn: () -> Unit,
) {
    val density = LocalDensity.current.density
    HeldMessage(places, place, said, Modifier.fillMaxSize(), onMoved = { bar.take(said, it / density) }, onPress = onGoOn) {
        Row(Modifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
            val pad = ClueSlotType.HORIZONTAL_PADDING.dp
            Box(Modifier.weight(1f).fillMaxHeight().padding(start = pad, end = if (said.hasButton || said.called != null) 0.dp else pad), contentAlignment = Alignment.CenterStart) {
                FittedWords(said.text, clueType(type), ground.tokens.ink.toColor())
            }
            if (said.isHeld) {
                PlaceHold(places, place, said, clueType(type), tagType(type), ground, Modifier.padding(start = 8.dp, end = 5.dp, top = 5.dp, bottom = 5.dp))
            } else if (said.hasButton) {
                PlaceUndo(places, place, said, clueType(type), Modifier.padding(end = 2.dp).widthIn(max = 140.dp))
            } else if (said.called != null) {
                AwayFaces(said.called, type, ground, avatars, onFocus = { places.hold(place, it, Places.Hold.FOCUS) }, Modifier.padding(end = 6.dp)) { person ->
                    places.finish(place)
                    onAsk(person, said.called)
                }
            }
        }
    }
}

@Composable
private fun Tile(places: Places, place: Place, said: PlaceMessage, bar: DynamicClueBar, type: SlotTypeScale, ground: GridGround) {
    val ink = ground.tokens.ink.toColor()
    val label = said.button(place)
    val spoken = label?.takeUnless { said.opensFirst }?.let { "$it. ${said.text}" } ?: said.text
    Column(
        Modifier.width(DynamicClueBar.SMALL).fillMaxHeight().clip(RoundedCornerShape(SLOT_CORNER_RADIUS.dp - 5.dp))
            .background(ink.copy(alpha = if (ground.isDark) 0.14f else 0.08f))
            .standsWhileFocused(places, place)
            .clickable(enabled = !said.isTooLate, role = Role.Button) { if (said.hasButton && !said.opensFirst) places.press(place) else bar.open(said) }
            .semantics(mergeDescendants = true) { contentDescription = spoken }
            .alpha(if (said.isTooLate) 0.4f else 1f),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically),
    ) {
        val side = Modifier.size((type.tag * 1.35f).dp)
        when {
            said.hasUndo -> UndoGlyph(ink, side)
            said.opensFirst -> Icon(Icons.Outlined.CheckCircle, contentDescription = null, side, tint = ink)
            said.way != null -> Icon(Icons.AutoMirrored.Filled.ArrowForward, contentDescription = null, side, tint = ink)
            else -> Icon(Icons.Filled.Warning, contentDescription = null, side, tint = ink)
        }
        if (said.hasUndo && label != null) Text(label, color = ink, style = tagType(type), maxLines = 1, softWrap = false, overflow = TextOverflow.Ellipsis)
    }
}

/** An arrow that turns back on itself, which the core icons have not. */
@Composable
private fun UndoGlyph(ink: Color, modifier: Modifier) = Canvas(modifier) {
    val u = size.minDimension
    val path = Path().apply {
        moveTo(u * 0.46f, u * 0.14f)
        lineTo(u * 0.2f, u * 0.38f)
        lineTo(u * 0.46f, u * 0.62f)
        moveTo(u * 0.22f, u * 0.38f)
        lineTo(u * 0.64f, u * 0.38f)
        arcTo(Rect(u * 0.42f, u * 0.38f, u * 0.86f, u * 0.82f), startAngleDegrees = -90f, sweepAngleDegrees = 180f, forceMoveTo = false)
        lineTo(u * 0.42f, u * 0.82f)
    }
    drawPath(path, ink, style = Stroke(u * 0.11f, cap = StrokeCap.Round, join = StrokeJoin.Round))
}

/** Whoever is away of a room that was just called, beside the words that say so (design/solve/ASKING.md A8), the most
 *  recently here first and as many as fit. Without the line over them and their names, they read as whoever was
 *  called. */
@Composable
private fun AwayFaces(
    called: RoomCalled, type: SlotTypeScale, ground: GridGround, avatars: RosterAvatars, onFocus: (Boolean) -> Unit, modifier: Modifier = Modifier, onAsk: (RosterMember) -> Unit,
) {
    val tag = tagType(type)
    Column(modifier.widthIn(max = 210.dp).onFocusChanged { onFocus(it.hasFocus) }, horizontalAlignment = Alignment.End) {
        Text(Copy.asking.menu.people, Modifier.padding(end = 6.dp), color = CrewColors.quiet(ground), style = tag, maxLines = 1, textAlign = TextAlign.End)
        // The words beside them come first: two faces, or one with a longer name.
        SubcomposeLayout { room ->
            val free = Constraints()
            val chips = called.away.take(3).map { person -> subcompose(person.userId) { AwayFace(person, called, tag, ground, avatars) { onAsk(person) } }.first() }
            // The first alone, however long the name.
            val shown = mutableListOf(chips.first().measure(free.copy(maxWidth = room.maxWidth)))
            for (chip in chips.drop(1)) {
                val laid = chip.measure(free)
                if (shown.sumOf { it.width } + laid.width > room.maxWidth) break
                shown += laid
            }
            layout(shown.sumOf { it.width }, shown.maxOf { it.height }) {
                var x = 0
                for (one in shown) {
                    one.placeRelative(x, 0)
                    x += one.width
                }
            }
        }
    }
}

@Composable
private fun AwayFace(person: RosterMember, called: RoomCalled, tag: TextStyle, ground: GridGround, avatars: RosterAvatars, onClick: () -> Unit) {
    val name = AskWords.name(person.displayName)
    val spoken = Copy.asking.menu.person(name = name, label = called.clue.label)
    Box(
        // A finger's height to press, and no more to see than a line of the bar.
        Modifier.clickable(interactionSource = null, indication = null, role = Role.Button, onClick = onClick).semantics(mergeDescendants = true) { contentDescription = spoken }.heightIn(min = 36.dp).padding(horizontal = 2.dp),
        contentAlignment = Alignment.Center,
    ) {
        Row(
            Modifier.clip(CircleShape).background(ground.turnedPaper).padding(start = 4.dp, end = 10.dp, top = 3.dp, bottom = 3.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            AskFace(person, 24.dp, ground, avatars)
            Text(name, color = ground.tokens.ink.toColor(), style = tag, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}
