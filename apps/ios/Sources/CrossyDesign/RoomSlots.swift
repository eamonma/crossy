// The colour each member of a room gets (root DESIGN.md D28, design/identity/ROOM-COLORS.md), pinned by
// vectors/identity/room-colors.json; the twin of `assignRoomSlots` in packages/protocol/src/room-colors.ts.
// A room's own colours come on the wire. This is for people who are not in a room yet and will be: Slop's
// waiting room shows each in the colour the room will give them.

public enum RoomSlots {
    /// A roster slot for each of these people, who are in the order they joined.
    ///
    /// Each keeps the slot their id prefers when nobody has it yet. On a collision they take the free slot
    /// that is furthest from every colour in use, and past twelve people the least used.
    ///
    /// `given` are a crew's own, which its people wear in the crew's rooms. Every one is taken before anyone
    /// is looked at, also for somebody still on their way.
    public static func assign(inOrder userIds: [String], given: [String: Int] = [:]) -> [String: Int] {
        var claims = Array(repeating: 0, count: distances.count)
        var slots: [String: Int] = [:]
        for slot in given.values { claims[slot] += 1 }
        for userId in userIds {
            if let slot = given[userId] {
                slots[userId] = slot
                continue
            }
            let preferred = Int(IdentityHash.fnv1a32(userId) & 0xFF_FFFF) % claims.count
            let slot = claims[preferred] == 0 ? preferred : spread(claims)
            claims[slot] += 1
            if slots[userId] == nil { slots[userId] = slot }
        }
        return slots
    }

    private static func spread(_ claims: [Int]) -> Int {
        let least = claims.min() ?? 0
        var best = 0
        var bestScore = -1
        for candidate in claims.indices where claims[candidate] == least {
            let score = claims.indices.filter { $0 != candidate && claims[$0] > 0 }
                .map { distances[candidate][$0] }.min() ?? .max
            if score > bestScore { (best, bestScore) = (candidate, score) }
        }
        return best
    }

    /// How far apart two slots look: OKLab distance over the light-ground colours the roster first had,
    /// times 100,000. It does not follow the roster: other numbers would seat people in other colours.
    static let distances: [[Int]] = [
        [0, 29625, 21415, 19432, 30958, 6101, 27759, 24199, 10165, 17060, 26611, 12030],
        [29625, 0, 26966, 13370, 11717, 33427, 21629, 9407, 23358, 27831, 5444, 24066],
        [21415, 26966, 0, 26549, 21072, 19565, 9663, 22678, 23228, 6273, 25544, 12996],
        [19432, 13370, 26549, 0, 21295, 24402, 25918, 10266, 11825, 25334, 11965, 17855],
        [30958, 11717, 21072, 21295, 0, 33272, 13997, 16161, 27926, 22678, 11250, 24227],
        [6101, 33427, 19565, 24402, 33272, 0, 27468, 27384, 14422, 15317, 30704, 12043],
        [27759, 21629, 9663, 25918, 13997, 27468, 0, 19306, 26633, 14458, 21486, 18017],
        [24199, 9407, 22678, 10266, 16161, 27384, 19306, 0, 16585, 23978, 11566, 16880],
        [10165, 23358, 23228, 11825, 27926, 14422, 26633, 16585, 0, 21135, 21740, 10903],
        [17060, 27831, 6273, 25334, 22678, 15317, 14458, 23978, 21135, 0, 25285, 12283],
        [26611, 5444, 25544, 11965, 11250, 30704, 21486, 11566, 21740, 25285, 0, 22777],
        [12030, 24066, 12996, 17855, 24227, 12043, 18017, 16880, 10903, 12283, 22777, 0],
    ]
}
