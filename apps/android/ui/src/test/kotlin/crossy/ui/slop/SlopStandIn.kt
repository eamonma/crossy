package crossy.ui.slop

import crossy.protocol.AskSlopRequest
import crossy.protocol.JoinedSlop
import crossy.protocol.SlopAsk
import crossy.protocol.SlopAsking
import crossy.protocol.SlopLinkView
import crossy.protocol.SlopPerson
import crossy.protocol.SlopState
import crossy.protocol.SlopToken
import crossy.protocol.SlopWait

/** A server for Slop's tests: it answers what the test set, and keeps what it was asked. */
internal class SlopStandIn : SlopPort {
    val calls = ArrayList<String>()
    val asked = ArrayList<AskSlopRequest>()

    var standing: SlopAnswer<SlopAsking> = SlopAnswer.Got(SlopAsking(can = true))
    var asks: SlopAnswer<SlopWait> = offline
    var room: SlopAnswer<SlopWaitAnswer> = offline
    var stopped: SlopAnswer<SlopWait> = offline
    var kept: SlopAnswer<Unit> = SlopAnswer.Got(Unit)
    var link: SlopAnswer<SlopLinkView> = offline
    var joined: SlopAnswer<JoinedSlop> = offline
    var game: SlopAnswer<String> = SlopAnswer.Got("game")

    /** Runs before `GET /slop/rooms/{id}` or a square answers, to do something meanwhile. */
    var before: suspend (String) -> Unit = {}

    fun waits(wait: SlopWait, tag: String? = null) {
        room = SlopAnswer.Got(SlopWaitAnswer.Changed(wait, tag))
    }

    override suspend fun asking() = standing.also { calls += "asking" }
    override suspend fun ask(request: AskSlopRequest, roomId: String?): SlopAnswer<SlopWait> {
        asked += request
        return asks.also { calls += "ask ${roomId ?: "new"}" }
    }
    override suspend fun wait(roomId: String, tag: String?): SlopAnswer<SlopWaitAnswer> {
        val answer = room
        calls += "wait $roomId ${tag ?: "-"}"
        before("wait")
        return answer
    }
    override suspend fun start(cell: Int, roomId: String): SlopAnswer<Unit> {
        calls += "start $cell"
        before("start")
        return SlopAnswer.Got(Unit)
    }
    override suspend fun stop(roomId: String) = stopped.also { calls += "stop" }
    override suspend fun keepWords(on: Boolean, askId: String) = kept.also { calls += "keep $on $askId" }
    override suspend fun linkView(token: SlopToken) = link.also { calls += "link" }
    override suspend fun join(token: SlopToken) = joined.also { calls += "join" }
    override suspend fun startGame(puzzleId: String) = game.also { calls += "game $puzzleId" }

    companion object {
        val offline = SlopAnswer.Failed(SlopFailure(SlopFailure.Why.Offline))
    }
}

internal object SlopMade {
    val mask = listOf(
        "....#....", "....#....", "....#....", "........#", "###...###", "#........", "....#....", "....#....", "....#....",
    )
    val token = SlopToken.of("AbCdEfGhIjKlMnOpQrSt_-")!!

    fun wait(
        state: SlopState = SlopState.WORDS, host: String = "mara", gameId: String? = null, id: String = "a1",
        ask: (SlopAsk) -> SlopAsk = { it },
    ) = SlopWait(
        waitingRoomId = "w1", link = "https://crossy.party/slop/${token.value}", host = host,
        people = listOf(SlopPerson("mara", "Mara Voss"), SlopPerson("ivo", "Ivo")),
        ask = ask(SlopAsk(askId = id, state = state, words = "a pigeon's five year plan")), gameId = gameId,
    )

    fun settled(state: SlopState = SlopState.CLUES, gameId: String? = null) =
        wait(state, gameId = gameId) { it.copy(title = "Coo d'État", mask = mask, entries = 30) }
}
