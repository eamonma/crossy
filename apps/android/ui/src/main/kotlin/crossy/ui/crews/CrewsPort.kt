// What the crews screens ask the server for (PROTOCOL.md section 12d), as a port: the composition root
// answers it over the REST client, a test or a debug lab with a stand-in (AAD-2). Every answer is a value
// or why there is none, never a throw, so each screen has a sentence for both.

package crossy.ui.crews

import crossy.protocol.APIErrorCode
import crossy.protocol.AddPeopleRequest
import crossy.protocol.Crew
import crossy.protocol.CrewAndPuzzle
import crossy.protocol.CrewGames
import crossy.protocol.CrewLink
import crossy.protocol.CrewLinkView
import crossy.protocol.CrewMeRequest
import crossy.protocol.CrewPage
import crossy.protocol.CrewTiles
import crossy.protocol.CrewToken
import crossy.protocol.InvitationMark
import crossy.protocol.Invitations
import crossy.protocol.JoinedInvitation
import crossy.protocol.JoinedSlop
import crossy.protocol.MakeCrewRequest

/** Why a call came to nothing: the server's own code, or one of a few kinds any call can meet. */
data class CrewsFailure(
    val why: Why,
    /** `GAME_ENDED` and `INVITATION_ENDED`: how the thing ended. */
    val how: String? = null,
    /** `CREW_KEPT`: the crew somebody has asked the reader into. */
    val crewId: String? = null,
) {
    constructor(code: APIErrorCode, how: String? = null, crewId: String? = null) : this(Why.Code(code), how, crewId)

    sealed interface Why {
        /** The network, or a server that did not answer. */
        data object Offline : Why

        /** Asked too often. */
        data object Busy : Why
        data object SignedOut : Why

        /** The route is not there for this account. Only `POST /crews` asks for the feature. */
        data object NotOpen : Why
        data class Code(val code: APIErrorCode) : Why

        /** Nothing a screen has words for. */
        data object Unknown : Why
    }

    fun has(code: APIErrorCode): Boolean = why == Why.Code(code)
}

sealed interface CrewsAnswer<out T> {
    data class Got<T>(val value: T) : CrewsAnswer<T>
    data class Failed(val failure: CrewsFailure) : CrewsAnswer<Nothing>
}

/** `GET /invitations`: the list with its tag, or that nothing changed. */
sealed interface InvitationsAnswer {
    data class Listed(val list: Invitations, val tag: String?) : InvitationsAnswer
    data object Unchanged : InvitationsAnswer
}

interface CrewsPort {
    suspend fun crews(): CrewsAnswer<List<Crew>>
    suspend fun crew(crewId: String): CrewsAnswer<CrewPage>
    suspend fun crewGames(crewId: String, before: String): CrewsAnswer<CrewGames>

    /** The crew's solved puzzles where they lie round its table. A null [before] is the last laid. */
    suspend fun crewTiles(crewId: String, before: Int?): CrewsAnswer<CrewTiles>
    suspend fun makeCrew(body: MakeCrewRequest): CrewsAnswer<CrewAndPuzzle>

    /** Whoever could not be asked is not in the answer, and the server does not say why. With nobody named it adds
     *  the room's puzzle to the crew and does nothing else. */
    suspend fun addPeople(crewId: String, body: AddPeopleRequest): CrewsAnswer<CrewAndPuzzle>

    /** Take a puzzle out of the crew. */
    suspend fun removePuzzle(gameId: String, crewId: String): CrewsAnswer<Unit>

    /** Invite the crew to a puzzle that is being solved. The answer says which crew has the puzzle now. */
    suspend fun inviteCrew(gameId: String, crewId: String): CrewsAnswer<CrewAndPuzzle>

    /** The room as the server has it now. */
    suspend fun room(gameId: String): CrewsAnswer<CrewRoom>
    suspend fun nameCrew(crewId: String, name: String?): CrewsAnswer<Crew>
    suspend fun updateMe(crewId: String, body: CrewMeRequest): CrewsAnswer<Unit>
    suspend fun leave(crewId: String): CrewsAnswer<Unit>

    /** Remove a person, or take a question back. */
    suspend fun remove(userId: String, crewId: String): CrewsAnswer<Unit>
    suspend fun newLink(crewId: String): CrewsAnswer<CrewLink>

    /** Into the crew's puzzle with no invitation. Answers the room's id. */
    suspend fun joinPuzzle(gameId: String, crewId: String): CrewsAnswer<String>

    /** Into the waiting room of a puzzle being made for the crew, with no invitation, or into the room the
     *  puzzle has landed in. */
    suspend fun joinMaking(waitingRoomId: String, crewId: String): CrewsAnswer<JoinedSlop>
    suspend fun linkView(token: CrewToken): CrewsAnswer<CrewLinkView>

    /** Answers the crew's id, also for somebody already in. */
    suspend fun joinCrew(token: CrewToken): CrewsAnswer<String>
    suspend fun invitations(tag: String?): CrewsAnswer<InvitationsAnswer>
    suspend fun joinInvitation(id: String): CrewsAnswer<JoinedInvitation>
    suspend fun mark(id: String, mark: InvitationMark): CrewsAnswer<Unit>

    /** A room on a puzzle, for a crew or for anyone with its link. Answers the room's id. */
    suspend fun startGame(puzzleId: String, crewId: String?): CrewsAnswer<String>
}
