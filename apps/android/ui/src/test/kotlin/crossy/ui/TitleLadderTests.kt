// The Titles display map's contract (design/post-game/TITLES.md; PROTOCOL.md §12 titles row; twin of
// apps/ios TitleLadderTests.swift): the wire's {userId, key, evidence} resolves to a card whose words
// are copy/titles.yaml's, an unknown key from a newer server is dropped (the MUST-ignore rule, how the
// ladder grows without client lockstep), and evidence reaches the right argument per rung: a count
// for the counted rungs, M:SS for the two whole-seconds rungs, nothing for the two fixed lines, and a
// numeric rung with no number drops its line. The words themselves are the catalog's, held there by
// `pnpm copy:check` and the labels by TitleLabelsVectorTests; these tests pin the mapping against the
// accessors, never the English. Pure value math, no Compose.

package crossy.ui

import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import java.io.File
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class TitleLadderTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private fun card(key: String, evidence: Int?, userId: String = "u1"): TitleCard? =
        TitleLadder.card(RoomTitle(userId = userId, key = key, evidence = evidence))

    private val evidences = listOf<Int?>(null, 0, 1, 2, 3, 42, 240, 1572, 3700)

    private fun mss(seconds: Int) = RoomAnalysis.formatMSS(seconds.toDouble())

    /** The expected (label, detail) for a wire key, written out key by key from the catalog's
     *  accessors so a key that reads a neighbour's message fails. */
    private fun expected(key: String, e: Int?): Pair<String, String?> = when (key) {
        "saboteur" -> Copy.titles.saboteur.label to e?.let { Copy.titles.saboteur.detail(count = it) }
        "one-hit-wonder" -> Copy.titles.oneHitWonder.label to Copy.titles.oneHitWonder.detail
        "ice-breaker" -> Copy.titles.iceBreaker.label to e?.let { Copy.titles.iceBreaker.detail(time = mss(it)) }
        "bullseye" -> Copy.titles.bullseye.label to e?.let { Copy.titles.bullseye.detail(count = it) }
        "headliner" -> Copy.titles.headliner.label to e?.let { Copy.titles.headliner.detail(count = it) }
        "sprinter" -> Copy.titles.sprinter.label to e?.let { Copy.titles.sprinter.detail(count = it, seconds = 30) }
        "meddler" -> Copy.titles.meddler.label to e?.let { Copy.titles.meddler.detail(count = it) }
        "marathoner" -> Copy.titles.marathoner.label to e?.let {
            if (it == 2) Copy.titles.marathoner.detailBoth else Copy.titles.marathoner.detail(count = it)
        }
        "quick-starter" -> Copy.titles.quickStarter.label to e?.let { Copy.titles.quickStarter.detail(count = it) }
        "closer" -> Copy.titles.closer.label to e?.let { Copy.titles.closer.detail(count = it) }
        "specialist" -> Copy.titles.specialist.label to e?.let { Copy.titles.specialist.detail(count = it) }
        "long-hauler" -> Copy.titles.longHauler.label to e?.let { Copy.titles.longHauler.detail(time = mss(it)) }
        "wanderer" -> Copy.titles.wanderer.label to Copy.titles.wanderer.detail
        "scribbler" -> Copy.titles.scribbler.label to e?.let { Copy.titles.scribbler.detail(count = it) }
        "collector" -> Copy.titles.collector.label to e?.let { Copy.titles.collector.detail(count = it) }
        "workhorse" -> Copy.titles.workhorse.label to e?.let { Copy.titles.workhorse.detail(count = it) }
        else -> error("no expectation for $key")
    }

    // MARK: Coverage (the pinned ladder)

    @Test
    fun theLadderIsTheSixteenPinnedKeysInRankOrder_PROTOCOL12() {
        // The TITLES.md ladder table, rank order: exactly the engine TITLE_LADDER's keys.
        assertEquals(
            listOf(
                "saboteur", "one-hit-wonder", "ice-breaker", "bullseye", "headliner",
                "sprinter", "meddler", "marathoner", "quick-starter", "closer",
                "specialist", "long-hauler", "wanderer", "scribbler", "collector",
                "workhorse",
            ),
            TitleLadder.keys,
        )
        // One enum entry per wire key, so the words map's `when` covers every title by construction.
        assertEquals(TitleLadder.keys, TitleKey.entries.map { it.wire })
        for (key in TitleKey.entries) assertEquals(key, TitleKey.of(key.wire))
    }

    @Test
    fun everyTitleAtEveryEvidenceReadsItsOwnMessages_copyCatalog() {
        for (key in TitleLadder.keys) for (e in evidences) {
            val resolved = card(key, e)
            assertNotNull(resolved, "$key is a pinned key")
            val (label, detail) = expected(key, e)
            assertEquals(label, resolved!!.label, "$key label")
            assertEquals(detail, resolved.detail, "$key detail at evidence $e")
        }
    }

    @Test
    fun theTitlesReadDistinctLabels_copyCatalog() {
        val labels = TitleLadder.keys.map { card(it, 7)!!.label }
        assertEquals(labels.size, labels.toSet().size, "no two titles share a label")
    }

    // MARK: Evidence semantics (TITLES.md ladder table)

    @Test
    fun theMarathonersTwoSittingsIsItsOwnMessage_copyCatalog() {
        assertEquals(Copy.titles.marathoner.detailBoth, card("marathoner", 2)?.detail)
        assertEquals(Copy.titles.marathoner.detail(count = 3), card("marathoner", 3)?.detail)
    }

    @Test
    fun theWholeSecondsRungsPassClockDigits_copyCatalog() {
        assertEquals(Copy.titles.iceBreaker.detail(time = "4:00"), card("ice-breaker", 240)?.detail)
        assertEquals(Copy.titles.longHauler.detail(time = "26:12"), card("long-hauler", 1572)?.detail)
        assertEquals(Copy.titles.longHauler.detail(time = "0:00"), card("long-hauler", 0)?.detail)
        assertEquals(Copy.titles.longHauler.detail(time = "1:01:40"), card("long-hauler", 3700)?.detail)
    }

    @Test
    fun nullEvidenceOnANumericRungDropsTheLine_copyCatalog() {
        val resolved = card("saboteur", null)
        assertEquals(Copy.titles.saboteur.label, resolved?.label)
        assertNull(resolved?.detail, "a missing number drops the line")
    }

    @Test
    fun theNoEvidenceRungsCarryTheirFixedLine_copyCatalog() {
        assertEquals(Copy.titles.oneHitWonder.detail, card("one-hit-wonder", null)?.detail)
        assertEquals(Copy.titles.oneHitWonder.detail, card("one-hit-wonder", 3)?.detail)
        assertEquals(Copy.titles.wanderer.detail, card("wanderer", null)?.detail)
        assertEquals(Copy.titles.wanderer.detail, card("wanderer", 12)?.detail)
    }

    // The sprinter's window is the engine's BURST_WINDOW_MS in whole seconds, read from the engine's
    // source so the two cannot drift.
    @Test
    fun theSprintersWindowIsTheEngineBurstWindow_copyCatalog() {
        var dir: File? = File(System.getProperty("user.dir")).absoluteFile
        var source: File? = null
        while (dir != null && source == null) {
            source = File(dir, "packages/engine/src/analysis.ts").takeIf { it.isFile }
            dir = dir.parentFile
        }
        val text = requireNotNull(source) { "could not find packages/engine/src/analysis.ts" }.readText()
        val match = requireNotNull(Regex("""BURST_WINDOW_MS = ([0-9_]+);""").find(text)) { "BURST_WINDOW_MS not found" }
        val ms = match.groupValues[1].replace("_", "").toInt()
        assertEquals(ms / 1000, TitleLadder.SPRINTER_WINDOW_SECONDS)
        assertEquals(
            Copy.titles.sprinter.detail(count = 9, seconds = ms / 1000),
            card("sprinter", 9)?.detail,
        )
    }

    // MARK: Forward compatibility (PROTOCOL §12: a client MUST ignore an unknown key)

    @Test
    fun anUnknownTitleKeyResolvesToNoCard_PROTOCOL12() {
        assertNull(card("night-owl", 5))
        assertNull(card("not-a-title", null))
        assertNull(card("", 1))
        assertNull(TitleKey.of("Saboteur"), "keys are compared exactly, never folded (INV-1)")
        val titles = listOf(
            RoomTitle(userId = "u-noor", key = "night-owl", evidence = 5),
            RoomTitle(userId = "me", key = "workhorse", evidence = 12),
            RoomTitle(userId = "u-jia", key = "not-a-title", evidence = null),
        )
        assertEquals(listOf("me"), titles.mapNotNull { TitleLadder.card(it) }.map { it.userId })
    }

    @Test
    fun emptyTitlesYieldNoCards_PROTOCOL12() {
        assertEquals(emptyList<TitleCard>(), emptyList<RoomTitle>().mapNotNull { TitleLadder.card(it) })
    }

    @Test
    fun theCardsKeepTheWireOrder_PROTOCOL12() {
        val titles = listOf(
            RoomTitle(userId = "b", key = "workhorse", evidence = 42),
            RoomTitle(userId = "a", key = "saboteur", evidence = 7),
        )
        assertEquals(listOf("b", "a"), titles.mapNotNull { TitleLadder.card(it) }.map { it.userId })
    }
}
