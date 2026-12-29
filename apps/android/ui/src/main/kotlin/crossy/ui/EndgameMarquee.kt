// The Marquee (owner ruling 2026-12-19; design/post-game/ENDGAME.md 5.9): after the finish the room's
// titles live as credits in the room's head, each one playing its moment alone on the reveal stage.
// A phone shows the lead title, the rarest, the one the reveal saved for last, and +N, which opens
// every title as it played. The porcelain animals standing on the board at rest are the where. Titles
// stay off the share card (ruling 38). Order and lead: :store's Marquee.
//
// It sits in the room's head, in the space above the board where the solve screen's slack rises;
// where there is none, at the top of the space under the board. Names are never cut short: who does
// not fit beside the title goes beneath it, one to a line if need be, and the head grows to hold
// them (MarqueeHead), the log under it giving way when it stands in the bay.

package crossy.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.FirstBaseline
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.store.endgame.Marquee
import crossy.store.endgame.SaidTitle
import crossy.ui.copy.Copy

@Composable
internal fun EndgameMarquee(
    reveal: TitlesRevealState,
    people: EndgamePeople,
    ground: GridGround,
    frame: EndgameFrame,
    modifier: Modifier = Modifier,
    /** How much more of the bay's top the head takes than its own height, which the log gives way to; and
     *  whether it stands in the bay at all. */
    onClear: (clear: Dp, inBay: Boolean) -> Unit = { _, _ -> },
) {
    val credits = remember(reveal.said) { Marquee.credits(reveal.said) }
    val phone = Marquee.phone(credits) ?: return
    var open by remember { mutableStateOf(false) }
    val ink = ground.tokens.ink.toColor()
    val muted = ground.tokens.number.toColor()
    val members = reveal.members
    val density = LocalDensity.current
    // Above the board where the slack is; else at the top of the space under it. Names that stack take
    // the head past its height: above the board while the slack holds them, else at the bay's top.
    var need by remember { mutableFloatStateOf(0f) }
    val place = MarqueeHead.place(frame.boardY.value, frame.bayY.value, need)
    val clear = rememberUpdatedState(onClear)
    val inBay = place.y >= frame.bayY.value
    LaunchedEffect(place.clear, inBay) { clear.value(place.clear.dp, inBay) }
    Box(
        modifier.offset(y = place.y.dp).height(place.height.dp).padding(horizontal = 12.dp),
        contentAlignment = Alignment.CenterStart,
    ) {
        Row(
            Modifier.fillMaxWidth().wrapContentHeight(unbounded = true)
                .onSizeChanged { need = with(density) { it.height.toDp().value } },
            verticalAlignment = Alignment.Top,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            val lead = reveal.said[phone.lead.index]
            // "+N" stays level with the title, however many lines the names beneath it take.
            Credit(
                lead, phone.lead, people, ink, muted, Modifier.weight(1f, fill = false).alignByBaseline(), everyone = members,
            ) { reveal.play(phone.lead.index) }
            if (phone.more > 0) {
                Box(
                    Modifier
                        .alignByBaseline()
                        .heightIn(min = 44.dp)
                        .widthIn(min = 44.dp)
                        .clip(CircleShape)
                        .clickable(role = Role.Button) { open = true },
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        "+${phone.more}",
                        color = ink,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier
                            .border(1.dp, ground.tokens.gridLine.toColor(), CircleShape)
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                    )
                }
            }
        }
    }
    if (open) MarqueeSheet(reveal, phone, people, ground, members, onDismiss = { open = false }) { i ->
        open = false
        reveal.play(i)
    }
}

/** One credit, at full size and never cut short: the title's name, and who, a dot in each person's
 *  colour by their names. In the head, who stands beside the title while that fits on the line;
 *  otherwise beneath it, together on one line while that fits, else one to a line ([MarqueeCredit]).
 *  In the sheet, who stands under the title, together or one to a line, and the title's line under
 *  them. The room's moment names nobody: its dots are everyone's. */
@Composable
private fun Credit(
    said: SaidTitle,
    credit: Marquee.Credit,
    people: EndgamePeople,
    ink: Color,
    muted: Color,
    modifier: Modifier = Modifier,
    sheet: Boolean = false,
    everyone: List<String> = emptyList(),
    onPlay: () -> Unit,
) {
    val names = if (credit.room) null else credit.userIds.map { people.nameOf(it) ?: Copy.common.someone }
    val together = names?.let(::namesOf)
    val dots = if (credit.room) everyone else credit.userIds
    val spoken = listOfNotNull(said.name, together, said.line).joinToString(" ")
    val tappable = modifier
        .heightIn(min = 44.dp)
        .clip(RoundedCornerShape(10.dp))
        .clickable(onClick = onPlay)
        .clearAndSetSemantics {
            contentDescription = spoken
            role = Role.Button
        }
        .padding(horizontal = 8.dp, vertical = 4.dp)
    val titleStyle = TextStyle(color = ink, fontSize = if (sheet) 20.sp else 17.sp, fontWeight = FontWeight.SemiBold)
    val whoStyle = TextStyle(color = muted, fontSize = 14.sp)
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    BoxWithConstraints(tappable, contentAlignment = Alignment.CenterStart) {
        val within = if (constraints.hasBoundedWidth) constraints.maxWidth.toFloat() else null
        val titleW = remember(said.name, titleStyle, density) { measurer.measure(said.name, titleStyle).size.width.toFloat() }
        val togetherW = remember(together, dots.size, density) {
            with(density) { (DOT + DOT_GAP).toPx() } * dots.size +
                (together?.let { with(density) { DOT_GAP.toPx() } + measurer.measure(it, whoStyle).size.width } ?: 0f)
        }
        val gap = with(density) { BESIDE_GAP.toPx() }
        // The room's moment names nobody, so its dots never stack: they wrap.
        // A point in hand, so a line measured to fit is never a hair too wide once laid out.
        val form = MarqueeCredit.form(if (sheet) 0f else titleW, togetherW, if (sheet) 0f else gap, within?.minus(with(density) { 1.dp.toPx() }))
            .let { if (sheet && it == MarqueeCredit.Form.BESIDE) MarqueeCredit.Form.BENEATH else it }
            .let { if (names == null && it == MarqueeCredit.Form.STACKED) MarqueeCredit.Form.BENEATH else it }
        val title: @Composable () -> Unit = { Text(said.name, style = titleStyle) }
        val who: @Composable () -> Unit = {
            when {
                names == null -> Dots(dots, people)
                form == MarqueeCredit.Form.STACKED -> EndgameNameStack(
                    spacing = 14.dp, lineSpacing = 2.dp, alignment = Alignment.Start,
                ) {
                    credit.userIds.zip(names).forEach { (id, name) ->
                        Row {
                            Dot(id, people, Modifier.alignBy { it.measuredHeight })
                            Spacer(Modifier.width(5.dp))
                            Text(name, Modifier.alignBy(FirstBaseline), style = whoStyle)
                        }
                    }
                }
                else -> Row(verticalAlignment = Alignment.CenterVertically) {
                    Dots(dots, people)
                    Spacer(Modifier.width(DOT_GAP))
                    Text(together.orEmpty(), style = whoStyle, softWrap = false)
                }
            }
        }
        if (form == MarqueeCredit.Form.BESIDE) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(BESIDE_GAP)) {
                title()
                who()
            }
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                title()
                who()
                if (sheet) Text(said.line, color = muted, fontSize = 15.sp, modifier = Modifier.padding(top = 2.dp))
            }
        }
    }
}

/** A person's dot, in their colour. */
@Composable
private fun Dot(id: String, people: EndgamePeople, modifier: Modifier = Modifier) =
    Box(modifier.size(DOT).clip(CircleShape).background(people.colorOf(id).toColor()))

/** Everyone's dots, wrapping when there are more than a line holds. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Dots(ids: List<String>, people: EndgamePeople) =
    FlowRow(horizontalArrangement = Arrangement.spacedBy(DOT_GAP), verticalArrangement = Arrangement.spacedBy(DOT_GAP)) {
        for (id in ids) Dot(id, people, Modifier.align(Alignment.CenterVertically))
    }

private val DOT = 7.dp
private val DOT_GAP = 3.dp
/** Between the title and who beside it. */
private val BESIDE_GAP = 10.dp

/** Every title, as it played, each playing its moment. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MarqueeSheet(
    reveal: TitlesRevealState,
    phone: Marquee.Phone,
    people: EndgamePeople,
    ground: GridGround,
    everyone: List<String>,
    onDismiss: () -> Unit,
    onPlay: (Int) -> Unit,
) {
    val ink = ground.tokens.ink.toColor()
    val muted = ground.tokens.number.toColor()
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = ground.tokens.canvas.toColor(),
        contentColor = ink,
    ) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 12.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            for (credit in phone.all) {
                Credit(
                    reveal.said[credit.index], credit, people, ink, muted, Modifier.fillMaxWidth(),
                    sheet = true, everyone = everyone,
                ) { onPlay(credit.index) }
            }
        }
    }
}

/** "Mara", "Ivo and Sena", "Ana, Ben, and Cleo", in the catalog's words. */
internal fun namesOf(names: List<String>): String = when (names.size) {
    0 -> ""
    1 -> names[0]
    2 -> Copy.common.list.two(names[0], names[1])
    else -> Copy.common.list.last(names.dropLast(1).reduce { a, b -> Copy.common.list.series(a, b) }, names.last())
}
