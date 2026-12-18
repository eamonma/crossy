// The states of design/post-game/ENDGAME.md section 3, as the two answers add up to them. Twin of
// apps/web src/endgame/wire.test.ts "the states of ENDGAME.md section 3".

package crossy.store.endgame

import crossy.protocol.KeystrokesResponse
import crossy.protocol.RouteResult
import crossy.protocol.WirePick
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class EndgameDataTests {
    private val log = KeystrokesResponse(0.0, emptyList(), emptyList())
    private val picks = listOf(WirePick("finish", "last-square", 1.0, 0.0, listOf(1), emptyList()))

    @Test
    fun waitsForBothAnswersBeforeItSettlesOnAForm() {
        assertEquals(EndgameData.Loading, endgameData(null, null))
        assertEquals(EndgameData.Loading, endgameData(RouteResult.Ok(log), null))
        assertEquals(EndgameData.Loading, endgameData(null, RouteResult.Ok(picks)))
    }

    @Test
    fun bothRoutesAnswerThePlay() {
        assertEquals(EndgameData.Play(log, picks), endgameData(RouteResult.Ok(log), RouteResult.Ok(picks)))
    }

    @Test
    fun aLaterJoinerHasPicksAndA403AndGetsTheListWithNoPlay_INV6() {
        assertEquals(EndgameData.List(picks), endgameData(RouteResult.Forbidden, RouteResult.Ok(picks)))
    }

    @Test
    fun keystrokesFailingForAnyOtherReasonStillGiveTheList() {
        assertEquals(EndgameData.List(picks), endgameData(RouteResult.Absent, RouteResult.Ok(picks)))
    }

    @Test
    fun neitherRouteAnswersTheFinishedBoardAtRest() {
        assertEquals(EndgameData.Rest, endgameData(RouteResult.Absent, RouteResult.Absent))
        assertEquals(EndgameData.Rest, endgameData(RouteResult.Forbidden, RouteResult.Forbidden))
    }

    @Test
    fun keystrokesWithoutPicksPlayEveryWordRowAndNoPick() {
        assertEquals(EndgameData.Play(log, emptyList()), endgameData(RouteResult.Ok(log), RouteResult.Absent))
    }

    @Test
    fun theFormFollowsTheDataAndReducedMotion() {
        val play = EndgameData.Play(log, picks)
        assertEquals(EndgameForm.PLAY, EndgameForm.of(play, reducedMotion = false))
        assertEquals(EndgameForm.STEPPED_LIST, EndgameForm.of(play, reducedMotion = true))
        assertEquals(EndgameForm.LIST, EndgameForm.of(EndgameData.List(picks), reducedMotion = false))
        assertEquals(EndgameForm.LIST, EndgameForm.of(EndgameData.List(picks), reducedMotion = true))
        assertEquals(EndgameForm.REST, EndgameForm.of(EndgameData.Rest, reducedMotion = false))
        assertEquals(EndgameForm.REST, EndgameForm.of(EndgameData.Loading, reducedMotion = true))
    }

    /** A room's titles change nothing about which form it draws: a room without them, or with them,
     *  reads its picks the same (ENDGAME.md section 5.9). */
    @Test
    fun theTitlesNeverChangeTheForm() {
        val withTitles = crossy.protocol.PicksResponse(picks, crossy.protocol.WireTitles(emptyList()))
        val without = crossy.protocol.PicksResponse(picks, null)
        assertEquals(RouteResult.Ok(picks), RouteResult.Ok(withTitles).picksOnly())
        assertEquals(RouteResult.Ok(picks), RouteResult.Ok(without).picksOnly())
        assertEquals(RouteResult.Forbidden, (RouteResult.Forbidden as RouteResult<crossy.protocol.PicksResponse>).picksOnly())
        assertEquals(RouteResult.Absent, (RouteResult.Absent as RouteResult<crossy.protocol.PicksResponse>).picksOnly())
        assertEquals(endgameData(RouteResult.Ok(log), RouteResult.Ok(picks)), endgameData(RouteResult.Ok(log), RouteResult.Ok(withTitles).picksOnly()))
    }
}
