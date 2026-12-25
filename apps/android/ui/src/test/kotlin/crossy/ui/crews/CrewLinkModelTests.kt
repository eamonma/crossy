package crossy.ui.crews

import crossy.protocol.APIErrorCode
import crossy.protocol.CrewLinkPerson
import crossy.protocol.CrewLinkView
import crossy.protocol.CrewToken
import crossy.ui.copy.Copy
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// What a crew's link is, and what pressing Join came to. Twin of iOS CrewLinkModelTests.

class CrewLinkModelTests {
    private val server = CrewsStandIn()
    private val model = CrewLinkModel(CrewToken.of("mM3nq0aVt8Lx2cYb7RkQzA")!!, server)
    private val view = CrewLinkView("Sunday crew", listOf(CrewLinkPerson("Maya", 0), CrewLinkPerson(null, 3)), full = false)

    @Test
    fun `a link says who is in the crew, and keeps a place for the reader`() {
        assertEquals("Sunday crew is Maya and Someone.", CrewLinkModel.line(view))
        assertEquals(
            listOf(CrewChair.Stands.UP, CrewChair.Stands.UP, CrewChair.Stands.YOURS), CrewLinkModel.chairs(view).map { it.stands },
        )
        val full = view.copy(name = null, full = true)
        assertEquals(listOf(CrewChair.Stands.UP, CrewChair.Stands.UP), CrewLinkModel.chairs(full).map { it.stands })
        assertEquals("Maya and Someone solve crosswords together.", CrewLinkModel.line(full))
    }

    @Test
    fun `each end of a link is told from the others`() = runTest {
        for ((code, end) in listOf(
            APIErrorCode.CREW_LINK_REPLACED to CrewLinkModel.Link.Replaced,
            APIErrorCode.CREW_LINK_NOT_FOUND to CrewLinkModel.Link.NotFound,
        )) {
            server.link = CrewsAnswer.Failed(CrewsFailure(code))
            model.load()
            assertEquals(end, model.link)
        }
        server.link = offline
        model.load()
        assertEquals(CrewLinkModel.Link.Failed(CrewsFailure(CrewsFailure.Why.Offline)), model.link)
    }

    @Test
    fun `somebody removed learns so only when they press Join`() = runTest {
        server.link = CrewsAnswer.Got(view)
        model.load()
        assertEquals(CrewLinkModel.Link.Open(view), model.link)
        server.joinedCrew = CrewsAnswer.Failed(CrewsFailure(APIErrorCode.DENIED))
        assertNull(model.join())
        assertEquals(CrewLinkModel.Link.Denied, model.link)
    }

    @Test
    fun `the last place taken meanwhile shows a full crew`() = runTest {
        server.link = CrewsAnswer.Got(view)
        model.load()
        server.joinedCrew = CrewsAnswer.Failed(CrewsFailure(APIErrorCode.CREW_FULL))
        model.join()
        assertEquals(Copy.crews.error.full, model.problem)
        assertTrue((model.link as CrewLinkModel.Link.Open).view.full)
    }

    @Test
    fun `in twenty crews the link stays open, and says why`() = runTest {
        server.link = CrewsAnswer.Got(view)
        model.load()
        server.joinedCrew = CrewsAnswer.Failed(CrewsFailure(APIErrorCode.CREW_LIMIT))
        model.join()
        assertEquals(CrewLinkModel.Link.Open(view), model.link)
        assertEquals(Copy.crews.error.limit, model.problem)
    }
}
