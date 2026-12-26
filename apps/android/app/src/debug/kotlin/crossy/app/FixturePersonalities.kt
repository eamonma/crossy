// What everyone was like, for the endgame lab (debug builds only): invented from the fixture's own log, one
// kind each in the order of their first squares, with counts that suit how many they placed. The server's
// rules (design/post-game/PERSONALITIES.md) are not run here.

package crossy.app

import crossy.protocol.EndgameKeystroke
import crossy.protocol.WirePersonality
import crossy.protocol.WireSentence
import crossy.protocol.WireValue

internal object FixturePersonalities {
    fun of(events: List<EndgameKeystroke>): List<WirePersonality> {
        val placed = LinkedHashMap<String, Int>()
        for (e in events) if (e.first) placed.merge(e.userId, 1, Int::plus)
        if (placed.size < 2) return emptyList()
        return placed.entries.mapIndexed { i, (userId, n) ->
            when (i % 5) {
                0 -> person(userId, "meddler", counted(maxOf(3, n / 2)))
                1 -> person(userId, "metronome", counted(maxOf(1, n / 12)))
                2 -> person(userId, "homebody", part(n - n / 3, n))
                3 -> person(userId, "lateBloomer", part(n - n / 4, n))
                else -> person(userId, "allRounder", counted(maxOf(3, n / 2)))
            }
        }
    }

    private fun person(userId: String, key: String, args: Map<String, WireValue>) =
        WirePersonality(userId, key, WireSentence("$key.name", emptyMap()), WireSentence("$key.line", args))

    private fun counted(n: Int) = mapOf("count" to WireValue.Count(n), "amount" to WireValue.Numeral(n))
    private fun part(n: Int, of: Int) = mapOf("part" to WireValue.Number(n), "count" to WireValue.Count(of))
}
