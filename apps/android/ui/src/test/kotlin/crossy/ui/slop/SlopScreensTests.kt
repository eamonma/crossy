// Slop's way in, the poster and the link's sheet, as they are read and pressed. What each says is SlopModelsTests',
// and how the prompt is set is SlopPosterTests'. Robolectric drives Compose on the JVM.

package crossy.ui.slop

import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.getValue
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextClearance
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.Density
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import crossy.design.Theme
import crossy.protocol.APIErrorCode
import crossy.protocol.JoinedSlop
import crossy.protocol.SlopAsking
import crossy.protocol.SlopLevel
import crossy.protocol.SlopLinkView
import crossy.protocol.SlopState
import crossy.protocol.SlopTry
import crossy.ui.CrossyTheme
import crossy.ui.GridGround
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import crossy.ui.crews.CrewLinkSignIn
import crossy.ui.crews.CrewsAnswer
import crossy.ui.crews.CrewsModel
import crossy.ui.crews.CrewsStandIn
import crossy.ui.crews.Sample
import crossy.ui.plan.PlanMade
import crossy.ui.plan.PlanModel
import crossy.ui.plan.PlanStandIn
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w411dp-h914dp-420dpi")
class SlopScreensTests {
    @get:Rule val compose = createEmptyComposeRule()

    private val server = SlopStandIn()
    private val plans = PlanStandIn()
    private val crews = CrewsStandIn()
    private val scope = CoroutineScope(Dispatchers.Main)
    private var scenario: ActivityScenario<ComponentActivity>? = null
    private val went = ArrayList<String>()

    @Before
    fun setUp() {
        EnglishCopy.install()
        val context = ApplicationProvider.getApplicationContext<android.app.Application>()
        android.provider.Settings.Global.putFloat(
            context.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 0f,
        )
        shadowOf(context.packageManager).addActivityIfNotPresent(android.content.ComponentName(context, ComponentActivity::class.java))
        plans.answer = PlanMade.usage(left = 1)
    }

    @After
    fun tearDown() {
        scenario?.close()
        scope.cancel()
    }

    private fun show(fontScale: Float = 1f, content: @Composable () -> Unit) {
        scenario = ActivityScenario.launch(ComponentActivity::class.java)
        scenario!!.onActivity { activity ->
            activity.setContent {
                val density = LocalDensity.current
                CompositionLocalProvider(LocalDensity provides Density(density.density, fontScale)) {
                    CrossyTheme(GridGround(Theme.studio, isDark = false)) { content() }
                }
            }
        }
        compose.waitForIdle()
    }

    /** The poster is on the screen. Not, and somebody is looking at something else. */
    private var isAsking by mutableStateOf(true)

    private fun showAsking(vararg crewIds: String, from: String? = null, fontScale: Float = 1f): SlopModel {
        crews.crewList = CrewsAnswer.Got(crewIds.map { Sample.crew(it, name = "$it crew") })
        val slop = SlopModel(server, scope).apply { account("priya", listOf("slop")) }
        val known = CrewsModel(crews, scope).apply { account("priya", listOf("crews")) }
        val plan = PlanModel(plans, scope).apply { account("priya", listOf("slop"), isGuest = false) }
        val prompt = SlopPrompt(slop, known, from)
        show(fontScale) {
            if (isAsking) SlopAskScreen(prompt, plan, onRoom = { went += "room $it" }, onPlan = { went += "plan" }, onBack = { went += "back" })
        }
        return slop
    }

    private val prompt get() = compose.onNodeWithContentDescription(Copy.slop.ask.words, substring = true)
    private val make get() = compose.onNodeWithText(Copy.slop.ask.make)
    private fun systemBack() = scenario!!.onActivity { it.onBackPressedDispatcher.onBackPressed() }.also { compose.waitForIdle() }

    // MARK: The poster

    /** The metal is drawn in the field's own box, so a box shorter than its row cuts the letters' feet off. */
    @Test
    fun aRowOfThePrompt_isNeverCut_howeverItWasTyped() {
        showAsking()
        for (letter in "ham and a sea") {
            prompt.performTextInput(letter.toString())
            compose.waitForIdle()
            val laid = ArrayList<TextLayoutResult>()
            prompt.performSemanticsAction(SemanticsActions.GetTextLayoutResult) { it(laid) }
            val words = laid.single().layoutInput.text.text
            assertEquals(words, laid.single().multiParagraph.height, prompt.fetchSemanticsNode().size.height.toFloat(), 1.5f)
        }
    }

    /** It is said to be an example, it is not what was typed, and it is gone at the first letter. */
    @Test
    fun theEmptyPosterHasAnExample_untilTheFirstLetter() {
        showAsking()
        fun said() = prompt.fetchSemanticsNode().config[SemanticsProperties.ContentDescription].single()
        val label = Copy.slop.ask.words
        assertTrue(said(), said() in SlopExamples.all.map { "$label ${Copy.slop.ask.exampleSaid(words = SlopWords.typeset(it))}" })
        assertEquals("", prompt.fetchSemanticsNode().config[SemanticsProperties.EditableText].text)
        compose.onNodeWithText(Copy.slop.ask.next).assertIsNotEnabled()
        prompt.performImeAction()
        make.assertDoesNotExist()
        prompt.performTextInput("h")
        assertEquals(label, said())
        compose.onNodeWithText(Copy.slop.ask.next).assertIsEnabled()
        prompt.performTextClearance()
        assertTrue(said(), said() != label)
    }

    @Test
    fun wordsThenNextThenMake_leadsIntoTheWaitingRoom() {
        server.asks = SlopAnswer.Got(SlopMade.wait(SlopState.QUEUED))
        showAsking()
        compose.onNodeWithText(Copy.slop.ask.about).assertIsDisplayed()
        compose.onNodeWithText(Copy.slop.ask.next).assertIsNotEnabled()
        prompt.performTextInput("a pigeon's five year plan")
        compose.onNodeWithText(Copy.slop.ask.next).assertIsEnabled().performClick()
        compose.onNodeWithText(Copy.slop.ask.next).assertDoesNotExist()
        make.performClick()
        compose.waitForIdle()
        val sent = server.asked.single()
        assertEquals(listOf("a pigeon's five year plan", 9, SlopLevel.MEDIUM, false, null), listOf(sent.words, sent.size, sent.level, sent.keepsWords, sent.crewId))
        assertEquals(listOf("room w1"), went)
    }

    @Test
    fun whatIsTypedAndChosen_isThereAfterALookAtThePlan() {
        showAsking()
        prompt.performTextInput("shrimp law")
        prompt.performImeAction()
        isAsking = false
        compose.waitForIdle()
        make.assertDoesNotExist()
        isAsking = true
        compose.waitForIdle()
        make.performClick()
        compose.waitForIdle()
        assertEquals("shrimp law", server.asked.single().words)
    }

    /** The promise is dealt with the prompt, so the poster they come back to is the poster they left. */
    @Test
    fun thePosterMakesTheSamePromise_afterALookAtThePlan() {
        showAsking()
        val left = picture()
        repeat(3) {
            isAsking = false
            compose.waitForIdle()
            isAsking = true
            compose.waitForIdle()
            assertTrue("another promise", left.sameAs(picture()))
        }
    }

    /** What the top half shows, over the prompt and its caret. */
    private fun picture(): android.graphics.Bitmap {
        var shown: android.graphics.Bitmap? = null
        scenario!!.onActivity {
            val view = it.findViewById<android.view.ViewGroup>(android.R.id.content).getChildAt(0)
            shown = android.graphics.Bitmap.createBitmap(view.width, view.height / 3, android.graphics.Bitmap.Config.ARGB_8888)
                .also { b -> view.draw(android.graphics.Canvas(b)) }
        }
        return shown!!
    }

    @Test
    fun theKeyboardsOwnNextLeadsOn_andBackComesBackToTheWords() {
        showAsking()
        prompt.performTextInput("shrimp law")
        prompt.performImeAction()
        make.assertIsDisplayed()
        systemBack()
        make.assertDoesNotExist()
        compose.onNodeWithText(Copy.slop.ask.next).assertIsDisplayed()
        assertEquals(emptyList<String>(), went)
        compose.onNodeWithContentDescription(Copy.settings.back).performClick()
        assertEquals(listOf("back"), went)
    }

    @Test
    fun sizeDifficultyAndWhoReadsTheWordsAreChosenUnderThePoster() {
        server.asks = SlopAnswer.Got(SlopMade.wait(SlopState.QUEUED))
        showAsking()
        prompt.performTextInput("shrimp law")
        prompt.performImeAction()
        compose.onNodeWithContentDescription(Copy.slop.ask.who).assertDoesNotExist()
        compose.onNodeWithContentDescription(Copy.slop.ask.size).performClick()
        compose.onNodeWithText("15 × 15").performClick()
        compose.onNodeWithContentDescription(Copy.slop.ask.level).performClick()
        compose.onNodeWithText(Copy.slop.ask.hard).performClick()
        compose.onNodeWithText(Copy.slop.ask.show).assertIsOn().performClick().assertIsOff()
        make.performClick()
        compose.waitForIdle()
        val sent = server.asked.single()
        assertEquals(listOf(15, SlopLevel.HARD, true), listOf(sent.size, sent.level, sent.keepsWords))
    }

    /** A crew's people are each told, so only a crew whose name is on the screen is asked. */
    @Test
    fun aCrewIsChosenByName_andTheSwitchSaysTheCrew() {
        server.asks = SlopAnswer.Got(SlopMade.wait(SlopState.QUEUED))
        showAsking("Sunday", "Lunch", from = "Lunch")
        prompt.performTextInput("shrimp law")
        prompt.performImeAction()
        compose.onNodeWithText(Copy.slop.ask.showTo(crew = "Lunch crew")).assertIsOn()
        val who = compose.onNodeWithContentDescription(Copy.slop.ask.who)
        assertEquals("Lunch crew", who.fetchSemanticsNode().config[SemanticsProperties.StateDescription])
        who.performClick()
        compose.onNode(hasText(Copy.slop.ask.justMeNote)).assertIsDisplayed()
        compose.onNodeWithText("Sunday crew").performClick()
        compose.onNodeWithText(Copy.slop.ask.showTo(crew = "Sunday crew")).assertIsDisplayed()
        make.performClick()
        compose.waitForIdle()
        assertEquals("Sunday", server.asked.single().crewId)
    }

    @Test
    fun whyNothingWasAskedIsSaid_andMakeCanBePressedAgain() {
        showAsking()
        prompt.performTextInput("shrimp law")
        prompt.performImeAction()
        make.performClick()
        compose.waitForIdle()
        compose.onNodeWithText(Copy.common.errors.network).assertIsDisplayed()
        make.assertIsEnabled()
        assertEquals(emptyList<String>(), went)
    }

    @Test
    fun withNoneLeftNothingCanBeTyped_andThePlanIsAPressAway() {
        server.standing = SlopAnswer.Got(SlopAsking(can = false, why = "dayFull", nextAt = "2999-01-01T00:00:00.000Z", left = 0))
        plans.answer = PlanMade.usage(left = 0)
        showAsking()
        prompt.assertIsNotEnabled()
        assertEquals(listOf(Copy.slop.ask.words), prompt.fetchSemanticsNode().config[SemanticsProperties.ContentDescription])
        compose.onNodeWithText(Copy.slop.ask.next).assertIsNotEnabled()
        compose.onNodeWithText(Copy.plan.title).performClick()
        assertEquals(listOf("plan"), went)
    }

    @Test
    fun theLastOneSaysSo() {
        server.standing = SlopAnswer.Got(SlopAsking(can = true, left = 1))
        showAsking()
        compose.onNode(hasText("1 Slop puzzle left.")).performClick()
        assertEquals(listOf("plan"), went)
    }

    @Test
    fun oneWordIsOfferedMore_onceTheTypingHasStopped() {
        showAsking()
        prompt.performTextInput("ham")
        val with = Copy.slop.ask.vagueWith(words = "ham")
        compose.onNodeWithText(with).assertDoesNotExist()
        compose.mainClock.advanceTimeBy(1_200)
        compose.waitForIdle()
        compose.onNodeWithText(with).performClick()
        compose.waitForIdle()
        assertEquals("ham with ", prompt.fetchSemanticsNode().config[SemanticsProperties.EditableText].text.replace(' ', ' ').lowercase())
    }

    @Test
    fun atTheLargestTextEverythingUnderThePosterIsWithinReach() {
        showAsking("Sunday", fontScale = 2f)
        prompt.performTextInput("shrimp law")
        prompt.performImeAction()
        for (label in listOf(Copy.slop.ask.who, Copy.slop.ask.size, Copy.slop.ask.level)) compose.onNodeWithContentDescription(label).performScrollTo().assertIsDisplayed()
        make.performScrollTo().assertIsDisplayed()
    }

    /** Somebody whose puzzle is being made already is taken to that puzzle. */
    @Test
    fun aPuzzleBeingMadeIsWhereAskingLeads() {
        server.waits(SlopMade.wait())
        val lately = SlopLately(SlopShelf.InMemory()).apply { remember(SlopLatelyRoom("w1", SlopMade.token, mine = true), "mara") }
        val slop = SlopModel(server, scope, lately).apply { account("mara", listOf("slop")) }
        show { SlopAskScreen(remember { SlopPrompt(slop, CrewsModel(crews, scope), null) }, PlanModel(plans, scope), { went += "room $it" }, {}, {}) }
        assertEquals(listOf("room w1"), went)
    }

    @Test
    fun aPromptIsOneLine_returnLeadsOn_andPastedLinesAreJoined() {
        fun typed(was: String, now: String) = SlopTyped.of(TextFieldValue(was, TextRange(was.length)), TextFieldValue(now, TextRange(now.length)))
        assertEquals(SlopTyped.Next, typed("ham", "ham\n"))
        assertEquals("ham on rye", (typed("", "ham\non rye") as SlopTyped.Words).value.text)
        assertEquals("ham o", (typed("ham ", "ham o") as SlopTyped.Words).value.text)
    }

    // MARK: On Puzzles

    private fun showRow(slop: SlopModel) = show {
        Column { SlopRow(SlopOnPuzzles(slop, onAsk = { went += "ask" }, onRoom = { went += "room $it" }, onGame = { went += "game $it" })) }
    }

    @Test
    fun theRowLeadsToAsking() {
        showRow(SlopModel(server, scope).apply { account("mara", listOf("slop")) })
        compose.onNodeWithContentDescription("${Copy.slop.newGame.make}. ${Copy.slop.newGame.title}").performClick()
        assertEquals(listOf("ask"), went)
    }

    @Test
    fun whileAPuzzleIsMadeTheRowLeadsBackIn_andThenToTheGame() {
        val lately = SlopLately(SlopShelf.InMemory()).apply { remember(SlopLatelyRoom("w1", SlopMade.token, mine = true), "mara") }
        val slop = SlopModel(server, scope, lately).apply { account("mara", listOf("slop")) }
        server.waits(SlopMade.settled())
        val watching = scope.launch { slop.watch() }
        showRow(slop)
        compose.onNode(hasContentDescription("Coo d’État", substring = true)).performClick()
        server.waits(SlopMade.settled(SlopState.READY, gameId = "g1"))
        shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofSeconds(3))
        compose.waitForIdle()
        assertTrue(watching.isCompleted)
        compose.onNode(hasContentDescription(Copy.slop.card.play, substring = true)).performClick()
        assertEquals(listOf("room w1", "game g1"), went)
    }

    /** A headline under the line that is true, for as long as the step lasts. It is art, so nothing is said of it. */
    @Test
    fun whileAPuzzleIsMadeTheRowHasTheStepsHeadline_andAScreenReaderHearsNone() {
        val lately = SlopLately(SlopShelf.InMemory()).apply { remember(SlopLatelyRoom("w1", SlopMade.token, mine = true), "mara") }
        val slop = SlopModel(server, scope, lately).apply { account("mara", listOf("slop")) }
        server.waits(SlopMade.wait(SlopState.WORDS))
        scope.launch { slop.watch() }
        showRow(slop)
        fun hasHeadline(line: String) = compose.onNode(SemanticsMatcher.expectValue(SlopNewsShown, line), useUnmergedTree = true).assertExists()
        hasHeadline("Octopus brings eight typewriters, needs one chair")
        compose.onNode(hasContentDescription("typewriters", substring = true)).assertDoesNotExist()
        compose.onNode(hasText("typewriters", substring = true, ignoreCase = true)).assertDoesNotExist()
        // Nothing plays the patterns here, so the row is never left behind at the black squares.
        server.waits(SlopMade.wait(SlopState.GRID) { ask -> ask.copy(tries = (1..3).map { SlopTry(it, SlopMade.mask) }) })
        shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofSeconds(3))
        compose.waitForIdle()
        hasHeadline("Ninth typewriter delivered. Octopus counts arms")
        server.waits(SlopMade.settled(SlopState.CHECKS))
        shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofSeconds(3))
        compose.waitForIdle()
        hasHeadline("Octopus swears to tell truth, raises every hand")
        server.waits(SlopMade.settled(SlopState.READY, gameId = "g1"))
        shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofSeconds(3))
        compose.waitForIdle()
        compose.onNode(SemanticsMatcher.keyIsDefined(SlopNewsShown), useUnmergedTree = true).assertDoesNotExist()
    }

    @Test
    fun withoutSlopThereIsNoRow() {
        showRow(SlopModel(server, scope).apply { account("mara", emptyList()) })
        compose.onNode(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Button)).assertDoesNotExist()
    }

    // MARK: The link

    private fun showLink(state: SlopLinkView.State, signIn: CrewLinkSignIn? = null) {
        server.link = SlopAnswer.Got(SlopLinkView(state, "Mara", listOf("Mara", "Ivo"), title = "Coo d'État".takeIf { state != SlopLinkView.State.WAITING }))
        showLink(signIn)
    }
    private fun showLink(signIn: CrewLinkSignIn? = null) {
        val model = SlopLinkModel(SlopMade.token, server)
        scope.launch { model.load() }
        show { SlopLinkBody(model, signIn, onJoined = { went += "$it" }, onClose = { went += "close" }) }
    }

    @Test
    fun theLinkSaysWhoWaits_andLeadsIn() {
        server.joined = SlopAnswer.Got(JoinedSlop.WaitingRoom("w1"))
        showLink(SlopLinkView.State.WAITING)
        compose.onNodeWithText(Copy.slop.link.making).assertIsDisplayed()
        compose.onNodeWithText(Copy.slop.link.waiting(names = "Mara and Ivo", count = 2)).assertIsDisplayed()
        compose.onNodeWithText(Copy.slop.link.join).performClick()
        compose.waitForIdle()
        assertEquals(1, went.size)
    }

    @Test
    fun aFinishedPuzzleIsSolvedInARoomOfOnesOwn_INV6() {
        showLink(SlopLinkView.State.SOLVED)
        compose.onNodeWithText("Coo d’État").assertIsDisplayed()
        compose.onNodeWithText(Copy.slop.link.play).assertIsDisplayed()
    }

    @Test
    fun somebodySignedOutReadsTheSame_andSignsInFromTheSheet() {
        showLink(SlopLinkView.State.WAITING, CrewLinkSignIn(isBusy = false, onProvider = { went += it.code }, onOther = { went += "other" }))
        compose.onNodeWithText(Copy.slop.link.signInWait).assertIsDisplayed()
        compose.onNodeWithText(Copy.slop.link.join).assertDoesNotExist()
        compose.onNodeWithText(Copy.arrival.welcome.continueWith(provider = "apple")).performClick()
        compose.onNodeWithText(Copy.arrival.welcome.anotherWay).performClick()
        assertEquals(listOf("apple", "other"), went)
    }

    @Test
    fun aLinkThatDoesNotWorkSaysSo() {
        server.link = SlopAnswer.Failed(SlopFailure(APIErrorCode.SLOP_LINK_NOT_FOUND))
        showLink()
        compose.onNodeWithText(Copy.slop.link.notFound.title).assertIsDisplayed()
        compose.onNodeWithText(Copy.crews.link.home).performClick()
        assertEquals(listOf("close"), went)
    }
}
