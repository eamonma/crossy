package crossy.studio.account

import crossy.studio.StudioDocument

/**
 * Writes one open puzzle down, the newest copy of it each time. A letter can be typed while the one before it is still being
 * written, and the app can be told to leave at that moment: both go through here, one after the other, so an older copy never
 * lands on a newer one. From any thread.
 */
internal class PuzzleWriter(private val id: String, revision: Int) {
    class Copy(
        /** Which change it is: they only go up. */
        val turn: Int,
        val document: StudioDocument,
        val withSteps: Boolean,
        /** The undo steps for this very document, or null to leave the ones that are kept. */
        val steps: String?,
    )
    class Written(val turn: Int, val withSteps: Boolean, val result: SaveResult)

    private var waiting: Copy? = null

    /** The phone's revision of what was written last. */
    @get:Synchronized
    var revision: Int = revision
        private set

    @Synchronized
    fun offer(copy: Copy) {
        waiting = copy
    }

    /** Go on from another saved copy. */
    @Synchronized
    fun adopt(revision: Int) {
        this.revision = revision
        waiting = null
    }

    /** Null when what was offered has been written already. */
    @Synchronized
    fun write(database: PuzzleDatabase): Written? {
        val copy = waiting ?: return null
        waiting = null
        val result = database.save(id, copy.document, from = revision, history = copy.steps)
        if (result is SaveResult.Saved) revision = result.revision
        return Written(copy.turn, copy.withSteps, result)
    }
}
