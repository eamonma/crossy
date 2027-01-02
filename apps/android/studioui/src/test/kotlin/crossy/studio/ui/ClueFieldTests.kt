package crossy.studio.ui

import android.app.Application
import android.content.ComponentName
import android.os.SystemClock
import android.view.KeyEvent
import android.view.View
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputConnection
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.OutlinedTextField
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.text.input.TextFieldValue
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.studio.desk.DeskClues
import crossy.ui.CrossyTheme
import crossy.ui.GridGround
import crossy.ui.copy.CopyRuntime
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import kotlin.random.Random

/**
 * The clue field against a field with nothing behind it, each told the same by a keyboard: words still being composed, taken
 * back, put right a moment late, and keys that go round the keyboard. The desk answers whenever it does. Whatever a keyboard
 * makes of what was typed is the keyboard's, and the field is never to add to that.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ClueFieldTests {
    @get:Rule val compose = createEmptyComposeRule()

    @Before
    fun setUp() {
        val context = ApplicationProvider.getApplicationContext<Application>()
        CopyRuntime.install(context)
        shadowOf(context.packageManager).addActivityIfNotPresent(ComponentName(context, ComponentActivity::class.java))
    }

    /** A keyboard at a field: what it says, and what the field then has. */
    private abstract inner class Typing : AutoCloseable {
        protected val scenario: ActivityScenario<ComponentActivity> = ActivityScenario.launch(ComponentActivity::class.java)
        private lateinit var view: View
        private lateinit var keyboard: InputConnection
        abstract val text: String

        protected fun show(content: @androidx.compose.runtime.Composable () -> Unit) {
            scenario.onActivity { it.setContent { CrossyTheme(GridGround.STUDIO, content) } }
            compose.waitForIdle()
            scenario.onActivity { activity ->
                view = activity.currentFocus ?: activity.window.decorView.findFocus()
                keyboard = view.onCreateInputConnection(EditorInfo())!!
            }
        }

        fun say(what: Said): String {
            scenario.onActivity {
                when (what) {
                    is Said.Commit -> keyboard.commitText(what.text, 1)
                    is Said.Compose -> keyboard.setComposingText(what.text, 1)
                    is Said.Region -> keyboard.setComposingRegion(what.from, what.to)
                    Said.Finish -> keyboard.finishComposingText()
                    is Said.Delete -> keyboard.deleteSurroundingText(what.before, 0)
                    is Said.Key -> for (action in listOf(KeyEvent.ACTION_DOWN, KeyEvent.ACTION_UP)) {
                        view.dispatchKeyEvent(KeyEvent(SystemClock.uptimeMillis(), SystemClock.uptimeMillis(), action, what.code, 0))
                    }
                }
            }
            compose.waitForIdle()
            return text
        }

        override fun close() = scenario.close()
    }

    private sealed interface Said {
        data class Commit(val text: String) : Said
        data class Compose(val text: String) : Said
        data class Region(val from: Int, val to: Int) : Said
        data object Finish : Said
        data class Delete(val before: Int) : Said

        /** A key of a keyboard that is plugged in, or of a test. */
        data class Key(val code: Int) : Said
    }

    private inner class Plain : Typing() {
        private var value by mutableStateOf(TextFieldValue(""))
        override val text get() = value.text

        init {
            show {
                val focus = remember { FocusRequester() }
                LaunchedEffect(Unit) { focus.requestFocus() }
                OutlinedTextField(value, { value = it }, Modifier.focusRequester(focus), maxLines = 3)
            }
        }
    }

    private inner class Clue : Typing() {
        /** What the desk was told and has not answered. */
        val told = ArrayDeque<String>()
        private var answered by mutableStateOf("")
        override var text = ""
            private set

        init {
            show {
                ClueField(
                    "1 Across", "TRAIN", DeskClues.Field(answered, final = false, accepted = true, caret = null), StudioPaint(GridGround.STUDIO),
                    isWriting = true, onWrite = {}, onNext = {}, onLeave = {},
                    onText = {
                        text = it
                        told += it
                    },
                )
            }
        }

        fun answer(count: Int) {
            scenario.onActivity { repeat(minOf(count, told.size)) { answered = told.removeFirst() } }
            compose.waitForIdle()
        }
    }

    private fun play(name: String, script: List<Said>, chance: Random) = Plain().use { plain ->
        val last = listOf(Said.Finish, Said.Commit("!"))
        val (expected, after) = script.map(plain::say) to last.map(plain::say)
        Clue().use { clue ->
            script.forEachIndexed { i, said ->
                assertEquals("$name, at $i of $script", expected[i], clue.say(said))
                clue.answer(chance.nextInt(0, 4))
                assertEquals("$name, once the desk has answered, at $i of $script", expected[i], clue.text)
            }
            clue.answer(clue.told.size)
            // What the field shows, and not what it last said: another letter tells.
            assertEquals(name, after, last.map(clue::say))
        }
    }

    /** The keyboard has only just opened: a key it has not heard of goes by, and then it puts right what it thinks is there. */
    @Test
    fun aKeyboardThatComesLateIsNotAddedTo() {
        val (i, t) = Said.Key(KeyEvent.KEYCODE_I) to Said.Key(KeyEvent.KEYCODE_T)
        play("keys, then the first of them composed", listOf(i, t, Said.Region(0, 1), Said.Compose("I'm"), Said.Finish), Random(1))
        play("composed, and a key in the middle", listOf(Said.Compose("I"), t, Said.Commit("It "), Said.Compose("ru"), Said.Commit("runs ")), Random(2))
        play("put right at the space", listOf(Said.Compose("I"), Said.Compose("It"), Said.Commit("I'm "), Said.Compose("r"), Said.Commit("runs")), Random(3))
    }

    @Test
    fun whateverAKeyboardSaysTheFieldHasThatAndNoMore() {
        for (seed in 1..25) {
            val chance = Random(seed)
            val script = List(14) {
                when (chance.nextInt(8)) {
                    0 -> Said.Commit(listOf("It ", "runs", " on", "rails ").random(chance))
                    1, 2, 3 -> Said.Compose("running".take(chance.nextInt(1, 8)))
                    4 -> chance.nextInt(0, 4).let { from -> Said.Region(from, from + chance.nextInt(0, 4)) }
                    5 -> Said.Finish
                    6 -> Said.Delete(chance.nextInt(1, 3))
                    else -> Said.Key(KeyEvent.KEYCODE_A + chance.nextInt(0, 26))
                }
            }
            play("seed $seed", script, chance)
        }
    }
}
