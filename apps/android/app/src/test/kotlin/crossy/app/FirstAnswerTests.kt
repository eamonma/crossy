// What a room is born with, from its first answer (PROTOCOL.md section 12): who is in it, and who they are once the
// game is over.

package crossy.app

import crossy.protocol.ClientPuzzle
import crossy.protocol.Clues
import crossy.protocol.GameView
import crossy.protocol.Role
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class FirstAnswerTests {
    private fun view(vararg members: GameView.Member) = GameView(
        gameId = "g", createdBy = "ann", createdAt = "2026-12-20T20:00:00.000Z", name = null, inviteCode = "ABCD2345",
        puzzle = ClientPuzzle(1, 1, emptyList(), emptyList(), clues = Clues(emptyList(), emptyList())), members = members.toList(),
        session = GameView.SessionEndpoint("wss://session.example"),
    )

    @Test
    fun aFinishedRoomsPeopleAreNamedAndColoured_andNobodyIsHereUntilTheWelcome() {
        val seats = view(GameView.Member("ann", Role.HOST, "t", displayName = "Ann", color = "#7F77DD"), GameView.Member("bo", Role.SOLVER, "t")).seedRoster()
        assertEquals(listOf("Ann" to "#7F77DD", "" to ""), seats.map { it.displayName to it.color })
        assertTrue(seats.none { it.connected })
    }
}
