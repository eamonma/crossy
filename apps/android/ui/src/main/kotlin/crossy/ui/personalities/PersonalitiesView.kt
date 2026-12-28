// What everyone was like, under the finished board (design/post-game/PERSONALITIES.md, Where they show). The
// reader's own is a headline over the counted line that says why, with the way to everyone's at the line's
// end; everyone's is one sentence whose parts are pressed, and the line of whoever is lit stands under it. It
// is print on the page's own ground, as the log is. A sentence longer than its place is drawn along by a
// finger.

package crossy.ui.personalities

import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.ScrollAxisRange
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.collapse
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.expand
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.scrollBy
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.verticalScrollAxisRange
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import crossy.ui.EndgamePeople
import crossy.ui.GridGround
import crossy.ui.copy.Copy
import crossy.ui.rememberAnnouncer
import crossy.ui.toColor
import kotlin.math.roundToInt

/** What a finished room's page holds of it: what is said, and what is pressed. The room keeps the one state;
 *  the forms press it and the boards read it. */
internal class PersonalitiesRoom(
    val told: PersonalitiesTold,
    val press: PersonalityPress,
    private val live: Boolean,
    private val onPress: (PersonalityPress) -> Unit,
) {
    val lit: String? get() = press.lit(live, told.mine?.userId)
    val isOpen: Boolean get() = told.shows(press.isOpen)

    fun light(owners: Map<Int, String>, people: EndgamePeople): PersonalityLight? = PersonalityLight.of(lit, owners, people::colorOf)

    /** The board left its rest. */
    fun release() {
        if (press != press.released()) onPress(press.released())
    }

    /** A press on the words. What a screen reader should hear of it, if anything. */
    fun pressed(target: PersonalityTarget): String? = when (target) {
        PersonalityTarget.Everyone -> {
            onPress(press.copy(isOpen = !press.isOpen))
            null
        }
        is PersonalityTarget.Person -> {
            val was = lit
            onPress(press.press(target.userId, was))
            if (was == target.userId) null else told.person(target.userId)?.line
        }
    }
}

/** How far a sentence longer than its place is drawn up, in pixels. */
@Stable
internal class PersonalityScroll {
    var pan by mutableFloatStateOf(0f)
        private set
    var over by mutableFloatStateOf(0f)
        private set

    fun reach(over: Float) {
        this.over = over
        pan = pan.coerceIn(0f, maxOf(0f, over))
    }

    fun toStart() {
        pan = 0f
    }

    /** One stretch of a drag, down the page positive: what is left of it for the log. */
    fun drag(dy: Float): Float {
        val drag = PersonalityPlace.drag(dy, from = pan, over = over)
        pan = drag.pan
        return drag.log
    }
}

/** The words at one size, laid out. */
internal class PersonalityWordsSet private constructor(
    private val sentence: PersonalityType,
    private val under: PersonalityType?,
    /** Two lines kept for whoever is pressed, so nothing moves as they are. */
    private val reserved: Float,
    private val gap: Float,
    private val open: Boolean,
) {
    val whole: Float get() = sentence.height + gap + maxOf(under?.height ?: 0f, reserved)

    /** What is seen of them in a place [room] tall: the sentence whole, or a window on it with the line of
     *  whoever is lit in sight under it. */
    inner class Placed(room: Float?, private val least: Float) {
        // Closed, the headline and its line are one block, drawn along together.
        private val block = if (open) sentence.height else whole
        private val foot = if (open && under != null) under.height + gap else 0f
        val window = if (room == null || whole <= room) block else maxOf(least, room - foot).coerceAtMost(block)
        val over = maxOf(0f, block - window)
        val height = if (over > 0f) window + foot else whole

        /** Where the parts are, with the sentence drawn up [pan], and none past the window. */
        fun targets(pan: Float): Map<PersonalityTarget, List<Rect>> {
            val all = LinkedHashMap<PersonalityTarget, List<Rect>>()
            fun add(from: PersonalityType, dy: Float) = from.targets.forEach { (target, rects) ->
                val seen = rects.map { it.translate(0f, dy) }.filter { it.bottom > 0f && it.top < window }
                if (seen.isNotEmpty()) all[target] = all[target].orEmpty() + seen
            }
            add(sentence, -pan)
            if (!open && under != null) add(under, sentence.height + gap - pan)
            return all
        }

        fun draw(scope: androidx.compose.ui.graphics.drawscope.DrawScope, pan: Float, touched: PersonalityTarget?, ground: GridGround) = with(scope) {
            // A wash stands out past its words.
            val bleed = PersonalityType.BLEED.toPx() + 1f
            clipRect(-bleed, if (over > 0f) 0f else -bleed, size.width + bleed, if (over > 0f) window else size.height + bleed) {
                sentence.draw(this, Offset(0f, -pan), touched)
                if (!open) under?.draw(this, Offset(0f, sentence.height + gap - pan), touched)
            }
            if (over > 0f) {
                // Faded where there is more.
                val canvas = ground.tokens.canvas.toColor()
                val soft = 18.dp.toPx()
                val wide = Size(size.width + 2 * bleed, soft)
                if (pan > 1f) drawRect(Brush.verticalGradient(listOf(canvas, canvas.copy(alpha = 0f)), 0f, soft), Offset(-bleed, 0f), wide)
                if (pan < over - 1f) {
                    drawRect(Brush.verticalGradient(listOf(canvas.copy(alpha = 0f), canvas), window - soft, window), Offset(-bleed, window - soft), wide)
                }
            }
            if (open) under?.draw(this, Offset(0f, window + gap), touched)
        }
    }

    companion object {
        /** The sizes the words are set at in sp, the largest first. */
        fun sizes(open: Boolean): List<Int> = if (open) listOf(19, 17, 16) else listOf(22, 20, 18, 17)
        fun lineSize(size: Int): Int = if (size >= 20) 15 else 14

        private const val TIE = " "
        private const val LINE_LEADING = 1.36f

        fun set(
            told: PersonalitiesTold, open: Boolean, lit: String?, people: EndgamePeople, ground: GridGround,
            size: Int, widthPx: Int, measurer: TextMeasurer, density: Density,
        ): PersonalityWordsSet {
            val ink = ground.tokens.ink.toColor()
            val quiet = ink.copy(alpha = 0.72f)
            val line = lineSize(size)
            val gap = with(density) { (if (open) 8.dp else 4.dp).toPx() }
            fun part(text: String, userId: String): PersonalityRun {
                val paint = PersonalityPaint.of(people.colorOf(userId), lit == userId, ground)
                return PersonalityRun(text, paint.ink.toColor(), PersonalityTarget.Person(userId), paint.fill.toColor())
            }
            fun type(runs: List<PersonalityRun>, size: Int, leading: Float) = PersonalityType.set(runs, size, leading, widthPx, measurer, density)
            val way = told.opens(people::nameOf)
            fun mark(mark: PersonalityRun.Mark) = PersonalityRun("", ink, PersonalityTarget.Everyone, mark = mark)
            val mine = told.mine
            val yours = told.yours
            if (!open && mine != null && yours != null) {
                // The name never parts from its chevron.
                val opening = if (way == null) emptyList() else {
                    listOf(PersonalityRun("  ", ink), PersonalityRun(way + TIE, ink, PersonalityTarget.Everyone), mark(PersonalityRun.Mark.DOWN))
                }
                val why = PersonalityRun(mine.line, quiet, weight = FontWeight.Normal)
                return PersonalityWordsSet(
                    type(listOf(part(yours, mine.userId)), size, leading = 1.3f), type(listOf(why) + opening, line, LINE_LEADING),
                    reserved = 0f, gap, open = false,
                )
            }
            val sentence = told.everyone(people::nameOf).map { piece ->
                piece.userId?.let { part(piece.text, it) } ?: PersonalityRun(piece.text, ink)
            } + if (way == null) emptyList() else listOf(PersonalityRun(" ", ink), mark(PersonalityRun.Mark.UP))
            val under = lit?.let(told::person)?.let { person ->
                val name = if (person === mine) Copy.room.you else PersonalitiesTold.name(person, people::nameOf)
                listOf(
                    PersonalityRun("", people.colorOf(person.userId).toColor(), mark = PersonalityRun.Mark.DOT),
                    PersonalityRun(TIE + name, ink), PersonalityRun("  " + person.line, quiet, weight = FontWeight.Normal),
                )
            }
            return PersonalityWordsSet(
                type(sentence, size, leading = 1.4f), under?.let { type(it, line, LINE_LEADING) },
                reserved = with(density) { androidx.compose.ui.unit.TextUnit(line * LINE_LEADING * 2, androidx.compose.ui.unit.TextUnitType.Sp).toPx() },
                gap, open = true,
            )
        }

        /** The words' height at their smallest with everyone's not opened, which sets where they stand. */
        fun least(told: PersonalitiesTold, people: EndgamePeople, ground: GridGround, widthPx: Int, measurer: TextMeasurer, density: Density): Float {
            val open = told.shows(open = false)
            return set(told, open, null, people, ground, sizes(open).last(), widthPx, measurer, density).whole
        }
    }
}

/**
 * The words in their place: the largest size that fits [tall], or a window on them. With no [tall] they stand
 * in a list, which scrolls, and take what they need. A drag is the caller's: it moves [scroll].
 */
@Composable
internal fun PersonalitiesView(
    room: PersonalitiesRoom,
    people: EndgamePeople,
    ground: GridGround,
    width: Dp,
    tall: Dp?,
    scroll: PersonalityScroll,
    enabled: Boolean,
    onPress: (PersonalityTarget) -> Unit,
    modifier: Modifier = Modifier,
) {
    val density = LocalDensity.current
    val measurer = rememberTextMeasurer(cacheSize = 32)
    val told = room.told
    val open = room.isOpen
    val lit = room.lit
    val widthPx = with(density) { width.roundToPx() }
    val roomPx = tall?.let { with(density) { it.toPx() } }
    val words = remember(told, open, lit, people, ground, widthPx, roomPx, density) {
        fun at(size: Int, lit: String?) = PersonalityWordsSet.set(told, open, lit, people, ground, size, widthPx, measurer, density)
        val sizes = PersonalityWordsSet.sizes(open)
        // Sized with nobody lit, which keeps two lines for whoever is: pressing a person moves nothing.
        val fit = if (roomPx == null) 0 else PersonalityPlace.size(sizes.map { at(it, null).whole }, roomPx)
        at(sizes[fit], lit)
    }
    val placed = remember(words, roomPx) { words.Placed(roomPx, least = with(density) { 44.dp.toPx() }) }
    SideEffect { scroll.reach(placed.over) }
    var touched by remember { mutableStateOf<PersonalityTarget?>(null) }
    var focused by remember { mutableStateOf<PersonalityTarget?>(null) }
    val now by rememberUpdatedState(placed)
    val press by rememberUpdatedState(onPress)
    val nameOf = people::nameOf
    Box(
        modifier
            .fillMaxWidth()
            .height(with(density) { placed.height.toDp() })
            .semantics {
                isTraversalGroup = true
                contentDescription = Copy.personality.everyoneName
                if (placed.over > 0f) {
                    verticalScrollAxisRange = ScrollAxisRange(value = { scroll.pan }, maxValue = { scroll.over })
                    scrollBy { _, y ->
                        scroll.drag(-y)
                        true
                    }
                }
            }
            .pointerInput(enabled) {
                if (!enabled) return@pointerInput
                fun part(at: Offset) = if (at.y > now.height) null else {
                    PersonalityTarget.hit(at, now.targets(scroll.pan), PersonalityTarget.REACH.dp.toPx())
                }
                detectTapGestures(
                    onPress = {
                        touched = part(it)
                        tryAwaitRelease()
                        touched = null
                    },
                    onTap = { at -> part(at)?.let(press) },
                )
            }
            .drawBehind { placed.draw(this, scroll.pan, touched ?: focused, ground) },
    ) {
        // What a screen reader and a keyboard have at each part.
        for ((target, rects) in placed.targets(scroll.pan)) {
            val box = rects.reduce { a, b -> Rect(minOf(a.left, b.left), minOf(a.top, b.top), maxOf(a.right, b.right), maxOf(a.bottom, b.bottom)) }
            val label = voice(target, told, open, nameOf)
            val isLit = target is PersonalityTarget.Person && target.userId == lit
            Box(
                Modifier
                    .offset { IntOffset(box.left.roundToInt(), box.top.roundToInt()) }
                    .size(with(density) { box.width.toDp() }, with(density) { box.height.toDp() })
                    .clearAndSetSemantics {
                        contentDescription = label
                        role = Role.Button
                        if (target is PersonalityTarget.Person) selected = isLit
                        onClick(label = if (target is PersonalityTarget.Person && !isLit) Copy.personality.light else null) {
                            press(target)
                            true
                        }
                        if (target == PersonalityTarget.Everyone) {
                            if (open) collapse { press(target); true } else expand { press(target); true }
                        }
                    }
                    .onFocusChanged { focused = if (it.isFocused) target else focused.takeIf { was -> was != target } }
                    .onKeyEvent {
                        val enters = it.key == Key.Enter || it.key == Key.NumPadEnter
                        if (enters && it.type == KeyEventType.KeyDown) press(target)
                        enters
                    }
                    .focusable(enabled),
            )
        }
        // Whoever is lit, and why, read after the sentence.
        val person = lit?.takeIf { open }?.let(told::person)
        if (person != null) {
            val name = if (person === told.mine) Copy.room.you else PersonalitiesTold.name(person, nameOf)
            Box(
                Modifier
                    .offset { IntOffset(0, placed.window.roundToInt()) }
                    .size(width, with(density) { maxOf(1f, placed.height - placed.window).toDp() })
                    .clearAndSetSemantics { contentDescription = "$name ${person.line}" },
            )
        }
    }
}

/** A part as it is read out. The reader's own line is on screen with the sentence closed, and is read with it. */
internal fun voice(target: PersonalityTarget, told: PersonalitiesTold, open: Boolean, nameOf: (String) -> String?): String = when (target) {
    PersonalityTarget.Everyone -> told.opens(nameOf) ?: Copy.personality.everyone
    is PersonalityTarget.Person -> {
        val person = told.person(target.userId)
        val yours = told.yours
        when {
            person == null -> ""
            person !== told.mine || yours == null -> told.theirs(person, nameOf)
            open -> yours
            else -> "$yours ${person.line}"
        }
    }
}

/** A press on the words, felt and heard: a tick for a person's squares, and their line for a screen reader. */
@Composable
internal fun rememberPersonalityPress(room: PersonalitiesRoom?, scroll: PersonalityScroll): (PersonalityTarget) -> Unit {
    val haptics = LocalHapticFeedback.current
    val announce = rememberAnnouncer()
    return { target ->
        if (target == PersonalityTarget.Everyone) scroll.toStart()
        if (target is PersonalityTarget.Person) haptics.performHapticFeedback(HapticFeedbackType.SegmentTick)
        room?.pressed(target)?.let(announce)
    }
}
