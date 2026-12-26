// Asking for a puzzle: what is typed and chosen, whether this person can ask, and what the ask came to; and
// the poster's two steps, the words and then what is chosen under them.

package crossy.ui.slop

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.protocol.APIErrorCode
import crossy.protocol.AskSlopRequest
import crossy.protocol.Crew
import crossy.protocol.SlopAsk
import crossy.protocol.SlopAsking
import crossy.protocol.SlopLevel
import crossy.protocol.WireTime
import crossy.slop.AskedWords
import crossy.slop.SlopDeal
import crossy.ui.copy.Copy
import crossy.ui.copy.Copy.slop.ask.examples as Examples
import crossy.ui.crews.CrewWords
import crossy.ui.crews.CrewsAnswer
import crossy.ui.crews.CrewsModel
import crossy.ui.crews.NEW_CREW
import crossy.ui.plan.PersonClock
import kotlin.random.Random
import kotlinx.coroutines.delay

@Stable
internal class SlopAskModel(
    private val port: SlopPort,
    private val now: () -> Long = System::currentTimeMillis,
    /** Answers null when the ask led somewhere. */
    private val send: suspend (AskSlopRequest) -> SlopFailure?,
) {
    private var typed by mutableStateOf("")
    private var crew by mutableStateOf<String?>(null)

    var words: String
        get() = typed
        set(next) {
            if (next != typed) refused = null
            typed = next
        }
    var size by mutableStateOf(9)
    var level by mutableStateOf(SlopLevel.MEDIUM)

    /** The switch as it is read: on, friends in the waiting room can read the words. */
    var showsWords by mutableStateOf(true)

    /** The crew that is asked with it, for a new waiting room. */
    var crewId: String?
        get() = crew
        set(next) {
            if (next != crew) refused = null
            crew = next
        }

    /** What the server said of asking when the screen opened. A hint: the ask itself decides. */
    private var asking by mutableStateOf<SlopAsking?>(null)
    var isOpening by mutableStateOf(false)
        private set

    /** Why the last ask came to nothing. */
    var refused by mutableStateOf<SlopFailure?>(null)
        private set

    /** Make was pressed with words that cannot be taken. */
    private var hasTried by mutableStateOf(false)

    /** Starts from the ask of a waiting room, to change its words. */
    fun startFrom(ask: SlopAsk) {
        words = ask.words.orEmpty()
        size = ask.size
        level = ask.level
        showsWords = !ask.wordsPrivate
    }

    suspend fun load() {
        (port.asking() as? SlopAnswer.Got)?.let { asking = it.value }
    }

    val count: Int get() = AskedWords.count(words)
    val isTooLong: Boolean get() = count > AskedWords.MOST

    /** Until when they cannot ask for another, while there are none left. */
    val fullUntil: String? get() = failure?.takeIf { it.has(APIErrorCode.SLOP_DAY_FULL) }?.nextAt

    /** Waits until they can ask again and reads whether they can. Run while the poster is on the screen. */
    suspend fun waitUntilOpen() {
        val at = fullUntil?.let(WireTime::milliseconds) ?: return
        delay(maxOf(0, at - now()) + 1_000)
        refused = null
        load()
    }

    /** At the foot, when one puzzle is left. */
    val left: String? get() = if (failure == null) SlopWords.left(asking) else null
    val isVague: Boolean get() = AskedWords.isVague(words)

    /** The reason that stands over what was typed, if one does. */
    private val failure: SlopFailure? get() = refused ?: SlopWords.hint(asking, now())
    fun problem(clock: PersonClock): String? {
        failure?.let { return SlopWords.whyNot(it, now(), clock, forCrew = crewId != null) }
        if (isTooLong) return SlopWords.no(AskedWords.No.LONG)
        return (AskedWords.read(words) as? AskedWords.Not)?.takeIf { hasTried }?.let { SlopWords.no(it.no) }
    }

    /** Pressing Make could come to nothing else, so there is nothing to press. */
    val isBlocked: Boolean
        get() = when (val why = failure?.why) {
            SlopFailure.Why.NotOpen -> true
            is SlopFailure.Why.Code -> why.code in FOR_GOOD
            else -> false
        }
    val canMake: Boolean get() = !isBlocked && AskedWords.read(words) is AskedWords.Taken

    /** Add a word and leave room for the next. */
    fun add(word: String) {
        (AskedWords.read(words) as? AskedWords.Taken)?.let { words = "${it.words} $word " }
    }

    /** Whether the words can be taken. Says why from here on, when they cannot. */
    fun takesWords(): Boolean {
        hasTried = true
        return AskedWords.read(words) is AskedWords.Taken
    }

    /** [first] runs before Slop is asked, and answers why Slop cannot be, or null. */
    suspend fun make(first: suspend () -> SlopFailure? = { null }) {
        hasTried = true
        val taken = AskedWords.read(words) as? AskedWords.Taken ?: return
        if (isOpening || isBlocked) return
        isOpening = true
        refused = null
        try {
            refused = first() ?: send(AskSlopRequest(taken.words, size, level, keepsWords = !showsWords, crewId = crewId))
        } finally {
            isOpening = false
        }
    }

    private companion object {
        val FOR_GOOD = setOf(APIErrorCode.SLOP_DAY_FULL, APIErrorCode.SLOP_CLOSED, APIErrorCode.FULL_ACCOUNT_REQUIRED)
    }
}

/** The website's own examples (apps/web/src/slop/poster/examples.ts), one to a visit. */
internal object SlopExamples {
    val all: List<String>
        get() = listOf(
            Copy.slop.ask.example, Examples.geese, Examples.sea, Examples.soup, Examples.knight, Examples.bottle, Examples.sofa, Examples.moth,
            Examples.dracula, Examples.viking, Examples.salmon,
        )

    fun of(visit: UInt): String = SlopDeal.card(all, visit, 0)
}

/** Asking on the poster, in two steps. */
@Stable
internal class SlopPosterModel(val ask: SlopAskModel, private val known: CrewsModel, private val from: String? = null) {
    enum class Step { TYPING, CHOOSING }

    /** Deals the promise and the example once: whoever looks at the plan comes back to the same poster. */
    private val visit = Random.nextInt().toUInt()
    val promise: List<String> = SlopDeal.card(SlopDecks.promises, visit, 0).split('|')

    /** Something to type, in the empty poster. */
    val example: String get() = SlopExamples.of(visit)

    var step by mutableStateOf(Step.TYPING)
        private set

    /** Whom it is for, null for just this person. Asking a crew notifies its people, so nobody is chosen here
     *  but by the person, or by the crew's page they came from. */
    private var chosen by mutableStateOf(from)

    // MARK: Whom for

    /** The crews there are to choose from. With none there is nothing to choose. */
    val crews: List<Crew> get() = known.toChoose(from)

    val you: String get() = known.you

    /** The crew that will be asked: one whose name is on the screen, or nobody. */
    val crew: Crew? get() = chosen?.let(known::idNow)?.let { id -> crews.firstOrNull { it.crewId == id } }
    val crewName: String? get() = crew?.let(::name)
    fun name(crew: Crew): String = CrewWords.name(crew.brief, known.you)
    fun choose(crewId: String?) {
        chosen = crewId
        ask.crewId = crewId
    }

    // MARK: The steps

    /** Next leads somewhere, if only to what is wrong with the words. */
    val canGoOn: Boolean get() = step == Step.TYPING && ask.words.isNotEmpty() && !ask.isBlocked

    /** From the words to the choices, unless the words cannot be taken: then why not is said over the
     *  keyboard. */
    fun goOn() {
        if (canGoOn && ask.takesWords()) step = Step.CHOOSING
    }

    /** The prompt was pressed under the whole poster. */
    fun goBack() {
        if (!ask.isOpening && !ask.isBlocked) step = Step.TYPING
    }

    /** A press on Make can lead to a waiting room. */
    val canMake: Boolean get() = step == Step.CHOOSING && ask.canMake && !ask.isOpening
    suspend fun make() {
        if (!canMake) return
        ask.make {
            var crewId = crew?.crewId
            if (crewId == NEW_CREW) crewId = when (val made = known.keepNewCrew()) {
                is CrewsAnswer.Got -> made.value.crewId
                is CrewsAnswer.Failed -> return@make SlopFailure(SlopFailure.Why.NoCrew(CrewWords.whyNot(made.failure)))
            }
            ask.crewId = crewId
            null
        }
        // They have left the crew, or been removed from it, since the crews were read.
        if (ask.refused?.has(APIErrorCode.CREW_NOT_FOUND) == true) known.reload()
    }
}
