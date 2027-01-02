// Teammate presence for the board, assembled from the store's render model. Placement is the
// Wave 2.1d module contract (GridModule); this file owns who appears and in what color: the
// server's wire color string is authoritative for roster slotting, spectator cursors are never
// rendered (DESIGN.md §15), and your own cursor is the selection, not a presence mark. Twin of the
// iOS GridPresence.

package crossy.ui

import crossy.design.IdentityRoster
import crossy.design.RGBColor
import crossy.protocol.Cursor
import crossy.protocol.DisplayName
import crossy.protocol.Participant
import crossy.protocol.Role

/** One teammate cursor rendered in a cell: the direction arrow, the avatar puck, and any conflict
 *  flash all borrow this color. [avatarUrl] is the participant's opaque address (PROTOCOL.md §4), null
 *  where they have none or their roster entry has not arrived. A puck with a picture grows into the
 *  count badge's circle (GridModule.PICTURE_RADIUS), so a face has room; without one it is the initial. */
data class PresenceMark(
    val userId: String,
    val initial: String,
    val color: RGBColor,
    val isAcross: Boolean,
    val avatarUrl: String? = null,
)

object Presence {
    /** Presence marks by cell. Excluded: the local player (your cursor renders as the selection,
     *  DESIGN.md §10 draws teammate cursors only) and spectators (DESIGN.md §15). A cursor with no
     *  participant entry still renders, colored by user-id fallback: presence is best-effort and a
     *  late roster must not blank a live cursor. Marks within a cell are ordered by userId so
     *  stacking is deterministic. */
    fun marks(
        cursors: Map<String, Cursor>,
        participants: List<Participant>,
        selfUserId: String?,
        ground: GridGround,
    ): Map<Int, List<PresenceMark>> {
        val roster = participants.associateBy { it.userId }
        val out = HashMap<Int, MutableList<PresenceMark>>()
        for (cursor in cursors.values.sortedBy { it.userId }) {
            if (cursor.userId == selfUserId) continue
            val participant = roster[cursor.userId]
            if (participant?.role == Role.SPECTATOR) continue
            val mark = PresenceMark(
                userId = cursor.userId,
                initial = DisplayName.initialOf(participant?.displayName ?: ""),
                color = colorOf(cursor.userId, participant, ground),
                isAcross = cursor.direction == crossy.protocol.Direction.ACROSS,
                avatarUrl = participant?.avatarUrl,
            )
            out.getOrPut(cursor.cell) { mutableListOf() }.add(mark)
        }
        return out
    }

    /** The picture a square's puck shows, or null for the initial: one teammate alone in the square, once
     *  their picture is in [resolved]. An address still loading or one that failed is not (PROTOCOL.md §4),
     *  and several people stay a count. */
    internal fun <P> picture(marks: List<PresenceMark>, resolved: Map<String, P>): P? =
        marks.singleOrNull()?.avatarUrl?.let { resolved[it] }

    /** The address of every picture the board would show, each once and in an order of its own. */
    internal fun pictureUrls(presence: Map<Int, List<PresenceMark>>): List<String> =
        presence.values.mapNotNull { it.singleOrNull()?.avatarUrl }.distinct().sorted()

    /** The local player's roster color for the cursor and active-word tint: wire color when the
     *  roster carries us (authoritative), else the hash of the user id, else violet before the
     *  welcome names us at all (at most a frame's worth of life). */
    fun selfColor(participants: List<Participant>, selfUserId: String?, ground: GridGround): RGBColor {
        if (selfUserId == null) return ground.rosterColor(IdentityRoster.violet)
        return colorOf(selfUserId, participants, ground)
    }

    /** The colour of somebody in this room, or of somebody who has left it. */
    fun colorOf(userId: String, participants: List<Participant>, ground: GridGround): RGBColor =
        colorOf(userId, participants.firstOrNull { it.userId == userId }, ground)

    /** The wire colour where the roster has them (authoritative), else the hash of the user id. */
    private fun colorOf(userId: String, participant: Participant?, ground: GridGround): RGBColor =
        ground.rosterColor(IdentityRoster.colorForWireColor(participant?.color ?: "") ?: IdentityRoster.color(userId))
}
