// The offer at a finish, drawn: at the foot of the finished room's record, over the room's actions, with
// the record laid out in what is left, so nothing of the room is covered. And the sheet that makes a crew.
// The twin of iOS FinishOffer.

package crossy.ui.crews

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.design.IdentityRoster
import crossy.protocol.APIErrorCode
import crossy.protocol.CrewBrief
import crossy.protocol.Participant
import crossy.ui.copy.Copy
import crossy.ui.currentGround
import crossy.ui.toColor
import kotlinx.coroutines.launch

/** What a room needs to offer its people something at its finish. The composition root makes one, and none
 *  for an account without crews. */
class CrewFinishRoom(
    val crews: CrewsModel,
    private val gameId: String,
    /** The crew the room is of, for somebody in it. */
    private val crew: CrewBrief?,
    /** To Puzzles, with who the next game is for. */
    val onNext: (NextGame) -> Unit,
    val onCrew: (String) -> Unit,
) {
    fun finished(completedAt: String?, participants: List<Participant>): FinishedRoom? = completedAt?.let {
        FinishedRoom(
            gameId, it,
            participants.map { seat ->
                NextGame.Person(
                    seat.userId, seat.displayName.ifEmpty { null }, seat.avatarUrl,
                    IdentityRoster.slotForWireColor(seat.color) ?: IdentityRoster.slot(seat.userId), seat.role,
                )
            },
            crew,
        )
    }
}

/** Whatever the finish offers, coming up from the actions and going down again. */
@Composable
internal fun FinishFoot(offer: FinishOffer?, reduceMotion: Boolean, isTight: Boolean = false, card: @Composable (FinishOffer) -> Unit) {
    // The last offer is drawn while it leaves.
    var drawn by remember { mutableStateOf(offer) }
    if (offer != null) drawn = offer
    AnimatedVisibility(
        offer != null,
        enter = if (reduceMotion) fadeIn() else fadeIn() + slideInVertically { it / 2 },
        exit = if (reduceMotion) fadeOut() else fadeOut() + slideOutVertically { it / 2 },
    ) {
        drawn?.let { Box(Modifier.padding(horizontal = 12.dp, vertical = if (isTight) 4.dp else 8.dp)) { card(it) } }
    }
}

/** [isTight]: the page says what everyone was like over this. The crew's table and the air round the words go,
 *  and every word stays. */
@Composable
internal fun FinishOfferCard(
    room: FinishedRoom, finish: CrewFinishRoom, model: FinishOfferModel, offer: FinishOffer, modifier: Modifier = Modifier, isTight: Boolean = false,
) {
    val ground = currentGround()
    val scope = rememberCoroutineScope()
    var isMaking by remember { mutableStateOf(false) }
    val said = model.said(offer, room)
    Surface(
        modifier.fillMaxWidth(), shape = CrewPaper, color = CrewColors.bubble(ground), contentColor = ground.tokens.ink.toColor(),
        border = BorderStroke(1.dp, ground.tokens.gridLine.toColor()),
    ) {
        Box {
            Column(
                Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 12.dp, vertical = if (isTight) 8.dp else 12.dp),
                verticalArrangement = Arrangement.spacedBy(if (isTight) 2.dp else 6.dp),
            ) {
                Row(
                    Modifier.padding(end = 36.dp).heightIn(min = if (isTight) 0.dp else 56.dp), verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    if (!isLargeText() && !isTight) CrewMark(model.chairs(offer, room), model.crews.you, 56.dp)
                    Column(Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }) {
                        Text(said.title, fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold)
                        (model.problem ?: said.line)?.let { Text(it, fontSize = 14.sp, lineHeight = 19.sp, color = CrewColors.quiet(ground)) }
                    }
                }
                OfferButtons(
                    model, offer,
                    onMake = { isMaking = true },
                    onAdd = { scope.launch { model.add(it, room) } },
                    onNext = { finish.onNext(model.next(offer, room)) },
                )
            }
            CrewCloseButton(Copy.crews.finish.close, Modifier.align(Alignment.TopEnd)) { model.hide() }
        }
    }
    if (isMaking) {
        MakeCrewSheet(room, model.crews) { made ->
            isMaking = false
            when (made) {
                is MakeCrewModel.Made.OfCrew -> finish.onCrew(made.crewId)
                MakeCrewModel.Made.Kept -> model.say(CrewsFailure(APIErrorCode.CREW_KEPT))
                null -> Unit
            }
        }
    }
}

/** The next puzzle stands beside the main button where that is not what the main button does. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun OfferButtons(
    model: FinishOfferModel, offer: FinishOffer, onMake: () -> Unit, onAdd: (FinishOffer.OfCrew) -> Unit, onNext: () -> Unit,
) {
    val main = model.mainTitle(offer).orEmpty()
    when (offer) {
        is FinishOffer.OfInvitation -> CrewAnswers(offer.row, model.crews)
        FinishOffer.Make -> FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = crewButtonGap()) {
            CrewMainButton(main, isWide = false, onClick = onMake)
            CrewOtherButton(Copy.crews.finish.pick, isWide = false, onClick = onNext)
        }
        is FinishOffer.OfCrew -> if (offer.toAdd.isEmpty()) {
            CrewMainButton(main, isWide = false, onClick = onNext)
        } else {
            Row(verticalAlignment = Alignment.CenterVertically) {
                CrewMainButton(main, Modifier.weight(1f, fill = false), isWide = false, enabled = !model.isBusy) { onAdd(offer) }
                var open by remember { mutableStateOf(false) }
                Box {
                    IconButton({ open = true }) { Icon(Icons.Filled.MoreVert, contentDescription = Copy.crews.finish.next) }
                    DropdownMenu(open, onDismissRequest = { open = false }) {
                        DropdownMenuItem({ Text(Copy.crews.finish.next) }, { open = false; onNext() })
                        DropdownMenuItem({ Text(Copy.crews.finish.newCrew) }, { open = false; onMake() })
                    }
                }
            }
        }
    }
}

// MARK: - Make a crew

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MakeCrewSheet(room: FinishedRoom, crews: CrewsModel, onDone: (MakeCrewModel.Made?) -> Unit) {
    val ground = currentGround()
    val model = remember { MakeCrewModel(room, crews) }
    ModalBottomSheet(
        onDismissRequest = { onDone(null) },
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = ground.tokens.canvas.toColor(),
        contentColor = ground.tokens.ink.toColor(),
    ) {
        MakeCrewForm(model, onDone)
    }
}

@Composable
internal fun MakeCrewForm(model: MakeCrewModel, onMade: (MakeCrewModel.Made) -> Unit) {
    val ground = currentGround()
    val quiet = CrewColors.quiet(ground)
    val scope = rememberCoroutineScope()
    val haptics = LocalHapticFeedback.current
    val focus = LocalFocusManager.current
    val large = isLargeText()
    val chairs = CrewChair.of(model.people.map { it.inCrew() }, model.crews.you, here = null).map { chair ->
        if (model.isOut(chair.id)) chair.copy(stands = CrewChair.Stands.ASKED, note = Copy.crews.finish.name.leftOut) else chair
    }
    val toggle: (String) -> Unit = {
        haptics.performHapticFeedback(HapticFeedbackType.SegmentTick)
        model.toggle(it)
    }
    Column(Modifier.fillMaxWidth()) {
        Column(
            Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()).fillMaxWidth().padding(horizontal = 20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                Copy.crews.finish.name.title, fontSize = 22.sp, lineHeight = 28.sp, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center,
                modifier = Modifier.semantics { heading() },
            )
            model.purpose?.let {
                Text(it, Modifier.padding(top = 4.dp), fontSize = 15.sp, lineHeight = 20.sp, color = quiet, textAlign = TextAlign.Center)
            }
            CrewTable(
                chairs, model.crews.you, if (large) 200.dp else 252.dp, showsNames = model.people.size <= CrewWords.NAMED_CHAIRS && !large,
                press = press@{ chair ->
                    if (chair.id == model.crews.you) return@press null
                    val label = if (model.isOut(chair.id)) Copy.crews.finish.name.bringBack(name = chair.name) else Copy.crews.finish.name.leaveOut(name = chair.name)
                    ChairPress(label) { toggle(chair.id) }
                },
            )
            // What the crew is called without a name stands where the name would go.
            OutlinedTextField(
                value = model.name,
                onValueChange = { model.name = it },
                singleLine = true,
                enabled = !model.isBusy,
                label = { Text(Copy.crews.settings.nameLabel) },
                placeholder = { Text(model.unnamed, color = quiet, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                supportingText = (model.problem ?: model.line)?.let { line ->
                    { Text(line, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = quiet) }
                },
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { focus.clearFocus() }),
                modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
            )
            Column(Modifier.fillMaxWidth().padding(top = 8.dp)) {
                for (chair in chairs) if (chair.id != model.crews.you) PersonLine(chair, isIn = !model.isOut(chair.id)) { toggle(chair.id) }
            }
            Text(
                Copy.crews.finish.name.body, Modifier.fillMaxWidth().padding(vertical = 8.dp), fontSize = 13.sp, lineHeight = 18.sp, color = quiet,
            )
        }
        CrewMainButton(
            Copy.crews.finish.keep, Modifier.padding(start = 20.dp, end = 20.dp, top = 8.dp, bottom = 16.dp), enabled = model.canMake,
        ) {
            focus.clearFocus()
            scope.launch {
                model.make()?.let {
                    haptics.performHapticFeedback(HapticFeedbackType.Confirm)
                    onMade(it)
                }
            }
        }
    }
}

@Composable
private fun PersonLine(chair: CrewChair, isIn: Boolean, onToggle: () -> Unit) {
    val ground = currentGround()
    Row(
        Modifier.fillMaxWidth().toggleable(isIn, role = Role.Checkbox) { onToggle() }.heightIn(min = 52.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        CrewFace(chair.initial, chair.avatarUrl, chair.slot, 32.dp, Modifier.alpha(if (isIn) 1f else 0.4f))
        Text(
            chair.name, Modifier.weight(1f), fontSize = 16.sp, lineHeight = 21.sp,
            color = if (isIn) ground.tokens.ink.toColor() else CrewColors.quiet(ground),
        )
        Checkbox(checked = isIn, onCheckedChange = null, modifier = Modifier.padding(end = 4.dp))
    }
}
