// The Marquee (owner ruling 2026-12-19; design/post-game/ENDGAME.md 5.9): after the finish the room's
// titles live as credits in the room's head, each one playing its moment alone on the reveal stage.
// A phone shows the lead title, the rarest, the one the reveal saved for last, and +N, which opens
// every title as it played. The porcelain animals standing on the board at rest are the where. Titles
// stay off the share card (ruling 38). Order and lead: :store's Marquee.
//
// It sits in the room's head, in the space above the board where the solve screen's slack rises;
// where there is none, at the top of the space under the board.

package crossy.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.store.endgame.Marquee
import crossy.store.endgame.SaidTitle
import crossy.ui.copy.Copy

/** The head's height, and the least room above the board it takes there. */
private val HEAD = 52.dp
private val LEAST = 40.dp

@Composable
internal fun EndgameMarquee(
    reveal: TitlesRevealState,
    people: EndgamePeople,
    ground: GridGround,
    frame: EndgameFrame,
    modifier: Modifier = Modifier,
) {
    val credits = remember(reveal.said) { Marquee.credits(reveal.said) }
    val phone = Marquee.phone(credits) ?: return
    var open by remember { mutableStateOf(false) }
    val ink = ground.tokens.ink.toColor()
    val muted = ground.tokens.number.toColor()
    val members = reveal.members
    // Above the board where the slack is; else at the top of the space under it.
    val above = frame.boardY >= LEAST
    val h = if (above) minOf(HEAD, frame.boardY) else HEAD
    val y = if (above) frame.boardY - h else frame.bayY
    Row(
        modifier.offset(y = y).height(h).padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        val lead = reveal.said[phone.lead.index]
        Credit(lead, phone.lead, people, ink, muted, Modifier.weight(1f, fill = false), everyone = members) { reveal.play(phone.lead.index) }
        if (phone.more > 0) {
            Box(
                Modifier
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
    if (open) MarqueeSheet(reveal, phone, people, ground, members, onDismiss = { open = false }) { i ->
        open = false
        reveal.play(i)
    }
}

/** One credit: the title's name, and who, a dot in each person's colour by their names, on one line in
 *  the head; in the sheet its line under them. The room's moment names nobody: its dots are everyone's. */
@Composable
private fun Credit(
    said: SaidTitle,
    credit: Marquee.Credit,
    people: EndgamePeople,
    ink: androidx.compose.ui.graphics.Color,
    muted: androidx.compose.ui.graphics.Color,
    modifier: Modifier = Modifier,
    sheet: Boolean = false,
    everyone: List<String> = emptyList(),
    onPlay: () -> Unit,
) {
    val names = if (credit.room) null else namesOf(credit.userIds.map { people.nameOf(it) ?: Copy.analysis.unknownSolver })
    val dots = if (credit.room) everyone else credit.userIds
    val spoken = listOfNotNull(said.name, names, said.line).joinToString(" ")
    val who: @Composable () -> Unit = {
        Row(verticalAlignment = Alignment.CenterVertically) {
            for (id in dots) {
                Box(Modifier.size(7.dp).clip(CircleShape).background(people.colorOf(id).toColor()))
                Spacer(Modifier.width(3.dp))
            }
            if (names != null) {
                Spacer(Modifier.width(3.dp))
                Text(names, color = muted, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
    val tappable = modifier
        .heightIn(min = 44.dp)
        .clip(RoundedCornerShape(10.dp))
        .clickable(onClick = onPlay)
        .clearAndSetSemantics {
            contentDescription = spoken
            role = Role.Button
        }
        .padding(horizontal = 8.dp, vertical = 4.dp)
    if (sheet) {
        Column(tappable, verticalArrangement = Arrangement.Center) {
            Text(said.name, color = ink, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
            who()
            Text(said.line, color = muted, fontSize = 15.sp, modifier = Modifier.padding(top = 2.dp))
        }
    } else {
        Row(tappable, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(said.name, color = ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            who()
        }
    }
}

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
