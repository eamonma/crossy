// A made-up Slop for the crews lab, debug builds only: a stand-in for the section 12e routes that makes a puzzle
// by the clock, or stands still at one stage of it. The same puzzles and states as iOS FixtureSlop.

package crossy.app

import crossy.protocol.APIErrorCode
import crossy.protocol.AskSlopRequest
import crossy.protocol.CrewBrief
import crossy.protocol.JoinedSlop
import crossy.protocol.SlopAsk
import crossy.protocol.SlopAsking
import crossy.protocol.SlopLevel
import crossy.protocol.SlopLinkView
import crossy.protocol.SlopPerson
import crossy.protocol.SlopState
import crossy.protocol.SlopToken
import crossy.protocol.SlopTry
import crossy.protocol.SlopWait
import crossy.protocol.SlopWhyFailed
import crossy.ui.slop.SlopAnswer
import crossy.ui.slop.SlopFailure
import crossy.ui.slop.SlopPort
import crossy.ui.slop.SlopWaitAnswer
import java.time.Instant
import kotlin.math.min
import kotlinx.coroutines.delay

/** [stage]: ask (nothing is being made, and an ask runs from its first stage to a game), run (one is being made,
 *  from its first stage on), or a stage a waiting room stays at: ahead, queued, words, grid, clues, checks,
 *  stopped, unfinished, noCrossword, refused. [no]: what asking answers, running, closed, dayFull, busy, words or
 *  offline. [link]: waiting, on, solved, closed, neverMade or none. [kept]: null, kept or name. */
internal class FixtureSlop(
    private val stage: String,
    private val isYours: Boolean = true,
    private val isLarge: Boolean = false,
    private val no: String? = null,
    private val left: Int? = null,
    private val link: String = "waiting",
    private val kept: String? = null,
    private val pace: Double = 6.0,
    private var crew: CrewBrief? = null,
    private val crewOf: (String) -> CrewBrief? = { null },
) : SlopPort {
    private var began: Long? = if (stage == "ask") null else System.currentTimeMillis()
    private var asks = 1
    private var request = AskSlopRequest(
        if (isLarge) "a cheese heist" else "a goose who keeps a hotel", if (isLarge) 15 else 9, SlopLevel.MEDIUM, keepsWords = kept != null,
    )
    private var isStopped = false
    private var start: Int? = null

    private fun wait(): SlopWait? {
        val gone = (System.currentTimeMillis() - (began ?: return null)) / 1000.0
        val stands = if (asks == 1) stage else "ask"
        var state = STAGES[min(STAGES.lastIndex, (gone / pace).toInt())]
        SlopState.entries.firstOrNull { it.wire == stands }?.let { state = it }
        var why: SlopWhyFailed? = null
        when (stands) {
            "ahead" -> state = SlopState.QUEUED
            "unfinished" -> why = SlopWhyFailed.UNFINISHED
            "noCrossword" -> why = SlopWhyFailed.NO_CROSSWORD
            // A friend reads a failure like any other (vectors/slop/wait.json, `ask`).
            "refused" -> if (!isYours) why = SlopWhyFailed.UNFINISHED
        }
        if (why != null) state = SlopState.FAILED
        if (isStopped) state = SlopState.STOPPED
        val order = STAGES.indexOf(state)
        val mask = if (request.size == 15) LARGE else SMALL
        val tried = if (request.size == 15) TRIED_15 else TRIED_9
        val within = min(tried.size, 1 + (gone / 2.2).toInt() % (tried.size + 1))
        val title = if (request.size == 15) "Crime Against the Curds" else "Honk for Service"
        val ask = SlopAsk(
            askId = "ask-$asks", size = request.size, level = request.level, usuallySeconds = 180.0, state = state, why = why,
            ahead = if (stands == "ahead") 2 else 0,
            // The same rules as the server's: whose words are read, and by whom.
            words = request.words.takeIf { isYours || (!request.keepsWords && stage != "refused") },
            wordsPrivate = request.keepsWords, namesSomeone = isYours && kept == "name",
            title = title.takeIf { order >= 2 },
            tries = if (order < 2) emptyList() else tried.take(if (state == SlopState.GRID) within else tried.size).mapIndexed { i, it -> SlopTry(i + 1, it) },
            mask = mask.takeIf { order >= 3 }, entries = if (order < 3) null else if (request.size == 15) 78 else 30,
        )
        val ada = SlopPerson(FixtureCrews.YOU, "Ada Lovelace", start = start)
        val maya = SlopPerson("maya", "Maya Lindqvist", start = if (order >= 3) request.size * 2 else null)
        val theo = SlopPerson("theo", "Theo Adeyemi", here = false)
        return SlopWait(
            ROOM, "https://crossy.party/slop/$TOKEN", host = if (isYours) FixtureCrews.YOU else "maya",
            people = if (isYours) listOf(ada, maya, theo) else listOf(maya, ada, theo), ask = ask,
            gameId = GAME.takeIf { state == SlopState.READY }, crew = crew,
        )
    }

    private fun begin(next: AskSlopRequest): SlopAnswer<SlopWait> {
        if (began != null) asks += 1
        began = System.currentTimeMillis()
        isStopped = false
        start = null
        request = next
        // The room's crew is for good.
        if (asks == 1) crew = next.crewId?.let(crewOf)
        return got(wait())
    }

    private fun <T> got(value: T?): SlopAnswer<T> = value?.let { SlopAnswer.Got(it) } ?: SlopAnswer.Failed(SlopFailure(APIErrorCode.SLOP_NOT_FOUND))
    private fun nextAt() = Instant.now().plusSeconds(9 * 3600).toString()

    override suspend fun asking(): SlopAnswer<SlopAsking> = when (no) {
        "offline" -> SlopAnswer.Failed(SlopFailure(SlopFailure.Why.Offline))
        "dayFull" -> SlopAnswer.Got(SlopAsking(can = false, why = "dayFull", nextAt = nextAt(), left = 0))
        "running", "closed", "busy" -> SlopAnswer.Got(SlopAsking(can = false, why = no, left = left))
        else -> SlopAnswer.Got(SlopAsking(can = true, left = left))
    }

    override suspend fun ask(request: AskSlopRequest, roomId: String?): SlopAnswer<SlopWait> {
        delay(400)
        val failure = when (no) {
            "offline" -> SlopFailure(SlopFailure.Why.Offline)
            "closed" -> SlopFailure(APIErrorCode.SLOP_CLOSED)
            "busy" -> SlopFailure(APIErrorCode.SLOP_BUSY)
            "words" -> SlopFailure(APIErrorCode.SLOP_WORDS, no = "characters")
            "dayFull" -> SlopFailure(APIErrorCode.SLOP_DAY_FULL, nextAt = nextAt())
            "running" -> SlopFailure(APIErrorCode.SLOP_RUNNING, waitingRoomId = ROOM).also { began = began ?: System.currentTimeMillis() }
            else -> return begin(request)
        }
        return SlopAnswer.Failed(failure)
    }

    override suspend fun wait(roomId: String, tag: String?): SlopAnswer<SlopWaitAnswer> = got(wait()?.let { SlopWaitAnswer.Changed(it, null) })
    override suspend fun start(cell: Int, roomId: String): SlopAnswer<Unit> {
        start = cell
        return SlopAnswer.Got(Unit)
    }
    override suspend fun stop(roomId: String): SlopAnswer<SlopWait> {
        isStopped = true
        return got(wait())
    }
    override suspend fun keepWords(on: Boolean, askId: String): SlopAnswer<Unit> {
        request = AskSlopRequest(request.words, request.size, request.level, on, request.crewId)
        return SlopAnswer.Got(Unit)
    }
    override suspend fun linkView(token: SlopToken): SlopAnswer<SlopLinkView> {
        val state = SlopLinkView.State.entries.firstOrNull { it.wire == link } ?: return SlopAnswer.Failed(SlopFailure(APIErrorCode.SLOP_LINK_NOT_FOUND))
        return SlopAnswer.Got(
            SlopLinkView(
                state, host = "Maya Lindqvist", people = listOf("Maya Lindqvist", "Theo Adeyemi"),
                title = "Honk for Service".takeIf { state != SlopLinkView.State.WAITING }, words = request.words.takeIf { !request.keepsWords },
                wordsPrivate = request.keepsWords,
            ),
        )
    }
    override suspend fun join(token: SlopToken): SlopAnswer<JoinedSlop> {
        began = began ?: System.currentTimeMillis()
        return SlopAnswer.Got(JoinedSlop.WaitingRoom(ROOM))
    }
    override suspend fun startGame(puzzleId: String): SlopAnswer<String> = SlopAnswer.Got(GAME)

    companion object {
        const val ROOM = "fixture-waiting-room"
        const val GAME = "fixture-slop-game"
        const val TOKEN = "AbCdEfGhIjKlMnOpQrSt_-"
        private val STAGES = listOf(SlopState.QUEUED, SlopState.WORDS, SlopState.GRID, SlopState.CLUES, SlopState.CHECKS, SlopState.READY)
        val SMALL = listOf(
            "...##....", "...#.....", ".........", "......###", "#...#...#", "###......", ".........", ".....#...",
            "....##...",
        )
        val LARGE = listOf(
            "...##....", "...#.....", ".........", "......###", "#...#...#", "###......", ".........", ".....#...",
            "....##...",
        )
        val TRIED_9 = listOf(
            listOf(
                "##...#...", "##.......", ".........", "...##...#", "....#....", "#...##...", ".........", ".......##",
                "...#...##",
            ),
            listOf(
                "...###...", ".....#...", ".....#...", "##.......", "#...#...#", ".......##", "...#.....", "...#.....",
                "...###...",
            ),
            listOf(
                "...##....", "...##....", "....#....", "#........", "###...###", "........#", "....#....", "....##...",
                "....##...",
            ),
            listOf(
                "...##....", "...#.....", "...#.....", "...#...##", "#.......#", "##...#...", ".....#...", ".....#...",
                "....##...",
            ),
            listOf(
                "....##...", ".....#...", ".....#...", "#........", "###...###", "........#", "...#.....", "...#.....",
                "...##....",
            ),
            listOf(
                "....##...", "....##...", "....#....", "#........", "###...###", "........#", "....#....", "...##....",
                "...##....",
            ),
        )
        val TRIED_15 = listOf(
            listOf(
                "....###...#....", "....###...#....", ".....##........", "##...#........#", ".......#...#...",
                "...##.....#....", "......#........", "#....#...#....#", "........#......", "....#.....##...",
                "...#...#.......", "#........#...##", "........##.....", "....#...###....", "....#...###....",
            ),
            listOf(
                "....###....#...", "....#..........", "....#..........", "...#....##....#", "#......#....###",
                "#....#.........", "#....##....#...", ".....#...#.....", "...#....##....#", ".........#....#",
                "###....#......#", "#....##....#...", "..........#....", "..........#....", "...#....###....",
            ),
            listOf(
                "...###...##...#", "....#....#.....", "....#..........", "##.....#...#...", "..........#...#",
                ".....#...#....#", "...#....#.....#", "...#...#...#...", "#.....#....#...", "#....#...#.....",
                "#...#..........", "...#...#.....##", "..........#....", ".....#....#....", "#...##...###...",
            ),
            listOf(
                "###...#...#...#", "..........#....", "..........#....", "...###.........", "...#...#...#...",
                "##..........###", "......#...#....", ".....#...#.....", "....#...#......", "###..........##",
                "...#...#...#...", ".........###...", "....#..........", "....#..........", "#...#...#...###",
            ),
            listOf(
                "#...#...###....", "....#...#......", "....#..........", "...#........###", ".......#......#",
                "###...#....#...", ".....#....#....", "...............", "....#....#.....", "...#....#...###",
                "#......#.......", "###........#...", "..........#....", "......#...#....", "....###...#...#",
            ),
            listOf(
                "##...#....##...", ".....#....##...", "...............", "....#....#....#", "........#......",
                "###.......#....", "##...##....#...", "#......#......#", "...#....##...##", "....#.......###",
                "......#........", "#....#....#....", "...............", "...##....#.....", "...##....#...##",
            ),
        )
    }
}
