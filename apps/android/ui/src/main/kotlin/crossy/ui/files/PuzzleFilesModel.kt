// Puzzle files on their way into somebody's puzzles, from Open a file or from another app. Each is read and kept, then
// sent, one after another, and one that fails never stops the next. With nobody signed in they wait, and so does one the
// network failed. What happens to the app in between costs no file ([FileShelf]). There is one for the process, since
// what another app lends has to be read whether or not a screen is up. The twin of iOS PuzzleFilesModel.

package crossy.ui.files

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.util.UUID
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

interface PuzzleFilesPort {
    /** `POST /puzzles`. */
    suspend fun add(body: ByteArray): FileAnswer
}

/** A file another app holds. It may have to be fetched first. */
fun interface LentFile {
    suspend fun read(): FileRead
}

sealed interface FileRead {
    data class Whole(val file: PuzzleFile) : FileRead
    data class Failed(val name: String, val why: FileRefusal) : FileRead
}

class KeptPuzzleFile(
    val id: String,
    val file: PuzzleFile,
    /** Whose puzzles it goes into. Null for a file opened while nobody was signed in: whoever signs in next. */
    val owner: String?,
    val openedAt: Long,
)

/** The files that are not the server's yet, on this phone. The composition root keeps them (AAD-2). */
interface FileShelf {
    /** What was left here, as it was opened. Read once, before anything is kept. */
    fun all(): List<KeptPuzzleFile>

    suspend fun keep(kept: KeptPuzzleFile)
    suspend fun drop(id: String)
}

@Stable
class PuzzleFilesModel(
    private val port: PuzzleFilesPort,
    private val shelf: FileShelf,
    private val scope: CoroutineScope,
    private val now: () -> Long = System::currentTimeMillis,
    /** Where a file is made ready to send: a megabyte of it is not for the main thread. */
    private val packing: CoroutineDispatcher = Dispatchers.Default,
) {
    private sealed interface Stage {
        data object Reading : Stage

        /** Kept, and on its way to the server or waiting for somebody to sign in. */
        class Waiting(val kept: KeptPuzzleFile) : Stage
        class Answered(val answer: FileAnswer) : Stage

        /** Not added, and nothing wrong with the file. It is kept, to be sent again. */
        class Failed(val why: FileRefusal, val kept: KeptPuzzleFile) : Stage
    }

    /** One file, from the press on it to what became of it. */
    private class Opened(val id: String, val name: String, val stage: Stage) {
        val isOnItsWay: Boolean get() = stage is Stage.Reading || stage is Stage.Waiting

        /** What to send, of one that is on its way. */
        val next: KeptPuzzleFile? get() = (stage as? Stage.Waiting)?.kept
        val kept: KeptPuzzleFile? get() = next ?: (stage as? Stage.Failed)?.kept

        /** Null while it is on its way. */
        val answer: FileAnswer?
            get() = when (stage) {
                Stage.Reading, is Stage.Waiting -> null
                is Stage.Answered -> stage.answer
                is Stage.Failed -> FileAnswer.Refused(stage.why)
            }
    }

    data class Adding(val number: Int, val count: Int)

    private var files by mutableStateOf(shelf.all().map { Opened(it.id, it.file.name, Stage.Waiting(it)) })
    private var userId by mutableStateOf<String?>(null)

    /** Called once the last of the files opened together has been answered. */
    var onSettled: (FileNews) -> Unit = {}
    private var isSettled = files.isEmpty()
    private val reads = HashMap<String, Job>()
    private var sending: Job? = null

    // MARK: What the screens read

    private val isBusy: Boolean get() = files.any { it.isOnItsWay }

    /** Which file is being added, of how many. Null when none is. */
    val adding: Adding?
        get() = if (userId == null || !isBusy) null else Adding(files.count { !it.isOnItsWay } + 1, files.size)

    /** The names of the files that wait for somebody to sign in. */
    val waiting: List<String> get() = if (userId == null) files.mapNotNull { it.next?.file?.name } else emptyList()

    /** What has to be read, since the page does not show it. */
    val news: FileNews? get() = told?.takeIf { !isBusy && it.lines.isNotEmpty() }

    private val told: FileNews?
        get() = files.mapNotNull { one -> one.answer?.let { one.name to it } }.takeIf { it.isNotEmpty() }?.let(::FileNews)

    // MARK: What somebody does

    fun open(lent: List<LentFile>) {
        if (lent.isEmpty()) return
        startOver()
        val owner = userId
        for (file in lent) {
            val id = UUID.randomUUID().toString()
            files = files + Opened(id, "", Stage.Reading)
            // All at once, so that one that has to be fetched first holds up none of the others.
            reads[id] = scope.launch { take(file, id, owner) }
        }
    }

    /** Those already added stay added. */
    fun stop() {
        sending?.cancel()
        sending = null
        files.filter { it.isOnItsWay }.forEach(::letGo)
        goOn()
    }

    fun tryAgain() {
        sendFailedAgain()
        goOn()
    }

    /** What was said has been read. */
    fun close() = files.filter { !it.isOnItsWay }.forEach(::letGo)

    /** Who is signed in, or null for nobody. Files opened by one person never go into another's puzzles. */
    fun account(userId: String?) {
        if (userId == this.userId) return
        this.userId = userId
        sendFailedAgain()
        sending?.cancel()
        sending = null
        if (userId == null) {
            // What was said of them was said to whoever has gone.
            files.filter { it.answer != null }.forEach(::letGo)
        } else {
            files.forEach { claim(it, userId) }
        }
        goOn()
    }

    // MARK: On their way

    private suspend fun take(lent: LentFile, id: String, owner: String?) {
        when (val read = lent.read()) {
            is FileRead.Whole -> {
                val kept = KeptPuzzleFile(id, read.file, owner, now())
                shelf.keep(kept)
                move(id, read.file.name, Stage.Waiting(kept))
            }
            is FileRead.Failed -> move(id, read.name, Stage.Answered(FileAnswer.Refused(read.why)))
        }
        reads -= id
        goOn()
    }

    /** Send the next file, if there is one and somebody to send it for. */
    private fun goOn() {
        val next = files.firstNotNullOfOrNull { it.next }
        if (userId == null || sending != null || next == null) return settle()
        sending = scope.launch {
            val answer = send(next.file)
            sending = null
            land(answer, next)
            goOn()
        }
    }

    private suspend fun send(file: PuzzleFile): FileAnswer =
        when (val packed = withContext(packing) { file.packed() }) {
            is PuzzleFile.Packed.Body -> port.add(packed.bytes)
            is PuzzleFile.Packed.No -> FileAnswer.Refused(packed.why)
        }

    private suspend fun land(answer: FileAnswer, kept: KeptPuzzleFile) {
        if (answer is FileAnswer.Refused && answer.why.mayPass) return move(kept.id, kept.file.name, Stage.Failed(answer.why, kept))
        move(kept.id, kept.file.name, Stage.Answered(answer))
        shelf.drop(kept.id)
    }

    private fun settle() {
        if (isBusy || isSettled) return
        isSettled = true
        told?.let(onSettled)
    }

    // MARK: The list

    /** Files opened while others are on their way are one lot with them. Otherwise what was said before is over, and one
     *  that failed then goes along. */
    private fun startOver() {
        isSettled = false
        if (isBusy) return
        sendFailedAgain()
        close()
    }

    private fun sendFailedAgain() {
        for (one in files) {
            val failed = one.stage as? Stage.Failed ?: continue
            move(one.id, one.name, Stage.Waiting(failed.kept))
            isSettled = false
        }
    }

    private fun claim(one: Opened, userId: String) {
        val kept = one.kept ?: return
        if (kept.owner == userId) return
        if (kept.owner != null) return letGo(one)
        val claimed = KeptPuzzleFile(kept.id, kept.file, userId, kept.openedAt)
        move(one.id, one.name, Stage.Waiting(claimed))
        scope.launch { shelf.keep(claimed) }
    }

    private fun move(id: String, name: String, stage: Stage) {
        files = files.map { if (it.id == id) Opened(id, name, stage) else it }
    }

    private fun letGo(one: Opened) {
        reads.remove(one.id)?.cancel()
        files = files.filter { it.id != one.id }
        scope.launch { shelf.drop(one.id) }
    }
}
