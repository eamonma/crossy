// The files that are not the server's yet, in this app's own storage: one that waits for somebody to sign in, or that was
// on its way when the app was closed, is still here. A file goes as soon as the server has answered about it. Its answers
// are inside, so [folder] is one that no backup takes.

package crossy.app.files

import crossy.ui.files.FileShelf
import crossy.ui.files.KeptPuzzleFile
import crossy.ui.files.PuzzleFile
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

internal class DiskFileShelf(private val folder: File) : FileShelf {
    /** One thing at a time, so that a file let go of while it is being kept is gone. */
    private val turn = Mutex()

    override fun all(): List<KeptPuzzleFile> =
        folder.listFiles().orEmpty().mapNotNull { runCatching { read(it) }.getOrNull() }.sortedBy { it.openedAt }

    /** A phone with no room for it costs only the keeping. */
    override suspend fun keep(kept: KeptPuzzleFile) = onDisk {
        runCatching {
            folder.mkdirs()
            val whole = File(folder, "${kept.id}$UNFINISHED")
            write(kept, whole)
            whole.renameTo(File(folder, kept.id))
        }
    }

    override suspend fun drop(id: String) = onDisk { File(folder, id).delete() }

    private suspend fun onDisk(work: () -> Unit) = turn.withLock { withContext(Dispatchers.IO) { work() } }

    private fun write(kept: KeptPuzzleFile, to: File) = DataOutputStream(to.outputStream().buffered()).use {
        it.writeUTF(kept.id)
        it.writeUTF(kept.file.name)
        it.writeUTF(kept.owner.orEmpty())
        it.writeLong(kept.openedAt)
        it.writeInt(kept.file.bytes.size)
        it.write(kept.file.bytes)
    }

    private fun read(from: File): KeptPuzzleFile {
        check(!from.name.endsWith(UNFINISHED))
        return DataInputStream(from.inputStream().buffered()).use {
            val id = it.readUTF()
            val name = it.readUTF()
            val owner = it.readUTF().ifEmpty { null }
            val openedAt = it.readLong()
            val bytes = ByteArray(it.readInt())
            it.readFully(bytes)
            KeptPuzzleFile(id, PuzzleFile(name, bytes), owner, openedAt)
        }
    }

    private companion object {
        const val UNFINISHED = ".part"
    }
}
