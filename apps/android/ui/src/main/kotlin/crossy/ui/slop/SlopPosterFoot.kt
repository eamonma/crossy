// What stands round the prompt: the foot of the whole poster with its menus, the switch and Make, and the few
// things that may stand over the keyboard.

package crossy.ui.slop

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.CrewPerson
import crossy.protocol.SlopLevel
import crossy.ui.copy.Copy
import crossy.ui.crews.CappedText
import crossy.ui.crews.CrewChair
import crossy.ui.crews.CrewColors
import crossy.ui.crews.CrewTable
import crossy.ui.crews.isLargeText
import crossy.ui.currentGround

// MARK: One line under the prompt

/** Before anything is typed: who writes the puzzle, or how many are left. */
@Composable
internal fun SlopNote(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    // With the keyboard up, a line at the largest size would leave the poster nothing.
    CappedText(1.4f) {
        Box(
            modifier.padding(horizontal = 10.dp).background(SlopColors.ox.copy(alpha = 0.72f), RoundedCornerShape(10.dp))
                .padding(horizontal = 14.dp, vertical = 6.dp),
            contentAlignment = Alignment.Center,
        ) { content() }
    }
}

@Composable
internal fun SlopNoteText(words: String, modifier: Modifier = Modifier, isStrong: Boolean = false) = Text(
    words, modifier, color = SlopColors.gold0, fontSize = 13.sp, lineHeight = 18.sp,
    fontWeight = if (isStrong) FontWeight.SemiBold else FontWeight.Medium, textAlign = TextAlign.Center,
)

/** How many more they can ask for, with the way to the plan after it where there is a plan to show. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun SlopLeft(words: String, onPlan: (() -> Unit)?) {
    if (onPlan == null) return SlopNoteText(words)
    FlowRow(
        Modifier.heightIn(min = 48.dp).clip(RoundedCornerShape(8.dp)).clickable(role = Role.Button, onClick = onPlan)
            .padding(horizontal = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally), verticalArrangement = Arrangement.Center,
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        SlopNoteText(words)
        Row(verticalAlignment = Alignment.CenterVertically) {
            SlopNoteText(Copy.plan.title, isStrong = true)
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = SlopColors.gold0, modifier = Modifier.size(18.dp))
        }
    }
}

/** Why nothing was asked, on paper over the poster, with the way to the plan where that would help. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun SlopSlip(words: String, onPlan: (() -> Unit)?, modifier: Modifier = Modifier) {
    FlowRow(
        modifier.fillMaxWidth().padding(horizontal = 10.dp).shadow(8.dp, RoundedCornerShape(12.dp)).background(SlopColors.paper)
            .padding(start = 14.dp, end = if (onPlan == null) 14.dp else 8.dp, top = 8.dp, bottom = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp, Alignment.End), itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            words, Modifier.weight(1f).padding(vertical = 4.dp).semantics { liveRegion = LiveRegionMode.Polite }, color = SlopColors.engraved,
            fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium,
        )
        if (onPlan != null) {
            Button(onPlan, colors = ButtonDefaults.buttonColors(containerColor = SlopColors.ox, contentColor = SlopColors.gold0)) {
                Text(Copy.plan.title, fontSize = 14.sp, lineHeight = 19.sp, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

/** Ways to say more about one or two words. */
@Composable
internal fun SlopMore(words: String, onAdd: (String) -> Unit, modifier: Modifier = Modifier) {
    Row(
        modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        for ((word, title) in listOf(
            "with" to Copy.slop.ask.vagueWith(words = words), "in" to Copy.slop.ask.vagueIn(words = words),
            "but" to Copy.slop.ask.vagueBut(words = words),
        )) {
            Button(
                { onAdd(word) }, elevation = ButtonDefaults.buttonElevation(defaultElevation = 4.dp),
                colors = ButtonDefaults.buttonColors(containerColor = SlopColors.paper, contentColor = SlopColors.engraved),
            ) { Text(title, fontSize = 14.sp, lineHeight = 19.sp, fontWeight = FontWeight.SemiBold, maxLines = 1) }
        }
    }
}

/** How many characters, when there are not many left. */
@Composable
internal fun SlopCount(count: Int, most: Int, modifier: Modifier = Modifier) {
    val isOver = count > most
    CappedText(1.4f) {
        Text(
            "$count/$most", modifier.background(if (isOver) SlopColors.red else SlopColors.ox.copy(alpha = 0.72f), RoundedCornerShape(50))
                .padding(horizontal = 10.dp, vertical = 2.dp).clearAndSetSemantics { contentDescription = Copy.slop.ask.count(count = count, max = most) },
            color = if (isOver) Color.White else SlopColors.gold0, fontSize = 13.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold,
        )
    }
}

// MARK: The foot of the whole poster

/** Under the whole poster, once the prompt is typed: whom for and what on the plate on the frame, the switch and
 *  Make. [onPlan]: null where there is no plan to show. */
@Composable
internal fun SlopPosterFoot(model: SlopPosterModel, onPlan: (() -> Unit)?, onMake: () -> Unit, modifier: Modifier = Modifier) {
    val ask = model.ask
    val isOpen = !ask.isBlocked && !ask.isOpening
    val wall = SlopColors.wall(currentGround().isDark)
    Box(modifier.fillMaxWidth()) {
        // The frame runs behind the middle of the plate.
        Column(Modifier.matchParentSize().padding(top = 24.dp)) {
            Box(
                Modifier.fillMaxWidth().height(9.dp).background(
                    Brush.horizontalGradient(listOf(SlopColors.gold3, SlopColors.gold1, SlopColors.gold2, SlopColors.gold0, SlopColors.gold3)),
                ),
            )
            Box(Modifier.fillMaxWidth().weight(1f).background(wall))
        }
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 18.dp).padding(bottom = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            SlopPlate(model, isOpen)
            Row(
                Modifier.padding(top = 10.dp).fillMaxWidth().heightIn(min = 56.dp).clip(RoundedCornerShape(12.dp))
                    .toggleable(ask.showsWords, enabled = isOpen, role = Role.Switch) { ask.showsWords = it },
                horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    model.crewName?.let { Copy.slop.ask.showTo(crew = it) } ?: Copy.slop.ask.show, Modifier.weight(1f), color = SlopColors.gold0,
                    fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.Medium,
                )
                Switch(
                    ask.showsWords, onCheckedChange = null, enabled = isOpen,
                    colors = SwitchDefaults.colors(
                        checkedThumbColor = SlopColors.engraved, checkedTrackColor = SlopColors.gold2, checkedBorderColor = SlopColors.gold2,
                        uncheckedThumbColor = SlopColors.gold0, uncheckedTrackColor = Color.Transparent, uncheckedBorderColor = SlopColors.gold0,
                        disabledCheckedThumbColor = SlopColors.engraved.copy(alpha = 0.6f), disabledCheckedTrackColor = SlopColors.gold2.copy(alpha = 0.5f),
                        disabledUncheckedThumbColor = SlopColors.gold0.copy(alpha = 0.5f), disabledUncheckedTrackColor = Color.Transparent,
                        disabledUncheckedBorderColor = SlopColors.gold0.copy(alpha = 0.5f),
                    ),
                )
            }
            Button(
                onMake, Modifier.padding(top = 6.dp).fillMaxWidth().heightIn(min = 56.dp), enabled = model.canMake,
                colors = ButtonDefaults.buttonColors(
                    containerColor = SlopColors.paper, contentColor = SlopColors.wallDark,
                    disabledContainerColor = SlopColors.paper.copy(alpha = 0.5f), disabledContentColor = SlopColors.wallDark,
                ),
            ) {
                Text(
                    if (ask.isOpening) Copy.slop.ask.making else Copy.slop.ask.make, fontSize = 18.sp, lineHeight = 24.sp,
                    fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center,
                )
            }
            Box(Modifier.heightIn(min = 14.dp), contentAlignment = Alignment.Center) { ask.left?.let { SlopLeft(it, onPlan) } }
            SlopNoteText(Copy.slop.ask.about)
        }
    }
}

/** Brass, lit from above, with a dark edge. */
@Composable
private fun Modifier.brass(): Modifier {
    val shape = RoundedCornerShape(10.dp)
    return shadow(6.dp, shape).background(
        Brush.verticalGradient(0f to Color(0xfff6de94), 0.5f to Color(0xffd9a842), 0.58f to Color(0xffc48c2b), 1f to Color(0xffe6bd61)),
    )
        .then(if (currentGround().isDark) Modifier.background(Color.Black.copy(alpha = 0.14f)) else Modifier)
        .border(1.dp, Color(0xff704208), shape).padding(1.dp).border(1.dp, Color(0xe6fff5c7), RoundedCornerShape(9.dp))
}

@Composable
private fun SlopPlate(model: SlopPosterModel, isOpen: Boolean) {
    val ask = model.ask
    val crew = model.crewName ?: Copy.slop.ask.justMe
    val geometry = geometry(ask.size)

    @Composable
    fun RowScope.sizeAndLevel() {
        SlopChoice(Copy.slop.ask.size, geometry, isOpen, Modifier.weight(1f, fill = true)) { close ->
            for (size in listOf(9, 15)) SlopItem(geometry(size), size == ask.size) { ask.size = size; close() }
        }
        Rule(Modifier.width(1.dp).fillMaxHeight())
        SlopChoice(Copy.slop.ask.level, SlopWords.level(ask.level), isOpen, Modifier.weight(1f, fill = true)) { close ->
            for (level in SlopLevel.entries) SlopItem(SlopWords.level(level), level == ask.level) { ask.level = level; close() }
        }
    }

    @Composable
    fun whom(modifier: Modifier) = SlopChoice(Copy.slop.ask.who, crew, isOpen, modifier, isName = true) { close ->
        val you = model.crews.firstNotNullOfOrNull { one -> one.people.firstOrNull { it.userId == model.you } }
        for (one in model.crews) SlopItem(model.name(one), one.crewId == model.crew?.crewId, one.people, model.you) { model.choose(one.crewId); close() }
        SlopItem(Copy.slop.ask.justMe, model.crew == null, listOfNotNull(you), model.you, note = Copy.slop.ask.justMeNote) { model.choose(null); close() }
    }

    if (model.crews.isEmpty()) {
        Row(Modifier.brass().width(IntrinsicSize.Max).height(IntrinsicSize.Min)) { sizeAndLevel() }
    } else if (isLargeText() || crew.length > 14) {
        Column(Modifier.fillMaxWidth().brass()) {
            whom(Modifier.fillMaxWidth())
            Rule(Modifier.fillMaxWidth().height(1.dp))
            Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min)) { sizeAndLevel() }
        }
    } else {
        Row(Modifier.fillMaxWidth().brass().height(IntrinsicSize.Min)) {
            whom(Modifier.weight(1.3f))
            Rule(Modifier.width(1.dp).fillMaxHeight())
            sizeAndLevel()
        }
    }
}

internal fun geometry(size: Int): String = Copy.common.geometry(cols = size, rows = size)

@Composable
private fun Rule(modifier: Modifier) = Box(modifier.background(SlopColors.engraved.copy(alpha = 0.35f)))

/** One thing chosen, which opens a menu of what else there is. */
@Composable
private fun SlopChoice(
    label: String, value: String, enabled: Boolean, modifier: Modifier, isName: Boolean = false,
    menu: @Composable (close: () -> Unit) -> Unit,
) {
    var isUp by remember { mutableStateOf(false) }
    Box(modifier) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 48.dp).clickable(enabled = enabled) { isUp = true }.padding(start = 12.dp, end = 6.dp, top = 6.dp, bottom = 6.dp)
                .clearAndSetSemantics {
                    contentDescription = label
                    stateDescription = value
                    role = Role.DropdownList
                    onClick { if (enabled) isUp = true; enabled }
                },
            horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically,
        ) {
            // The other two are a word each.
            Text(
                value, Modifier.weight(1f, fill = false), color = SlopColors.engraved, fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold,
                textAlign = TextAlign.Center, maxLines = if (isName) 3 else 1, overflow = TextOverflow.Ellipsis,
            )
            Icon(Icons.Filled.ArrowDropDown, contentDescription = null, tint = SlopColors.engraved.copy(alpha = 0.7f))
        }
        DropdownMenu(isUp, { isUp = false }) { menu { isUp = false } }
    }
}

/** One thing to choose, with the table of those it is for where it is for somebody. */
@Composable
private fun SlopItem(title: String, isChosen: Boolean, people: List<CrewPerson>? = null, you: String = "", note: String? = null, onClick: () -> Unit) {
    DropdownMenuItem(
        text = {
            Column(Modifier.padding(vertical = 4.dp)) {
                Text(title, fontSize = 16.sp, lineHeight = 21.sp)
                if (note != null) Text(note, fontSize = 13.sp, lineHeight = 18.sp, color = CrewColors.quiet(currentGround()))
            }
        },
        onClick = onClick,
        modifier = Modifier.semantics { selected = isChosen },
        leadingIcon = if (people == null) null else {
            { CrewTable(CrewChair.of(people, you, here = null), you, 32.dp, Modifier.clearAndSetSemantics {}, isMark = true) }
        },
        trailingIcon = { if (isChosen) Icon(Icons.Filled.Check, contentDescription = null) else Box(Modifier.size(24.dp)) },
    )
}
