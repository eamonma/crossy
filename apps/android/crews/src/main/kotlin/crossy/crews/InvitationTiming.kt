// When `GET /invitations` is asked (PROTOCOL.md section 12d, "When to ask"). There is no push channel:
// the app asks while its person is looking at it, and never otherwise. A state machine with no clock of
// its own: each input comes with the time, and `dueAt` is when to send the next `Tick`. One belongs to
// one signed-in account; another account starts with a new one, so no tag crosses. Twin of apps/ios
// InvitationTiming.swift.

package crossy.crews

import crossy.protocol.AccountFeature
import crossy.protocol.WireTime

/** Times are milliseconds since 1970. */
class InvitationTiming {
    sealed interface Input {
        /** `MeResponse.features`, each time they are read. */
        data class Features(val names: List<String>) : Input

        /** The app came in front, or went behind. */
        data class InFront(val front: Boolean) : Input

        /** The network is back. */
        data object Online : Input

        /** The screen the person is on, by any name that tells it from the others. [solvedAt] is when the
         *  puzzle on it was solved, for a finish, as the wire says it. */
        data class Screen(val name: String, val solvedAt: String? = null) : Input

        /** The person pressed something that changes the list. An ask still out was sent before that, and
         *  would put back what they have just answered. */
        data object Acting : Input

        /** The server has answered that press, well or not. What the app shows is ahead of the list it was
         *  last sent, so the next one is asked for whole. */
        data object Acted : Input

        /** `dueAt` has come. */
        data object Tick : Input

        /** What asking [turn] came to. */
        data class Answered(val turn: Int, val answer: Answer) : Input
    }

    sealed interface Answer {
        data class List(val tag: String?) : Answer
        data object Unchanged : Answer
        data object Failed : Answer
    }

    sealed interface Effect {
        /** Ask now, naming the tag if there is one. An ask still out is out of date from here on. */
        data class Ask(val turn: Int, val tag: String?) : Effect

        /** The answer is the latest: show it. Without this effect it is dropped. */
        data class Take(val turn: Int) : Effect
    }

    /** When to send [Input.Tick]. Null when nothing is to be asked. */
    var dueAt: Long? = null
        private set

    private var hasCrews = false
    private var inFront = false
    private var screen: OnScreen? = null
    private var tag: String? = null

    /** Counts the asks. */
    private var turn = 0

    /** The ask whose answer is still wanted. */
    private var waitingFor: Int? = null

    /** [fastFrom] is `solvedAt` on this phone's clock, and never later than when the screen opened: on a
     *  phone whose clock is behind, a finish would stay fast for as long as it is behind. */
    private data class OnScreen(val name: String, val solvedAt: String?, val fastFrom: Long?)

    fun handle(input: Input, now: Long): List<Effect> {
        when (input) {
            is Input.Features -> {
                val on = AccountFeature.CREWS in input.names
                if (on == hasCrews) return emptyList()
                hasCrews = on
                tag = null
            }
            is Input.InFront -> {
                if (input.front == inFront) return emptyList()
                inFront = input.front
            }
            is Input.Screen -> {
                if (input.name == screen?.name && input.solvedAt == screen?.solvedAt) return emptyList()
                val solved = input.solvedAt?.let(WireTime::milliseconds)
                screen = OnScreen(input.name, input.solvedAt, solved?.let { minOf(it, now) })
            }
            Input.Online -> Unit
            Input.Acting -> {
                waitingFor = null
                return emptyList()
            }
            Input.Acted -> tag = null
            Input.Tick -> {
                val due = dueAt ?: return emptyList()
                // Due, or so far ahead that the clock was set back.
                if (now < due && due - now <= SLOW_MS) return emptyList()
            }
            is Input.Answered -> return answered(input)
        }
        return ask(now)
    }

    private fun answered(input: Input.Answered): List<Effect> {
        if (input.turn != waitingFor) return emptyList()
        waitingFor = null
        when (val answer = input.answer) {
            Answer.Failed -> return emptyList()
            Answer.Unchanged -> Unit
            is Answer.List -> tag = answer.tag
        }
        return listOf(Effect.Take(input.turn))
    }

    /** Ask, and set when the next is due; or nothing at all, where nothing is to be asked. */
    private fun ask(now: Long): List<Effect> {
        if (!hasCrews || !inFront) {
            dueAt = null
            if (!hasCrews) waitingFor = null
            return emptyList()
        }
        turn += 1
        waitingFor = turn
        dueAt = now + interval(now)
        return listOf(Effect.Ask(turn, tag))
    }

    private fun interval(now: Long): Long {
        val from = screen?.fastFrom ?: return SLOW_MS
        return if (now - from < FAST_FOR_MS) FAST_MS else SLOW_MS
    }

    companion object {
        /** Between two asks. */
        const val SLOW_MS: Long = 30_000

        /** At a finish, where the others are being asked. */
        const val FAST_MS: Long = 10_000

        /** How long a finish stays fast. */
        const val FAST_FOR_MS: Long = 180_000
    }
}
