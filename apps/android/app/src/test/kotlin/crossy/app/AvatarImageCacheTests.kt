// What the picture cache keeps, drops and asks for again (PROTOCOL.md section 4: a picture that is not there is the
// initial). A server on this machine answers, the clock is the test's own, and every load is over when load returns.

package crossy.app

import android.graphics.Bitmap
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.ImageBitmap
import java.io.ByteArrayOutputStream
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.mockwebserver.SocketPolicy
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = android.app.Application::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class AvatarImageCacheTests {
    private val server = MockWebServer()
    private val asked = mutableListOf<String>()
    private var answer: (path: String) -> MockResponse = { picture() }
    private var now = 1_000L

    @Before
    fun setUp() {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                synchronized(asked) { asked += request.path!! }
                return answer(request.path!!)
            }
        }
        server.start(LOOPBACK, 0)
    }

    @After
    fun tearDown() = server.shutdown()

    @Test
    fun aServersErrorIsAskedAboutAgainAfterAPause_andNotBefore() {
        for (status in listOf(500, 503, 429)) recovers { MockResponse().setResponseCode(status) }
    }

    @Test
    fun aLostConnectionIsAskedAboutAgainAfterAPause_andNotBefore() {
        recovers { MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AFTER_REQUEST) }
        recovers { picture().setSocketPolicy(SocketPolicy.DISCONNECT_DURING_RESPONSE_BODY) }
    }

    @Test
    fun aPictureThatIsNotThereOrIsNoPictureIsNeverAskedForAgain() {
        for (nothing in listOf(MockResponse().setResponseCode(404), MockResponse().setBody("<html>not a picture</html>"))) {
            asked.clear()
            answer = { nothing }
            val cache = cache()
            repeat(3) {
                cache.load(url("a"))
                now += A_DAY
            }
            assertNull(cache.image(url("a")))
            assertEquals(1, asked.size)
        }
    }

    @Test
    fun aHugePictureIsHeldAtAboutTheSizeOfTheLargestFace() {
        answer = { picture(1_600, 1_600) }
        val square = cache().loaded("square")
        assertTrue("${square.width}", square.width in FACE until 2 * FACE)

        // The shorter side fills the face.
        answer = { picture(1_200, 800) }
        val wide = cache().loaded("wide")
        assertTrue("${wide.height}", wide.height in FACE until 2 * FACE)

        // Long and thin, it is held to a face's worth of pixels all the same.
        answer = { picture(8_000, 120) }
        val strip = cache().loaded("strip")
        assertTrue("${strip.width} x ${strip.height}", strip.width * strip.height <= 8 * FACE * FACE)

        answer = { picture(60, 60) }
        assertEquals("a small one is left alone", 60, cache().loaded("small").width)
    }

    @Test
    fun aBodyPastTheLimitIsNoPicture_whetherOrNotTheServerSaysItsLength() {
        val limit = 20_000
        val body = png(10, 10) + ByteArray(limit)
        for (says in listOf(true, false)) {
            asked.clear()
            answer = {
                MockResponse().apply { if (says) setBody(Buffer().write(body)) else setChunkedBody(Buffer().write(body), 1_024) }
            }
            val cache = cache(maxDownloadBytes = limit.toLong())
            cache.load(url("a"))
            now += A_DAY
            cache.load(url("a"))
            assertNull(cache.image(url("a")))
            assertEquals(1, asked.size)
        }
    }

    @Test
    fun aFullCacheDropsThePictureUsedLongestAgo() {
        val cache = cache(maxHeldBytes = 2 * PICTURE_BYTES)
        cache.loaded("a")
        cache.loaded("b")
        cache.load(url("a"))
        cache.loaded("c")
        assertNull("b was used longest ago", cache.image(url("b")))
        assertNotNull(cache.image(url("a")))
        assertNotNull(cache.image(url("c")))
        assertEquals("nothing kept was fetched again", listOf("/a", "/b", "/c"), asked)
        assertNotNull("asked for again, it comes back", cache.loaded("b"))
    }

    @Test
    fun addressesWithNoPictureAreBoundedToo() {
        answer = { MockResponse().setResponseCode(404) }
        val cache = cache(maxSlots = 2)
        for (name in listOf("a", "b", "c", "a")) cache.load(url(name))
        assertEquals(listOf("/a", "/b", "/c", "/a"), asked)
    }

    @Test
    fun aPictureOnTheScreenStaysHoweverManyComeAfterIt_andIsFetchedOnce() {
        val cache = cache(maxHeldBytes = PICTURE_BYTES)
        var isShown by mutableStateOf(true)
        val drawn = mutableListOf<ImageBitmap?>()
        val context = RuntimeEnvironment.getApplication()
        shadowOf(context.packageManager).addActivityIfNotPresent(android.content.ComponentName(context, ComponentActivity::class.java))
        Robolectric.buildActivity(ComponentActivity::class.java).setup().use { controller ->
            controller.get().setContent { if (isShown) drawn += rememberAvatarBitmap(cache, url("seen")) }
            settle()
            val seen = cache.image(url("seen"))
            assertNotNull(seen)
            for (name in listOf("a", "b", "c")) {
                cache.loaded(name, orDropped = true)
                settle()
            }
            assertSame(seen, cache.image(url("seen")))
            assertTrue("once drawn, never gone: $drawn", drawn.dropWhile { it == null }.all { it === seen })
            assertEquals(1, asked.count { it == "/seen" })

            isShown = false
            settle()
            cache.loaded("d")
            assertNull("off the screen, it can go", cache.image(url("seen")))
        }
    }

    // --- Harness ---

    /** The first answer fails and the next is a picture: asked for again once the pause is over, and only then. */
    private fun recovers(failure: () -> MockResponse) {
        asked.clear()
        answer = { failure() }
        val cache = cache()
        repeat(3) { cache.load(url("a")) }
        assertNull(cache.image(url("a")))
        assertEquals("not in a loop", 1, asked.size)

        now += AvatarImageCache.RETRY_AFTER_MILLIS - 1
        cache.load(url("a"))
        assertEquals("not before the pause is over", 1, asked.size)

        now += 1
        cache.load(url("a"))
        assertEquals(2, asked.size)
        assertNull("a second failure waits its own pause", cache.image(url("a")))
        cache.load(url("a"))
        assertEquals(2, asked.size)

        answer = { picture() }
        now += AvatarImageCache.RETRY_AFTER_MILLIS
        assertNotNull(cache.loaded("a"))
        now += A_DAY
        cache.load(url("a"))
        assertEquals("a picture is asked for once", 3, asked.size)
    }

    private fun cache(
        maxHeldBytes: Long = 1_000 * PICTURE_BYTES,
        maxDownloadBytes: Long = 1_000_000,
        maxSlots: Int = 100,
    ) = AvatarImageCache(
        // Without OkHttp's own second try, every answer is counted.
        client = OkHttpClient.Builder().retryOnConnectionFailure(false).build(),
        largestFacePx = FACE,
        scope = CoroutineScope(Dispatchers.Unconfined),
        io = Dispatchers.Unconfined,
        clock = { now },
        maxHeldBytes = maxHeldBytes,
        maxDownloadBytes = maxDownloadBytes,
        maxSlots = maxSlots,
    )

    private fun AvatarImageCache.loaded(name: String, orDropped: Boolean = false): ImageBitmap {
        load(url(name))
        val image = image(url(name))
        if (image == null && orDropped) return ImageBitmap(1, 1)
        return image ?: throw AssertionError("$name did not load")
    }

    private fun url(name: String) = "http://${LOOPBACK.hostAddress}:${server.port}/$name"

    private fun settle() = repeat(5) { shadowOf(android.os.Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(32)) }

    private fun picture(width: Int = SIDE, height: Int = SIDE) = MockResponse().setBody(Buffer().write(png(width, height)))

    private fun png(width: Int, height: Int): ByteArray {
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888).apply { eraseColor(0xFFFF00FF.toInt()) }
        return ByteArrayOutputStream().also { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
    }

    private companion object {
        /** By number, so there is one way to it: OkHttp tries another way first once one has failed. */
        val LOOPBACK: java.net.InetAddress = java.net.InetAddress.getByAddress(byteArrayOf(127, 0, 0, 1))
        const val FACE = 100
        const val SIDE = 50
        const val PICTURE_BYTES = SIDE * SIDE * 4L
        const val A_DAY = 86_400_000L
    }
}
