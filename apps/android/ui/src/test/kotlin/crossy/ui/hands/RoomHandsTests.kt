// Which letters of a room are drawn in the hand they were written in (D54), from real render models: the store's own
// rules decide, and the hands here are made up.

package crossy.ui.hands

import crossy.hand.Hand
import crossy.hand.HandPoint
import crossy.hand.text
import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.GameStatus
import crossy.protocol.Participant
import crossy.protocol.Role
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.GameStore
import crossy.design.IdentityRoster
import crossy.ui.GridGeometry
import crossy.ui.GridGround
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class RoomHandsTests {
    private val grounds = listOf(GridGround.STUDIO, GridGround.OBSERVATORY)

    @Test
    fun aHandIsTheStoresComposite_overlayIncluded_INV10() {
        val store = store(mapOf(0 to Cell("S", ANA, h = downStroke()), 6 to Cell("A", BEE)))
        assertEquals("a typed letter has none", setOf(0), hands(store).keys)
        store.placeLetter(1, "O", hand = downStroke(0.4))
        assertEquals("one not yet sent is drawn as it will be", setOf(0, 1), hands(store).keys)
        store.placeLetter(0, "S")
        assertEquals("the same letter typed over it is print", setOf(1), hands(store).keys)
        store.clearCell(1)
        assertTrue(hands(store).isEmpty())
    }

    @Test
    fun aHandThatDoesNotReadIsThePrintedLetter_D54() {
        val store = store(mapOf(0 to Cell("S", ANA, h = "not a hand"), 1 to Cell("T", BEE, h = "AgEC")))
        assertTrue(hands(store).isEmpty())
        assertEquals("S", store.render.value.renderValue(0))
    }

    @Test
    fun aFriendsHandIsInTheirColour_andYoursInTheBoardsInk() {
        val store = store(mapOf(0 to Cell("S", ANA, h = downStroke()), 6 to Cell("A", BEE, h = downStroke()), 7 to Cell("B", "gone", h = downStroke())))
        for (ground in grounds) {
            val hands = hands(store, ground)
            assertNull(hands.getValue(0).color)
            assertEquals(ground.rosterColor(IdentityRoster.colorForWireColor(BEES)!!), hands.getValue(6).color)
            assertEquals("somebody who has left", ground.rosterColor(IdentityRoster.color("gone")), hands.getValue(7).color)
        }
        store.placeLetter(6, "B", hand = downStroke(0.3))
        assertNull("yours over a friend's is yours before the room has answered", hands(store).getValue(6).color)
    }

    @Test
    fun aFinishedBoardIsAllInk() {
        val hands = hands(store(mapOf(6 to Cell("A", BEE, h = downStroke())), GameStatus.COMPLETED))
        assertNull("who wrote it is the colour under it", hands.getValue(6).color)
    }

    @Test
    fun aPressSaysWhatItWasReadAs_andThePressAgainPutsThatAway() {
        val store = store(mapOf(0 to Cell("S", ANA, h = downStroke()), 6 to Cell("A", BEE, h = downStroke()), 7 to Cell("T", BEE)))
        fun reading(asked: HandAsked?) = asked?.reading(hands(store), mapOf(0 to "S", 6 to "A", 7 to "T"))
        val first = HandAsked.after(null, 0, hands(store))
        assertEquals("S", reading(first))
        assertNull(HandAsked.after(first, 0, hands(store)))
        val second = HandAsked.after(first, 6, hands(store))
        assertEquals("the same hand in another square is another letter", "A", reading(second))
        assertNull("a printed letter says itself", HandAsked.after(second, 7, hands(store)))
        store.placeLetter(6, "B", hand = downStroke(0.3))
        assertNull("another letter was written there since", reading(second))
    }

    // The shapes

    @Test
    fun aShapeIsMadeOnce_andTheyDoNotGrowWithoutEnd() {
        val shapes = HandShapes(most = 4)
        val first = shapes.shape(downStroke())
        assertNotNull(first)
        assertSame(first, shapes.shape(downStroke()))
        repeat(2) { assertNull(shapes.shape("not a hand")) }
        assertEquals("one that does not read is not read twice", 2 to 2, shapes.counts)
        for (x in 1..9) shapes.shape(downStroke(x / 10.0))
        assertEquals(4, shapes.counts.second)
    }

    @Test
    fun aLineTooThinToSeeIsAsWideAsAStem() {
        val thin = Hand(listOf(listOf(HandPoint(0.5, 0.2, 0.008, 0.0), HandPoint(0.5, 0.8, 0.008, 0.2))))
        assertEquals(HandShapes.LEAST, thin.path().getBounds().width.toDouble(), 0.0001)
    }

    private fun hands(store: GameStore, ground: GridGround = GridGround.STUDIO) = roomHands(store.render.value, GEOMETRY, ground)

    private fun store(written: Map<Int, Cell>, status: GameStatus = GameStatus.ONGOING) = GameStore().also {
        val board = Board(
            seq = 3, status = status, firstFillAt = null, completedAt = null, abandonedAt = null,
            cells = List(25) { cell -> written[cell] ?: Cell(null, null) }, checkedWrongCells = emptyList(), checkCount = 0,
            participants = listOf(
                Participant(ANA, "Ana", "#6F66D4", Role.SOLVER, connected = true), Participant(BEE, "Bee", BEES, Role.SOLVER, connected = true),
            ),
            cursors = emptyList(), recentCommandIds = emptyList(), stats = null,
        )
        it.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity(ANA, Role.SOLVER), board)))
    }

    private companion object {
        const val ANA = "ana"
        const val BEE = "bee"
        const val BEES = "#DE5722"
        val GEOMETRY = GridGeometry(rows = 5, cols = 5, blocks = setOf(4, 20), circles = emptySet(), shadedCircles = emptySet(), numbers = emptyMap())
    }
}

/** One line down its square, a little different for each [x]. */
internal fun downStroke(x: Double = 0.5): String =
    Hand(listOf(listOf(HandPoint(x, 0.2, 0.07, 0.0), HandPoint(x, 0.8, 0.07, 0.3)))).text()!!
