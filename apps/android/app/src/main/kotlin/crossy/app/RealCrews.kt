// The crews screens' port over the section 12d routes: mapping and error digestion only. :api owns the
// wire, :ui the screens and what they say (AAD-2). The twin of iOS RealCrews.

package crossy.app

import crossy.api.CrossyApiClient
import crossy.api.CrossyApiError
import crossy.api.InvitationsRead
import crossy.api.addPeople
import crossy.api.crew
import crossy.api.crewGames
import crossy.api.crewLinkView
import crossy.api.crewTiles
import crossy.api.crews
import crossy.api.invitations
import crossy.api.inviteCrew
import crossy.api.joinCrew
import crossy.api.joinCrewPuzzle
import crossy.api.joinCrewSlop
import crossy.api.joinInvitation
import crossy.api.leaveCrew
import crossy.api.makeCrew
import crossy.api.removePuzzle
import crossy.api.markInvitation
import crossy.api.nameCrew
import crossy.api.newCrewLink
import crossy.api.removePerson
import crossy.api.updateCrewMe
import crossy.protocol.APIErrorCode
import crossy.protocol.APIErrorEnvelope
import crossy.protocol.AddPeopleRequest
import crossy.protocol.CreateGameRequest
import crossy.protocol.CrewMeRequest
import crossy.protocol.CrewToken
import crossy.protocol.InvitationMark
import crossy.protocol.MakeCrewRequest
import crossy.ui.crews.CrewRoom
import crossy.ui.crews.CrewsAnswer
import crossy.ui.crews.CrewsFailure
import crossy.ui.crews.CrewsPort
import crossy.ui.crews.InvitationsAnswer
import kotlinx.coroutines.CancellationException

internal class RealCrews(private val api: CrossyApiClient) : CrewsPort {
    private suspend fun <T> ask(call: suspend CrossyApiClient.() -> T): CrewsAnswer<T> =
        try {
            CrewsAnswer.Got(api.call())
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            CrewsAnswer.Failed(crewsFailure(e))
        }

    override suspend fun crews() = ask { crews() }
    override suspend fun crew(crewId: String) = ask { crew(crewId) }
    override suspend fun crewGames(crewId: String, before: String) = ask { crewGames(crewId, before) }
    override suspend fun crewTiles(crewId: String, before: Int?) = ask { crewTiles(crewId, before) }
    override suspend fun makeCrew(body: MakeCrewRequest) = ask { makeCrew(body) }
    override suspend fun addPeople(crewId: String, body: AddPeopleRequest) = ask { addPeople(crewId, body) }
    override suspend fun removePuzzle(gameId: String, crewId: String) = ask { removePuzzle(crewId, gameId) }
    override suspend fun inviteCrew(gameId: String, crewId: String) = ask { inviteCrew(crewId, gameId) }
    override suspend fun room(gameId: String) = ask { CrewRoom.of(game(gameId)) }
    override suspend fun nameCrew(crewId: String, name: String?) = ask { nameCrew(crewId, name) }
    override suspend fun updateMe(crewId: String, body: CrewMeRequest) = ask { updateCrewMe(crewId, body) }
    override suspend fun leave(crewId: String) = ask { leaveCrew(crewId) }
    override suspend fun remove(userId: String, crewId: String) = ask { removePerson(crewId, userId) }
    override suspend fun newLink(crewId: String) = ask { newCrewLink(crewId) }
    override suspend fun joinPuzzle(gameId: String, crewId: String) = ask { joinCrewPuzzle(crewId, gameId).gameId }
    override suspend fun joinMaking(waitingRoomId: String, crewId: String) = ask { joinCrewSlop(crewId, waitingRoomId) }
    override suspend fun linkView(token: CrewToken) = ask { crewLinkView(token) }
    override suspend fun joinCrew(token: CrewToken) = ask { joinCrew(token) }
    override suspend fun invitations(tag: String?): CrewsAnswer<InvitationsAnswer> = ask {
        when (val read = invitations(ifNoneMatch = tag)) {
            is InvitationsRead.Listed -> InvitationsAnswer.Listed(read.list, read.tag)
            InvitationsRead.Unchanged -> InvitationsAnswer.Unchanged
        }
    }
    override suspend fun joinInvitation(id: String) = ask { joinInvitation(id) }
    override suspend fun mark(id: String, mark: InvitationMark) = ask { markInvitation(id, mark) }
    override suspend fun startGame(puzzleId: String, crewId: String?) =
        ask { createGame(CreateGameRequest(puzzleId = puzzleId, name = null, crewId = crewId)).gameId }
}

/** A failed call as the screens read it, as the web's `answersWith` digests a response: a code first, since
 *  some a screen knows are the server saying "not now", then what the status alone says. */
internal fun crewsFailure(error: Throwable): CrewsFailure {
    fun of(status: Int, envelope: APIErrorEnvelope): CrewsFailure {
        val code = envelope.code
        return when {
            code != null && code != APIErrorCode.INTERNAL -> CrewsFailure(code, envelope.how, envelope.crewId)
            status >= 500 -> CrewsFailure(CrewsFailure.Why.Offline)
            status == 404 -> CrewsFailure(CrewsFailure.Why.NotOpen)
            else -> CrewsFailure(CrewsFailure.Why.Unknown)
        }
    }
    return when (error) {
        is CrossyApiError.RateLimited -> CrewsFailure(CrewsFailure.Why.Busy)
        is CrossyApiError.TokenUnavailable -> CrewsFailure(CrewsFailure.Why.SignedOut)
        is CrossyApiError.Transport -> CrewsFailure(CrewsFailure.Why.Offline)
        is CrossyApiError.Api ->
            if (error.status == 401) CrewsFailure(CrewsFailure.Why.SignedOut) else of(error.status, error.envelope)
        // A route that is not there answers without the envelope: the account lacks the feature.
        is CrossyApiError.InvalidResponse -> CrewsFailure(
            when {
                error.status == 404 -> CrewsFailure.Why.NotOpen
                (error.status ?: 0) >= 500 -> CrewsFailure.Why.Offline
                else -> CrewsFailure.Why.Unknown
            },
        )
        else -> CrewsFailure(CrewsFailure.Why.Unknown)
    }
}
