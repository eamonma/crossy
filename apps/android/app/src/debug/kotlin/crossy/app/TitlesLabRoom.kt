// A finished room with titles for the endgame lab (debug builds only), read from
// apps/android/fixtures/titles/rooms.json, which the debug build packs as assets. Synthetic rooms:
// invented names and seeded play, each with a hand-written reveal in the wire's shape
// (ENDGAME.md section 7.2). Release builds carry neither this nor the rooms.

package crossy.app

import crossy.design.IdentityRoster
import crossy.protocol.ClientPuzzle
import crossy.protocol.Clue
import crossy.protocol.Clues
import crossy.protocol.EndgameWire
import crossy.protocol.WireTitles
import crossy.ui.EndgamePerson
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

class TitlesLabRoom(
    val label: String,
    val puzzle: ClientPuzzle,
    val people: List<EndgamePerson>,
    val letters: Map<Int, String>,
    val finishSeconds: Double,
    val titles: WireTitles,
) {
    companion object {
        fun read(text: String, key: String): TitlesLabRoom? {
            val room = Json.parseToJsonElement(text).jsonArray.map { it.jsonObject }
                .firstOrNull { it.getValue("key").jsonPrimitive.content == key } ?: return null
            return of(room)
        }

        private fun of(d: JsonObject): TitlesLabRoom {
            val rows = d.getValue("rows").jsonPrimitive.int
            val cols = d.getValue("cols").jsonPrimitive.int
            val grid = d.getValue("letters").jsonPrimitive.content
            val words = d.getValue("words").jsonArray.map { it.jsonObject }
            fun clues(direction: String) = words.filter { it.getValue("direction").jsonPrimitive.content == direction }.map { w ->
                Clue(w.getValue("number").jsonPrimitive.int, "", w.getValue("cells").jsonArray.map { it.jsonPrimitive.int })
            }
            val puzzle = ClientPuzzle(
                rows = rows,
                cols = cols,
                blocks = grid.indices.filter { grid[it] == '#' },
                circles = emptyList(),
                clues = Clues(clues("across"), clues("down")),
            )
            // The roster's colour by name, sent as the wire sends one: the slot as #RRGGBB.
            val people = d.getValue("people").jsonArray.map {
                val p = it.jsonObject
                val slot = IdentityRoster.colors.indexOfFirst { c -> c.name == p.getValue("color").jsonPrimitive.content }
                EndgamePerson(p.getValue("userId").jsonPrimitive.content, p.getValue("name").jsonPrimitive.content, "#%06x".format(maxOf(0, slot)))
            }
            val titles = EndgameWire.readPicksResponse("""{ "picks": [], "titles": ${d.getValue("titles")} }""")!!.titles!!
            return TitlesLabRoom(
                label = d.getValue("label").jsonPrimitive.content,
                puzzle = puzzle,
                people = people,
                letters = grid.withIndex().filter { it.value != '#' }.associate { it.index to it.value.toString() },
                finishSeconds = d.getValue("finishSeconds").jsonPrimitive.double,
                titles = titles,
            )
        }
    }
}
