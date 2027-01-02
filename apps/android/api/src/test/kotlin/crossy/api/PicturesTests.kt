// The bytes of a puzzle's pictures (PROTOCOL.md section 12, "A picture on the board"): asked for as a member, kept on the
// device by hash, held to a size, and let go of at sign-out.

package crossy.api

import java.io.File
import java.io.IOException
import java.security.MessageDigest
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okio.Buffer
import org.junit.jupiter.api.Assertions.assertArrayEquals
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir

class PicturesTests : MockServerTest() {
    @TempDir lateinit var folder: File

    private var asked = 0
    private var clock = 1_000_000L

    private fun shelf(limit: Long = 1_000) = PictureShelf(folder, limit, now = { clock += 1_000; clock })
    private fun sum(picture: ByteArray) = MessageDigest.getInstance("SHA-256").digest(picture).joinToString("") { "%02x".format(it) }
    private fun kept() = folder.list().orEmpty().sorted()

    private suspend fun PictureShelf.ask(name: String, answer: ByteArray?) = picture(name) {
        asked++
        answer ?: throw IOException()
    }

    @Test
    fun aPictureIsAskedForAsTheMember_andComesBackWhole_PROTOCOL12() = runBlocking {
        val bytes = byteArrayOf(0x89.toByte(), 0x50, 0, -1)
        server.enqueue(MockResponse().setHeader("Content-Type", "image/png").setBody(Buffer().write(bytes)))
        assertArrayEquals(bytes, client().gamePicture("g1", "ab"))
        val request = server.takeRequest()
        assertEquals("GET /games/g1/pictures/ab", "${request.method} ${request.path}")
        assertEquals("Bearer test-token", request.getHeader("Authorization"))
    }

    @Test
    fun aRoomOpenedAgainAsksForNothing() = runBlocking {
        val bytes = "a picture".encodeToByteArray()
        assertArrayEquals(bytes, shelf().ask(sum(bytes), bytes))
        // Another run of the app.
        assertArrayEquals(bytes, shelf().ask(sum(bytes), bytes))
        assertEquals(1, asked)
    }

    @Test
    fun bytesThatAreNotThePictureNamedAreNoPicture_andAreNotKept() = runBlocking {
        val bytes = "a picture".encodeToByteArray()
        assertNull(shelf().ask(sum(bytes), "another".encodeToByteArray()))
        assertEquals(emptyList<String>(), kept())
        // One that went bad on the device is asked for again.
        File(folder, sum(bytes)).writeText("torn")
        assertArrayEquals(bytes, shelf().ask(sum(bytes), bytes))
    }

    @Test
    fun oneThatDoesNotComeIsNull_andIsAskedForTheNextTime() = runBlocking {
        val bytes = "a picture".encodeToByteArray()
        val shelf = shelf()
        assertNull(shelf.ask(sum(bytes), null))
        assertArrayEquals(bytes, shelf.ask(sum(bytes), bytes))
    }

    @Test
    fun aNameThatIsNoHashIsNeverAskedForOrWritten() = runBlocking {
        for (name in listOf("", "../x", "A".repeat(64), "a".repeat(63))) assertNull(shelf().ask(name, ByteArray(0)), name)
        assertEquals(0, asked)
    }

    @Test
    fun theOnesNotLookedAtForLongestGoFirst_whenThereIsNoRoom() = runBlocking {
        val shelf = shelf(limit = 250)
        val pictures = List(3) { i -> ByteArray(100) { i.toByte() } }
        for (i in listOf(0, 1, 0, 2)) shelf.ask(sum(pictures[i]), pictures[i])
        assertEquals(listOf(sum(pictures[0]), sum(pictures[2])).sorted(), kept())
        // One that is larger than all the room there is comes to the board and is not kept.
        val huge = ByteArray(300) { 9 }
        assertArrayEquals(huge, shelf.ask(sum(huge), huge))
        assertEquals(listOf(sum(pictures[0]), sum(pictures[2])).sorted(), kept())
    }

    @Test
    fun signOutLetsGoOfAll_andOfOneStillOnItsWay() = runBlocking {
        val (bytes, late) = "a picture".encodeToByteArray() to "a late one".encodeToByteArray()
        val shelf = shelf()
        shelf.ask(sum(bytes), bytes)
        assertEquals(1, kept().size)
        shelf.picture(sum(late)) {
            shelf.forget()
            late
        }
        assertEquals(emptyList<String>(), kept())
    }
}
