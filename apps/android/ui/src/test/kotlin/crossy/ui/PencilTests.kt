package crossy.ui

import crossy.protocol.Board
import crossy.protocol.Cell
import crossy.protocol.ClearCellMessage
import crossy.protocol.ClientMessage
import crossy.protocol.GameStatus
import crossy.protocol.PlaceLetterMessage
import crossy.protocol.Role
import crossy.protocol.ServerMessage
import crossy.protocol.WelcomeMessage
import crossy.store.BoardNavigation
import crossy.store.GameStore
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

// Pencil in the room (D33): the mode is the room screen's local state, each keystroke carries it to
// the store, and the board paints pencil letters in graphite. Real render models come from driving a
// GameStore, so the view cannot drift from the store's own pencil rules (vectors/v1/client-store).
class PencilTests {
    private val geometry = GridGeometry(
        rows = 1, cols = 5, blocks = emptySet(), circles = emptySet(), shadedCircles = emptySet(), numbers = emptyMap(),
    )

    private fun board(status: GameStatus = GameStatus.ONGOING, cells: List<Cell> = List(5) { Cell(null, null) }) = Board(
        seq = 0,
        status = status,
        firstFillAt = null,
        completedAt = null,
        abandonedAt = null,
        cells = cells,
        checkedWrongCells = emptyList(),
        checkCount = 0,
        participants = emptyList(),
        cursors = emptyList(),
        recentCommandIds = emptyList(),
        stats = null,
    )

    private fun store(board: Board = board()): GameStore {
        var next = 0
        val store = GameStore(newCommandId = { "c${next++}" })
        store.receive(ServerMessage.Welcome(WelcomeMessage(1, WelcomeMessage.SelfIdentity("me", Role.SOLVER), board)))
        return store
    }

    // --- Mode: the keystroke carries it ---

    @Test
    fun typingInPencilModeWritesPencil_andInkModeWritesInk_D33() {
        val store = store()
        PencilInput.write(store, listOf(GridMutation.Place(0, "A")), pencil = true)
        PencilInput.write(store, listOf(GridMutation.Place(1, "B")), pencil = false)
        assertEquals(
            listOf<ClientMessage>(
                ClientMessage.PlaceLetter(PlaceLetterMessage("c0", 0, "A", pencil = true)),
                ClientMessage.PlaceLetter(PlaceLetterMessage("c1", 1, "B")),
            ),
            store.outbox,
        )
        assertEquals(setOf(0), PencilInput.cells(store.render.value, geometry))
    }

    @Test
    fun theSameLetterInTheOtherModeInksOrDowngradesIt_D33() {
        val store = store()
        PencilInput.write(store, listOf(GridMutation.Place(0, "A")), pencil = true)
        PencilInput.write(store, listOf(GridMutation.Place(0, "A")), pencil = false)
        assertEquals(emptySet<Int>(), PencilInput.cells(store.render.value, geometry), "ink over the guess inks it")
        PencilInput.write(store, listOf(GridMutation.Place(0, "A")), pencil = true)
        assertEquals(setOf(0), PencilInput.cells(store.render.value, geometry), "pencil over ink downgrades it")
    }

    @Test
    fun backspaceClearsInEitherMode_andAClearCarriesNoFlag_D33() {
        val store = store(board(cells = listOf(Cell("A", "me", p = true), Cell("B", "me")) + List(3) { Cell(null, null) }))
        PencilInput.write(store, listOf(GridMutation.Clear(0)), pencil = true)
        PencilInput.write(store, listOf(GridMutation.Clear(1)), pencil = false)
        assertEquals(
            listOf<ClientMessage>(
                ClientMessage.ClearCell(ClearCellMessage("c0", 0)),
                ClientMessage.ClearCell(ClearCellMessage("c1", 1)),
            ),
            store.outbox,
        )
        assertEquals(emptySet<Int>(), PencilInput.cells(store.render.value, geometry))
    }

    // --- Rendering ---

    @Test
    fun aSolvedBoardRendersEveryLetterAsInk_D33() {
        val cells = listOf(Cell("A", "me", p = true), Cell("B", "me")) + List(3) { Cell(null, null) }
        assertEquals(setOf(0), PencilInput.cells(store(board(cells = cells)).render.value, geometry))
        assertEquals(
            emptySet<Int>(),
            PencilInput.cells(store(board(status = GameStatus.COMPLETED, cells = cells)).render.value, geometry),
        )
    }

    @Test
    fun aPencilLetterCountsAsFilledForNavigation_D33() {
        // The navigation's filled set is the composite's letters, pencil included, so a pencilled
        // square behaves as a filled one: backspace on it clears in place instead of stepping back.
        val cells = listOf(Cell(null, null)) + List(4) { Cell("A", "me", p = true) }
        val render = store(board(cells = cells)).render.value
        val filled = boardValues(render, geometry).keys
        assertEquals(setOf(1, 2, 3, 4), filled)
        val nav = BoardNavigation.Geometry(cols = 5, rows = 1, blocks = emptySet())
        val back = InputActions.backspace(InputEnv(nav, filled, GridSelection(2, isAcross = true), frozen = false))
        assertEquals(listOf<GridMutation>(GridMutation.Clear(2)), back.mutations)
        assertEquals(GridSelection(2, isAcross = true), back.selection)
    }

    @Test
    fun pencilGlyphsAreOneWeightLighterThanInk_onEveryGround_D33() {
        assertEquals(500, GridGround.STUDIO.pencilGlyphWeight)
        assertEquals(400, GridGround.OBSERVATORY.pencilGlyphWeight)
        for (ground in GridGround.entries) assertEquals(ground.glyphWeight - 100, ground.pencilGlyphWeight)
    }

    @Test
    fun graphiteIsTheBoardsOwnRole_neverAnIdentityColor_D33() {
        for (ground in GridGround.entries) {
            assertEquals(ground.board.graphite, ground.graphite)
            assertFalse(ground.graphite == ground.tokens.ink, "$ground: graphite must differ from ink")
            assertTrue(ground.graphite.contrast(ground.board.cell) >= 3.0, "$ground: graphite on the square")
        }
    }
}
