// Reading a file another app lends. It may be in Drive and not on the phone yet, so reading it waits for whoever keeps
// it, and can be stopped. Its name and size are asked for first, and no more than the largest puzzle file is ever read.
// It is read once, as soon as it is given: what was lent may be taken back once the screen it was given to has gone.

package crossy.app.files

import android.content.ContentResolver
import android.content.Context
import android.net.ConnectivityManager
import android.net.Uri
import android.os.CancellationSignal
import android.provider.OpenableColumns
import crossy.protocol.APIErrorCode
import crossy.protocol.PuzzleDocument
import crossy.ui.files.FileRead
import crossy.ui.files.FileRefusal
import crossy.ui.files.LentFile
import crossy.ui.files.PuzzleFile
import java.io.InputStream
import kotlin.coroutines.resume
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.asExecutor
import kotlinx.coroutines.suspendCancellableCoroutine

internal class ContentFile(
    private val uri: Uri,
    private val resolver: ContentResolver,
    private val isOnline: () -> Boolean,
) : LentFile {
    constructor(uri: Uri, context: Context) : this(
        uri, context.contentResolver,
        isOnline = { context.getSystemService(ConnectivityManager::class.java)?.activeNetwork != null },
    )

    override suspend fun read(): FileRead = suspendCancellableCoroutine { asked ->
        val stop = CancellationSignal()
        asked.invokeOnCancellation { stop.cancel() }
        Dispatchers.IO.asExecutor().execute { asked.resume(readNow(stop)) }
    }

    private fun readNow(stop: CancellationSignal): FileRead {
        // Another app answers all of this, and may throw whatever it likes.
        val about = runCatching { about(stop) }.getOrDefault(About(name = null, size = null))
        val name = about.name ?: uri.lastPathSegment.orEmpty().substringAfterLast('/')
        if ((about.size ?: 0) > PuzzleDocument.MAX_FILE_BYTES) return FileRead.Failed(name, TOO_BIG)
        val bytes = runCatching {
            checkNotNull(resolver.openAssetFileDescriptor(uri, "r", stop)).use { file -> file.createInputStream().use { it.upTo(PuzzleDocument.MAX_FILE_BYTES + 1) } }
        }.getOrElse {
            // No provider says why. With no network, a file that will not open is one that has to be fetched.
            return FileRead.Failed(name, if (isOnline()) FileRefusal.Unreadable else FileRefusal.Offline)
        }
        if (bytes.size > PuzzleDocument.MAX_FILE_BYTES) return FileRead.Failed(name, TOO_BIG)
        return FileRead.Whole(PuzzleFile(name, bytes))
    }

    private class About(val name: String?, val size: Long?)

    private fun about(stop: CancellationSignal): About {
        val columns = arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
        return checkNotNull(resolver.query(uri, columns, null, null, null, stop)).use { row ->
            check(row.moveToFirst())
            fun <T> of(column: String, read: (Int) -> T): T? = row.getColumnIndex(column).takeIf { it >= 0 && !row.isNull(it) }?.let(read)
            About(of(OpenableColumns.DISPLAY_NAME, row::getString), of(OpenableColumns.SIZE, row::getLong))
        }
    }

    private companion object {
        val TOO_BIG = FileRefusal.Server(APIErrorCode.FILE_TOO_BIG)
    }
}

/** At most so many of its bytes. */
private fun InputStream.upTo(most: Int): ByteArray {
    val bytes = ByteArray(most)
    var count = 0
    while (count < most) {
        val read = read(bytes, count, most - count)
        if (read < 0) break
        count += read
    }
    return bytes.copyOf(count)
}
