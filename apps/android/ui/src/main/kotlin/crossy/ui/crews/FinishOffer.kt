// The offer at a finish, drawn: a row of the finished room's timeline (EndgameTailRows). And the sheet that makes
// a crew. The twin of iOS FinishNext and FinishOffer.

package crossy.ui.crews

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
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
import crossy.crews.RoomPerson
import crossy.design.IdentityRoster
import crossy.protocol.APIErrorCode
import crossy.protocol.ClientPuzzle
import crossy.protocol.Participant
import crossy.protocol.RoomCrew
import crossy.ui.copy.Copy
import crossy.ui.currentGround
import crossy.ui.toColor
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** What a room needs to invite a crew while its puzzle is being solved, and to offer its people something at its finish. The composition root makes one, and none
 *  for an account without crews. */
class CrewFinishRoom(
    val crews: CrewsModel,
    private val gameId: String,
    /** The puzzle's title, where it has one. */
    private val title: String?,
    private val room: CrewRoom,
    /** To Puzzles, with who the next game is for. */
    val onNext: (NextGame) -> Unit,
    val onCrew: (String) -> Unit,
) {
    /** The room as it is now that its puzzle is in [crew], or in none. */
    fun of(crew: RoomCrew?): CrewFinishRoom = if (crew == room.crew) this else CrewFinishRoom(crews, gameId, title, room.copy(crew = crew), onNext, onCrew)

    /** Inviting a crew while the puzzle is being solved. */
    internal fun inviting(puzzle: ClientPuzzle, scope: CoroutineScope, people: () -> List<Participant>, isOver: () -> Boolean, say: (String) -> Unit) = CrewInviteModel(
        crews, CrewPuzzle(gameId, CrewWords.puzzle(title, cols = puzzle.cols, rows = puzzle.rows)), room.crew, scope,
        people = { people().map { RoomPerson(it.userId, it.role) } }, isOver, say,
    )

    fun finished(completedAt: String?, participants: List<Participant>, puzzle: ClientPuzzle): FinishedRoom? = completedAt?.let {
        FinishedRoom(
            gameId, it, CrewWords.puzzle(title, cols = puzzle.cols, rows = puzzle.rows),
            participants.map { seat ->
                NextGame.Person(
                    seat.userId, seat.displayName.ifEmpty { null }, seat.avatarUrl,
                    IdentityRoster.slotForWireColor(seat.color) ?: IdentityRoster.slot(seat.userId), seat.role,
                )
            },
            room,
        )
    }
}

/** One of the rows a finished room's timeline ends on (ENDGAME.md section 5.10): a sentence in the page's own type, what
 *  else there is to say under it, and the crew pages' buttons. It covers nothing, so there is nothing to close, and it
 *  has no picture. A title that asks nothing is a plain sentence of the page. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FinishRow(title: String, asks: Boolean, lines: List<String>, hasButtons: Boolean, buttons: @Composable () -> Unit) {
    val ground = currentGround()
    Column(Modifier.fillMaxWidth().animateContentSize()) {
        Column(Modifier.semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }) {
            Text(title, fontSize = 17.sp, lineHeight = 23.sp, fontWeight = if (asks) FontWeight.SemiBold else FontWeight.Normal, color = ground.tokens.ink.toColor())
            for (line in lines) Text(line, Modifier.padding(top = 2.dp), fontSize = 15.sp, lineHeight = 21.sp, color = CrewColors.quiet(ground))
        }
        if (hasButtons) {
            FlowRow(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = crewButtonGap()) { buttons() }
        }
    }
}

/** A button of one of the rows. One on the page is filled. */
@Composable
private fun FinishButton(title: String, isMain: Boolean, enabled: Boolean = true, onClick: () -> Unit) =
    if (isMain) CrewMainButton(title, isWide = false, enabled = enabled, onClick = onClick) else CrewOtherButton(title, isWide = false, enabled = enabled, onClick = onClick)

/** The puzzle that was just solved: add it to a crew of the reader's, or, once a crew has it, the way out. Only a button
 *  adds it, since people who were not there will see who solved what. */
@Composable
internal fun FinishPuzzleRow(room: FinishedRoom, model: FinishOfferModel, offer: PuzzleOffer) {
    val you = model.crews.you
    val words = Copy.crews.finish.puzzle
    val enabled = !model.isMoving
    when (offer) {
        is PuzzleOffer.Add -> {
            val only = offer.crews.singleOrNull()
            // Whoever in the crew was not there will see who filled which square, so they are named before the press.
            val whoWillSee = when {
                offer.crews.all { it.missing.isEmpty() } -> null
                only == null -> words.bodyMany
                else -> words.body(names = CrewWords.people(only.missing, CrewWords.calledInCrew(only.crew.people)))
            }
            FinishRow(
                if (only != null) CrewWords.askToAdd(room.puzzle, only.crew, you) else words.titleMany(puzzle = room.puzzle), asks = true,
                listOfNotNull(model.puzzleSaid, whoWillSee), hasButtons = true,
            ) {
                // Of several crews none is meant more than another.
                val isMain = model.asksOfPuzzle(room)
                for (place in offer.crews) FinishButton(CrewWords.addTo(place.crew, you), isMain, enabled) { model.pressToAdd(place.crew, room) }
            }
        }
        is PuzzleOffer.Added -> FinishRow(
            CrewWords.isIn(room.puzzle, offer.crew.brief, you), asks = false, listOfNotNull(model.puzzleSaid), hasButtons = offer.crew.canRemovePuzzle,
        ) { FinishButton(Copy.crews.said.undo, isMain = false, enabled) { model.pressToTakeOut(offer.crew, room) } }
        is PuzzleOffer.IsIn -> FinishRow(
            CrewWords.isIn(room.puzzle, offer.crew.brief, you), asks = false, listOfNotNull(model.puzzleSaid), hasButtons = offer.crew.canRemovePuzzle,
        ) { FinishButton(Copy.crews.page.removePuzzle, isMain = false, enabled) { model.askToRemove(offer.crew, room) } }
        is PuzzleOffer.Over -> FinishRow(offer.said, asks = false, emptyList(), hasButtons = false) {}
    }
    model.question?.let { question ->
        CrewQuestionDialog(question, onDismiss = { model.question = null }, onInstead = {}, onYes = { model.confirm(room) })
    }
}

/** The next puzzle, the last row of the page. */
@Composable
internal fun FinishNextRow(room: FinishedRoom, finish: CrewFinishRoom, model: FinishOfferModel, offer: FinishOffer) {
    val said = model.said(offer, room)
    val words = Copy.crews.finish
    val next = { finish.onNext(model.next(offer, room)) }
    // Filled, unless the page asks about this puzzle first.
    val isMain = !model.asksOfPuzzle(room)
    FinishRow(said.title, asks = true, listOfNotNull(model.problem ?: said.line), hasButtons = true) {
        val main = model.mainTitle(offer).orEmpty()
        when (offer) {
            is FinishOffer.OfInvitation -> CrewAnswers(offer.row, model.crews)
            FinishOffer.Make -> {
                FinishButton(main, isMain) { model.isMaking = true }
                FinishButton(words.pick, isMain = false, onClick = next)
            }
            is FinishOffer.Again -> {
                FinishButton(main, isMain, onClick = next)
                if (offer.makes) FinishButton(words.newCrew, isMain = false) { model.isMaking = true }
            }
            is FinishOffer.OfCrew -> if (offer.toAdd.isEmpty()) {
                FinishButton(main, isMain, onClick = next)
            } else {
                FinishButton(main, isMain, enabled = !model.isBusy) { model.crews.outliving { model.add(offer, room) } }
                FinishButton(words.next, isMain = false, enabled = !model.isBusy, onClick = next)
                FinishButton(words.newCrew, isMain = false, enabled = !model.isBusy) { model.isMaking = true }
            }
        }
    }
    if (model.isMaking) {
        MakeCrewSheet(remember { model.form(room) }) { made ->
            model.isMaking = false
            when (made) {
                is MakeCrewModel.Made.OfCrew -> finish.onCrew(made.crewId)
                MakeCrewModel.Made.Kept -> model.say(CrewsFailure(APIErrorCode.CREW_KEPT))
                null -> Unit
            }
        }
    }
}

// MARK: - Make a crew

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MakeCrewSheet(model: MakeCrewModel, onDone: (MakeCrewModel.Made?) -> Unit) {
    val ground = currentGround()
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
