// Crews at the top of Rooms: the crews pinned as pictures, and an invitation beside the crew it is from.
// One invitation speaks from its crew's picture with room to itself. Several are a line each on one paper,
// so three of them leave the rooms on the screen, and each is still answered in one press. What shows, and
// in what order, is `placeInvitations`; the words are CrewWords'. The twin of iOS CrewsSection.

package crossy.ui.crews

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberSwipeToDismissBoxState
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.collapse
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.dismiss
import androidx.compose.ui.semantics.expand
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.Crew
import crossy.protocol.CrewMaking
import crossy.protocol.CrewNotice
import crossy.protocol.CrewPuzzleFace
import crossy.protocol.CrewPuzzleOn
import crossy.protocol.Invitation
import crossy.ui.SkeletonBlock
import crossy.ui.copy.Copy
import crossy.ui.currentGround
import crossy.ui.inplace.Place
import crossy.ui.inplace.PlaceHeights
import crossy.ui.inplace.PlacePicture
import crossy.ui.inplace.PlaceTurned
import crossy.ui.inplace.Places
import crossy.ui.inplace.Says
import crossy.ui.loadingRegion
import crossy.ui.rememberReduceMotion
import crossy.ui.toColor
import kotlinx.coroutines.launch

/** What Rooms needs to draw the account's crews, and where their presses lead. */
class CrewsOnRooms(
    val model: CrewsModel,
    val onOpenCrew: (String) -> Unit,
    val onOpenPuzzle: (Crew, CrewPuzzleOn) -> Unit,
    val onOpenMaking: (Crew, CrewMaking) -> Unit,
    val onStart: (String) -> Unit,
)

/** The crews shown before All crews. */
private const val SHOWN = 6

private val CrewsModel.cards: List<CrewInvitation>
    get() = home?.band?.groups.orEmpty().flatMap { it.cards }.mapNotNull { rows[it.id] }

@Composable
fun CrewsSection(crews: CrewsOnRooms, modifier: Modifier = Modifier) {
    val model = crews.model
    if (!model.isOn) return
    val places = model.places
    val scope = rememberCoroutineScope()
    val cards = model.cards
    val state = model.crews
    // Where things stood and how tall they were, so that one that has gone says so where it was.
    val heights = remember { PlaceHeights() }
    val stood = remember { StoodIn() }
    // The card for someone in no crew has New crew on it, so the heading has none until the card goes.
    // Somebody with an invitation to answer has something better to read.
    val showsCard = state is CrewsModel.Crews.Ready && state.crews.isEmpty() && !model.hidesCard && cards.isEmpty() && model.left.isEmpty() &&
        stood.crews.none { places.stands(Place.Crew(it)) } && stood.cards.none { places.stands(Place.Invitation(it)) }
    val reduceMotion = rememberReduceMotion()
    Column(
        modifier.fillMaxWidth().then(if (reduceMotion) Modifier else Modifier.animateContentSize(crewSettle(false))),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        CrewsHeading(showsNew = !showsCard, onNew = model::newCrew)
        val notices = Places.keeping(stood.notices, model.notices.map { it.id }) { Place.Notice(it) in places.said }
        for (id in notices) key(id) {
            val notice = model.notices.firstOrNull { it.id == id }
            if (notice != null && Place.Notice(id) !in places.said) CrewNoticeCard(notice, model, heights.measured(Place.Notice(id)))
            else PlaceTurned(places, Place.Notice(id), heights.of(Place.Notice(id), 100.dp), shape = CrewPaper)
        }
        val invitations = Places.keeping(stood.cards, cards.map { it.id }) { places.stands(Place.Invitation(it)) }
        val only = invitations.singleOrNull()
        when {
            only != null -> {
                val row = cards.firstOrNull { it.id == only }
                if (row != null && Place.Invitation(only) !in places.said) CrewInvitationBubble(
                    row, model, heights.measured(Place.Invitation(only)),
                    // Only a crew the reader is in has a page to open.
                    onOpenCrew = row.invitation.crew.crewId.takeIf { model.crew(it) != null }?.let { { crews.onOpenCrew(it) } },
                )
                else PlaceTurned(places, Place.Invitation(only), heights.of(Place.Invitation(only), 128.dp), shape = CrewPaper)
            }
            invitations.size > 1 -> CrewInvitationLines(invitations, cards, model, heights)
        }
        SideEffect {
            stood.notices = notices
            stood.cards = invitations
        }
        when (state) {
            CrewsModel.Crews.Loading -> BlankCrews(model.blanks ?: 0)
            CrewsModel.Crews.Failed -> CouldNotLoad { scope.launch { model.reload() } }
            is CrewsModel.Crews.Ready ->
                if (showsCard) NoCrewsCard(model::newCrew, model::hideCard)
                else CrewPins(crews, speaking = cards.map { it.invitation.crew.crewId }.toSet(), stood, heights)
        }
    }
}

/** The order things stood in when they were last drawn. Only what is drawn next reads it. */
private class StoodIn {
    var notices = emptyList<String>()
    var cards = emptyList<String>()
    var crews = emptyList<String>()
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CrewsHeading(showsNew: Boolean, onNew: () -> Unit) {
    val ink = currentGround().tokens.ink.toColor()
    FlowRow(
        Modifier.fillMaxWidth().heightIn(min = 48.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalArrangement = Arrangement.Center,
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            Copy.crews.title, fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.Bold, color = ink,
            modifier = Modifier.semantics { heading() },
        )
        if (showsNew) {
            TextButton(onNew, colors = ButtonDefaults.textButtonColors(contentColor = ink)) {
                Icon(Icons.Filled.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text(Copy.crews.new, fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CouldNotLoad(onRetry: () -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp), itemVerticalAlignment = Alignment.CenterVertically) {
        Text(Copy.crews.loadFailed, fontSize = 15.sp, lineHeight = 20.sp, color = CrewColors.quiet(currentGround()))
        CrewOtherButton(Copy.crews.retry, isWide = false, onClick = onRetry)
    }
}

// MARK: - Pins

/** Rows of equal cells: a lazy grid cannot stand inside the page's own. */
@Composable
private fun <T> CrewCells(items: List<T>, modifier: Modifier = Modifier, cell: @Composable (T) -> Unit) {
    val columns = if (isLargeText()) 2 else 3
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        for (row in items.chunked(columns)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (item in row) Box(Modifier.weight(1f)) { cell(item) }
                repeat(columns - row.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

/** A crew with something to say stands beside what it says, and the rest stay pinned. */
@Composable
private fun CrewPins(crews: CrewsOnRooms, speaking: Set<String>, stood: StoodIn, heights: PlaceHeights) {
    var showsAll by rememberSaveable { mutableStateOf(false) }
    val places = crews.model.places
    val pinned = crews.model.known.filter { it.crewId !in speaking }
    // One that was left on its own page is where its picture was.
    val all = crews.model.withLeft.filter { it !in speaking }
    val visible = Places.keeping(stood.crews, if (showsAll) all else all.take(SHOWN)) { places.stands(Place.Crew(it)) }
    SideEffect { stood.crews = visible }
    if (visible.isNotEmpty()) CrewCells(visible) { id ->
        val crew = pinned.firstOrNull { it.crewId == id }
        if (crew != null && Place.Crew(id) !in places.said) Box(heights.measured(Place.Crew(id))) { CrewPin(crew, crews) }
        else PlacePicture(places, Place.Crew(id), heights.of(Place.Crew(id), 150.dp))
    }
    if (pinned.size > SHOWN && !showsAll) CrewOtherButton(Copy.crews.all, isWide = false) { showsAll = true }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun CrewPin(crew: Crew, crews: CrewsOnRooms) {
    val ground = currentGround()
    val you = crews.model.you
    val name = CrewWords.name(crew.brief, you)
    val on = crew.on.firstOrNull()
    val now by minuteClock()
    val line = CrewWords.line(crew, you, now)
    var menu by remember { mutableStateOf(false) }
    val haptics = LocalHapticFeedback.current
    Box {
        CappedText(1.5f) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .clip(CrewPaper)
                    .combinedClickable(
                        role = Role.Button,
                        onLongClick = {
                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                            menu = true
                        },
                        onClick = { crews.onOpenCrew(crew.crewId) },
                    )
                    .clearAndSetSemanticsKeepingActions(Copy.crews.openCrew(crew = name), line)
                    // Clear of the paper's corners, which would cut the words.
                    .padding(horizontal = 6.dp, vertical = 4.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                CrewMark(CrewChair.of(crew.people, you, on?.here), you, 100.dp, face = on?.face)
                // A crew nobody named is called by its people's names.
                Text(
                    name, fontSize = 13.sp, lineHeight = 16.sp, fontWeight = FontWeight.SemiBold, color = ground.tokens.ink.toColor(),
                    maxLines = 3, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center,
                )
                Text(
                    line, fontSize = 11.sp, lineHeight = 14.sp, color = CrewColors.quiet(ground),
                    // A whole name, and what they are doing.
                    maxLines = 3, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.Center,
                )
            }
        }
        DropdownMenu(menu, onDismissRequest = { menu = false }) {
            crew.making.firstOrNull()?.let { making ->
                WayIn(enterTitle(making.inRoom), CrewWords.say(making, crew, you).title) {
                    menu = false
                    crews.onOpenMaking(crew, making)
                }
            }
            if (on != null) {
                WayIn(on.enterTitle, CrewWords.puzzle(on.face)) {
                    menu = false
                    crews.onOpenPuzzle(crew, on)
                }
            }
            DropdownMenuItem(
                text = { Text(crew.startTitle) },
                onClick = {
                    menu = false
                    crews.onStart(crew.crewId)
                },
            )
        }
    }
}

/** Into one of a crew's puzzles, and which one: a crew can be making a puzzle while it solves another. */
@Composable
private fun WayIn(title: String, which: String, onClick: () -> Unit) {
    DropdownMenuItem(
        text = {
            Column(Modifier.padding(vertical = 6.dp)) {
                Text(title)
                Text(which, fontSize = 13.sp, lineHeight = 17.sp, color = CrewColors.quiet(currentGround()))
            }
        },
        onClick = onClick,
    )
}

internal val Crew.startTitle: String
    get() = if (lastSolvedAt == null) Copy.crews.page.startFirst else Copy.crews.page.start

/** One spoken name and state for a cell; its presses are the clickable's own, a node above. */
private fun Modifier.clearAndSetSemanticsKeepingActions(label: String, state: String): Modifier =
    semantics(mergeDescendants = true) {
        contentDescription = label
        stateDescription = state
    }

@Composable
private fun BlankCrews(count: Int) {
    if (count == 0) return
    val ground = currentGround()
    CrewCells((0 until minOf(count, SHOWN)).toList(), Modifier.loadingRegion(Copy.crews.loading)) {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
            SkeletonBlock(ground, Modifier.padding(17.dp).size(66.dp), CircleShape)
            Spacer(Modifier.height(8.dp))
            SkeletonBlock(ground, Modifier.size(72.dp, 12.dp), RoundedCornerShape(6.dp))
        }
    }
}

// MARK: - One invitation

/** The puzzle an invitation is to, null for a question. */
internal val CrewInvitation.face: CrewPuzzleFace? get() = (invitation.subject as? Invitation.Puzzle)?.face

/** The crew's chairs as the invitation has them, with the reader's own in gold while it waits. */
internal fun CrewInvitation.chairs(you: String): List<CrewChair> {
    val here = when (val subject = invitation.subject) {
        is Invitation.Puzzle -> subject.here
        is Invitation.Wait -> subject.here
        Invitation.ToCrew -> null
    }.takeUnless { isEnded }
    return CrewChair.of(invitation.crew.people, you, here, waitsForYou = !isEnded)
}

@Composable
internal fun InvitationMarkPicture(row: CrewInvitation, you: String, size: Dp, modifier: Modifier = Modifier) =
    CrewMark(row.chairs(you), you, size, modifier, row.face, isMaking = row.invitation.subject is Invitation.Wait)

/** Words that come from a crew's picture, as a message does from a group's. */
@Composable
internal fun CrewInvitationBubble(row: CrewInvitation, crews: CrewsModel, modifier: Modifier = Modifier, onOpenCrew: (() -> Unit)? = null) {
    val ground = currentGround()
    val said = row.said(crews.you)
    val picture = @Composable {
        val opens = Copy.crews.openCrew(crew = CrewWords.name(row.invitation.crew, crews.you))
        Box(
            // The reader's own chair is pulled out past the picture, so nothing here clips.
            if (onOpenCrew == null) Modifier else Modifier
                .clickable(interactionSource = null, indication = ripple(bounded = false), role = Role.Button, onClick = onOpenCrew)
                .semantics { contentDescription = opens },
        ) { InvitationMarkPicture(row, crews.you, 104.dp) }
    }
    val words = @Composable { modifier: Modifier ->
        Column(
            modifier.clip(CrewPaper).background(CrewColors.bubble(ground)).padding(horizontal = 14.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Column(Modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(said.title, fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold, color = ground.tokens.ink.toColor())
                said.line?.let { Text(it, fontSize = 15.sp, lineHeight = 20.sp, color = CrewColors.quiet(ground)) }
            }
            CrewAnswers(row, crews, Modifier.padding(top = 2.dp))
        }
    }
    if (isLargeText()) {
        Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            picture()
            words(Modifier.fillMaxWidth())
        }
    } else {
        Row(
            modifier.padding(bottom = 6.dp), verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            picture()
            Box(Modifier.weight(1f)) {
                BubbleTail(Modifier.align(Alignment.BottomStart).offset(x = (-6).dp))
                words(Modifier.fillMaxWidth())
            }
        }
    }
}

@Composable
private fun BubbleTail(modifier: Modifier) {
    val paper = CrewColors.bubble(currentGround())
    Canvas(modifier.size(18.dp)) {
        val (w, h) = size.width to size.height
        drawPath(
            Path().apply {
                moveTo(0f, h)
                quadraticTo(w * 0.42f, h * 0.7f, w * 0.38f, 0f)
                lineTo(w, h * 0.6f)
                quadraticTo(w * 0.6f, h * 1.06f, 0f, h)
                close()
            },
            paper,
        )
    }
}

/** Join and Not now, or Done where there is nothing left to join. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun CrewAnswers(row: CrewInvitation, crews: CrewsModel, modifier: Modifier = Modifier) {
    val scope = rememberCoroutineScope()
    if (row.isEnded) {
        CrewOtherButton(Copy.crews.waiting.done, modifier, isWide = false) { crews.clear(row.id) }
        return
    }
    FlowRow(modifier, horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = crewButtonGap()) {
        CrewJoinButton(row, crews, row.joinTitle)
        CrewOtherButton(Copy.crews.waiting.notNow, isWide = false) { scope.launch { crews.notNow(row.id) } }
    }
}

@Composable
internal fun CrewJoinButton(row: CrewInvitation, crews: CrewsModel, title: String, modifier: Modifier = Modifier, which: String? = null) {
    val scope = rememberCoroutineScope()
    val haptics = LocalHapticFeedback.current
    CrewMainButton(
        title, modifier, isWide = false, enabled = row.id !in crews.busy,
        spoken = which?.let { "${row.joinTitle}. $it" } ?: row.joinTitle.takeIf { it != title },
    ) {
        haptics.performHapticFeedback(HapticFeedbackType.Confirm)
        scope.launch { crews.join(row.id) }
    }
}

// MARK: - Several

@Composable
private fun CrewInvitationLines(order: List<String>, cards: List<CrewInvitation>, crews: CrewsModel, heights: PlaceHeights) {
    val ground = currentGround()
    val many = Copy.crews.waiting.many(count = cards.size)
    Column(Modifier.fillMaxWidth().clip(CrewPaper).background(CrewColors.bubble(ground)).semantics { contentDescription = many }) {
        order.forEachIndexed { index, id ->
            key(id) {
                if (index > 0) HorizontalDivider(Modifier.padding(start = if (isLargeText()) 14.dp else 74.dp), color = ground.tokens.gridLine.toColor())
                val row = cards.firstOrNull { it.id == id }
                val place = Place.Invitation(id)
                if (row != null && place !in crews.places.said) Box(heights.measured(place)) { CrewInvitationLine(row, crews) }
                else PlaceTurned(crews.places, place, heights.of(place, 72.dp), hasPaper = false)
            }
        }
    }
}

/** One of several invitations: who and what, whose, Join, and a cross that is Not now. */
@Composable
private fun CrewInvitationLine(row: CrewInvitation, crews: CrewsModel) {
    val ground = currentGround()
    val scope = rememberCoroutineScope()
    val said = row.said(crews.you)
    val large = isLargeText()
    val words = @Composable { modifier: Modifier ->
        Column(modifier.clearAndSetSemantics { contentDescription = said.spoken }) {
            Text(
                said.title, fontSize = 15.sp, lineHeight = 19.sp, fontWeight = FontWeight.SemiBold, color = ground.tokens.ink.toColor(),
                maxLines = if (large) Int.MAX_VALUE else 3, overflow = TextOverflow.Ellipsis,
            )
            Text(
                CrewWords.name(row.invitation.crew, crews.you), fontSize = 12.sp, lineHeight = 16.sp, color = CrewColors.quiet(ground),
                maxLines = if (large) Int.MAX_VALUE else 1, overflow = TextOverflow.Ellipsis,
            )
        }
    }
    if (large) {
        // The largest text needs the whole line, and says whose the invitation is.
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            words(Modifier.fillMaxWidth())
            CrewAnswers(row, crews)
        }
        return
    }
    Row(
        Modifier.padding(start = 8.dp, top = 6.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        InvitationMarkPicture(row, crews.you, 56.dp)
        words(Modifier.weight(1f))
        // The same buttons stand on every line, so each says which invitation it answers.
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (row.isEnded) {
                CrewCloseButton("${Copy.crews.waiting.done}. ${said.title}") { crews.clear(row.id) }
            } else {
                CrewJoinButton(row, crews, Copy.rooms.join, which = said.title)
                CrewCloseButton("${Copy.crews.waiting.notNow}. ${said.title}") { scope.launch { crews.notNow(row.id) } }
            }
        }
    }
}

// MARK: - Said once

/** What a crew's switch did by itself, and being removed. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CrewNoticeCard(notice: CrewNotice, crews: CrewsModel, modifier: Modifier = Modifier) {
    val ground = currentGround()
    val scope = rememberCoroutineScope()
    val said = CrewWords.say(notice, crews.you)
    Column(modifier.fillMaxWidth().crewCard().padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Column(Modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(said.title, fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold, color = ground.tokens.ink.toColor())
            said.line?.let { Text(it, fontSize = 15.sp, lineHeight = 20.sp, color = CrewColors.quiet(ground)) }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            val isQuiet = notice.kind == CrewNotice.Kind.QUIET
            if (isQuiet) CrewOtherButton(Copy.crews.quiet.keep, isWide = false) { scope.launch { crews.answer(notice, true) } }
            CrewOtherButton(if (isQuiet) Copy.crews.quiet.leave else Copy.crews.waiting.done, isWide = false) {
                scope.launch { crews.answer(notice, false) }
            }
        }
    }
}

// MARK: - No crews

/** For someone in no crew. The cross or a swipe takes the card away for good, and Crews with New crew
 *  stands where it was, so there is nothing to bring back. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun NoCrewsCard(onNew: () -> Unit, onClose: () -> Unit) {
    val ground = currentGround()
    val swipe = rememberSwipeToDismissBoxState(
        confirmValueChange = { to -> (to != SwipeToDismissBoxValue.Settled).also { if (it) onClose() } },
    )
    SwipeToDismissBox(swipe, backgroundContent = {}) {
        Box(Modifier.fillMaxWidth().crewCard().semantics { dismiss(Copy.crews.empty.close) { onClose(); true } }) {
            Column(
                Modifier.fillMaxWidth().padding(20.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                CrewMark(CrewChair.nobody, null, 120.dp)
                Text(Copy.crews.empty.body, fontSize = 15.sp, lineHeight = 21.sp, color = ground.tokens.ink.toColor(), textAlign = TextAlign.Center)
                CrewMainButton(Copy.crews.new, onClick = onNew)
            }
            CrewCloseButton(Copy.crews.empty.close, Modifier.align(Alignment.TopEnd).padding(4.dp), onClose)
        }
    }
}

// MARK: - Below the rooms

private val CrewsModel.passedRows: List<CrewInvitation> get() = home?.passed.orEmpty().mapNotNull { rows[it] }

/** Whether [CrewsPassed] draws anything. */
internal val CrewsModel.hasPassed: Boolean get() = isOn && passedRows.isNotEmpty()

/** Not now is not no: kept here for as long as there is something to join. */
@Composable
fun CrewsPassed(crews: CrewsModel, modifier: Modifier = Modifier) {
    val passed = crews.passedRows
    if (passed.isEmpty()) return
    val ground = currentGround()
    val quiet = CrewColors.quiet(ground)
    val scope = rememberCoroutineScope()
    var isOpen by rememberSaveable { mutableStateOf(false) }
    Column(modifier.fillMaxWidth()) {
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp)
                .clip(RoundedCornerShape(12.dp))
                .clickable(role = Role.Button) { isOpen = !isOpen }
                .semantics { if (isOpen) collapse { isOpen = false; true } else expand { isOpen = true; true } },
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(CrewWords.passed(passed.map { it.invitation }), fontSize = 15.sp, lineHeight = 20.sp, color = quiet, modifier = Modifier.weight(1f))
            Icon(Icons.Filled.KeyboardArrowDown, contentDescription = null, tint = quiet, modifier = Modifier.rotate(if (isOpen) 180f else 0f))
        }
        AnimatedVisibility(isOpen, enter = fadeIn() + expandVertically(), exit = fadeOut() + shrinkVertically()) {
            Column {
                for (row in passed) key(row.id) {
                    Says(crews.places, Place.Passed(row.id), Modifier.fillMaxWidth()) { Row(
                        Modifier.fillMaxWidth().padding(vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        InvitationMarkPicture(row, crews.you, 64.dp)
                        Column(Modifier.weight(1f)) {
                            Column(Modifier.semantics(mergeDescendants = true) {}) {
                                Text(row.said(crews.you).title, fontSize = 15.sp, lineHeight = 20.sp, fontWeight = FontWeight.SemiBold, color = ground.tokens.ink.toColor())
                                Text(CrewWords.kept((row as? CrewInvitation.Passed)?.row?.keptUntil), fontSize = 12.sp, lineHeight = 16.sp, color = quiet)
                            }
                            CrewOtherButton(row.joinTitle, isWide = false, enabled = row.id !in crews.busy) {
                                scope.launch { crews.join(row.id) }
                            }
                        }
                    } }
                }
            }
        }
    }
}
