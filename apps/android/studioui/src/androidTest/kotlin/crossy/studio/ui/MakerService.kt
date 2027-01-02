package crossy.studio.ui

import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.IBinder
import android.os.Process
import android.os.SystemClock
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import crossy.studio.Opened
import crossy.studio.account.AccountPort
import crossy.studio.account.KeptWords
import crossy.studio.account.MemoryAccount
import crossy.studio.account.MemoryPublishing
import crossy.studio.account.PublishingPort
import crossy.studio.account.PuzzleDatabase
import crossy.studio.desk.DeskNewPuzzle
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskStep
import crossy.studio.desk.DeskTyping
import crossy.studio.desk.SandboxHost
import crossy.studio.desk.StudioFiles
import crossy.studio.openDocument
import crossy.studio.readJson
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import java.io.File
import java.util.UUID

/**
 * The accounts of a server that outlives the app. Each answer takes a while, as over a network, and what it was asked is on the
 * server whether the app is there to hear or not.
 */
class ServerInAFile(private val file: File) {
    private val server = MemoryAccount(System::currentTimeMillis).apply {
        if (file.exists()) file.readLines().map { it.split('\t') }.forEach { (id, revision, document) ->
            puzzles[id] = MemoryAccount.Kept(MAKER, revision.toInt(), (openDocument(readJson(document)) as Opened.Document).document, 0, 0)
        }
    }
    val puzzles: Map<String, MemoryAccount.Kept> get() = server.puzzles

    fun port(account: String): AccountPort = server.port(account) { deliver ->
        delay(15)
        deliver()
        val next = File(file.path + ".next")
        next.writeText(server.puzzles.entries.joinToString("\n") { (id, kept) -> "$id\t${kept.revision}\t${kept.document.json}" })
        next.renameTo(file)
        delay(15)
        null
    }

    fun publishing(account: String): PublishingPort = MemoryPublishing(server).port(account)

    companion object {
        const val MAKER = "maker"
    }
}

/** The Studio as the app has it, over one folder. `server`: a maker is signed in, with their account there. */
class StudioOnPhone(context: Context, folder: File, server: ServerInAFile?) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val words = object : KeptWords {
        private val words = mutableMapOf<String, String>()
        override fun read() = words.toMap()
        override fun keep(name: String, word: String?) {
            if (word == null) words -= name else words[name] = word
        }
    }
    private val signedIn = server?.let { ServerInAFile.MAKER }
    val door = StudioDoor(
        StudioPorts(
            scope, { server!!.port(it) }, { server!!.publishing(it) },
            { PuzzleDatabase(folder, BundledSQLiteDriver(), System::currentTimeMillis) { UUID.randomUUID().toString() } },
            SandboxHost(context), StudioFiles.inAssets(context), words, { TYPING }, { error(it) },
        ),
        { signedIn },
    )
    val home: StudioHome = run {
        if (signedIn != null) door.account(signedIn, listOf("studio"), isGuest = false)
        door.enter()
    }

    private companion object {
        val TYPING = DeskTyping(false, DeskTyping.EndOfWord.NEXT_CLUE, false, DeskTyping.Space.CLEAR_AND_ADVANCE, false)
    }
}

/**
 * Types a 15 full, over and over, and writes down each letter once it is answered: the process and the puzzle on the first
 * line, then for each letter its square, and the milliseconds from the press to the screen and from there to the disk.
 */
class MakerService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent, flags: Int, startId: Int): Int {
        val folder = File(intent.getStringExtra("folder")!!)
        val server = if (intent.getBooleanExtra("account", false)) ServerInAFile(File(folder, "server")) else null
        val home = StudioOnPhone(this, File(folder, "puzzles"), server).home
        CoroutineScope(SupervisorJob() + Dispatchers.Main).launch {
            val id = home.create(DeskNewPuzzle(SIDE, SIDE, "custom", "none", emptyList()))
            val puzzle = (home.open(id) as OpenedStudio.Open).puzzle
            puzzle.go(DeskStep.FILL)
            val answered = File(folder, "answered")
            answered.appendText("${Process.myPid()} $id\n")
            for (i in 0 until ROUNDS * SIDE * SIDE) {
                // Sent over and over, and not once it is quiet, so that most letters are typed beside a save.
                if (i % 5 == 0) home.isOnline()
                val square = i % (SIDE * SIDE)
                val letter = letterAt(i)
                puzzle.pressed(DeskPress.square(square))
                val began = SystemClock.elapsedRealtimeNanos()
                var drawn = 0L
                val drawing = launch {
                    puzzle.state.first { it.puzzle!!.letters[square] == letter }
                    drawn = SystemClock.elapsedRealtimeNanos()
                }
                puzzle.pressed(DeskPress.key(letter))
                val kept = SystemClock.elapsedRealtimeNanos()
                drawing.join()
                answered.appendText("$i ${(drawn - began) / 1e6} ${(kept - drawn) / 1e6} ms\n")
            }
        }
        return START_NOT_STICKY
    }

    companion object {
        const val SIDE = 15
        const val ROUNDS = 20

        /** No square has the same letter in two rounds running. */
        fun letterAt(i: Int): String = "${'A' + (i + i / (SIDE * SIDE)) % 26}"
    }
}
