// What a screen draws for a waiting room's answer (PROTOCOL.md section 12e), pinned by the `screen` cases of
// vectors/slop/wait.json; the twin of `waitScreen` in packages/protocol/src/slop/wait.ts. Nothing here has a
// field for a letter or a clue (INV-6).

package crossy.slop

import crossy.protocol.SlopAsk
import crossy.protocol.SlopState
import crossy.protocol.SlopWait
import crossy.protocol.SlopWhyFailed

public data class WaitScreen(
    /** The game to go to. Everything else is then only what the screen leaves from. */
    val open: String?,
    val stage: Stage,
    val line: Line,
    val may: Set<Press>,
) {
    /** What stands in the middle. [ASKING], that somebody is asking; [NOTE], words this person cannot see;
     *  [TRIES], the patterns tried, played at the screen's own pace; [PATTERN], the one settled. */
    public enum class Stage(public val key: String) {
        ASKING("asking"), WORDS("words"), NOTE("note"), TRIES("tries"), PATTERN("pattern")
    }

    /** What is being done, or how it ended. */
    public enum class Line(public val key: String) {
        AHEAD("ahead"), FINDING("finding"), PLACING("placing"), WRITING("writing"), CHECKING("checking"), READY("ready"),
        STOPPED("stopped"), UNFINISHED("unfinished"), NO_CROSSWORD("noCrossword"), REFUSED("refused");

        /** There is no puzzle, and none is being made. */
        public val isOver: Boolean get() = this >= STOPPED
    }

    /** What this person can press. */
    public enum class Press(public val key: String) {
        START("start"), STOP("stop"), AGAIN("again"), KEEP_WORDS("keepWords"), SHOW_WORDS("showWords")
    }

    public companion object {
        public fun of(wait: SlopWait, you: String): WaitScreen = of(wait.ask, wait.gameId, yours = wait.host == you)

        /** [yours]: the reader asked. */
        public fun of(ask: SlopAsk, gameId: String?, yours: Boolean): WaitScreen {
            val stage = when {
                ask.mask != null -> Stage.PATTERN
                ask.tries.isNotEmpty() -> Stage.TRIES
                ask.words != null -> Stage.WORDS
                ask.wordsPrivate -> Stage.NOTE
                else -> Stage.ASKING
            }
            if (gameId != null) return WaitScreen(gameId, stage, Line.READY, emptySet())
            val line = line(ask)
            val may = buildSet {
                if (ask.mask != null) add(Press.START)
                if (yours) {
                    add(if (line.isOver) Press.AGAIN else Press.STOP)
                    if (ask.words != null && ask.state != SlopState.REFUSED) add(if (ask.wordsPrivate) Press.SHOW_WORDS else Press.KEEP_WORDS)
                }
            }
            return WaitScreen(null, stage, line, may)
        }

        private fun line(ask: SlopAsk): Line = when (ask.state) {
            SlopState.QUEUED -> if (ask.ahead > 0) Line.AHEAD else Line.FINDING
            SlopState.WORDS -> Line.FINDING
            SlopState.GRID -> Line.PLACING
            SlopState.CLUES -> Line.WRITING
            SlopState.CHECKS -> Line.CHECKING
            SlopState.READY -> Line.READY
            SlopState.STOPPED -> Line.STOPPED
            SlopState.REFUSED -> Line.REFUSED
            SlopState.FAILED -> if (ask.why == SlopWhyFailed.NO_CROSSWORD) Line.NO_CROSSWORD else Line.UNFINISHED
        }
    }
}
