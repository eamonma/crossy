package crossy.studio.account

import java.util.UUID

/**
 * Publishing that tells the list of puzzles what came of it. The account's list is asked for only now and then, and a puzzle
 * published a moment ago is not to be deleted as one nobody can solve. The twin of apps/web/src/studio/account/hearing.ts.
 */
private class HearingPublishing(private val port: PublishingPort, private val puzzles: MakerPuzzles) : PublishingPort by port {
    private fun heard(id: String, latest: PublishedEdition?) =
        puzzles.publishedNow(id, isPublished = latest != null && latest.withdrawnAt == null)

    override suspend fun publish(id: String, revision: Int, key: UUID): Reply<PublishAnswer> {
        val reply = port.publish(id, revision, key)
        ((reply as? Reply.Said)?.answer as? PublishAnswer.Published)?.let { heard(id, it.edition) }
        return reply
    }

    override suspend fun editions(id: String): Reply<Found<List<PublishedEdition>>> {
        val reply = port.editions(id)
        reply.found()?.let { heard(id, it.firstOrNull()) }
        return reply
    }

    override suspend fun withdraw(id: String, number: Int): Reply<Found<PublishedEdition>> {
        val reply = port.withdraw(id, number)
        reply.found()?.let { heard(id, it) }
        return reply
    }
}

/**
 * The same publishing, heard by this list. `OpenPublishing` does this itself. It is for what asks a port directly, as taking
 * a puzzle back before it is deleted does.
 */
fun MakerPuzzles.hearing(port: PublishingPort): PublishingPort = HearingPublishing(port, this)
