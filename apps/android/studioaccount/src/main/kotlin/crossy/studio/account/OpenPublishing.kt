package crossy.studio.account

import crossy.studio.printOf
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import java.util.UUID

/**
 * Publishing one open puzzle: from a press of Publish to the edition it made, the rooms played on it, and taking it back.
 * Nothing here is lost with an answer: a press is written down under a key of its own before it is sent, and asked again with
 * that key until the account says what came of it, the next time the puzzle is opened if the app ends first. The twin of
 * apps/web/src/studio/publishing/openPublishing.ts, with account/saved.ts and account/openOnline.ts.
 *
 * It ends with the page. `portOf` gives one maker's publishing. A press goes to the maker whose puzzle it is, or waits: never
 * to whoever has signed in since (INV-S10).
 */
class OpenPublishing(
    private val page: OpenPuzzle,
    private val portOf: (account: String) -> PublishingPort,
    private val newKey: () -> UUID = UUID::randomUUID,
) {
    private val shown = MutableStateFlow(PublishingState())
    val state: StateFlow<PublishingState> = shown.asStateFlow()
    private val now: PublishingState get() = shown.value

    private val id = page.id
    private val puzzles = page.puzzles
    private val device = puzzles.device
    private val time = puzzles.time
    private val asking = Asking(time, ::troubleChanged)
    private var isClosed = false
    private var isListing = false
    private var isListingAgain = false

    /** Why the last press came to nothing for want of the account's copy, which may be had by now. */
    private var waited: PublishStop? = null

    /** Each is asked at every change of the page, until it says true. */
    private val watching = mutableListOf<() -> Boolean>()
    private val stops = listOf(page.changed.add(::pageChanged), page.woken.add(::woken))

    init {
        shown.update { it.copy(hurdle = findHurdle()) }
        heed()
        ifStored { device.askNow { it.sentPress(id) } }?.let { left ->
            shown.update { it.copy(publishing = PublishStep.SENT) }
            // It waits to hear whose the puzzle is.
            time.launch { if (first { page.owner } != null) finish(left) }
        }
    }

    fun close() {
        if (isClosed) return
        isClosed = true
        stops.forEach { it() }
        asking.stop()
        look()
    }

    private fun troubleChanged() {
        shown.update { it.copy(trouble = asking.trouble) }
    }

    private fun woken() {
        asking.wake()
        time.launch { listAgain() }
    }

    // MARK: The account's copy

    private fun pageChanged() {
        if (page.isClosed) return close()
        val hurdle = findHurdle()
        val isOver = hurdle == null && waited != null && now.stop == waited
        if (isOver) waited = null
        shown.update { it.copy(hurdle = hurdle, stop = if (isOver) null else it.stop) }
        look()
        heed()
    }

    private fun findHurdle(): Hurdle? {
        val who = puzzles.session.now
        if (who.account == null) return Hurdle.SIGNED_OUT
        return when (page.account?.status) {
            // Between opening the puzzle and the first word from the account there is nothing in the way.
            null -> if (who.mayStart) null else Hurdle.NOT_ALLOWED
            SyncStatus.Saved, SyncStatus.Saving -> null
            SyncStatus.Here, SyncStatus.Gone -> Hurdle.HERE
            SyncStatus.Deleted -> Hurdle.DELETED
            SyncStatus.Offline -> Hurdle.OFFLINE
            SyncStatus.NotSignedIn -> Hurdle.SIGN_IN_AGAIN
            SyncStatus.TooNew -> Hurdle.NEWER
            is SyncStatus.Refused -> Hurdle.REFUSED
        }
    }

    private fun look() {
        watching.removeAll { it() }
    }

    /** The first answer that is not null, asked for each time the page changes. Null when this closes first. */
    private suspend fun <T : Any> first(answer: () -> T?): T? {
        val found = CompletableDeferred<T?>()
        val look = {
            val now = if (isClosed) null else answer()
            (isClosed || now != null).also { if (it) found.complete(now) }
        }
        if (!look()) watching += look
        return found.await()
    }

    private sealed interface WhenSaved {
        data class IsHeld(val held: Held) : WhenSaved
        data class Stopped(val why: PublishStop) : WhenSaved
    }

    /** What the account holds, once that is everything here. */
    private suspend fun whenSaved(): WhenSaved? {
        val before = page.account?.clashes ?: 0
        if (now.hurdle == null && page.account?.held == null) time.launch { page.save() }
        return first {
            val notice = page.account
            val hurdle = now.hurdle
            when {
                notice != null && notice.clashes > before -> WhenSaved.Stopped(PublishStop.Clash)
                hurdle != null -> WhenSaved.Stopped(PublishStop.Met(hurdle))
                else -> notice?.held?.let(WhenSaved::IsHeld)
            }
        }
    }

    /** Hear what was published once the puzzle is in the account, whatever was in the way. */
    private fun heed() {
        if (isListing || isClosed || page.account?.isThere != true) return
        isListing = true
        time.launch { list() }
    }

    // MARK: One call

    /** To whoever's puzzle this is, while they are signed in. */
    private suspend fun <T> call(what: suspend (PublishingPort) -> Reply<T>): Reply<T> {
        val who = puzzles.session.now
        val account = who.account
        if (account == null || who.isPaused || page.owner != account) return Reply.None(NoAnswer.NotSignedIn)
        return what(puzzles.hearing(portOf(account)))
    }

    /** Null when this closes first. */
    private suspend fun <T> ask(what: suspend (PublishingPort) -> Reply<T>): Reply.Said<T>? = asking.ask { call(what) }

    // MARK: What is published

    /** The edition people solve now. */
    private val live: PublishedEdition? get() = now.editions?.firstOrNull()?.takeIf { it.withdrawnAt == null }

    private suspend fun list() {
        val editions = ask { it.editions(id) } ?: return
        show(editions.found().orEmpty())
    }

    /** Another device may have published the puzzle since, or withdrawn it. */
    private suspend fun listAgain() {
        if (isListingAgain) return
        isListingAgain = true
        while (!isClosed) {
            val before = now.editions ?: break
            val next = ask { it.editions(id) }?.found() ?: break
            // What was published or withdrawn here while this was asked is later than what it says.
            if (now.editions != before) continue
            // Most looks bring no news, and what is known of the latest one stands.
            val was = before.firstOrNull()
            val latest = next.firstOrNull()
            if (latest?.number != was?.number || latest?.withdrawnAt != was?.withdrawnAt) show(next)
            break
        }
        isListingAgain = false
    }

    private fun show(editions: List<PublishedEdition>) {
        val before = live
        shown.update { it.copy(editions = editions) }
        val live = live
        if (live == null) {
            shown.update { it.copy(room = RoomState.None) }
        } else if (live.puzzleId != before?.puzzleId) {
            shown.update { it.copy(room = RoomState.Looking) }
            time.launch { findRoom(live.puzzleId) }
        }
        time.launch { learn() }
    }

    /** With one edition in, or in place of the one with its number. */
    private fun with(edition: PublishedEdition): List<PublishedEdition> =
        (now.editions.orEmpty().filter { it.number != edition.number } + edition).sortedByDescending { it.number }

    /** What people solve now, to tell what has changed since. */
    private suspend fun learn() {
        val edition = live
        if (edition == null) {
            shown.update { it.copy(print = null) }
            return
        }
        // A new title joins the edition there is, so the copy kept with that edition would not show it.
        val last = ifStored { device.askNow { it.lastPublished(id) } }?.takeIf { it.number == edition.number }
        val held = page.account?.held?.takeIf { it.revision == edition.revision }
        val print = last?.print
            ?: (held?.document ?: ask { it.published(id, edition.revision) }?.answer)?.let(::printOf)
            ?: return
        if (live?.number == edition.number) shown.update { it.copy(print = print) }
    }

    // MARK: A press

    /**
     * Publish the puzzle as it is on screen now. If it changes before the account has it, whoever changed it, the press comes
     * to nothing: half a word typed after it is not to be published.
     */
    suspend fun publish() {
        if (now.publishing != null || isClosed) return
        val pressed = printOf(page.document)
        waited = null
        shown.update { it.copy(publishing = PublishStep.SAVING, stop = null) }
        when (val saved = whenSaved() ?: return) {
            is WhenSaved.Stopped -> {
                waited = saved.why.takeIf { it != PublishStop.Clash }
                endPress(saved.why)
            }
            is WhenSaved.IsHeld -> {
                if (printOf(saved.held.document) != pressed) return endPress(PublishStop.MovedOn)
                val press = SentPress(newKey(), saved.held.revision, pressed)
                keep(press)
                finish(press)
            }
        }
    }

    private fun endPress(stop: PublishStop?) = shown.update { it.copy(publishing = null, stop = stop) }

    /** A phone with no room for a line of text still publishes: this page has the press too. */
    private fun keep(press: SentPress?) {
        ifStored { device.askNow { it.keepSent(id, press) } }
    }

    private suspend fun finish(press: SentPress) {
        shown.update { it.copy(publishing = PublishStep.SENT) }
        // With no answer it is asked the next time, with the same key.
        val answer = (ask { it.publish(id, press.revision, press.key) } ?: return).answer
        keep(null)
        endPress(stopFor(answer))
        if (answer is PublishAnswer.Published) {
            press.print?.let { print -> ifStored { device.askNow { it.keepPublished(id, LastPublished(answer.edition.number, print)) } } }
            show(with(answer.edition))
        }
        // What the account holds is not what this page thought.
        if (answer == PublishAnswer.MovedOn) page.look()
    }

    private fun stopFor(answer: PublishAnswer): PublishStop? = when (answer) {
        is PublishAnswer.Published -> null
        PublishAnswer.MovedOn -> PublishStop.MovedOn
        PublishAnswer.NotReady -> PublishStop.NotReady
        PublishAnswer.TooOften -> PublishStop.TooOften
        PublishAnswer.NotAllowed -> PublishStop.Met(Hurdle.NOT_ALLOWED)
        PublishAnswer.TooNew -> PublishStop.Met(Hurdle.NEWER)
        PublishAnswer.Deleted -> PublishStop.Met(Hurdle.DELETED)
        PublishAnswer.Gone -> PublishStop.Met(Hurdle.HERE)
    }

    /** Take the latest edition back. */
    suspend fun withdraw() {
        val edition = live
        if (edition == null || now.isWithdrawing) return
        shown.update { it.copy(isWithdrawing = true, stop = null) }
        val withdrawn = ask { it.withdraw(id, edition.number) } ?: return
        shown.update { it.copy(isWithdrawing = false) }
        withdrawn.found()?.let { show(with(it)) } ?: list()
    }

    // MARK: Rooms

    /** False: there is no room but `known`, which was known already and is still there to go to. */
    private suspend fun findRoom(puzzleId: String, known: String? = null): Boolean {
        val found = ask { it.room(puzzleId) }
        // The page closed, or something newer was started or published while this was asked.
        if (found == null || live?.puzzleId != puzzleId || now.room != RoomState.Looking) return true
        val room = found.answer
        shown.update { it.copy(room = room?.let(RoomState::Open) ?: RoomState.None) }
        return room != null && room.gameId != known
    }

    suspend fun startRoom() {
        val puzzleId = live?.puzzleId
        val before = now.room
        if (puzzleId == null || before == RoomState.Starting) return
        shown.update { it.copy(room = RoomState.Starting, stop = null) }
        val reply = call { it.startRoom(puzzleId) }
        if (isClosed || live?.puzzleId != puzzleId) return
        fun end(room: RoomState, stop: PublishStop? = null) = shown.update { it.copy(room = room, stop = stop) }
        when (reply) {
            is Reply.Said -> {
                val started = reply.answer
                if (started != null) return end(RoomState.Open(started))
                // Withdrawn or replaced from another device.
                end(RoomState.None, PublishStop.NoRoom)
                list()
            }
            is Reply.None -> {
                if (reply.why == NoAnswer.NotSignedIn) return end(before, PublishStop.Met(Hurdle.SIGN_IN_AGAIN))
                // It may have started. Asking again could start two, so look for it.
                end(RoomState.Looking)
                val isAnother = findRoom(puzzleId, known = (before as? RoomState.Open)?.room?.gameId)
                if (!isAnother) shown.update { it.copy(stop = PublishStop.NoRoom) }
            }
        }
    }
}
