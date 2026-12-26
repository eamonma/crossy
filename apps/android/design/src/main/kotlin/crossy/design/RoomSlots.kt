// The colour each member of a room gets (root DESIGN.md D28, design/identity/ROOM-COLORS.md), pinned by
// vectors/identity/room-colors.json; the twin of `assignRoomSlots` in packages/protocol/src/room-colors.ts
// and of apps/ios RoomSlots.swift. A room's own colours come on the wire. This is for people who are not
// in a room yet and will be, so that each is shown in the colour the room will give them.
package crossy.design

object RoomSlots {
    /**
     * A roster slot for each of these people, who are in the order they joined.
     *
     * Each keeps the slot their id prefers when nobody has it yet. On a collision they take the free slot
     * that is furthest from every colour in use, and past twelve people the least used.
     *
     * [given] are a crew's own, which its people wear in the crew's rooms. Every one is taken before anyone
     * is looked at, also for somebody still on their way.
     */
    fun assign(inOrder: List<String>, given: Map<String, Int> = emptyMap()): Map<String, Int> {
        val claims = IntArray(distances.size)
        val slots = LinkedHashMap<String, Int>()
        for (slot in given.values) claims[slot] += 1
        for (userId in inOrder) {
            val slot = given[userId] ?: run {
                val preferred = (IdentityHash.fnv1a32(userId) and 0xFF_FFFFu).toInt() % claims.size
                (if (claims[preferred] == 0) preferred else furthest(claims)).also { claims[it] += 1 }
            }
            slots.putIfAbsent(userId, slot)
        }
        return slots
    }

    /** Of the least used slots, the one whose nearest neighbour in use is furthest away; the lowest of
     *  equals. */
    private fun furthest(claims: IntArray): Int {
        val least = claims.min()
        return claims.indices.filter { claims[it] == least }.maxBy { candidate ->
            claims.indices.filter { it != candidate && claims[it] > 0 }.minOfOrNull { distances[candidate][it] }
                ?: Int.MAX_VALUE
        }
    }

    /** How far apart two slots look: OKLab distance over the light-ground colours the roster first had,
     *  times 100,000. It does not follow the roster: other numbers would seat people in other colours. */
    private val distances: Array<IntArray> = arrayOf(
        intArrayOf(0, 29625, 21415, 19432, 30958, 6101, 27759, 24199, 10165, 17060, 26611, 12030),
        intArrayOf(29625, 0, 26966, 13370, 11717, 33427, 21629, 9407, 23358, 27831, 5444, 24066),
        intArrayOf(21415, 26966, 0, 26549, 21072, 19565, 9663, 22678, 23228, 6273, 25544, 12996),
        intArrayOf(19432, 13370, 26549, 0, 21295, 24402, 25918, 10266, 11825, 25334, 11965, 17855),
        intArrayOf(30958, 11717, 21072, 21295, 0, 33272, 13997, 16161, 27926, 22678, 11250, 24227),
        intArrayOf(6101, 33427, 19565, 24402, 33272, 0, 27468, 27384, 14422, 15317, 30704, 12043),
        intArrayOf(27759, 21629, 9663, 25918, 13997, 27468, 0, 19306, 26633, 14458, 21486, 18017),
        intArrayOf(24199, 9407, 22678, 10266, 16161, 27384, 19306, 0, 16585, 23978, 11566, 16880),
        intArrayOf(10165, 23358, 23228, 11825, 27926, 14422, 26633, 16585, 0, 21135, 21740, 10903),
        intArrayOf(17060, 27831, 6273, 25334, 22678, 15317, 14458, 23978, 21135, 0, 25285, 12283),
        intArrayOf(26611, 5444, 25544, 11965, 11250, 30704, 21486, 11566, 21740, 25285, 0, 22777),
        intArrayOf(12030, 24066, 12996, 17855, 24227, 12043, 18017, 16880, 10903, 12283, 22777, 0),
    )
}
