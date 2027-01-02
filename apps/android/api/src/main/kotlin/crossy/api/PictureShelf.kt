// The pictures of puzzles, kept on this device by hash (PROTOCOL.md section 12, "A picture on the board"), so that a
// room opened again asks for none. A picture's name is its contents, so one that is here is never out of date, and one
// whose bytes do not match its name is no picture. They were read as a member of a room: signing out lets go of them.

package crossy.api

import java.io.File
import java.io.IOException
import java.security.MessageDigest
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/** [limit] is in bytes: a dozen of the largest pictures the server keeps, and hundreds of the usual ones. */
public class PictureShelf(
    private val folder: File,
    private val limit: Long = 48L shl 20,
    private val now: () -> Long = System::currentTimeMillis,
    private val io: CoroutineDispatcher = Dispatchers.IO,
) {
    private val files = Mutex()

    /** Changes when everything is let go of, so that one on its way then is not kept. */
    private var turn = 0

    /** The picture with this hash, from here or from [ask]. Null for one that does not come, for whatever reason, and for
     *  one that is not what its name says. */
    public suspend fun picture(hash: String, ask: suspend () -> ByteArray): ByteArray? = withContext(io) {
        if (!HASH.matches(hash)) return@withContext null
        val asked = files.withLock {
            held(hash)?.let { return@withContext it }
            turn
        }
        val picture = try {
            ask()
        } catch (stopped: CancellationException) {
            throw stopped
        } catch (_: Exception) {
            return@withContext null
        }
        if (nameOf(picture) != hash) return@withContext null
        files.withLock { if (asked == turn) keep(picture, hash) }
        picture
    }

    public suspend fun forget(): Unit = withContext(io) {
        files.withLock {
            turn += 1
            folder.deleteRecursively()
        }
    }

    private fun held(hash: String): ByteArray? {
        val file = File(folder, hash)
        val picture = try {
            file.takeIf { it.isFile }?.readBytes() ?: return null
        } catch (_: IOException) {
            return null
        }
        if (nameOf(picture) != hash) {
            file.delete()
            return null
        }
        file.setLastModified(now())
        return picture
    }

    /** A device with no room for it costs only the keeping. */
    private fun keep(picture: ByteArray, hash: String) {
        if (picture.size > limit) return
        makeRoom(picture.size)
        try {
            folder.mkdirs()
            val whole = File(folder, hash)
            // Under another name until all of it is there, so one that was cut short is never taken for the picture.
            val part = File(folder, "$hash.part").apply { writeBytes(picture) }
            if (!part.renameTo(whole)) part.delete()
            whole.setLastModified(now())
        } catch (_: IOException) {
            File(folder, "$hash.part").delete()
        }
    }

    /** The ones not looked at for longest go first. */
    private fun makeRoom(size: Int) {
        val held = folder.listFiles().orEmpty().sortedBy { it.lastModified() }
        var total = held.sumOf { it.length() } + size
        for (file in held) {
            if (total <= limit) return
            total -= file.length()
            file.delete()
        }
    }

    private companion object {
        val HASH = Regex("[0-9a-f]{64}")

        fun nameOf(picture: ByteArray): String =
            MessageDigest.getInstance("SHA-256").digest(picture).joinToString("") { (it.toInt() and 0xff).toString(16).padStart(2, '0') }
    }
}
