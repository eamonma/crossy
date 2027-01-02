package crossy.studio.ui

import android.app.Application
import android.content.ComponentName
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isFocused
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.test.click
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.studio.account.Hurdle
import crossy.studio.account.NoAnswer
import crossy.studio.account.PublishStep
import crossy.studio.account.PublishStop
import crossy.studio.account.PublishView
import crossy.studio.account.PublishedEdition
import crossy.studio.account.PublishingState
import crossy.studio.account.Refusal
import crossy.studio.account.Room
import crossy.studio.account.RoomState
import crossy.studio.account.Waits
import crossy.studio.desk.DeskAutofill
import crossy.studio.desk.DeskReview
import crossy.studio.desk.DeskState
import crossy.studio.desk.DeskStep
import crossy.studio.desk.NodeHost
import crossy.ui.CrossyTheme
import crossy.ui.GridGround
import crossy.ui.copy.Copy
import crossy.ui.copy.CopyRuntime
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** What a screen reader has to say, top to bottom, each thing once; and what stands clear of what. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w411dp-h891dp")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ReadAloudTests {
    @get:Rule val compose = createEmptyComposeRule()
    @get:Rule val folder = TemporaryFolder()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default.limitedParallelism(1))
    private val paint = StudioPaint(GridGround.STUDIO)
    private var scenario: ActivityScenario<ComponentActivity>? = null

    @Before
    fun setUp() {
        val context = ApplicationProvider.getApplicationContext<Application>()
        CopyRuntime.install(context)
        shadowOf(context.packageManager).addActivityIfNotPresent(ComponentName(context, ComponentActivity::class.java))
    }

    @After
    fun tearDown() {
        scenario?.close()
        scope.cancel()
    }

    private fun home(words: List<String> = emptyList()) = TestHome(folder.newFolder(), scope, NodeHost(), words).start()
    private fun <T> inTurn(run: suspend () -> T): T = runBlocking { withContext(scope.coroutineContext) { run() } }

    private fun show(content: @Composable () -> Unit) {
        scenario?.close()
        scenario = ActivityScenario.launch(ComponentActivity::class.java).apply { onActivity { it.setContent { CrossyTheme(GridGround.STUDIO, content) } } }
        compose.waitForIdle()
    }

    private class Spoken(val words: String, val does: String?, val holds: String?, val isHeading: Boolean, val isPressed: Boolean, val at: Rect)

    /** Every stop a screen reader makes. */
    private fun spoken(): List<Spoken> {
        fun under(node: SemanticsNode): List<SemanticsNode> = listOf(node) + node.children.flatMap(::under)
        return under(compose.onRoot().fetchSemanticsNode()).filter { it.layoutInfo.isPlaced }.mapNotNull { node ->
            val own = node.config
            val words = own.getOrNull(SemanticsProperties.ContentDescription) ?: own.getOrNull(SemanticsProperties.Text)?.map { it.text } ?: return@mapNotNull null
            Spoken(
                words.joinToString(", "), own.getOrNull(SemanticsActions.OnClick)?.label, own.getOrNull(SemanticsActions.OnLongClick)?.label,
                SemanticsProperties.Heading in own, SemanticsActions.OnClick in own, node.boundsInRoot,
            )
        }.sortedWith(compareBy({ it.at.center.y }, { it.at.left }))
    }

    /** A 3 by 3 with one word typed, and what its desk says. */
    private fun fill(word: String, after: suspend (StudioPuzzle) -> DeskState): DeskState = inTurn {
        val home = home(listOf("CAT", "ORE", "WET", "COW", "ARE", "TET"))
        val puzzle = home.openNow(home.create(TestHome.MINI.copy(rows = 3, cols = 3)))
        puzzle.go(DeskStep.FILL)
        puzzle.until("the words are read") { it.autofill?.words?.status == DeskAutofill.Words.Status.READY }
        if (word.isNotEmpty()) puzzle.type(word)
        after(puzzle)
    }

    @Test
    fun aWordAndWhatItDoesAreOneStop() {
        val state = fill("C") { puzzle -> puzzle.until("its words are known") { it.words?.list?.size == 2 && it.words!!.list.all { one -> one.works != null } } }
        show { WordList(state, paint, {}, Modifier, onClose = {}) }
        val said = spoken()
        assertEquals("Words that fit 1 Across" to true, said[0].run { words to isHeading })
        assertEquals(listOf("2 words fit", "Done"), said.slice(1..2).map { it.words })
        val (first, second) = said.drop(3)
        assertEquals(5, said.size)
        for (one in listOf(first, second)) {
            val word = one.words.substringBefore(',')
            assertTrue(one.words, one.words.startsWith("$word, Score 60"))
            assertEquals("Use $word" to "Exclude $word", one.does to one.holds)
        }
    }

    @Test
    fun aFixIsOneStopAndSaysWhatUseFixDoes() {
        val state = fill("XQZ") { puzzle ->
            puzzle.run("autofill.grid")
            puzzle.until("there is a fix") { it.autofill?.fixes?.list?.isNotEmpty() == true }
        }
        show { WordList(state, paint, {}, Modifier, onClose = null) }
        val fix = state.autofill!!.fixes.list.first()
        val stop = spoken().single { fix.text in it.words }
        assertEquals(listOfNotNull(fix.text, fix.cost.ifEmpty { null }, "Use fix").joinToString(", "), stop.words)
        assertEquals("why comes before the fixes", 1, spoken().count { it.words == state.whyStuck && it.at.top < stop.at.top })
    }

    /** The count of words keeps to the margin the words have, with Done beside it and without. */
    @Test
    fun theCountKeepsTheMargin() {
        val state = fill("") { puzzle -> puzzle.until("its words are known") { it.words?.heading != null } }
        show { WordList(state, paint, {}, Modifier, onClose = null) }
        val (density, wide) = compose.density.density to compose.onRoot().fetchSemanticsNode().size.width
        val count = compose.onNodeWithText(state.words!!.heading!!, useUnmergedTree = true).fetchSemanticsNode().boundsInRoot
        assertEquals(wide - 16 * density, count.right, density)
    }

    @Test
    fun restoreNamesItsPuzzle() {
        val home = inTurn { home().also { home -> home.remove(home.create(TestHome.MINI)) } }
        show { RecentlyDeleted(home, paint) {} }
        compose.waitUntil(WAIT) { spoken().any { "Restore" in it.words } }
        val said = spoken().map { it.words }
        assertTrue("$said", "Restore Untitled" in said)
        assertFalse("$said", "Restore" in said)
        assertTrue("$said", said.indexOf("Recently deleted") < said.indexOf("Restore Untitled"))
    }

    /** To sign in again comes before the puzzles that wait for that, and what a puzzle waits for is read with its name. */
    @Test
    fun whatAnAccountLacksIsReadWithThePuzzle_andSigningInComesFirst_INV11() {
        val phone = TestHome(folder.newFolder(), scope, NodeHost(), emptyList()).apply { unanswered = NoAnswer.NotSignedIn }
        val home = inTurn {
            phone.signIn("me")
            phone.door.enter().also { home ->
                home.create(TestHome.MINI)
                home.until("it waits") { it.kept.singleOrNull()?.waits == Waits.SIGN_IN }
            }
        }
        var pressed = 0
        show { PuzzleList(home, paint, {}, {}, { pressed += 1 }, {}) }
        val said = spoken().map { it.words }
        val (why, button, puzzle) = listOf(Copy.studio.account.signIn, "Sign in", "Untitled, 5 × 5, 0% filled, Changes not in your account yet").map(said::indexOf)
        assertTrue("$said", why in 0 until button && button < puzzle)
        compose.onNodeWithText("Sign in").performClick()
        assertEquals(1, pressed)
    }

    private val everything = listOf(
        AccountSays.Clash, AccountSays.KeptApart("copy"), AccountSays.Offline, AccountSays.OnlyHere, AccountSays.SignIn, AccountSays.Deleted, AccountSays.Gone,
        AccountSays.TooNew, AccountSays.Refused(Refusal.TOO_LARGE), AccountSays.Refused(Refusal.TOO_MANY), AccountSays.Refused(Refusal.OTHER),
    )

    /** A small phone and a large one, each with the grid the layout gives it. */
    private fun onGrids(check: (size: String, high: Int) -> Unit) {
        for ((wide, tall) in listOf(360 to 640, 360 to 780, 411 to 891)) for (font in listOf(1f, 1.3f, 2f)) {
            RuntimeEnvironment.setQualifiers("w${wide}dp-h${tall}dp")
            RuntimeEnvironment.setFontScale(font)
            check("$wide by $tall, text at $font", StudioLayout.of(wide.toFloat(), tall.toFloat(), ScreenInsets(top = 24f, bottom = 24f), font).withSign(font).grid.height.toInt())
        }
    }

    /** Nobody asked for these words, so the grid stays in sight. A screen reader has all of them either way. */
    @Test
    fun whatIsSaidCoversNoMoreThanAThirdOfTheGrid_untilSomebodyAsksForAllOfIt() = onGrids { size, high ->
        for (says in everything) {
            var notice by mutableStateOf(AccountNotice(says))
            show {
                GridAndNotice(notice, paint, AccountWays({}, {}, {}, {}, {}), { notice = notice.copy(inFull = true) }, {}, Modifier.height(high.dp)) {
                    Box(Modifier.fillMaxSize().semantics { contentDescription = "the grid" })
                }
            }
            fun seen() = compose.onNodeWithContentDescription("the grid").fetchSemanticsNode().size.height / compose.density.density
            // Two lines and a button are 80 dp, which is more than a third of the lowest of these grids.
            val (most, words) = maxOf(high / 3f, 80f) to spoken().map { it.words }
            assertTrue("$size: $says leaves ${seen()} of $high", high - seen() <= most + 1)
            assertTrue("$size: $words", "Dismiss" in words)
            val stop = spoken().first { it.words != "the grid" && it.words != "Dismiss" }
            if (stop.does != null || stop.at.height < high / 3f) compose.onRoot().performTouchInput { click(stop.at.center) }
            compose.waitForIdle()
            assertTrue("$size: ${spoken().map { it.words }}", spoken().any { it.words == stop.words })
        }
    }

    @Test
    fun whatIsSaidHasItsWayAndAWayToPutItAside_shortAndInFull() {
        val did = mutableListOf<String>()
        val ways = AccountWays({ did += "sign in" }, { did += "restore" }, { did += "save" }, { did += "again" }, { did += it })
        for (font in listOf(1f, 2f)) for ((says, words) in listOf(
            AccountSays.SignIn to "Sign in", AccountSays.Deleted to "Restore puzzle", AccountSays.Gone to "Save to your account",
            AccountSays.OnlyHere to "Save to your account", AccountSays.Refused(Refusal.TOO_MANY) to "Try again", AccountSays.KeptApart("copy") to "Open your version",
        )) {
            RuntimeEnvironment.setFontScale(font)
            did.clear()
            show { GridAndNotice(AccountNotice(says), paint, ways, {}, { did += "put aside" }, Modifier.height(260.dp)) { Box(Modifier) } }
            val said = spoken().map { it.words }
            assertEquals("$said", 3, said.size)
            assertTrue("$said", words in said && "Dismiss" in said)
            compose.onNodeWithContentDescription(words).performClick()
            assertEquals("put aside", did.first())
            assertEquals(2, did.size)
        }
    }

    // MARK: Review

    private val edition = PublishedEdition(1, "z", 1, publishedAt = 0, withdrawnAt = null)
    private val toDo = DeskReview(
        ready = false, heading = "Not ready to publish", toDo = "3 things to do first.",
        list = listOf(
            row("empty", DeskReview.Kind.TO_FINISH, "2 squares are empty.", DeskStep.FILL), row("TITLE_MISSING", DeskReview.Kind.TO_FINISH, "The puzzle needs a title.", DeskStep.REVIEW),
            row("look", DeskReview.Kind.ERROR, "The ending takes 40 seconds.", DeskStep.REVIEW), row("twice", DeskReview.Kind.WARNING, "CAT is in the grid twice.", DeskStep.FILL),
        ),
        clues = null,
    )
    private val ready = DeskReview(ready = true, heading = "Ready to publish", toDo = null, list = emptyList(), clues = null)
    private fun row(id: String, kind: DeskReview.Kind, text: String, about: DeskStep) =
        DeskReview.Row(id, kind, text, advice = null, about, places = if (about == DeskStep.REVIEW) emptyList() else listOf(DeskReview.Place(0)), ignored = false)

    private fun showReview(review: DeskReview, view: PublishView, publishing: PublishingState = PublishingState(), lines: PuzzleLines = PuzzleLines("Pets", "Mara", "", false), did: MutableList<String> = mutableListOf()) {
        val account = AccountWays({ did += "sign in" }, { did += "restore" }, { did += "save" }, {}, {})
        val ways = ReviewWays({ did += "press" }, { did += it.id }, {}, { did += "publish" }, { did += "withdraw" }, { did += "start" }, { did += it.gameId }, { did += it.code }, account)
        show { ReviewStep(review, lines, view, publishing, now = 120_000, said = null, paint, isTyping = false, ways) }
    }

    /** What to do comes before the press, and there is no press until that is done. */
    @Test
    fun whatThereIsToDoIsReadFirst_andPublishIsNotOfferedUntilItIsDone() {
        val did = mutableListOf<String>()
        showReview(toDo, PublishView.NotReady(emptyList()), lines = PuzzleLines("", "", "", false), did = did)
        val said = spoken().map { it.words }
        val order = listOf("Not ready to publish", "3 things to do first.", "The ending takes 40 seconds.", "2 squares are empty.", "The puzzle needs a title.", "CAT is in the grid twice.").map(said::indexOf)
        assertEquals("$said", order.sorted(), order)
        assertTrue("$said", order.first() == 0 && said.any { "Needed to publish" in it })
        assertFalse("$said", "Publish puzzle" in said)
        assertNull("a look is put right elsewhere", spoken().single { it.words == "The ending takes 40 seconds." }.takeIf { it.isPressed })
        compose.onNodeWithText("2 squares are empty.").performClick()
        compose.onNodeWithText("The puzzle needs a title.").performClick()
        compose.waitUntil(WAIT) { compose.onAllNodes(isFocused()).fetchSemanticsNodes().isNotEmpty() }
        compose.onNode(isFocused()).assertTextContains("Title")
        assertEquals(listOf("empty"), did)
    }

    /** The desk answers a moment after the step is on screen, and what it says stands over what is there. */
    @Test
    fun whatThereIsToDoIsInSight_thoughItComesAfterTheFields() {
        RuntimeEnvironment.setQualifiers("w360dp-h400dp")
        var review by mutableStateOf<DeskReview?>(null)
        show {
            ReviewStep(
                review, PuzzleLines("", "", "", false), PublishView.NotReady(emptyList()), PublishingState(), now = 0, said = null, paint, isTyping = false,
                ReviewWays({}, {}, {}, {}, {}, {}, {}, {}, AccountWays({}, {}, {}, {}, {})),
            )
        }
        review = toDo
        compose.waitUntil(WAIT) { spoken().any { it.words == "The ending takes 40 seconds." } }
    }

    /** The desk knows errors the phone does not, such as those of a look. */
    @Test
    fun thePressIsNeverOfferedForWhatTheDeskCallsNotReady() {
        for (view in listOf(PublishView.Ready, PublishView.Changed(edition, emptyList()), PublishView.Withdrawn(edition.copy(withdrawnAt = 1), emptyList()))) {
            showReview(toDo, view)
            assertFalse("$view", spoken().any { it.words.startsWith("Publish") && it.isPressed })
        }
    }

    @Test
    fun aNameFromAFileHasItsSwitchUnderTheByline() {
        val did = mutableListOf<String>()
        showReview(toDo, PublishView.NotReady(emptyList()), lines = PuzzleLines("Pets", "Ada Vale", "", hasNameFromFile = true), did = did)
        compose.onNodeWithText("I made the puzzle, alone or with others").performClick()
        assertEquals(listOf("press"), did)
    }

    /** Each thing that stands in the way has words, and the one button that gets over it. */
    @Test
    fun everyHurdleAndEveryStopHasWords() {
        val buttons = mapOf(
            Hurdle.SIGNED_OUT to "Sign in", Hurdle.SIGN_IN_AGAIN to "Sign in", Hurdle.HERE to "Save to your account", Hurdle.DELETED to "Restore puzzle",
        )
        for (hurdle in Hurdle.entries) {
            showReview(ready, PublishView.Cannot(hurdle))
            val said = spoken()
            assertEquals("$hurdle", "Ready to publish", said.first().words)
            assertTrue("$hurdle", said[1].words.length > 15)
            assertEquals("$hurdle", listOfNotNull(buttons[hurdle]), said.filter { it.isPressed && it.at.bottom > said.maxOf { one -> one.at.bottom } - 1 }.map { it.words }.filter { it in buttons.values })
        }
        for (stop in listOf(PublishStop.Clash, PublishStop.MovedOn, PublishStop.NotReady, PublishStop.TooOften, PublishStop.NoRoom)) {
            showReview(ready, PublishView.Ready, PublishingState(stop = stop))
            assertTrue("$stop", stop.words in spoken().map { it.words })
        }
    }

    @Test
    fun aPressThatWaitsSaysWhy_andOffersNoSecondPress() {
        showReview(ready, PublishView.Busy(PublishStep.SENT), PublishingState(publishing = PublishStep.SENT, trouble = NoAnswer.Offline()))
        val said = spoken().map { it.words }
        assertEquals(listOf("Publishing…", "You're offline. Publishing finishes by itself when you're back online."), said.take(2))
        assertFalse("$said", "Publish puzzle" in said)
    }

    @Test
    fun onceItIsPublishedTheRoomComesNext_thenItsLink_andTheNextEditionWhenSomethingChanged() {
        val did = mutableListOf<String>()
        showReview(ready, PublishView.Published(edition), PublishingState(room = RoomState.None), did = did)
        assertEquals("Published 2 minutes ago", spoken().first().words)
        compose.onNodeWithText("Start a room").performClick()
        val open = PublishingState(room = RoomState.Open(Room("g1", "CODE")))
        showReview(ready, PublishView.Published(edition), open, did = did)
        for (button in listOf("Open the room", "Share link", "Start another room")) compose.onNodeWithText(button).performClick()
        showReview(ready, PublishView.Changed(edition, emptyList()), open, did = did)
        for (button in listOf("Publish the changes", "Open the room")) compose.onNodeWithText(button).performClick()
        assertEquals(listOf("start", "g1", "CODE", "start", "publish", "g1"), did)
    }

    /** The last puzzle goes, and the words of the empty list, the bar that says so and the way to what was deleted share the screen. */
    @Test
    fun theEmptyListsWordsKeepClearOfTheBar() {
        for (size in listOf("w360dp-h640dp", "w411dp-h891dp", "w891dp-h411dp-land", "w673dp-h841dp", "w841dp-h673dp-land")) for (font in listOf(1f, 2f)) {
            RuntimeEnvironment.setQualifiers(size)
            RuntimeEnvironment.setFontScale(font)
            val home = inTurn { home().also { it.create(TestHome.MINI) } }
            show { PuzzleList(home, paint, {}, {}, {}, {}) }
            compose.waitUntil(WAIT) { spoken().any { it.words.startsWith("Options for") } }
            compose.onNodeWithContentDescription("Options for Untitled").performClick()
            compose.onNodeWithText(Copy.studio.list.delete).performClick()
            compose.waitUntil(WAIT) { compose.onAllNodes(hasText("Untitled was deleted.")).fetchSemanticsNodes().isNotEmpty() && spoken().any { "Recently deleted" in it.words } }
            // The two shelves are read one after the other, and a puzzle on its way is on both for a moment.
            compose.waitUntil(WAIT) { home.listing.value.kept.isEmpty() && spoken().none { it.words.startsWith("Options for") } }
            compose.waitForIdle()
            val said = spoken()
            fun at(words: String) = said.firstOrNull { words in it.words }?.at
            val bar = listOfNotNull(at("was deleted"), at("Undo")).reduce { a, b -> Rect(minOf(a.left, b.left), minOf(a.top, b.top), maxOf(a.right, b.right), maxOf(a.bottom, b.bottom)) }
            val wide = Rect(0f, bar.top, Float.MAX_VALUE, bar.bottom)
            val words = listOfNotNull(at(Copy.studioPhone.list.empty), at(Copy.studio.start.word))
            if (size != "w891dp-h411dp-land") assertEquals("$size $font", 2, words.size)
            for (one in words) {
                assertFalse("$size at $font: $one under the bar $bar", one.overlaps(wide))
                assertFalse("$size at $font: $one over Recently deleted", one.overlaps(at("Recently deleted")!!))
            }
        }
    }

    private companion object {
        const val WAIT = 20_000L
    }
}
