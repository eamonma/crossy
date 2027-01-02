package crossy.studio.account

import crossy.studio.Opened
import crossy.studio.StudioDocument
import crossy.studio.openDocument
import crossy.studio.printOf
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import java.util.UUID

private fun StudioDocument.withNoNames(): StudioDocument {
    val meta = JsonObject(json.getValue("meta").jsonObject + mapOf("title" to JsonPrimitive("Any"), "byline" to JsonPrimitive("")))
    return (openDocument(JsonObject(json + ("meta" to meta))) as Opened.Document).document
}

/**
 * Publishing and rooms on a server that is not there, over the puzzles of a `MemoryAccount`. It keeps the rules of the real
 * one: a key makes one edition however often it is asked, the same puzzle again adds none, and a withdrawn edition is not
 * played.
 */
class MemoryPublishing(private val account: MemoryAccount) {
    private val all = mutableMapOf<String, List<PublishedEdition>>()

    /** What was published, by puzzle and revision. */
    private val kept = mutableMapOf<Pair<String, Int>, StudioDocument>()
    private val keys = mutableMapOf<UUID, Int>()

    /** Each published puzzle by its content without its title and byline. */
    private val library = mutableMapOf<String, String>()
    val rooms = mutableListOf<Pair<String, Room>>()

    fun editionsOf(id: String): List<PublishedEdition> = all[id].orEmpty()
    fun documentOf(id: String, edition: PublishedEdition): StudioDocument = kept.getValue(id to edition.revision)
    fun port(owner: String, carry: Carry = CARRIED): PublishingPort = Port(owner, carry)

    private inner class Port(private val owner: String, private val carry: Carry) : PublishingPort {
        private suspend fun <T> ask(answer: () -> T): Reply<T> {
            var heard: Reply<T> = Reply.None(NoAnswer.Offline())
            val why = carry { heard = Reply.Said(answer()) }
            return if (why != null) Reply.None(why) else heard
        }

        override suspend fun publish(id: String, revision: Int, key: UUID) = ask { answerTo(owner, id, revision, key) }

        override suspend fun editions(id: String) = ask {
            if (account.puzzles[id]?.owner == owner) Found.There(editionsOf(id)) else Found.Gone
        }

        override suspend fun withdraw(id: String, number: Int): Reply<Found<PublishedEdition>> = ask {
            val edition = editionsOf(id).firstOrNull { it.number == number } ?: return@ask Found.Gone
            val withdrawn = edition.copy(withdrawnAt = edition.withdrawnAt ?: account.now())
            all[id] = editionsOf(id).map { if (it.number == number) withdrawn else it }
            account.change(id) { it.copy(isPublished = false) }
            Found.There(withdrawn)
        }

        override suspend fun published(id: String, revision: Int) = ask { kept[id to revision] }

        override suspend fun startRoom(puzzleId: String) = ask {
            val isLive = all.values.any { it.first().puzzleId == puzzleId && it.first().withdrawnAt == null }
            if (!isLive) return@ask null
            val number = rooms.size + 1
            Room("g$number", "CODE$number").also { rooms.add(0, puzzleId to it) }
        }

        override suspend fun room(puzzleId: String) = ask { rooms.firstOrNull { it.first == puzzleId }?.second }
    }

    private fun answerTo(owner: String, id: String, revision: Int, key: UUID): PublishAnswer {
        keys[key]?.let { number -> return PublishAnswer.Published(editionsOf(id).first { it.number == number }) }
        val puzzle = account.puzzles[id]?.takeIf { it.owner == owner } ?: return PublishAnswer.Gone
        if (puzzle.deletedAt != null) return PublishAnswer.Deleted
        if (puzzle.revision != revision) return PublishAnswer.MovedOn
        if (printOf(puzzle.document) == null) return PublishAnswer.NotReady
        val content = printOf(puzzle.document.withNoNames())!!
        val puzzleId = library.getOrPut(content) { "z${library.size + 1}" }
        val latest = editionsOf(id).firstOrNull()
        if (latest?.puzzleId == puzzleId && latest.withdrawnAt == null) return PublishAnswer.Published(latest)
        val edition = PublishedEdition(editionsOf(id).size + 1, puzzleId, revision, account.now(), withdrawnAt = null)
        all[id] = listOf(edition) + editionsOf(id)
        keys[key] = edition.number
        kept[id to revision] = puzzle.document
        account.change(id) { it.copy(isPublished = true) }
        return PublishAnswer.Published(edition)
    }
}
