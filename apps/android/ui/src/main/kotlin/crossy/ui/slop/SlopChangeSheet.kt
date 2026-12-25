// Other words for a waiting room's puzzle, in a sheet over the room: what is typed, the size and the level, who
// sees the words, and Make. The rules are SlopAskModel's, the poster's own.

package crossy.ui.slop

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.SuggestionChip
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.protocol.SlopLevel
import crossy.slop.AskedWords
import crossy.ui.copy.Copy
import crossy.ui.crews.CrewColors
import crossy.ui.crews.CrewMainButton
import crossy.ui.currentGround
import crossy.ui.plan.personClock
import crossy.ui.toColor
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun SlopChangeSheet(model: SlopRoomModel, onDone: () -> Unit) {
    val ground = currentGround()
    val ask = remember(model) {
        SlopAskModel(model.port) { request -> model.askAgain(request).also { if (it == null) onDone() } }
            .apply { model.wait?.ask?.let(::startFrom) }
    }
    LaunchedEffect(ask) { ask.load() }
    // The count can reset under an open sheet.
    LaunchedEffect(ask.fullUntil) { ask.waitUntilOpen() }
    ModalBottomSheet(
        onDismissRequest = onDone, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = ground.tokens.canvas.toColor(), contentColor = ground.tokens.ink.toColor(),
    ) { SlopChangeBody(ask, stopsOne = !model.line.isOver) }
}

/** [stopsOne]: a puzzle is still being made, and another stops it. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun SlopChangeBody(ask: SlopAskModel, stopsOne: Boolean) {
    val ground = currentGround()
    val quiet = CrewColors.quiet(ground)
    val scope = rememberCoroutineScope()
    val focus = remember { FocusRequester() }
    var typed by remember { mutableStateOf(TextFieldValue(ask.words, TextRange(ask.words.length))) }
    if (typed.text != ask.words) typed = TextFieldValue(ask.words, TextRange(ask.words.length))
    val isOpen = !ask.isBlocked && !ask.isOpening
    fun make() = scope.launch { ask.make() }

    LaunchedEffect(Unit) { runCatching { focus.requestFocus() } }
    Column(
        Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(bottom = 16.dp).navigationBarsPadding(),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        val nearly = ask.count > AskedWords.MOST - 30
        val problem = ask.problem(personClock())
        // Over the box and not on its edge: a label that takes two lines is cut there.
        Text(Copy.slop.ask.words, Modifier.semantics { heading() }, fontSize = 17.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold)
        OutlinedTextField(
            typed,
            {
                when (val now = SlopTyped.of(typed, it)) {
                    SlopTyped.Next -> make()
                    is SlopTyped.Words -> {
                        typed = now.value
                        ask.words = now.value.text
                    }
                }
            },
            Modifier.fillMaxWidth().focusRequester(focus).semantics { contentDescription = Copy.slop.ask.words }, enabled = isOpen,
            placeholder = { Text(Copy.slop.ask.example, color = quiet) }, isError = ask.isTooLong,
            textStyle = TextStyle(fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold), maxLines = 4,
            supportingText = if (!nearly) null else {
                {
                    Text(
                        "${ask.count}/${AskedWords.MOST}",
                        Modifier.semantics { contentDescription = Copy.slop.ask.count(count = ask.count, max = AskedWords.MOST) },
                    )
                }
            },
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.None, imeAction = ImeAction.Go),
            keyboardActions = KeyboardActions(onGo = { make() }),
        )
        val words = (AskedWords.read(ask.words) as? AskedWords.Taken)?.words
        when {
            problem != null -> Text(
                problem,
                Modifier.fillMaxWidth().background(SlopColors.gold1.copy(alpha = 0.35f), RoundedCornerShape(12.dp))
                    .padding(horizontal = 12.dp, vertical = 8.dp).semantics { liveRegion = LiveRegionMode.Polite },
                fontSize = 14.sp, lineHeight = 19.sp, fontWeight = FontWeight.Medium,
            )
            ask.isVague && words != null -> Column {
                Text(Copy.slop.ask.vague, color = quiet, fontSize = 13.sp, lineHeight = 18.sp)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    for ((word, title) in listOf(
                        "with" to Copy.slop.ask.vagueWith(words = words), "in" to Copy.slop.ask.vagueIn(words = words),
                        "but" to Copy.slop.ask.vagueBut(words = words),
                    )) SuggestionChip({ ask.add(word) }, { Text(title) }, enabled = isOpen)
                }
            }
            else -> Text(if (stopsOne) Copy.slop.wait.changeNote else Copy.slop.ask.about, color = quiet, fontSize = 13.sp, lineHeight = 18.sp)
        }
        val sizes = listOf(9, 15)
        Choice(sizes, ask.size, ::geometry, Copy.slop.ask.size, isOpen) { ask.size = it }
        Choice(SlopLevel.entries, ask.level, SlopWords::level, Copy.slop.ask.level, isOpen) { ask.level = it }
        Row(
            Modifier.fillMaxWidth().heightIn(min = 56.dp).clip(RoundedCornerShape(12.dp))
                .toggleable(ask.showsWords, enabled = isOpen, role = Role.Switch) { ask.showsWords = it },
            Arrangement.spacedBy(16.dp), Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(Copy.slop.ask.show, fontSize = 16.sp, lineHeight = 22.sp)
                if (!ask.showsWords) Text(Copy.slop.ask.keepOn, color = quiet, fontSize = 13.sp, lineHeight = 18.sp)
            }
            Switch(ask.showsWords, onCheckedChange = null, enabled = isOpen)
        }
        CrewMainButton(if (ask.isOpening) Copy.slop.ask.making else Copy.slop.ask.make, enabled = isOpen && ask.words.isNotBlank()) { make() }
        ask.left?.let { Text(it, Modifier.align(Alignment.CenterHorizontally), color = quiet, fontSize = 13.sp, lineHeight = 18.sp) }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun <T> Choice(all: List<T>, chosen: T, name: (T) -> String, label: String, enabled: Boolean, onChoose: (T) -> Unit) {
    SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth().semantics { contentDescription = label }) {
        all.forEachIndexed { i, one ->
            SegmentedButton(
                one == chosen, { onChoose(one) }, SegmentedButtonDefaults.itemShape(i, all.size), enabled = enabled, icon = {},
            ) { Text(name(one), fontSize = 14.sp, lineHeight = 18.sp, maxLines = 1) }
        }
    }
}
