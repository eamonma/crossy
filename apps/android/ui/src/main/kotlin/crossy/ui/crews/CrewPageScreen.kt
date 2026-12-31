// A crew's page: the crew's picture over a list, as a person's card is in Contacts. The link goes out by
// the system share sheet from the bar, what the reader can change about the crew is the bar's menu, and a
// press on a person says who they are and, for whoever may, offers to take their place back. The twin of
// iOS CrewPageScreen.

package crossy.ui.crews

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import crossy.protocol.Crew
import crossy.protocol.CrewLimits
import crossy.protocol.CrewMaking
import crossy.protocol.CrewPerson
import crossy.protocol.CrewPuzzleOn
import crossy.protocol.CrewPuzzleSolved
import crossy.ui.SettingsDivider
import crossy.ui.SettingsFooter
import crossy.ui.SettingsGround
import crossy.ui.SettingsGroup
import crossy.ui.SettingsRow
import crossy.ui.copy.Copy
import crossy.ui.currentGround
import crossy.ui.floor.CrewFloorVisit
import crossy.ui.floor.CrewFloorWay
import crossy.ui.floor.CrewHockey
import crossy.ui.floor.FloorChair
import crossy.ui.floor.rememberIsSpoken
import crossy.ui.inplace.PageHeading
import crossy.ui.inplace.PageMoves
import crossy.ui.inplace.Place
import crossy.ui.inplace.PlaceHeights
import crossy.ui.inplace.PlaceTurned
import crossy.ui.inplace.Places
import crossy.ui.inplace.Says
import crossy.ui.inplace.pageTitle
import crossy.ui.rememberReduceMotion
import crossy.ui.toColor
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** What this phone lets the page offer about notifications. */
class CrewPageNotifications(
    /** Brings the system's question, for somebody it can still ask. Null for anybody else. */
    val onTurnOn: (() -> Unit)? = null,
    /** To Android's settings, for somebody who has notifications off. Null for anybody else. */
    val onSettings: (() -> Unit)? = null,
)

/** Who is solving changes while the page is open. */
private const val READ_AGAIN_MS = 30_000L

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CrewPageScreen(
    crewId: String,
    crews: CrewsModel,
    onRoom: (String) -> Unit,
    /** Into a solved puzzle's room, by its game and when it was solved. */
    onSolved: (gameId: String, completedAt: String) -> Unit,
    /** Into the waiting room of a puzzle being made for the crew. */
    onWait: (String) -> Unit,
    onStart: (String) -> Unit,
    /** The system share sheet with the crew's link. */
    onShareLink: (String) -> Unit,
    onHome: () -> Unit,
    notifications: CrewPageNotifications = CrewPageNotifications(),
    /** To the crew's solved puzzles where they lie round its table, and what for. */
    onFloor: (crewId: String, comesFor: CrewFloorVisit) -> Unit = { _, _ -> },
) {
    val model = remember(crewId, crews) { crews.page(crewId) }
    val ground = currentGround()
    val scope = rememberCoroutineScope()
    var isRefreshing by remember { mutableStateOf(false) }
    var isNaming by remember { mutableStateOf(false) }

    LaunchedEffect(model) { crews.comesBack(model.crewId) }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    // And at once for a puzzle that a press elsewhere has moved.
    LaunchedEffect(model, crews.puzzleMoves) {
        // Nothing is asked from behind.
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                model.reload()
                delay(READ_AGAIN_MS)
            }
        }
    }

    // A new crew has no link until somebody wants it.
    val share: (() -> Unit)? =
        if (model.isMade && model.link == null) null else ({ scope.launch { model.linkToShare()?.let(onShareLink) } })
    Scaffold(
        containerColor = ground.tokens.canvas.toColor(),
        topBar = {
            TopAppBar(
                title = {},
                navigationIcon = {
                    IconButton(onHome) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = Copy.settings.back) }
                },
                actions = {
                    if (model.crew != null && model.load != CrewPageModel.Load.MISSING) {
                        if (share != null) {
                            IconButton(share, enabled = !model.isBusy) { Icon(Icons.Filled.Share, contentDescription = Copy.crews.settings.shareLink) }
                        }
                        CrewSettingsMenu(model, onFloor) { isNaming = true }
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = ground.tokens.canvas.toColor(),
                    navigationIconContentColor = ground.tokens.ink.toColor(),
                    actionIconContentColor = ground.tokens.ink.toColor(),
                ),
            )
        },
        bottomBar = { CrewBanner(crews, Modifier.navigationBarsPadding()) },
    ) { inner ->
        val crew = model.crew
        when {
            model.load == CrewPageModel.Load.MISSING -> CrewNothingHere(
                Copy.crews.page.missing.title, Copy.crews.page.missing.body, Copy.crews.page.missing.back,
                Modifier.padding(inner), onHome,
            )
            crew != null -> PullToRefreshBox(
                isRefreshing = isRefreshing,
                onRefresh = {
                    scope.launch {
                        isRefreshing = true
                        model.reload()
                        isRefreshing = false
                    }
                },
                modifier = Modifier.padding(inner).fillMaxSize(),
            ) {
                CrewPageBody(model, crew, onRoom, onSolved, onWait, onStart, share, notifications, onFloor)
            }
            model.load == CrewPageModel.Load.FAILED ->
                CrewNothingHere(Copy.crews.page.loadFailed, null, Copy.crews.retry, Modifier.padding(inner)) { scope.launch { model.reload() } }
            else -> Box(Modifier.padding(inner).fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(
                    color = ground.tokens.ink.toColor(),
                    modifier = Modifier.semantics { contentDescription = Copy.crews.page.loading },
                )
            }
        }
    }

    if (isNaming) NameCrewDialog(model) { isNaming = false }
    model.question?.let { question ->
        CrewQuestionDialog(
            question,
            onDismiss = { model.question = null },
            onInstead = { scope.launch { model.instead() } },
            onYes = { scope.launch { if (model.confirm(question)) onHome() } },
        )
    }
}

// MARK: - The bar

@Composable
private fun CrewSettingsMenu(model: CrewPageModel, onFloor: (String, CrewFloorVisit) -> Unit, onName: () -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        IconButton({ open = true }) { Icon(Icons.Filled.MoreVert, contentDescription = Copy.crews.settings.title) }
        DropdownMenu(open, onDismissRequest = { open = false }) {
            fun pick(act: () -> Unit): () -> Unit = {
                open = false
                act()
            }
            DropdownMenuItem({ Text(model.nameTitle) }, onClick = pick(onName))
            if (model.isMade) {
                DropdownMenuItem({ Text(Copy.crews.settings.newLink) }, onClick = pick { model.ask(CrewQuestion.Act.NewLink) })
                CrewHockeyRows(model, onFloor) { open = false }
                HorizontalDivider()
                DropdownMenuItem(
                    { Text(Copy.crews.settings.leave, color = MaterialTheme.colorScheme.error) },
                    onClick = pick { model.ask(CrewQuestion.Act.Leave) },
                )
            }
        }
    }
}

/** Air hockey, once the reader has found the mallets on the floor. */
@Composable
private fun CrewHockeyRows(model: CrewPageModel, onFloor: (String, CrewFloorVisit) -> Unit, close: () -> Unit) {
    val hockey = model.hockey
    val hearsScreen = rememberIsSpoken()
    val rows = if (model.floor == null) emptyList() else hockey.rows(hearsScreen)
    if (rows.isEmpty()) return
    HorizontalDivider()
    val words = Copy.crews.hockey
    for (row in rows) {
        DropdownMenuItem(
            {
                Column {
                    Text(
                        when (row) {
                            CrewHockey.Row.PLAY -> words.name
                            CrewHockey.Row.TURN_OFF -> words.turnOff
                            CrewHockey.Row.TURN_ON -> words.turnOn
                        },
                    )
                    if (row == CrewHockey.Row.PLAY && hearsScreen) Text(words.spoken, style = MaterialTheme.typography.bodySmall)
                }
            },
            onClick = {
                close()
                when (row) {
                    CrewHockey.Row.PLAY -> onFloor(model.crewId, CrewFloorVisit.Hockey)
                    CrewHockey.Row.TURN_OFF -> hockey.turn(on = false)
                    CrewHockey.Row.TURN_ON -> hockey.turn(on = true)
                }
            },
        )
    }
}

private val CrewPageModel.nameTitle: String
    get() = if (crew?.name == null) Copy.crews.settings.name else Copy.crews.settings.rename

@Composable
private fun NameCrewDialog(model: CrewPageModel, onDone: () -> Unit) {
    val scope = rememberCoroutineScope()
    val given = model.crew?.name.orEmpty()
    var typed by remember { mutableStateOf(TextFieldValue(given, TextRange(0, given.length))) }
    val focus = remember { FocusRequester() }
    val save = {
        scope.launch {
            model.rename(typed.text)
            onDone()
        }
        Unit
    }
    AlertDialog(
        onDismissRequest = onDone,
        title = { Text(model.nameTitle) },
        text = {
            OutlinedTextField(
                value = typed,
                onValueChange = { typed = it },
                singleLine = true,
                enabled = !model.isBusy,
                label = { Text(Copy.crews.settings.nameLabel) },
                supportingText = { Text(Copy.crews.settings.nameHint, color = CrewColors.quiet(currentGround())) },
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { save() }),
                modifier = Modifier.fillMaxWidth().focusRequester(focus),
            )
            LaunchedEffect(Unit) { focus.requestFocus() }
        },
        confirmButton = { TextButton(save, enabled = !model.isBusy) { Text(Copy.crews.settings.nameSave) } },
        dismissButton = { TextButton(onDone) { Text(Copy.crews.settings.cancel) } },
    )
}

@Composable
internal fun CrewQuestionDialog(question: CrewQuestion, onDismiss: () -> Unit, onInstead: () -> Unit, onYes: () -> Unit) {
    val yes = @Composable {
        TextButton(onYes) {
            // A puzzle taken out can be added again.
            val isPlain = question.act == CrewQuestion.Act.NewLink || question.act is CrewQuestion.Act.RemovePuzzle
            Text(question.yes, color = if (isPlain) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error)
        }
    }
    val cancel = @Composable { TextButton(onDismiss) { Text(Copy.crews.settings.cancel) } }
    val instead = question.instead
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(question.title) },
        text = { Text(question.body, color = CrewColors.quiet(currentGround())) },
        // Three do not fit on a phone's line, and a line that wraps would part them anyhow.
        confirmButton = if (instead == null) yes else {
            {
                Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.End) {
                    yes()
                    TextButton(onInstead) { Text(instead) }
                    cancel()
                }
            }
        },
        dismissButton = cancel.takeIf { instead == null },
    )
}

// MARK: - The page

@Composable
private fun CrewPageBody(
    model: CrewPageModel, crew: Crew, onRoom: (String) -> Unit, onSolved: (String, String) -> Unit, onWait: (String) -> Unit, onStart: (String) -> Unit, onShare: (() -> Unit)?,
    notifications: CrewPageNotifications, onFloor: (String, CrewFloorVisit) -> Unit,
) {
    val g = SettingsGround(currentGround())
    val scope = rememberCoroutineScope()
    val enter: (CrewPuzzleOn) -> Unit = { puzzle -> scope.launch { model.enter(puzzle)?.let(onRoom) } }
    val places = model.places
    val scroll = rememberScrollState()
    PageMoves(places, scroll.interactionSource)
    // How tall each solved puzzle is, and the order they stand in, for one that is taken out.
    val heights = remember { PlaceHeights() }
    val stood = remember { arrayOf(emptyList<String>()) }
    var isListed by rememberSaveable { mutableStateOf(false) }
    PageHeading(places, Modifier.fillMaxSize()) { Column(
        Modifier.fillMaxSize().verticalScroll(scroll).padding(horizontal = 16.dp).padding(bottom = 32.dp),
        verticalArrangement = Arrangement.spacedBy(24.dp),
    ) {
        CrewHead(model, crew, enter, onStart, onShare)
        if (crew.making.isNotEmpty()) {
            SettingsGroup(g, header = Copy.crews.page.making) {
                crew.making.forEachIndexed { index, making ->
                    key(making.waitingRoomId) {
                        if (index > 0) SettingsDivider(g)
                        Says(places, Place.Making(making.waitingRoomId), Modifier.fillMaxWidth()) {
                            MakingRow(model, crew, making) {
                                scope.launch {
                                    when (val to = model.enter(making)) {
                                        is CrewDestination.WaitingRoom -> onWait(to.waitingRoomId)
                                        is CrewDestination.Room -> onRoom(to.gameId)
                                        is CrewDestination.CrewPage, null -> Unit
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        if (crew.on.size > 1) {
            SettingsGroup(g, header = Copy.crews.page.onNow) {
                crew.on.drop(1).forEachIndexed { index, puzzle ->
                    key(puzzle.face.gameId) {
                        if (index > 0) SettingsDivider(g)
                        Says(places, Place.Puzzle(puzzle.face.gameId), Modifier.fillMaxWidth()) {
                            PuzzleRow(Modifier, { CrewPuzzlePicture(puzzle.face, 44.dp) }, CrewWords.puzzle(puzzle.face), null) {
                                CrewMainButton(puzzle.enterTitle, isWide = false, enabled = !model.isBusy) { enter(puzzle) }
                            }
                        }
                    }
                }
            }
        }
        val games = model.games
        val known = games?.games.orEmpty()
        val order = Places.keeping(stood[0], known.map { it.face.gameId }) { places.isKept(Place.Puzzle(it)) }
        SideEffect { stood[0] = order }
        if (games != null && order.isNotEmpty()) {
            SettingsGroup(g, header = Copy.crews.page.together.title) {
                // To the floor, and nothing at all from a server that has none.
                val floor = model.floor
                val latest = model.latest
                if (latest.isNotEmpty()) CrewLatestRow(latest, crew.people, takesUp = floor != null) {
                    if (floor != null) onFloor(crew.crewId, CrewFloorVisit.Puzzle(it.id)) else onSolved(it.id, it.completedAt)
                }
                if (floor != null) {
                    CrewFloorWay(floor, remember(crew.people, model.you) { FloorChair.of(crew.people, model.you) }) { onFloor(floor.crewId, CrewFloorVisit.Puzzles) }
                }
                ListButton(g, isListed) { isListed = !isListed }
                if (isListed) order.forEach { gameId ->
                    key(gameId) {
                        SettingsDivider(g)
                        val game = known.firstOrNull { it.face.gameId == gameId }
                        val place = Place.Puzzle(gameId)
                        // Taken out, and its row says so until the page moves.
                        if (game == null) PlaceTurned(places, place, heights.of(place, 64.dp), hasPaper = false, modifier = Modifier.padding(start = 4.dp))
                        else Says(places, place, Modifier.fillMaxWidth().then(heights.measured(place))) {
                            CrewSolvedRow(game, crew.people, onOpen = if (game.open) ({ onSolved(game.face.gameId, game.completedAt) }) else null) {
                                if (game.canRemovePuzzle) PuzzleWayOut(game, enabled = !model.isBusy) { model.ask(it) }
                            }
                        }
                    }
                }
                if (isListed && games.nextBefore != null) {
                    SettingsDivider(g)
                    Says(places, Place.Older(crew.crewId), Modifier.fillMaxWidth()) {
                        CrewOtherButton(Copy.crews.page.together.more, enabled = !model.isBusy) { scope.launch { model.older() } }
                    }
                }
            }
        }
        // Not before the puzzles over it are there, which would push it down.
        if (model.hasSwitch && model.load != CrewPageModel.Load.LOADING) InvitationsSwitch(model, g, notifications)
    } }
}

/** Opens the list of all of them, and puts it away. The row and the picture over it have the same puzzles. */
@Composable
private fun ListButton(g: SettingsGround, isListed: Boolean, onClick: () -> Unit) {
    val turn by animateFloatAsState(if (isListed) 180f else 0f, crewSettle(rememberReduceMotion()), label = "list")
    SettingsRow(g, onClick, trailing = { Icon(Icons.Filled.KeyboardArrowDown, contentDescription = null, Modifier.rotate(turn), CrewColors.quiet(currentGround())) }) {
        Text(if (isListed) Copy.crews.page.together.hide else Copy.crews.page.together.list, fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold, color = g.ink)
    }
}

/** A puzzle Slop is making for the crew, and the way into its waiting room. */
@Composable
private fun MakingRow(model: CrewPageModel, crew: Crew, making: CrewMaking, onEnter: () -> Unit) {
    val said = CrewWords.say(making, crew, model.you)
    val picture = @Composable { Box(Modifier.size(44.dp), contentAlignment = Alignment.Center) { CrewMakingMark(44.dp) } }
    val button = @Composable {
        CrewMainButton(enterTitle(making.inRoom), isWide = false, enabled = !model.isBusy, spoken = "${enterTitle(making.inRoom)}. ${said.title}", onClick = onEnter)
    }
    if (isLargeText()) {
        Column(Modifier.fillMaxWidth().padding(bottom = 12.dp)) {
            PuzzleRow(Modifier.semantics(mergeDescendants = true) {}, picture, said.title, said.line) {}
            Box(Modifier.padding(horizontal = 16.dp)) { button() }
        }
    } else {
        PuzzleRow(Modifier, picture, said.title, said.line, button)
    }
}

internal fun enterTitle(inRoom: Boolean): String = if (inRoom) Copy.crews.page.openPuzzle else Copy.crews.page.joinPuzzle
internal val CrewPuzzleOn.enterTitle: String get() = enterTitle(inRoom)

@Composable
private fun CrewHead(
    model: CrewPageModel,
    crew: Crew,
    onEnter: (CrewPuzzleOn) -> Unit,
    onStart: (String) -> Unit,
    onShare: (() -> Unit)?,
) {
    val ground = currentGround()
    val on = crew.on.firstOrNull()
    // Past seven people no name fits in the picture, and a name in the picture does not grow to the largest
    // text. Then the names are words under it.
    val large = isLargeText()
    val chairsAreNamed = crew.people.size <= CrewWords.NAMED_CHAIRS && !large
    Column(
        Modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        // Once the crew has solved something the table makes room, so that their puzzles begin on the first screen.
        val size = if (large) 220.dp else if (crew.lastSolvedAt == null) 318.dp else 240.dp
        val table = Copy.crews.page.table
        CrewTable(
            chairs = CrewChair.of(crew.people, model.you, on?.here), you = model.you, size = size,
            modifier = Modifier.semantics { contentDescription = table },
            showsNames = chairsAreNamed,
            menuLabel = { Copy.crews.person.show(name = it.spoken) },
            menu = if (!model.isMade) null else { chair, dismiss -> crew.people.firstOrNull { it.userId == chair.id }?.let { PersonMenu(it, crew, model, dismiss) } },
        ) {
            if (on != null) CrewPuzzlePicture(on.face, size * 0.29f)
        }
        val name = model.name
        Text(
            name,
            // Called by its people's names, a crew has a sentence for a title.
            fontSize = if (name.length > 48) 20.sp else if (name.length > 22) 22.sp else 28.sp,
            lineHeight = if (name.length > 48) 26.sp else if (name.length > 22) 28.sp else 34.sp,
            fontWeight = FontWeight.Bold, color = ground.tokens.ink.toColor(), textAlign = TextAlign.Center,
            modifier = Modifier.semantics { heading() }.pageTitle(model.places),
        )
        CrewWords.pageLine(crew, model.you, chairsAreNamed)?.let {
            Text(it, fontSize = 15.sp, lineHeight = 20.sp, color = CrewColors.quiet(ground), textAlign = TextAlign.Center)
        }
        if (!chairsAreNamed && crew.people.size > 1) {
            Text(
                CrewWords.people(crew.people.map { it.userId }, CrewWords.calledInCrew(crew.people), you = model.you, max = CrewLimits.CHAIRS),
                fontSize = 13.sp, lineHeight = 18.sp, color = CrewColors.quiet(ground), textAlign = TextAlign.Center,
            )
        }
        Column(Modifier.padding(top = 12.dp)) {
            when {
                on != null -> Says(model.places, Place.Puzzle(on.face.gameId), Modifier.fillMaxWidth()) {
                    CrewMainButton(on.enterTitle, enabled = !model.isBusy) { onEnter(on) }
                }
                // Alone, the link is the next thing to do, and a puzzle can wait there for whoever comes.
                crew.people.size < 2 -> {
                    if (onShare != null) CrewMainButton(Copy.crews.settings.shareLink, enabled = !model.isBusy, onClick = onShare)
                    CrewOtherButton(crew.startTitle, enabled = !model.isBusy) { onStart(crew.crewId) }
                }
                else -> CrewMainButton(crew.startTitle) { onStart(crew.crewId) }
            }
        }
    }
}

/** Who somebody is, and what can be done. */
@Composable
private fun ColumnScope.PersonMenu(person: CrewPerson, crew: Crew, model: CrewPageModel, dismiss: () -> Unit) {
    val ground = currentGround()
    Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp).semantics(mergeDescendants = true) {}) {
        Text(CrewWords.whole(person.name), fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold, color = ground.tokens.ink.toColor())
        val fact = when {
            person.asked -> Copy.crews.person.notIn
            crew.madeBy == person.userId -> Copy.crews.person.madeCrew
            else -> person.joinedAt?.let { Copy.crews.person.joined(ago = CrewWords.ago(it, System.currentTimeMillis())) }
        }
        if (fact != null) Text(fact, fontSize = 13.sp, lineHeight = 17.sp, color = CrewColors.quiet(ground))
    }
    val ask = {
        dismiss()
        model.ask(CrewQuestion.Act.Remove(person))
    }
    if (crew.canRemove(person, model.you)) {
        DropdownMenuItem({ Text(Copy.crews.person.remove, color = MaterialTheme.colorScheme.error) }, onClick = ask)
    }
    if (crew.canTakeBack(person, model.you)) DropdownMenuItem({ Text(Copy.crews.person.takeBack) }, onClick = ask)
}

@Composable
private fun InvitationsSwitch(model: CrewPageModel, g: SettingsGround, notifications: CrewPageNotifications) {
    val scope = rememberCoroutineScope()
    val note = model.invitationsNote
    // A crew that is off sends this phone nothing, so there is nothing to say of the phone.
    val turnOn = notifications.onTurnOn.takeIf { model.invitationsAreOn }
    val settings = notifications.onSettings.takeIf { model.invitationsAreOn && turnOn == null }
    val footer: (@Composable ColumnScope.() -> Unit)? = when {
        note != null -> ({ SettingsFooter(note, g) })
        settings != null -> ({
            SettingsFooter(Copy.notifications.off, g)
            TextButton(settings, contentPadding = PaddingValues(0.dp), colors = ButtonDefaults.textButtonColors(contentColor = g.ink)) {
                Text(Copy.notifications.openSettings, fontSize = 14.sp, lineHeight = 19.sp, fontWeight = FontWeight.SemiBold)
            }
        })
        else -> null
    }
    SettingsGroup(g, footer = footer) {
        Says(model.places, Place.Invitations(model.crewId), Modifier.fillMaxWidth()) { Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 56.dp)
                .toggleable(model.invitationsAreOn, role = Role.Switch) { on -> scope.launch { model.setInvitations(on) } }
                .padding(horizontal = 16.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(Copy.crews.settings.invitations, fontSize = 17.sp, lineHeight = 22.sp, color = g.ink, modifier = Modifier.weight(1f))
            Switch(checked = model.invitationsAreOn, onCheckedChange = null)
        } }
        if (turnOn != null) {
            SettingsDivider(g)
            SettingsRow(g, turnOn) {
                Text(Copy.notifications.turnOn, fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold, color = g.ink)
            }
        }
    }
}

/** A solved puzzle in a crew's list: its pattern, its name, when and in how long, and who was there. */
@Composable
internal fun CrewSolvedRow(game: CrewPuzzleSolved, people: List<CrewPerson>, onOpen: (() -> Unit)?, more: @Composable () -> Unit = {}) {
    val now by minuteClock()
    val ago = CrewWords.ago(game.completedAt, now)
    val line = game.solve.seconds?.let { Copy.crews.page.together.solvedIn(ago = ago, time = CrewWords.time(it)) }
        ?: Copy.crews.page.together.solved(ago = ago)
    val by = game.solve.by.mapNotNull { id -> people.firstOrNull { it.userId == id } }
    val names = CrewWords.solvers(game.solve, CrewWords.calledInCrew(people))
    PuzzleRow(
        Modifier.then(if (onOpen != null) Modifier.clickable(role = Role.Button, onClick = onOpen) else Modifier)
            .semantics(mergeDescendants = true) {},
        { CrewPuzzlePicture(game.face, 44.dp) }, CrewWords.puzzle(game.face), line,
    ) {
        if (!isLargeText() && names.isNotEmpty()) CrewFaces(by, game.solve.others, Copy.crews.page.together.by(names = names))
        more()
    }
}

/** Takes a solved puzzle out of the crew, for whoever may. The question comes first. */
@Composable
private fun PuzzleWayOut(game: CrewPuzzleSolved, enabled: Boolean, onAsk: (CrewQuestion.Act) -> Unit) {
    val name = CrewWords.puzzle(game.face)
    var open by remember { mutableStateOf(false) }
    Box {
        IconButton({ open = true }, enabled = enabled) {
            Icon(Icons.Filled.MoreVert, contentDescription = Copy.crews.page.removePuzzleNamed(puzzle = name), tint = CrewColors.quiet(currentGround()))
        }
        DropdownMenu(open, onDismissRequest = { open = false }) {
            DropdownMenuItem({ Text(Copy.crews.page.removePuzzle) }, onClick = {
                open = false
                onAsk(CrewQuestion.Act.RemovePuzzle(CrewPuzzle(game.face.gameId, name)))
            })
        }
    }
}

/** A puzzle in a list of the page: its pattern, its name, a line, and what stands at the end. */
@Composable
private fun PuzzleRow(modifier: Modifier, picture: @Composable () -> Unit, title: String, line: String?, end: @Composable () -> Unit) {
    val ground = currentGround()
    Row(
        modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        picture()
        Column(Modifier.weight(1f)) {
            Text(title, fontSize = 16.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold, color = ground.tokens.ink.toColor())
            if (line != null) Text(line, fontSize = 13.sp, lineHeight = 17.sp, color = CrewColors.quiet(ground))
        }
        end()
    }
}
