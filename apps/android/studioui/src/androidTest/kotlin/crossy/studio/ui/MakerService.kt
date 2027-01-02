package crossy.studio.ui

import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.IBinder
import android.os.Process
import android.os.SystemClock
import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import crossy.studio.account.KeptWords
import crossy.studio.account.MakerPuzzles
import crossy.studio.account.PuzzleDatabase
import crossy.studio.account.StudioSession
import crossy.studio.account.StudioTime
import crossy.studio.desk.DeskNewPuzzle
import crossy.studio.desk.DeskPress
import crossy.studio.desk.DeskStep
import crossy.studio.desk.DeskTyping
import crossy.studio.desk.SandboxHost
import crossy.studio.desk.StudioFiles
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import java.io.File
import java.util.UUID

/** The Studio as the app has it, over one folder, with nobody signed in. */
class StudioOnPhone(context: Context, folder: File) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val words = object : KeptWords {
        private val words = mutableMapOf<String, String>()
        override fun read() = words.toMap()
        override fun keep(name: String, word: String?) {
            if (word == null) words -= name else words[name] = word
        }
    }
    val home: StudioHome = run {
        val time = StudioTime(scope, System::currentTimeMillis)
        val session = StudioSession({ null }, { null }, words, time)
        val database = PuzzleDatabase(folder, BundledSQLiteDriver(), System::currentTimeMillis) { UUID.randomUUID().toString() }
        val puzzles = MakerPuzzles(database, Dispatchers.IO.limitedParallelism(1), session, { error("nobody is signed in") }, time)
        StudioHome(StudioPorts(scope, puzzles, session, SandboxHost(context), StudioFiles.inAssets(context), words, { TYPING }, { error(it) }))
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
        val home = StudioOnPhone(this, File(folder, "puzzles")).home
        CoroutineScope(SupervisorJob() + Dispatchers.Main).launch {
            val id = home.create(DeskNewPuzzle(SIDE, SIDE, "custom", "none", emptyList()))
            val puzzle = (home.open(id) as OpenedStudio.Open).puzzle
            puzzle.go(DeskStep.FILL)
            val answered = File(folder, "answered")
            answered.appendText("${Process.myPid()} $id\n")
            for (i in 0 until ROUNDS * SIDE * SIDE) {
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
