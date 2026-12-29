// The avatar image cache: one url-keyed, in-memory store that fetches a person's avatar once and
// hands the decoded image to every surface that shows them (twin of iOS AvatarImage.swift; DESIGN.md
// §3: the people are the color; PROTOCOL.md §4: the avatarUrl is opaque and nullable, and a null,
// loading, or failed url is the colored initial, the floor). This file owns only "url -> image": the
// puck composition (RosterPuck) is pure :ui and reads whatever image this hands it now.
//
// Hand-rolled over OkHttp rather than Coil, mirroring iOS's dependency-free posture (URLSession, no
// image library): the app already carries one OkHttpClient for the API, and a person's five surfaces
// share one small cache, so a library earns no weight here. The slots map is Compose snapshot state,
// so a puck that read a url before the load landed re-renders the instant the image publishes, the
// same live behavior iOS gets from @Observable.
//
// What it keeps. A url with no picture behind it (a 404, a body that is no image) is a miss and is not
// asked for again. One that failed on the way (no network, a 5xx) is asked for again by the first
// surface to show that person after a pause, never on a timer. A picture is decoded to about the size of
// the largest face and no bigger. Past its bound the cache drops what was used longest ago, but never a
// picture that is on the screen, so a face cannot flicker back to its initial or be fetched in circles.

package crossy.app

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.SystemClock
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalDensity
import crossy.ui.LARGEST_FACE
import java.io.IOException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request

/** Everything but the fetch itself runs on [scope]'s one thread. */
class AvatarImageCache(
    private val client: OkHttpClient,
    /** The widest any face is drawn, in pixels. A picture is decoded to cover it. */
    private val largestFacePx: Int,
    // The load coroutines' home. Main-immediate so the snapshot writes that publish an image land on
    // the same dispatcher Compose reads on; the network hop itself is shifted to IO below.
    private val scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate),
    private val io: CoroutineDispatcher = Dispatchers.IO,
    /** Milliseconds that only go forward. */
    private val clock: () -> Long = SystemClock::elapsedRealtime,
    private val maxHeldBytes: Long = 24L * 1024 * 1024,
    private val maxDownloadBytes: Long = 8L * 1024 * 1024,
    private val maxSlots: Int = 512,
) {
    /** A settled slot. Absence from the map means not requested, or dropped. */
    private sealed interface Slot {
        data class Img(val bitmap: ImageBitmap, val bytes: Long) : Slot

        /** There is no picture there. */
        data object Miss : Slot

        /** It did not arrive; it may be asked for again from [retryAt]. */
        data class Failed(val retryAt: Long) : Slot
    }

    private val slots = mutableStateMapOf<String, Slot>()
    private val inFlight = mutableSetOf<String>()

    /** Every settled url, the one used longest ago first. */
    private val byUse = LinkedHashSet<String>()

    /** How many faces on the screen show each url. */
    private val shown = mutableMapOf<String, Int>()

    /** The cached image for a url, or null while loading, on a miss, or before the first request.
     *  Reading this during composition registers snapshot observation, so the puck re-renders when a
     *  load publishes. */
    fun image(url: String): ImageBitmap? = (slots[url] as? Slot.Img)?.bitmap

    /** Begin a load unless this url is settled or already fetching. Idempotent, so every surface that
     *  shows a person may call it; one that failed is asked for again only after its pause. */
    fun load(url: String) {
        if (url in inFlight) return
        val slot = slots[url]
        if (slot != null) used(url)
        if (slot != null && !(slot is Slot.Failed && clock() >= slot.retryAt)) return
        inFlight.add(url)
        scope.launch {
            val settled = withContext(io) { fetch(url) }
            inFlight.remove(url)
            slots[url] = settled
            used(url)
            trim()
        }
    }

    /** A face showing this url is on the screen: its picture is loaded, and stays until [hide]. */
    fun show(url: String) {
        shown[url] = (shown[url] ?: 0) + 1
        load(url)
    }

    /** One face showing this url has left the screen. */
    fun hide(url: String) {
        val left = (shown[url] ?: return) - 1
        if (left > 0) shown[url] = left else shown.remove(url)
        if (slots.containsKey(url)) used(url)
        trim()
    }

    private fun used(url: String) {
        byUse.remove(url)
        byUse.add(url)
    }

    private fun trim() {
        var bytes = slots.values.sumOf { (it as? Slot.Img)?.bytes ?: 0L }
        val oldest = byUse.iterator()
        while ((bytes > maxHeldBytes || slots.size > maxSlots) && oldest.hasNext()) {
            val url = oldest.next()
            if (url in shown || url in inFlight) continue
            oldest.remove()
            bytes -= (slots.remove(url) as? Slot.Img)?.bytes ?: 0L
        }
    }

    /** The url is never logged: it is opaque identity material. */
    private fun fetch(url: String): Slot =
        try {
            client.newCall(Request.Builder().url(url).build()).execute().use { response ->
                val source = response.body?.source()
                when {
                    response.code >= 500 || response.code in ASK_LATER -> failed()
                    !response.isSuccessful || source == null -> Slot.Miss
                    // Reads no further than the limit, whatever length the server gives.
                    source.request(maxDownloadBytes + 1) -> Slot.Miss
                    else -> decode(source.readByteArray())?.let { Slot.Img(it.asImageBitmap(), it.allocationByteCount.toLong()) }
                        ?: Slot.Miss
                }
            }
        } catch (e: IOException) {
            failed()
        } catch (e: Exception) {
            // Not an address OkHttp can ask at all.
            Slot.Miss
        }

    private fun failed() = Slot.Failed(clock() + RETRY_AFTER_MILLIS)

    /** The picture at about the size of the largest face, or null where the bytes are no image. */
    private fun decode(bytes: ByteArray): Bitmap? {
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
        if (options.outWidth <= 0 || options.outHeight <= 0) return null
        options.inSampleSize = sampleSize(options.outWidth, options.outHeight)
        options.inJustDecodeBounds = false
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
    }

    /** The largest power of two that leaves the shorter side covering the face, since a face crops to fill
     *  its circle; and past that, for a long thin picture, the least that keeps it to a few faces' pixels. */
    private fun sampleSize(width: Int, height: Int): Int {
        var sample = 1
        while (minOf(width, height) / (sample * 2) >= largestFacePx) sample *= 2
        val most = 8L * largestFacePx * largestFacePx
        while ((width / sample).toLong() * (height / sample) > most) sample *= 2
        return sample
    }

    companion object {
        /** How long a url that failed is left alone. */
        const val RETRY_AFTER_MILLIS = 30_000L

        /** The refusals that mean later and not never: the request took too long, and too many requests. */
        private val ASK_LATER = setOf(408, 429)
    }
}

/** The live bridge a puck sits behind: kick the load for `url` (idempotent), keep it while the puck is
 *  on the screen, and return the cache's current image for it (null until the first load lands, or
 *  forever on a miss). A null url resolves to null with no load. Reading `cache.image` here subscribes
 *  the caller to the snapshot slot, so a later-arriving image recomposes the puck. Mirrors iOS
 *  RosterPuckView's `.task(id:)` + read. */
@Composable
fun rememberAvatarBitmap(cache: AvatarImageCache, url: String?): ImageBitmap? {
    if (url == null) return null
    DisposableEffect(cache, url) {
        cache.show(url)
        onDispose { cache.hide(url) }
    }
    return cache.image(url)
}

/** One avatar cache per host that shows a puck (iOS: "This screen mounts outside the room, so it owns
 *  its own instance"). A fresh OkHttpClient shares OkHttp's process-wide pools, so this is cheap. */
@Composable
fun rememberAvatarImageCache(): AvatarImageCache {
    val largestFace = with(LocalDensity.current) { LARGEST_FACE.roundToPx() }
    return remember { AvatarImageCache(OkHttpClient(), largestFace) }
}
