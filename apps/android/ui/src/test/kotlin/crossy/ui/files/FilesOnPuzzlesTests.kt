// Open a file on Puzzles, on the real page: what is said of the files stays in sight while the page goes to their puzzle,
// wherever in the list that is.

package crossy.ui.files

import android.content.ComponentName
import android.os.Looper
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.protocol.APIErrorCode
import crossy.protocol.PuzzleFeatures
import crossy.protocol.PuzzleSummary
import crossy.ui.PuzzlesScreen
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.currentGround
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w360dp-h640dp-xhdpi")
class FilesOnPuzzlesTests {
    @get:Rule val page = createEmptyComposeRule()
    private var scenario: ActivityScenario<ComponentActivity>? = null

    private val answers = ArrayDeque<CompletableDeferred<FileAnswer>>()
    private val port = object : PuzzleFilesPort {
        override suspend fun add(body: ByteArray): FileAnswer = CompletableDeferred<FileAnswer>().also(answers::add).await()
    }
    private val shelf = object : FileShelf {
        override fun all() = emptyList<KeptPuzzleFile>()
        override suspend fun keep(kept: KeptPuzzleFile) = Unit
        override suspend fun drop(id: String) = Unit
    }
    private val files = PuzzleFilesModel(port, shelf, CoroutineScope(Dispatchers.Main), packing = Dispatchers.Main)
    private val focusId = mutableStateOf<String?>(null)
    private var opened = 0

    @Before
    fun draw() {
        EnglishCopy.install()
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        shadowOf(context.packageManager).addActivityIfNotPresent(ComponentName(context, ComponentActivity::class.java))
        files.account("ana")
        val puzzles = (0 until 30).map {
            PuzzleSummary("p-$it", "2027-01-01T00:00:00.000Z", 5, 5, PuzzleFeatures(rebus = false, circles = false, shadedCircles = false), "Puzzle $it", null)
        }
        scenario = ActivityScenario.launch(ComponentActivity::class.java).onActivity { activity ->
            activity.setContent {
                PuzzlesScreen(
                    puzzles = puzzles, ground = currentGround(), isLoading = false, isRefreshing = false, error = null, startingId = null,
                    startFailures = emptyMap(), onStart = {}, onRefresh = {}, onLoadMore = {}, onCreate = {}, focusId = focusId.value,
                    files = FilesOnPage(files) { opened += 1 },
                )
            }
        }
    }

    @After
    fun close() {
        scenario?.close()
    }

    private fun open(vararg names: String) {
        files.open(names.map { LentFile { FileRead.Whole(PuzzleFile(it, "{}".toByteArray())) } })
        shadowOf(Looper.getMainLooper()).idle()
        page.waitForIdle()
    }
    private fun answer(with: FileAnswer) {
        answers.removeFirst().complete(with)
        shadowOf(Looper.getMainLooper()).idle()
        page.waitForIdle()
    }

    @Test
    fun theRowBringsTheChooser_andSaysWhatIsBeingAdded() {
        page.onNodeWithText(Copy.create.add.openFile).performClick()
        assertEquals(1, opened)
        open("a.json", "b.json")
        page.onNodeWithText(Copy.create.add.addingMany(number = 1, count = 2)).assertIsDisplayed()
        page.onNodeWithContentDescription(Copy.create.add.stop).performClick()
        page.onNodeWithText(Copy.create.add.openFile).assertIsDisplayed()
    }

    @Test
    fun whatIsSaidOfTheFiles_staysInSight_whileThePageGoesToItsPuzzle() {
        open("a.json")
        answer(addedPuzzle("p-0", leftOut = listOf("shades")))
        focusId.value = "p-0"
        page.waitForIdle()
        page.onNodeWithText("a.json", useUnmergedTree = true).assertIsDisplayed()
        page.onNodeWithText("Puzzle 0").assertIsDisplayed()
        page.onNodeWithContentDescription(Copy.create.add.closeFiles).performClick()
        page.onNodeWithText("a.json", useUnmergedTree = true).assertDoesNotExist()
    }

    @Test
    fun aFileThatWasNotAdded_isReadBeforeItsNeighboursPuzzleIsGoneTo() {
        focusId.value = "p-25"
        page.waitUntil { runCatching { page.onNodeWithText("Puzzle 25").assertIsDisplayed() }.isSuccess }
        open("a.json", "b.json")
        answer(FileAnswer.Refused(FileRefusal.Server(APIErrorCode.DIAGRAMLESS)))
        answer(addedPuzzle("p-20"))
        focusId.value = "p-20"
        page.waitForIdle()
        page.onNodeWithText("a.json", useUnmergedTree = true).assertIsDisplayed()
    }

    @Test
    fun aPuzzleFarDownTheListIsGoneTo() {
        focusId.value = "p-25"
        page.waitUntil { runCatching { page.onNodeWithText("Puzzle 25").assertIsDisplayed() }.isSuccess }
    }
}
