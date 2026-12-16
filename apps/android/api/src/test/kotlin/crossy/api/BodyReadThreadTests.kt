// A response's body is read on OkHttp's own thread, never the caller's. On Android the caller is
// usually the main thread, where reading a body still streaming from the socket throws
// NetworkOnMainThreadException: Rooms failed to load whenever GET /games answered in more than one
// read. The bridge (Http.kt await) buffers the body before it resumes the caller.

package crossy.api

import java.util.Collections
import java.util.concurrent.Executors
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.ResponseBody
import okhttp3.ResponseBody.Companion.asResponseBody
import okio.Buffer
import okio.ForwardingSource
import okio.buffer
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class BodyReadThreadTests : MockServerTest() {
    /** The threads a body was read on. */
    private val readers: MutableSet<String> = Collections.synchronizedSet(LinkedHashSet())

    private fun watched(body: ResponseBody): ResponseBody {
        val source = object : ForwardingSource(body.source()) {
            override fun read(sink: Buffer, byteCount: Long): Long {
                readers += Thread.currentThread().name
                return super.read(sink, byteCount)
            }
        }
        return source.buffer().asResponseBody(body.contentType(), body.contentLength())
    }

    private val http = OkHttpClient.Builder()
        .addNetworkInterceptor { chain ->
            val response = chain.proceed(chain.request())
            response.newBuilder().body(watched(response.body!!)).build()
        }
        .build()

    @Test
    fun theRoomsListIsReadOffTheCallersThread() {
        server.enqueue(jsonResponse(200, """{"games":[],"nextBefore":null}"""))
        val caller = Executors.newSingleThreadExecutor { Thread(it, "caller") }
        try {
            val page = runBlocking {
                withContext(caller.asCoroutineDispatcher()) {
                    CrossyApiClient(baseUrl(), InjectedTokenProvider("t"), http).listGames()
                }
            }
            assertEquals(0, page.rows.size)
            assertTrue(readers.isNotEmpty(), "the body was read")
            // Coroutine debugging names the thread "caller @coroutine#1".
            assertFalse(readers.any { it.startsWith("caller") }, "read on ${readers.joinToString()}")
        } finally {
            caller.shutdown()
        }
    }
}
