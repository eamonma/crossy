package crossy.studio.account

import crossy.studio.StudioDocument
import kotlinx.coroutines.delay
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import kotlin.random.Random

/** Two corners that meet in the middle, so entries are short and some are shared. */
private val GRID = arrayOf(
    "....#....", "....#....", "....#....", "....#....", "##.....##", "....#....", "....#....", "....#....", "....#....",
)
private val SIDE = GRID.size
private val ANSWERS = listOf("OAK", "ELM", "ASH")

private fun StudioDocument.clueIds(letters: String): List<String> =
    json["answers"]!!.jsonObject[letters]?.jsonObject?.get("clues")?.jsonArray.orEmpty()
        .map { it.jsonObject.getValue("id").jsonPrimitive.content }

/** Everything typed that a document holds. Each letter, clue and title typed here is one of a kind. */
private fun typedIn(document: StudioDocument): List<String> =
    document.squares.mapNotNull { it.fill } + document.answers.keys.flatMap(document::clueIds) +
        listOf(document.title).filter { it.isNotEmpty() }

/** One schedule: two devices and what they share. */
private class Schedule(val world: TestWorld, seed: Int, private val merging: Merge) {
    val chance = Random(seed)
    val account = MemoryAccount { world.now }
    val blank = drawn(*GRID)
    var merges = 0

    /** What the maker took out, or typed in an app that ended before the device had it. */
    val letGo = mutableSetOf<String>()
    val typedEver = mutableSetOf<String>()
    var isCalm = false

    init {
        account.puzzles["p"] = MemoryAccount.Kept("me", 1, blank, createdAt = 0, savedAt = 0)
    }

    fun merge(base: StudioDocument, mine: StudioDocument, theirs: StudioDocument) =
        merging(base, mine, theirs)?.also { merges += 1 }

    /** Something typed that nobody typed before. */
    fun newThing(): String = "T${typedEver.size}".also { typedEver += it }
    fun happens(share: Double) = chance.nextDouble() < share
    suspend fun aWhile(most: Long) = delay(if (isCalm) 0 else chance.nextLong(most))

    val inAccount: List<String>
        get() = account.puzzles["p"]?.let { (listOf(it.document) + it.versions).flatMap(::typedIn) }.orEmpty()
}

/** One phone. `Page` is the app running on it, which can end without a word. */
private class Phone(private val schedule: Schedule, private val corner: Int) : SyncStorage {
    private val chance = schedule.chance
    private val world = schedule.world
    private var kept = schedule.blank
    private var at = 1
    private var record = SyncRecord(base = Held(1, schedule.blank))
    var working = schedule.blank
        private set
    private val unsaved = mutableSetOf<String>()
    var isOnline = true
    var isFull = false
    private var page = Page()
    var sync = start()
        private set

    private inner class Page : WorkingCopy {
        override val document get() = working
        override suspend fun quiet() = Unit

        override fun show(document: StudioDocument) {
            working = document
        }

        override suspend fun store(): Int? {
            do {
                schedule.aWhile(50)
                if (page !== this || isFull) return null
                if (kept == working) break
                kept = working
                at += 1
                unsaved.clear()
            } while (kept != working)
            return at
        }
    }

    override suspend fun keep(id: String, at: Int, record: SyncRecord, allSaved: Boolean): Boolean {
        schedule.aWhile(50)
        if (at != this.at) return false
        this.record = record
        return true
    }
    override suspend fun forgetAccount(id: String) = Unit

    private suspend fun carry(deliver: () -> Unit): NoAnswer? {
        if (schedule.isCalm) return CARRIED(deliver)
        if (!isOnline) return NoAnswer.Offline()
        schedule.aWhile(3000)
        if (schedule.happens(0.15)) return NoAnswer.Offline() // the call was lost
        deliver()
        // The network sent it again, on its own.
        if (schedule.happens(0.15)) world.time.after(chance.nextLong(20_000), deliver)
        schedule.aWhile(3000)
        return if (schedule.happens(0.2)) NoAnswer.Offline() else null // the answer was lost
    }

    private fun start() =
        RunningSync("p", schedule.account.port("me", ::carry), schedule::merge, page, this, record, world.time)

    /** The app ends without a word, and is opened again. */
    fun crash() {
        schedule.letGo += unsaved
        unsaved.clear()
        sync.stop()
        page = Page()
        working = kept
        sync = start()
    }

    val everything: List<String>
        get() = typedIn(working) + typedIn(kept) + record.sent?.let { typedIn(it.document) }.orEmpty()

    private fun run(command: String) {
        val before = typedIn(working)
        working = working.after(command)
        schedule.letGo += before - typedIn(working).toSet()
        sync.edited()
    }

    private fun newThing() = schedule.newThing().also { unsaved += it }

    fun edit() {
        // Mostly in a corner of its own, as two devices left at different work are.
        fun inCorner() = corner * 5 + chance.nextInt(4)
        val row = if (schedule.happens(0.8)) inCorner() else chance.nextInt(SIDE)
        val col = if (row / 5 == corner && row != 4) inCorner() else chance.nextInt(SIDE)
        val square = row * SIDE + col
        val letters = if (schedule.happens(0.7)) ANSWERS[corner] else ANSWERS.random(chance)
        val some = working.clueIds(letters).randomOrNull(chance)
        when (chance.nextInt(20)) {
            0 -> return run("""{"type":"clear","squares":[$square]}""")
            1 -> {
                val isOpen = working.squares[square].isOpen
                return run("""{"type":"${if (isOpen) "addBlock" else "removeBlock"}","squares":[$square]}""")
            }
            2 -> return run(title(newThing()))
            3 -> if (some != null) return run("""{"type":"removeClue","letters":"$letters","clueId":"$some"}""")
            4 -> if (some != null) return run("""{"type":"setFinalClue","letters":"$letters","clueId":"$some"}""")
            5 -> if (some != null) {
                val parts = """[{"t":"again ${chance.nextInt(100)}"}]"""
                return run("""{"type":"editClue","letters":"$letters","clueId":"$some","parts":$parts}""")
            }
            in 6..10 -> {
                val clue = """{"id":"${newThing()}","parts":[{"t":"?"}],"source":"maker"}"""
                return run("""{"type":"addClue","letters":"$letters","clue":$clue}""")
            }
        }
        // A few letters in a row, or one.
        val end = if (schedule.happens(0.5)) minOf(square + 3, (row + 1) * SIDE) else square + 1
        val open = (square until end).takeWhile { working.squares[it].isOpen }
        if (open.isNotEmpty()) run(fill(*open.map { it to newThing() }.toTypedArray()))
    }
}

/**
 * INV-S6 under attack: two devices, one puzzle, one account, and a network that loses calls and answers, delays them and
 * delivers them twice. Apps end at any moment, devices fill up, and the puzzle is deleted and brought back, or the whole
 * account is. Whatever happens, everything a maker typed is somewhere: on a device, in the account, or in a version. Every
 * schedule comes from its number, so a failure can be run again alone. The twin of
 * apps/web/src/studio/account/twoDevices.test.ts.
 */
class TwoDevicesTests {
    private var versions = 0
    private var merges = 0
    private var ends = 0

    private fun TestWorld.live(seed: Int, merging: Merge) {
        val schedule = Schedule(this, seed, merging)
        val chance = schedule.chance
        val puzzles = schedule.account.puzzles
        val phones = listOf(Phone(schedule, corner = 0), Phone(schedule, corner = 1))

        /** The account is deleted, from a third device whose maker meant it. */
        var isEnded = false
        fun missing() = schedule.typedEver - schedule.letGo - (schedule.inAccount + phones.flatMap { it.everything }).toSet()

        repeat(60) { step ->
            val phone = phones.random(chance)
            when (chance.nextInt(20)) {
                in 0..8 -> phone.edit()
                9 -> phone.crash()
                10 -> phone.isOnline = !phone.isOnline
                11 -> phone.sync.look()
                12 -> phone.sync.now()
                13 -> phone.isFull = schedule.happens(0.3)
                14 -> if (schedule.happens(0.2)) puzzles.computeIfPresent("p") { _, kept -> kept.copy(deletedAt = now) }
                15 -> phone.sync.restore()
                16 -> if (schedule.happens(0.03)) {
                    isEnded = true
                    schedule.letGo += schedule.inAccount - phones.flatMap { it.everything }.toSet()
                    puzzles.clear()
                }
            }
            pass(if (schedule.happens(0.1)) 40_000 else chance.nextLong(3000))
            assertEquals(emptySet<String>(), missing(), "schedule $seed, step $step")
        }

        // The network comes back, there is room, and nobody types.
        for (phone in phones) {
            phone.isOnline = true
            phone.isFull = false
        }
        pass(100_000)
        schedule.isCalm = true
        repeat(4) {
            for (phone in phones) {
                phone.sync.now()
                pass(1000)
                phone.sync.look()
                pass(1000)
                if (phone.sync.notice.status == SyncStatus.Deleted) phone.sync.restore()
                pass(1000)
            }
        }
        val at = "schedule $seed, at the end"
        val kept = puzzles["p"]
        assertEquals(isEnded, kept == null, at)
        // With no account, nobody put it back, and what was on the phones still is.
        val stands = if (kept == null) SyncStatus.Gone else SyncStatus.Saved
        assertEquals(listOf(stands, stands), phones.map { it.sync.notice.status }, at)
        if (kept != null) {
            for (phone in phones) assertEquals(kept.document, phone.working, at)
            assertEquals(emptySet<String>(), schedule.typedEver - schedule.letGo - schedule.inAccount.toSet(), at)
            versions += kept.versions.size
        } else {
            assertEquals(emptySet<String>(), missing(), at)
            ends += 1
        }
        merges += schedule.merges
        phones.forEach { it.sync.stop() }
    }

    private fun attack(merging: Merge) {
        for (seed in 1..60) inWorld { live(seed, merging) }
        // The schedules do reach clashes, and accounts that end.
        assertTrue(versions > 20 && ends > 0, "$versions versions, $ends ends")
    }

    @Test
    fun nothingTypedIsLost_withAMergeThatAlwaysClashes_INVS6() = attack(ALWAYS_CLASH)

    @Test
    fun nothingTypedIsLost_withTheRealMerge_INVS6() {
        attack(REAL_MERGE)
        assertTrue(merges > 60, "$merges merges")
    }
}
