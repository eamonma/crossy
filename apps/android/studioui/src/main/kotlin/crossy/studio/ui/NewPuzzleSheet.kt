package crossy.studio.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import crossy.studio.account.StorageFailed
import crossy.studio.desk.DeskNewPuzzle
import crossy.studio.desk.NoEngine
import crossy.ui.AppSheet
import crossy.ui.copy.Copy
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

/** What a size is for, by the desk's name for it. */
private enum class Size(val side: Int, val preset: String, val symmetry: String) {
    DAILY(15, "american", "rotational"), SUNDAY(21, "american", "rotational"), MINI(5, "mini", "none"), OTHER(13, "custom", "rotational");

    val title: String
        get() = when (this) {
            DAILY -> Copy.studio.create.daily
            SUNDAY -> Copy.studio.create.sunday
            MINI -> Copy.studio.create.mini
            OTHER -> Copy.studio.create.custom
        }
}

/** A word somebody wants in the puzzle, when there is one, how big the grid is, and which squares turn black together. */
@Composable
internal fun NewPuzzleSheet(home: StudioHome, paint: StudioPaint, onDismiss: () -> Unit, onMade: (String) -> Unit) {
    var size by rememberSaveable { mutableStateOf(Size.DAILY) }
    var cols by rememberSaveable { mutableIntStateOf(Size.OTHER.side) }
    var rows by rememberSaveable { mutableIntStateOf(Size.OTHER.side) }
    var symmetry by rememberSaveable { mutableStateOf(size.symmetry) }
    var word by rememberSaveable { mutableStateOf("") }
    var isMaking by remember { mutableStateOf(false) }
    var hasFailed by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    fun make() {
        isMaking = true
        scope.launch {
            val (wide, high) = if (size == Size.OTHER) cols to rows else size.side to size.side
            val id = try {
                home.create(DeskNewPuzzle(high, wide, size.preset, symmetry, themeEntries = listOf(word.trim()).filter(String::isNotEmpty)))
            } catch (_: NoEngine) {
                null
            } catch (_: StorageFailed) {
                null
            }
            isMaking = false
            if (id == null) hasFailed = true else onMade(id)
        }
    }
    AppSheet(paint.ground, onDismiss) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(bottom = 20.dp)) {
            val words = Copy.studio.create
            Text(words.title, Modifier.semantics { heading() }, color = paint.ink, fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
            OutlinedTextField(
                word, { word = it }, Modifier.fillMaxWidth().padding(top = 8.dp), label = { Text(Copy.studio.start.word) },
                placeholder = { Text(Copy.studio.start.examples.substringBefore('\n'), color = paint.quiet) }, singleLine = true,
                keyboardOptions = KeyboardOptions(KeyboardCapitalization.None, autoCorrectEnabled = false, imeAction = ImeAction.Done),
            )
            Column(Modifier.selectableGroup().padding(vertical = 8.dp)) {
                for (one in Size.entries) {
                    val grid = if (one == Size.OTHER) null else Copy.studio.list.size(one.side, one.side)
                    Row(
                        Modifier.fillMaxWidth().selectable(one == size, role = Role.RadioButton) {
                            size = one
                            symmetry = one.symmetry
                        }.heightIn(min = 48.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        RadioButton(one == size, onClick = null)
                        Text(one.title, Modifier.padding(start = 12.dp).weight(1f), color = paint.ink, fontSize = 16.sp)
                        if (grid != null) Text(grid, color = paint.quiet, fontSize = 15.sp)
                    }
                }
            }
            if (size == Size.OTHER) {
                Side(words.cols, cols, paint) { cols = it }
                Side(words.rows, rows, paint) { rows = it }
            }
            SymmetryRow(symmetry, paint) { symmetry = it }
            Text(words.symmetryHint, color = paint.quiet, fontSize = 14.sp)
            if (hasFailed) Text(Copy.studio.list.failed, Modifier.padding(top = 8.dp), color = paint.trouble, fontSize = 14.sp)
            StudioButton(words.submit, paint, Modifier.fillMaxWidth().padding(top = 16.dp), isFilled = true, isEnabled = !isMaking, onClick = ::make)
        }
    }
}

/** The smallest and the largest a room plays. */
private val SIDES = 3f..25f

@Composable
private fun Side(name: String, value: Int, paint: StudioPaint, onValue: (Int) -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(name, Modifier.weight(0.32f), color = paint.ink, fontSize = 16.sp)
        Slider(
            value.toFloat(), { onValue(it.roundToInt()) }, Modifier.weight(0.56f).semantics { contentDescription = name }, valueRange = SIDES,
            steps = (SIDES.endInclusive - SIDES.start).toInt() - 1,
        )
        Text("$value", Modifier.weight(0.12f).padding(start = 8.dp), color = paint.ink, fontSize = 16.sp)
    }
}

@Composable
private fun SymmetryRow(symmetry: String, paint: StudioPaint, onChoose: (String) -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Text(Copy.studio.create.symmetry, Modifier.weight(1f), color = paint.ink, fontSize = 16.sp)
        SymmetryButton(symmetry, paint, onChoose)
    }
}
