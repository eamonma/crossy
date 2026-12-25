// The signed-in account's own plan and what is left (PROTOCOL.md section 12f), for Settings, the card that
// says the plan is now Deluxe, and the page where a puzzle is asked for. Slop's puzzles are all that is
// counted, so an account without Slop asks for nothing and has no plan here, and nor has a guest. The twin
// of iOS PlanModel.

package crossy.ui.plan

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import crossy.protocol.AccountFeature
import crossy.protocol.LimitName
import crossy.protocol.LimitUsage
import crossy.protocol.Plan
import crossy.protocol.Usage
import crossy.protocol.WireTime
import kotlin.math.ceil
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** What the plan asks the server for. The composition root answers over the REST client, a test or a debug
 *  lab with a stand-in (AAD-2). */
interface PlanPort {
    /** Null for no answer, whatever the reason: every screen has one sentence for all of them. */
    suspend fun usage(): Usage?

    /** The card has been closed, on every device. False when the server has not heard. */
    suspend fun closeCard(): Boolean
}

/** What this phone remembers between runs. The composition root keeps it in preferences. */
interface PlanShelf {
    /** Whose card was closed with nobody to tell. */
    var closedCardOf: String?

    class InMemory(override var closedCardOf: String? = null) : PlanShelf
}

@Stable
class PlanModel(
    private val port: PlanPort,
    private val scope: CoroutineScope,
    private val shelf: PlanShelf = PlanShelf.InMemory(),
    private val now: () -> Long = System::currentTimeMillis,
) {
    private enum class Closing {
        OPEN,

        /** Closed on this phone, and the server has not said that it knows. */
        HERE,

        /** Closed everywhere. A read that began before then may still say otherwise. */
        EVERYWHERE,
    }

    /** Something of this account's is counted, or may be once there is an answer. */
    private var isOn by mutableStateOf(false)

    /** The last answer. One that failed takes nothing away. */
    private var usage by mutableStateOf<Usage?>(null)

    /** There is no answer, and the last time it was asked for came to nothing. */
    var hasFailed by mutableStateOf(false)
        private set
    private var closing by mutableStateOf(Closing.OPEN)

    private var you = ""

    /** Changes with the account, so an answer for the last one goes nowhere. */
    private var visit = 0
    private var isInFront = false

    /** How many reads have been asked for, and the one that is out. */
    private var wanted = 0
    private var reading: Job? = null
    private var isTelling = false
    private var reset: Job? = null

    // MARK: What is true

    /** The answer, where there is a plan to show. */
    val shown: Usage? get() = usage?.takeIf { it.limits.isNotEmpty() }

    /** There is a plan to show, or there may be once the server has answered. */
    val hasSection: Boolean get() = isOn && (usage == null || shown != null)
    val slopPuzzles: LimitUsage? get() = shown?.limits?.firstOrNull { it.name == LimitName.SLOP_PUZZLES }

    /** What the card says, while there is one to show. */
    val card: Usage? get() = shown?.takeIf { closing == Closing.OPEN && it.card && it.plan == Plan.DELUXE }

    // MARK: The account

    /** `GET /me` has answered. */
    fun account(userId: String, features: List<String>, isGuest: Boolean) {
        val on = AccountFeature.SLOP in features && !isGuest
        if (userId == you && on == isOn) return
        forget()
        you = userId
        isOn = on
        if (!on) return
        if (shelf.closedCardOf == userId) closing = Closing.HERE
        scope.launch { refresh() }
    }

    /** Signed out: nothing of one account is left for the next. */
    fun forget() {
        visit += 1
        reset?.cancel()
        reading = null
        reset = null
        isTelling = false
        isOn = false
        you = ""
        usage = null
        hasFailed = false
        closing = Closing.OPEN
    }

    /** The app has come to the front, or left. */
    fun inFront(front: Boolean) {
        if (front == isInFront) return
        isInFront = front
        if (front && isOn) scope.launch { refresh() }
    }

    // MARK: Reading

    /** Ask again. Back with an answer from after this was called: a read that is out may have begun before
     *  whatever changed the count. */
    suspend fun refresh() {
        if (!isOn) return
        wanted += 1
        val out = reading ?: scope.launch { read(visit) }.also { reading = it }
        out.join()
    }

    /** From the button under a plan that did not load. */
    suspend fun retry() {
        hasFailed = false
        refresh()
    }

    private suspend fun read(mine: Int) {
        do {
            val turn = wanted
            val wasClosed = closing == Closing.EVERYWHERE
            val answer = port.usage()
            if (mine != visit) return
            take(answer, wasClosed)
        } while (turn != wanted)
        reading = null
    }

    private fun take(answer: Usage?, wasClosed: Boolean) {
        if (answer == null) {
            hasFailed = usage == null
        } else {
            usage = answer
            hasFailed = false
            when {
                !answer.card -> {
                    closing = Closing.OPEN
                    forgetClosed()
                }
                closing == Closing.HERE -> tell()
                // Closed before this was asked for, so this is another card.
                wasClosed -> closing = Closing.OPEN
            }
        }
        waitForReset()
    }

    /** The count is read again when it is due to be whole. */
    private fun waitForReset() {
        reset?.cancel()
        val next = usage?.limits.orEmpty().mapNotNull { it.resetsAt?.let(WireTime::milliseconds) }.minOrNull() ?: return
        val left = ceil((next - now()) / 1000.0).toLong()
        reset = scope.launch {
            delay((if (left >= 0) left + 1 else OVERDUE_S) * 1000)
            // Behind something else, coming back reads the count.
            if (isInFront) refresh()
        }
    }

    // MARK: The card

    /** The person closed the card, or is reading their plan. Closed for good, on every device. */
    fun closeCard() {
        if (card == null) return
        closing = Closing.HERE
        shelf.closedCardOf = you
        tell()
    }

    private fun tell() {
        if (isTelling) return
        isTelling = true
        val mine = visit
        scope.launch {
            val isTold = port.closeCard()
            if (mine != visit) return@launch
            isTelling = false
            if (!isTold || closing != Closing.HERE) return@launch
            closing = Closing.EVERYWHERE
            forgetClosed()
        }
    }

    private fun forgetClosed() {
        if (shelf.closedCardOf == you) shelf.closedCardOf = null
    }

    private companion object {
        /** How often a reset that is overdue by this phone's clock is looked for. */
        const val OVERDUE_S = 30L
    }
}
