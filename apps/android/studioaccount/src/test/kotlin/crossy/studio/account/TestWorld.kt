package crossy.studio.account

import androidx.sqlite.driver.bundled.BundledSQLiteDriver
import crossy.studio.Opened
import crossy.studio.StudioDocument
import crossy.studio.openDocument
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Assertions.assertTrue
import java.io.File
import java.nio.file.Files
import kotlin.time.Duration.Companion.minutes

val ME = MakerSession(account = "me", mayStart = true)
val OTHER = MakerSession(account = "other", mayStart = true)
val WITHOUT_FEATURE = MakerSession(account = "me", mayStart = false)

/** Who is signed in, when the test is to say. */
class TestSession(now: MakerSession) : SessionSource {
    override val changed = Listeners()
    override var now: MakerSession = now
        set(value) {
            field = value
            changed.tell()
        }
}

/** Time that passes only when told to, and phones and accounts in it. */
@OptIn(ExperimentalCoroutinesApi::class)
class TestWorld(private val scope: TestScope, private val root: File) {
    val now: Long get() = 1_000_000 + scope.currentTime
    val time = StudioTime(scope.backgroundScope) { now }
    val account = MemoryAccount { now }
    private var phones = 0

    /** Let everything that can go on, go on. */
    fun breathe() = scope.runCurrent()

    fun pass(wait: Long) {
        scope.advanceTimeBy(wait)
        scope.runCurrent()
    }

    /** Let time pass, a little at a time, until this holds, for two minutes at most. */
    fun until(what: String, holds: () -> Boolean) {
        breathe()
        repeat(2400) {
            if (holds()) return
            pass(50)
        }
        assertTrue(holds(), "never: $what")
    }

    fun phone(who: MakerSession = ME, merge: Merge = ALWAYS_CLASH, session: SessionSource = TestSession(who)): TestPhone {
        phones += 1
        return TestPhone(this, File(root, "phone$phones"), session, merge, StandardTestDispatcher(scope.testScheduler))
    }

    fun row(id: String): String? = account.puzzles[id]?.document?.row
    fun arrives(id: String, row: String) = until("$row in the account") { row(id) == row }
}

/** A test in a world of its own. */
fun inWorld(test: suspend TestWorld.() -> Unit) {
    val folder = Files.createTempDirectory("studio").toFile()
    try {
        runTest(timeout = 5.minutes) { TestWorld(this, folder).test() }
    } finally {
        folder.deleteRecursively()
    }
}

fun databaseIn(folder: File, now: () -> Long, name: String = "p"): PuzzleDatabase {
    var ids = 0
    return PuzzleDatabase(folder, BundledSQLiteDriver(), now) { "$name-${++ids}" }
}

/** A phone with someone signed in and storage of its own. */
class TestPhone(
    val world: TestWorld, private val folder: File, val session: SessionSource, private val merge: Merge,
    private val turns: CoroutineDispatcher,
) {
    val database = databaseIn(folder, { world.now }, folder.name)
    var isOnline = true

    /** Why the account answers nothing though it is heard from. */
    var refusal: NoAnswer? = null

    /** Calls that wait to be let through. */
    var held: MutableList<CompletableDeferred<Unit>>? = null
        private set
    val puzzles = start(database)

    val file get() = File(folder, "puzzles.sqlite")

    private fun start(database: PuzzleDatabase, carry: Carry = ::carry) =
        MakerPuzzles(DevicePuzzles(database, turns), session, { world.account.port(it, carry) }, world.time, merge, settle = 5)

    private suspend fun carry(deliver: () -> Unit): NoAnswer? {
        held?.let { calls -> CompletableDeferred<Unit>().also { calls += it }.await() }
        if (!isOnline) return NoAnswer.Offline()
        refusal?.let { return it }
        deliver()
        return null
    }

    /** The same phone after the app has ended, with no way to ask the account anything. */
    fun againOffline(): MakerPuzzles = start(databaseIn(folder, { world.now })) { NoAnswer.Offline() }

    fun signIn(who: MakerSession) {
        (session as TestSession).now = who
    }

    fun hold() {
        held = mutableListOf()
    }

    /** Let the calls that wait go on. Later ones still wait. */
    fun letGo() {
        val calls = held.orEmpty()
        held = mutableListOf()
        calls.forEach { it.complete(Unit) }
    }

    /** Open a puzzle, as its screen does. */
    suspend fun page(id: String): OpenPuzzle =
        (puzzles.open(id) as OpenResult.Open).puzzle.also { world.breathe() }

    suspend fun create(vararg rows: String, copyOf: String? = null): String = puzzles.create(drawn(*rows), copyOf)

    /** Change a puzzle that is not open. */
    suspend fun write(id: String, vararg rows: String) {
        puzzles.device.ask { database -> database.open(id)?.let { database.save(id, drawn(*rows), it.revision) } }
    }

    suspend fun listed(shelf: Shelf = Shelf.KEPT): List<ShownPuzzle> = puzzles.list(shelf)
    suspend fun ids(shelf: Shelf = Shelf.KEPT): List<String> = listed(shelf).map { it.id }

    /** The first row of a puzzle as whoever is here would open it. */
    suspend fun row(id: String): String? = puzzles.stored(id)?.row
}

val StoredPuzzle.row: String get() = (openDocument(document) as Opened.Document).document.row

fun OpenPuzzle.run(vararg commands: String) = changed(document.after(*commands))
val OpenPuzzle.row: String get() = document.row
val OpenPuzzle.status: SyncStatus? get() = state.value.account?.status
val OpenPuzzle.saving: SaveState get() = state.value.saving
val OpenPuzzle.copyId: String? get() = state.value.copyId

/** A screen that knows how many steps it can undo. */
class TestEditor(page: OpenPuzzle) : PuzzleEditor {
    val took = mutableListOf<StudioDocument>()
    override var steps: String? = "steps"

    /** While this stands, something pressed is on its way. */
    var pressing: CompletableDeferred<Unit>? = null
    override suspend fun isQuiet() {
        pressing?.await()
    }

    init {
        page.editor = this
    }

    override fun took(document: StudioDocument) {
        took += document
        steps = ""
    }
}
