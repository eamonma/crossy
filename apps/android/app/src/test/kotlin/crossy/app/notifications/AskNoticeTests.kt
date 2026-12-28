// Somebody asking about a clue, as Android draws it (design/solve/ASKING.md A17, A18, A21; PROTOCOL.md section 12h).

package crossy.app.notifications

import android.app.Notification
import android.app.NotificationManager
import android.content.Intent
import crossy.protocol.AskNotification
import crossy.protocol.ClueName
import crossy.protocol.Direction
import crossy.ui.copy.Copy
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AskNoticeTests {
    private val context = RuntimeEnvironment.getApplication()
    private val manager = context.getSystemService(NotificationManager::class.java)
    private val phone = AndroidNotifications(context) { null }

    private fun ask(gameId: String = "g-1", number: Int = 36, at: String = "2026-12-27T20:00:00.000Z", sounds: Boolean = true) =
        AskNotification(gameId, ClueName(number, Direction.DOWN), at, sounds, "Greg Olsen asked you about $number Down", "Sharp turn")

    private fun up(): List<Notification> = manager.activeNotifications.map { it.notification }

    @Test
    fun itSaysWhoAndWhat_withOneButton_A17() {
        phone.show(ask())
        val one = up().single()
        assertEquals("Greg Olsen asked you about 36 Down", one.extras.getString(Notification.EXTRA_TITLE))
        assertEquals("Sharp turn", one.extras.getString(Notification.EXTRA_TEXT))
        assertEquals(listOf(Copy.asking.mute.mute), one.actions.map { "${it.title}" })
        assertEquals(Copy.notifications.clue.channel, "${manager.getNotificationChannel(one.channelId).name}")
        assertEquals(0, one.number)
    }

    @Test
    fun aRoomHasOne_whichKnowsWhenItWasAsked_A17() {
        phone.show(ask())
        phone.show(ask(number = 6, at = "2026-12-27T20:00:09.000Z"))
        phone.show(ask("g-2"))
        assertEquals(mapOf("g-1" to "2026-12-27T20:00:09.000Z", "g-2" to "2026-12-27T20:00:00.000Z"), phone.shownAsks())
        assertTrue("an invitation is another kind", phone.shown().isEmpty())
        phone.takeAwayAsks(listOf("g-1"))
        assertEquals(setOf("g-2"), phone.shownAsks().keys)
    }

    @Test
    fun aPressOpensTheRoomOnTheClue_andNotAgainFromRecents_A18() {
        phone.show(ask())
        val intent = shadowOf(up().single().contentIntent).savedIntent
        assertEquals(AskPressed("g-1", ClueName(36, Direction.DOWN)), AskPress.of(intent))
        assertNull(InvitationPress.of(intent))
        assertNull(AskPress.of(Intent(intent).addFlags(Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY)))
        assertNull(AskPress.of(Intent()))
    }

    @Test
    fun twoRoomsPressesLeadToTwoRooms_A18() {
        phone.show(ask())
        phone.show(ask("g-2", number = 6))
        val rooms = up().map { AskPress.of(shadowOf(it.contentIntent).savedIntent)?.gameId }.toSet()
        assertEquals(setOf<String?>("g-1", "g-2"), rooms)
        assertNotNull(up().first().actions.single().actionIntent)
    }
}
