package crossy.studio.desk

import crossy.studio.VectorCase
import crossy.studio.mismatches
import crossy.studio.opened
import kotlinx.coroutines.delay
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * Plays a case of vectors/studio/desk (its README) through the host the app uses: the desk in one engine and the filler in
 * another, with real messages and real timers. What is checked is what a screen has, written out again, so every field is
 * read and by its own name.
 */
class ScenarioPlayer(private val scenario: VectorCase) {
    private val given = scenario["given"]!!.jsonObject
    private var pressed: DeskPressed? = null

    fun play(host: ScriptHost, program: () -> String) {
        val words = given["words"]?.jsonObject?.map { it.key to it.value.jsonPrimitive.int }?.toTypedArray()
        onDesk(host, StudioFiles(program, if (words == null) WordList { null } else wordsOf(*words))) {
            desk.shows = DeskPart.entries.toSet()
            val known = setOf(
                "grid", "squares", "rules", "answers", "meta", "autofill", "theme", "words", "cursor", "draws",
            )
            check(known.containsAll(given.keys)) { "nobody reads ${given.keys - known}" }
            val at = given["cursor"]?.let { PuzzleToOpen.At(it.jsonPrimitive.int, DeskDirection.ACROSS) }
            val opened = open(opened(scenario.drawn), at, draws = given["draws"] == JsonPrimitive(true))
            check(opened == OpenedPuzzle.OPEN) { "it is $opened" }
            for (answer in given["theme"]?.jsonArray.orEmpty()) press(DeskPress.addTheme(answer.jsonPrimitive.content))
            comeToRest()
            scenario["script"]!!.jsonArray.forEachIndexed { i, step -> take(step.jsonObject, "step $i") }
        }
    }

    private suspend fun TestDesk.take(step: JsonObject, path: String) {
        check(setOf("press", "way", "written", "wait", "then").containsAll(step.keys)) { "$path: ${step.keys}" }
        step["press"]?.let { pressed = press(DeskPress(it.jsonObject)) }
        step["way"]?.let { label ->
            val said = state.says.firstOrNull { it.way == label.jsonPrimitive.content }
            pressed = press(DeskPress.way(checkNotNull(said) { "$path: nothing said has $label" }.key))
        }
        if ("wait" in step) comeToRest()
        for ((part, wanted) in step["then"]?.jsonObject.orEmpty()) {
            val actual = when (part) {
                "grid" -> JsonArray(document.grid.map(::JsonPrimitive))
                "pressed" -> written(pressed)
                "written" -> written(desk.written(step.getValue("written").jsonPrimitive.content))
                "commands" -> commandsOf(wanted.jsonObject.keys)
                "puzzle" -> written(state.puzzle)
                "place" -> written(state.place)
                "hand" -> written(state.hand)
                "says" -> written(state.says)
                "autofill" -> written(state.autofill)
                "words" -> written(state.words)
                "clues" -> written(state.clues)
                else -> error("$path: nothing is called $part")
            }
            val wrong = mismatches(actual, wanted, "$path.$part")
            if (wrong.isNotEmpty()) throw AssertionError("$scenario\n${wrong.joinToString("\n")}")
        }
    }

    /** As a menu has them, and as buttons on screen do. One that does not belong there is null. */
    private suspend fun TestDesk.commandsOf(ids: Set<String>): JsonElement {
        val asked = desk.commands(ids.toList()).associateBy { it.id }
        desk.watches = ids
        desk.settle()
        check(asked == state.commands) { "a menu and a button say two things" }
        return JsonObject(ids.associateWith { asked[it]?.let(::written) ?: JsonNull })
    }

    /** Until every message is carried, every timer under a second has run, and nothing more comes of it. */
    private suspend fun TestDesk.comeToRest() {
        var quiet = 0
        while (quiet < 5) {
            val before = host.scripts
            delay(4)
            desk.settle()
            val isQuiet = host.scripts == before && host.running.get() == 0 && desk.timers.none { it.ms < 1000 }
            quiet = if (isQuiet) quiet + 1 else 0
        }
    }
}

private val plain = Json { encodeDefaults = true }
private inline fun <reified T> written(value: T): JsonElement = plain.encodeToJsonElement(value)
