// What everyone was like, as the timeline's own rows under Finished board (design/post-game/PERSONALITIES.md,
// Where they show). A row above says when in the margin; one of these says who there, with a square of the board
// in that person's colour. The reader's own is a headline over the counted line that says why. Everyone else is a
// row each, ruled off from the next. One person's line is on the page at a time: whoever's squares are lit, and
// until then the reader's. The button goes from the one to everyone and back.

package crossy.ui.personalities

import crossy.store.endgame.SaidPersonality
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.collapse
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.expand
import androidx.compose.ui.semantics.isTraversalGroup
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import crossy.protocol.DisplayName
import crossy.ui.EndgamePeople
import crossy.ui.GridGround
import crossy.ui.TailHost
import crossy.ui.copy.Copy
import crossy.ui.rememberAnnouncer
import crossy.ui.tailPlace
import crossy.ui.toColor
import kotlinx.coroutines.delay

/** What a finished room's page holds of it: what is said, and what is pressed. The room keeps the one state;
 *  the forms press it and the boards read it. */
internal class PersonalitiesRoom(
    val told: PersonalitiesTold,
    val press: PersonalityPress,
    private val live: Boolean,
    private val onPress: (PersonalityPress) -> Unit,
) {
    val lit: String? get() = press.lit(live, told.mine?.userId)

    /** Everyone's rows were opened, and can be closed again. */
    val isOpened: Boolean get() = press.isOpen && told.mine != null

    fun light(owners: Map<Int, String>, people: EndgamePeople): PersonalityLight? = PersonalityLight.of(lit, owners, people::colorOf)

    /** The board left its rest. */
    fun release() {
        if (press != press.released()) onPress(press.released())
    }

    /** A press on a row or the button. What a screen reader should hear of it, if anything. */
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

/** What can be pressed among the rows. */
internal sealed interface PersonalityTarget {
    data class Person(val userId: String) : PersonalityTarget

    /** The way to everyone's rows and back. */
    data object Everyone : PersonalityTarget
}

private object PersonalityType {
    private val centred = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None)
    val mine = TextStyle(fontSize = 22.sp, lineHeight = 28.sp, letterSpacing = (-0.2).sp, fontWeight = FontWeight.SemiBold, lineHeightStyle = centred)
    val other = TextStyle(fontSize = 17.sp, lineHeight = 23.sp, fontWeight = FontWeight.SemiBold, lineHeightStyle = centred)
    val line = TextStyle(fontSize = 15.sp, lineHeight = 21.sp, lineHeightStyle = centred)

    /** Everybody but whoever is lit, and the counted lines. */
    const val QUIET = 0.72f
}

/** A line opening or closing, and the rows moving over for it. */
private const val OPEN_MS = 200

/** Clear page under whatever a press opened. */
private val BRING_AIR = 24.dp

/**
 * The rows. [column] is where a row's words start, past the page's margin: the square stands before it. [host]
 * scrolls them, and holds what is pressed under the finger. Nothing is pressed or read while the board is not the
 * finished one ([rests]).
 */
@Composable
internal fun PersonalityRows(
    room: PersonalitiesRoom,
    people: EndgamePeople,
    ground: GridGround,
    margin: Dp,
    column: Dp,
    host: TailHost?,
    rests: Boolean,
    onPress: (PersonalityTarget) -> Unit,
    modifier: Modifier = Modifier,
) {
    val told = room.told
    val lit = room.lit
    val isOpen = told.shows(room.press.isOpen)
    val whose = told.whose(room.press.isOpen, lit)
    fun press(target: PersonalityTarget) {
        host?.hold(target)
        onPress(target)
    }
    val air = with(LocalDensity.current) { BRING_AIR.toPx() }
    LaunchedEffect(lit, isOpen) {
        delay(OPEN_MS + 40L)
        host?.bring(air)
    }
    BackHandler(rests && room.isOpened) { press(PersonalityTarget.Everyone) }
    Column(
        modifier.fillMaxWidth().semantics {
            isTraversalGroup = true
            contentDescription = Copy.personality.everyoneName
        },
    ) {
        val mine = told.mine
        val yours = told.yours
        if (mine != null && yours != null) {
            PersonRow(mine, yours, PersonalityType.mine, true, whose, lit, people, ground, margin, column, host) { press(PersonalityTarget.Person(mine.userId)) }
        }
        val others: @Composable () -> Unit = {
            Column {
                for ((i, person) in told.others.withIndex()) {
                    PersonRow(
                        person, told.theirs(person, people::nameOf), PersonalityType.other, false, whose, lit, people, ground, margin, column, host,
                        // The first of them alone has the last row of the log over it, and no rule.
                        isRuled = i > 0 || mine != null,
                    ) { press(PersonalityTarget.Person(person.userId)) }
                }
            }
        }
        Column(Modifier.tailPlace(host, PersonalityTarget.Everyone)) {
            if (mine == null) others() else AnimatedVisibility(
                isOpen,
                enter = expandVertically(tween(OPEN_MS), Alignment.Top) + fadeIn(tween(OPEN_MS)),
                exit = shrinkVertically(tween(OPEN_MS), Alignment.Top) + fadeOut(tween(OPEN_MS / 2)),
            ) { others() }
            told.button(room.press.isOpen, people::nameOf)?.let { title ->
                EveryoneButton(title, room.press.isOpen, ground, Modifier.padding(start = margin + column, end = margin, top = 6.dp)) { press(PersonalityTarget.Everyone) }
            }
        }
    }
}

/** Somebody's row: their square in the margin, where a row has its time, and the whole of it one press. */
@Composable
private fun PersonRow(
    person: SaidPersonality, title: String, style: TextStyle, isMine: Boolean, whose: String?, lit: String?, people: EndgamePeople, ground: GridGround,
    margin: Dp, column: Dp, host: TailHost?, isRuled: Boolean = false, onPress: () -> Unit,
) {
    val density = LocalDensity.current
    val ink = ground.tokens.ink.toColor()
    val isLit = lit == person.userId
    val said = person.userId == whose
    val side = with(density) { minOf(28.sp.toDp(), column - 10.dp) }
    val line = with(density) { style.lineHeight.toDp() }
    val rule = ground.tokens.gridLine.toColor()
    val label = voice(title, person, isMine, said)
    // Its words stand a row tall on one line, with the square's middle on the middle of that line.
    val over = if (isMine) 2.dp else maxOf(8.dp, (48.dp - line) / 2)
    Row(
        Modifier
            .tailPlace(host, PersonalityTarget.Person(person.userId))
            .clearAndSetSemantics {
                contentDescription = label
                role = Role.Button
                selected = isLit
                onClick(label = if (isLit) null else Copy.personality.light) {
                    onPress()
                    true
                }
            }
            .fillMaxWidth()
            .then(if (isRuled) Modifier.drawBehind { drawLine(rule, Offset((margin + column).toPx(), 0f), Offset(size.width, 0f), 1.dp.toPx()) } else Modifier)
            .clickable(onClick = onPress)
            .heightIn(min = 48.dp)
            .padding(start = margin, end = margin, top = over, bottom = if (isMine) 6.dp else over),
    ) {
        Box(Modifier.width(column).padding(top = maxOf(0.dp, (line - side) / 2))) {
            PersonSquare(DisplayName.initialOf(people.nameOf(person.userId) ?: Copy.common.someone), PersonalityPaint.of(people.colorOf(person.userId), isLit, ground), side, ground)
        }
        Column(Modifier.weight(1f).padding(top = maxOf(0.dp, (side - line) / 2))) {
            // With somebody lit everybody else steps back, as the rows away from the line do.
            Text(title, style = style, color = if (lit == null || isLit) ink else ink.copy(alpha = PersonalityType.QUIET))
            AnimatedVisibility(
                said,
                enter = expandVertically(tween(OPEN_MS), Alignment.Top) + fadeIn(tween(OPEN_MS)),
                exit = shrinkVertically(tween(OPEN_MS), Alignment.Top) + fadeOut(tween(OPEN_MS / 2)),
            ) {
                Text(person.line, style = PersonalityType.line, color = ink.copy(alpha = PersonalityType.QUIET), modifier = Modifier.padding(top = 2.dp))
            }
        }
    }
}

/** A square of the board with a person's initial in it. */
@Composable
private fun PersonSquare(initial: String, paint: PersonalityPaint, side: Dp, ground: GridGround) {
    val density = LocalDensity.current
    val shape = RoundedCornerShape(4.dp)
    Box(
        Modifier.size(side).background(paint.fill.toColor(), shape).border(1.dp, ground.tokens.gridLine.toColor(), shape),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            initial, color = paint.ink.toColor(), fontSize = with(density) { (side * 0.54f).toSp() }, lineHeight = 1.2.em,
            fontWeight = FontWeight.SemiBold, softWrap = false, textAlign = TextAlign.Center,
        )
    }
}

/** To everyone and back, in the same place under the rows. */
@Composable
private fun EveryoneButton(title: String, isOpen: Boolean, ground: GridGround, modifier: Modifier, onClick: () -> Unit) {
    val ink = ground.tokens.ink.toColor()
    FilledTonalButton(
        onClick, modifier.clearAndSetSemantics {
            contentDescription = title
            role = Role.Button
            onClick { onClick(); true }
            if (isOpen) collapse { onClick(); true } else expand { onClick(); true }
        },
        colors = ButtonDefaults.filledTonalButtonColors(containerColor = ink.copy(alpha = 0.08f), contentColor = ink),
        contentPadding = PaddingValues(start = 20.dp, end = 14.dp, top = 8.dp, bottom = 8.dp),
    ) {
        Text(title, Modifier.weight(1f, fill = false), fontSize = 14.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.width(4.dp))
        Icon(if (isOpen) Icons.Filled.KeyboardArrowUp else Icons.Filled.KeyboardArrowDown, contentDescription = null, Modifier.size(20.dp))
    }
}

/** A row as it is read out, with the counted line where that is on the page. */
internal fun voice(title: String, person: SaidPersonality, isMine: Boolean, said: Boolean): String =
    if (said) title + (if (isMine) " " else ". ") + person.line else title

/** A press on the rows, felt and heard: a tick for a person's squares, and their line for a screen reader. */
@Composable
internal fun rememberPersonalityPress(room: PersonalitiesRoom?): (PersonalityTarget) -> Unit {
    val haptics = LocalHapticFeedback.current
    val announce = rememberAnnouncer()
    return { target ->
        if (target is PersonalityTarget.Person) haptics.performHapticFeedback(HapticFeedbackType.SegmentTick)
        room?.pressed(target)?.let(announce)
    }
}
