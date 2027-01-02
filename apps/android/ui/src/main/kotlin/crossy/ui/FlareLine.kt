// The line that says someone is here (design/solve/FLARE.md F11, F12, F18): outside the board and the
// keys, in the room bar's own frame, so it moves nothing. The back chevron stays; the title, the
// roster, share and the clock make way for about five seconds and return. It names who and where in
// the caller's colour (their puck, a wash of it behind the words), then the clue's short label and its
// text cut to one line. The whole line goes there; after going it offers the way back for about four
// seconds; the cross dismisses it on this screen only. People moving, not chrome (UX.md L3).

package crossy.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.LocalTextStyle
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.design.RGBColor
import crossy.ui.copy.Copy
import crossy.ui.inplace.FittedWords

/** One caller as the line shows them: their picture once it has loaded, else their initial, on their colour. */
data class FlareLinePerson(val userId: String, val initial: String, val colour: RGBColor, val avatarUrl: String?)

/** What the line says and offers. [goTo] is null when the called word is already the viewer's word;
 *  [back] is the way back's label while it stands, else null. */
data class FlareLineContent(
    val people: List<FlareLinePerson>,
    val here: String,
    val tag: String,
    val clue: AnnotatedString,
    val wash: RGBColor,
    val goTo: String?,
    val back: String?,
)

@Composable
internal fun FlareLine(
    content: FlareLineContent,
    ground: GridGround,
    avatars: RosterAvatars,
    onGo: () -> Unit,
    onBack: () -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val tokens = ground.tokens
    val canvas = tokens.canvas.toColor()
    val ink = tokens.ink.toColor()
    // The caller's colour behind the words, as light as the board's own word tint so the ink reads.
    val wash = FlarePaint.lineWash(content.wash, ground).toColor()
    val shape = RoundedCornerShape(14.dp)
    Box(modifier.background(canvas), contentAlignment = Alignment.CenterStart) {
        Row(
            Modifier
                .fillMaxSize()
                .padding(vertical = 6.dp)
                .clip(shape)
                .background(wash)
                .then(
                    if (content.goTo != null) {
                        Modifier
                            .semantics(mergeDescendants = true) {
                                contentDescription = content.goTo
                                role = Role.Button
                                onClick { onGo(); true }
                                customActions = listOf(CustomAccessibilityAction(Copy.room.flare.dismiss) { onDismiss(); true })
                            }
                            .pointerInput(Unit) { detectTapGestures { onGo() } }
                    } else {
                        Modifier.semantics(mergeDescendants = true) {
                            customActions = listOf(CustomAccessibilityAction(Copy.room.flare.dismiss) { onDismiss(); true })
                        }
                    },
                )
                .padding(start = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Pucks(content.people, ground, avatars)
            if (content.back != null) WithTheWayBack(content, content.back, ground, onBack, Modifier.weight(1f))
            else WhoAndWhere(content, ground, Modifier.weight(1f))
            if (content.goTo != null) GoChevron(ink.copy(alpha = 0.55f))
            DismissCross(ground, onDismiss)
        }
    }
}

/** Who is here and the clue's number, whole at every text size (F11). Where there is no room for all of it the clue's own
 *  words go first, and then whoever is here is on more lines than one, or smaller. */
@Composable
private fun WhoAndWhere(content: FlareLineContent, ground: GridGround, modifier: Modifier) {
    val ink = ground.tokens.ink.toColor()
    BoxWithConstraints(modifier, contentAlignment = Alignment.CenterStart) {
        val room = maxWidth - wide(content.tag, TAG) - GAP
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(GAP)) {
            FittedWords(content.here, HERE, ink, Modifier.widthIn(max = room), least = 0.35f)
            FittedWords(content.tag, TAG, ink)
            if (content.back == null && room - wide(content.here, HERE) - GAP >= A_WORD) {
                Text(
                    content.clue,
                    color = FlarePaint.lineQuiet(ground).toColor(),
                    fontSize = 13.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

/** The same with the way back (F12), at the end where all of it is on one line, and under them where it is not. There the
 *  whole of it is the way back to press. */
@Composable
private fun WithTheWayBack(content: FlareLineContent, back: String, ground: GridGround, onBack: () -> Unit, modifier: Modifier) {
    BoxWithConstraints(modifier, contentAlignment = Alignment.CenterStart) {
        if (wide(content.here, HERE) + wide(content.tag, TAG) + wide(back, BACK) + PILL_PAD * 2 + GAP * 2 <= maxWidth) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(GAP)) {
                WhoAndWhere(content, ground, Modifier.weight(1f))
                BackPill(back, ground, onBack)
            }
        } else {
            val (first, second) = maxHeight * 0.6f to maxHeight * 0.4f
            Column(Modifier.wayBack(back, onBack)) {
                WhoAndWhere(content, ground, Modifier.height(first))
                FittedWords(back, BACK, ground.tokens.ink.toColor(), Modifier.height(second), least = 0.4f)
            }
        }
    }
}

/** Its own element, never merged into the line's go. */
private fun Modifier.wayBack(label: String, onBack: () -> Unit): Modifier = this
    .semantics(mergeDescendants = true) {
        contentDescription = label
        role = Role.Button
        onClick { onBack(); true }
    }
    .pointerInput(Unit) { detectTapGestures { onBack() } }

/** As wide as it is on one line. */
@Composable
private fun wide(text: String, style: TextStyle): Dp {
    val whole = LocalTextStyle.current.merge(style)
    val measured = rememberTextMeasurer().measure(text, whole, softWrap = false, maxLines = 1).size.width
    return with(LocalDensity.current) { (measured + 1).toDp() }
}

private val HERE = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
private val TAG = TextStyle(fontSize = 13.sp, fontWeight = FontWeight.SemiBold).withTabularNumerals()
private val BACK = TextStyle(fontSize = 13.sp, fontWeight = FontWeight.Medium)
private val GAP = 8.dp
private val PILL_PAD = 10.dp

/** Less than this of the clue says nothing. */
private val A_WORD = 32.dp

private val CALLER = 24.dp

@Composable
private fun Pucks(people: List<FlareLinePerson>, ground: GridGround, avatars: RosterAvatars) {
    val paper = ground.board.cell.toColor()
    Row(horizontalArrangement = Arrangement.spacedBy((-6).dp), modifier = Modifier.clearAndSetSemantics {}) {
        for (person in people.take(3)) {
            val avatar = avatars.bitmap(person.avatarUrl)
            Box(
                Modifier
                    .size(CALLER)
                    .clip(CircleShape)
                    .background(person.colour.toColor())
                    .border(1.5.dp, paper, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Text(person.initial, color = ground.initialInk(person.colour).toColor(), fontSize = fixedSp(11f), lineHeight = fixedSp(24f), fontWeight = FontWeight.Bold)
                if (avatar != null) {
                    Image(
                        avatar, contentDescription = null, contentScale = ContentScale.Crop,
                        modifier = Modifier.size(CALLER - PersonRim.width(CALLER.value).dp * 2).clip(CircleShape),
                    )
                }
            }
        }
    }
}

@Composable
private fun GoChevron(color: Color) {
    Canvas(Modifier.size(8.dp, 12.dp).clearAndSetSemantics {}) {
        val w = size.width
        val h = size.height
        val stroke = 1.8.dp.toPx()
        drawLine(color, Offset(w * 0.2f, h * 0.1f), Offset(w * 0.85f, h * 0.5f), stroke, StrokeCap.Round)
        drawLine(color, Offset(w * 0.85f, h * 0.5f), Offset(w * 0.2f, h * 0.9f), stroke, StrokeCap.Round)
    }
}

/** The way back (F12): a small pill in the bar's own key tone, its own button. */
@Composable
private fun BackPill(label: String, ground: GridGround, onBack: () -> Unit) {
    val ink = ground.tokens.ink.toColor()
    Box(
        Modifier
            .fillMaxHeight()
            .padding(vertical = 4.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(ground.tokens.cell.toColor())
            .wayBack(label, onBack)
            .padding(horizontal = PILL_PAD),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, color = ink, style = BACK, maxLines = 1, softWrap = false)
    }
}

/** The cross (F12): clears the line and the marks on this screen only. A 40 dp target around a small
 *  drawn cross. */
@Composable
private fun DismissCross(ground: GridGround, onDismiss: () -> Unit) {
    val ink = ground.tokens.ink.toColor().copy(alpha = 0.6f)
    Box(
        Modifier
            .width(40.dp)
            .fillMaxHeight()
            // Its own element, never merged into the line's go.
            .semantics(mergeDescendants = true) {
                contentDescription = Copy.room.flare.dismiss
                role = Role.Button
                onClick { onDismiss(); true }
            }
            .pointerInput(Unit) { detectTapGestures { onDismiss() } },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(Modifier.size(10.dp)) {
            val stroke = 1.6.dp.toPx()
            drawLine(ink, Offset(0f, 0f), Offset(size.width, size.height), stroke, StrokeCap.Round)
            drawLine(ink, Offset(size.width, 0f), Offset(0f, size.height), stroke, StrokeCap.Round)
        }
    }
}
