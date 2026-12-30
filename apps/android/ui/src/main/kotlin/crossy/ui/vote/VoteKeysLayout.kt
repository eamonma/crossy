// Where everything of the two keys is (VoteLayer.kt): the people of the vote, the frames, and the shape of a key. The
// twin of iOS VoteKeysLayout. Everything is in dp.

package crossy.ui.vote

import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathOperation
import crossy.ui.RosterMember

/** One person of the vote, as the keys draw them. */
internal data class Voter(
    val member: RosterMember,
    /** Already with the reader's own answer in it, before the room has said it back. */
    val ballot: ElectorBallot,
    val isMe: Boolean,
    val isAsker: Boolean,
) {
    val id: String get() = member.userId
}

/** Pure: a box, the people and whether sides are seen, and out come frames. The reader's own three places are the same
 *  for the vote's whole life, whoever else is where, so that nothing moves under a finger. */
internal class VoteKeysLayout(people: List<Voter>, val box: Size, isLarge: Boolean, showsSides: Boolean, hasLetters: Boolean = false) {
    data class Spot(
        val at: Offset,
        val size: Float,
        /** Still to answer. */
        val isPale: Boolean = false,
    )

    /** The question's words, clear of the asker's face. */
    val words: Rect
    val keep: Rect
    val check: Rect
    val socket: Rect

    /** The middle of what is left of each key beside the socket: the word stands on it and the seat under it. */
    val keepMiddle: Float
    val checkMiddle: Float
    val seats: VoteFaceSeats

    /** Whether the socket has the room to say whose it is. */
    val saysYou: Boolean

    /** Everybody but the reader. */
    val faces: Map<String, Spot>

    init {
        val hasMe = people.any { it.isMe }
        val asker = people.firstOrNull { it.isAsker }
        // The asker stands beside the question until everybody is on their side.
        val leading = asker?.takeIf { !isLarge && !showsSides && !it.isMe }
        val line = if (isLarge) minOf(74f, box.height * 0.35f) else 48f
        val lead = if (leading != null) 54f else 2f
        words = Rect(lead, 0f, box.width - if (hasLetters) 56f else 2f, line)

        val others = people.filter { !it.isMe }
        // Its room is kept for the vote's whole life, so that no key changes size under a thumb.
        val hasRow = others.size > 1
        val d = if (hasRow) minOf(30f, (box.width - (others.size - 1) * 5f) / others.size) else 0f
        val top = line + if (hasRow) d + 12 else 8f
        val width = (box.width - GAP) / 2
        val height = box.height - top
        keep = Rect(0f, top, width, box.height)
        check = Rect(width + GAP, top, box.width, box.height)

        // One level for the face, under the words, in the socket and on either key.
        val radius = if (height < 118) 18.5f else 23f
        val label = if (isLarge) 38f else 34f
        val free = Rect(0f, top + label, 0f, box.height - 8)
        val level = maxOf(top + label + radius, minOf(free.center.y, box.height - 6 - 18 - radius))
        saysYou = level + radius + 18 <= box.height - 5
        val half = radius + 7
        socket = Rect(box.width / 2 - half, level - half, box.width / 2 + half, level + half + if (saysYou) 13 else 0)
        val bite = if (hasMe) half - GAP / 2 else 0f
        keepMiddle = (keep.right - bite) / 2
        checkMiddle = check.left + bite + (check.width - bite) / 2
        seats = VoteFaceSeats(
            socket = Offset(box.width / 2, level), keep = Offset(keepMiddle, level), check = Offset(checkMiddle, level), radius = radius, half = half,
            bounds = Rect(radius + 4, top + radius + 4, box.width - radius - 4, box.height - radius - 4),
        )

        faces = buildMap {
            if (leading != null) put(leading.id, Spot(Offset(22f, line / 2), 44f))
            val row = others.filter { it != leading && (!showsSides || !it.ballot.hasVoted) }
            row.forEachIndexed { i, one ->
                val step = minOf(d + 7, if (row.size > 1) (box.width - d) / (row.size - 1) else d)
                put(one.id, Spot(Offset(box.width / 2 + (i - (row.size - 1) / 2f) * step, line + d / 2 + 4), d, isPale = !one.ballot.hasVoted))
            }
            if (showsSides) for ((isKeep, chose) in listOf(true to ElectorBallot.REJECTED, false to ElectorBallot.APPROVED)) {
                val here = others.filter { it.ballot == chose }
                val left = if (isKeep) keep.left else check.left + bite
                val right = if (isKeep) keep.right - bite else check.right
                gather(here, left + 9, right - if (isKeep) 5 else 9, if (isKeep) keepMiddle else checkMiddle, if (hasMe) radius else 0f, free, level)
            }
        }
    }

    /** Either side of the reader's seat, as big as lets everybody stand there, in whole rows. */
    private fun MutableMap<String, Spot>.gather(here: List<Voter>, left: Float, right: Float, middle: Float, seat: Float, free: Rect, level: Float) {
        if (here.isEmpty()) return
        val gap = 4f
        val sides = if (seat == 0f) listOf(left to right) else listOf(left to middle - seat - 5, middle + seat + 5 to right)
        val groups = sides.indices.map { side -> here.filterIndexed { i, _ -> i % sides.size == side } }
        var size = 40f
        fun columns(side: Pair<Float, Float>) = maxOf(1, ((side.second - side.first + gap) / (size + gap)).toInt())
        fun fits() = sides.zip(groups).all { (side, group) ->
            val lines = (group.size + columns(side) - 1) / columns(side)
            size <= side.second - side.first && lines * (size + gap) - gap <= free.height
        }
        while (size > 12 && !fits()) size -= 1
        for ((side, group) in sides.zip(groups)) {
            if (group.isEmpty()) continue
            val across = minOf(columns(side), group.size)
            val lines = (group.size + across - 1) / across
            val tall = lines * (size + gap) - gap
            val mid = maxOf(level, free.top + tall / 2).coerceAtMost(free.bottom - tall / 2)
            group.forEachIndexed { i, one ->
                val line = i / across
                val inLine = if (line == lines - 1) group.size - line * across else across
                val x = (side.first + side.second) / 2 + (i % across - (inLine - 1) / 2f) * (size + gap)
                put(one.id, Spot(Offset(x, mid + (line - (lines - 1) / 2f) * (size + gap)), size))
            }
        }
    }

    companion object {
        const val GAP = 8f
        const val CORNER = 20f
    }
}

/** A key with a bite out of the edge it shares, where the socket is, in whatever unit the frames are in. [socket]: the
 *  whole socket, or null for somebody who has no answer to give. */
internal fun voteKeyPath(key: Rect, socket: Rect?, corner: Float): Path {
    val whole = Path().apply { addRoundRect(RoundRect(key, CornerRadius(corner))) }
    if (socket == null || socket.isEmpty) return whole
    val hole = Path().apply { addRoundRect(RoundRect(socket, CornerRadius(socket.width / 2))) }
    return Path().apply { op(whole, hole, PathOperation.Difference) }
}
