package crossy.studio.desk

import crossy.studio.Opened
import crossy.studio.StudioDocument
import crossy.studio.openDocument
import crossy.studio.readJson
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.util.UUID
import kotlin.coroutines.CoroutineContext
import kotlin.random.Random

/** What the desk has no way to know: the time, chance, a new id, and what this phone keeps for it. */
class DeskOutside(
    internal val now: () -> Long = System::currentTimeMillis,
    /** Under 2 to the 31st. */
    internal val newSeed: () -> Int = { Random.nextInt(1, Int.MAX_VALUE) },
    /** One nobody else has, which every id of a visit begins with. */
    internal val ids: () -> String = { UUID.randomUUID().toString() },
    /** What a person chose for every puzzle, by the desk's own names. The app keeps it and reads none of it. */
    internal val kept: () -> Map<String, String>,
    internal val keep: (name: String, value: String) -> Unit,
    /** Until this many milliseconds have gone by. */
    internal val wait: suspend (Long) -> Unit = { delay(it) },
)

/** Who hears what the desk does, on its own thread. */
interface DeskListener {
    /** The puzzle is another one now. The next press waits until this returns, which is when it is saved. */
    suspend fun changed(document: StudioDocument)

    /** A command wants this on screen: "fill" or "clues", and the field in it. */
    fun show(panel: String, isField: Boolean)

    /** The program failed, which is a fault of ours. The text can hold what is in the puzzle, so it is never logged. */
    fun fault(text: String)
}

/**
 * The open puzzle being worked on, as packages/studio-desk decides it (design/studio/DESK.md), run beside the app in a process
 * of its own. This carries messages, keeps timers and ids, and decides nothing.
 *
 * Everything asked of it waits in one line and is done one thing after another. A thing leaves the line once it is answered
 * and `listener` has the document it led to. So when the process ends, which the system may do at any moment, what was being
 * done is done again in a new one, on the last document there was: nothing typed is lost and nothing is typed twice.
 *
 * It lives on one thread, the one `scope` has, and its process is there from when a puzzle opens until `close`. While nobody
 * fills, it goes after a while with the word list and the searches in it, and is back at the next press.
 */
class StudioDesk(
    private val host: ScriptHost,
    private val files: StudioFiles,
    private val outside: DeskOutside,
    private val scope: CoroutineScope,
    private val listener: DeskListener,
    private val background: CoroutineContext = Dispatchers.Default,
    private val restAfter: Long = 30_000,
) {
    /** The timers that have not come back. */
    internal val timers = mutableSetOf<Timer>()

    private val shown = MutableStateFlow(DeskState())
    val state: StateFlow<DeskState> = shown.asStateFlow()

    /** The parts on screen. The others cost nothing, and are as they last were. */
    var shows: Set<DeskPart> = setOf(DeskPart.PUZZLE, DeskPart.PLACE, DeskPart.HAND, DeskPart.SAYS, DeskPart.AUTOFILL)
        set(value) {
            if (field == value) return
            field = value
            lookAgain()
        }

    /** The commands with a button on screen. */
    var watches: Set<String> = emptySet()
        set(value) {
            if (field == value) return
            field = value
            lookAgain()
        }

    /** What is on screen fills the grid, or says what would fit in it. */
    var fills: Boolean = true
        set(value) {
            field = value
            visit?.filler?.mayStart = value
            if (value) addToLine { if (open != null) visit ?: start() }
            restSoon()
        }

    /** Whoever waits for what is never done is let go. */
    private val line = Channel<Errand<*>>(Channel.UNLIMITED) { it.cancel() }

    /** How many things are in the line, the one being done among them. */
    private var inLine = 0
    private val work = scope.launch { for (errand in line) errand.run() }.also { it.invokeOnCompletion { line.cancel() } }

    /** The puzzle as it is, for a new process. */
    private var open: Snapshot? = null
    private var visit: Visit? = null
    private var resting: Job? = null
    internal val isAboutToRest: Boolean get() = resting?.isActive == true
    private var stepsSoon: Job? = null

    /** The process, and what there is of this desk in it. */
    private inner class Visit(private val process: ScriptProcess) {
        val engine = process.engine()
        val filler = StudioFiller(process, files, scope, background, said = { hearSoon("filler", it) }, ended = ::hasEnded)

        init {
            filler.mayStart = fills
        }

        private var isLeft = false

        fun end() {
            isLeft = true
            process.end()
        }

        /** What came back from outside. It is for this process, and nobody hears it in another. */
        fun hearSoon(what: String, text: String) {
            addToLine { if (visit === this) ask(this, "hear", what, text) }
        }

        /** By itself, when nobody may be asking anything and somebody may be waiting for a search. */
        private fun hasEnded() {
            if (isLeft) return
            addToLine {
                if (visit === this) throw ProcessEnded()
                visit ?: start()
            }
        }
    }

    // MARK: The line

    private inner class Errand<T>(private val answer: CompletableDeferred<T>, private val what: suspend () -> T) {
        fun cancel() = answer.cancel()

        /** Until it is done, in as many processes as that takes. */
        suspend fun run() {
            try {
                answer.complete(untilDone())
                if (visit != null) shown.update { it.copy(trouble = null) }
            } catch (e: NoEngine) {
                shown.update { it.copy(trouble = e.why) }
                answer.completeExceptionally(e)
            } catch (e: CancellationException) {
                answer.cancel(e)
                throw e
            } catch (e: Exception) {
                listener.fault(if (e is ScriptFailed) e.text else e.toString())
                answer.completeExceptionally(e)
            }
            inLine -= 1
            restSoon()
        }

        private suspend fun untilDone(): T {
            repeat(MOST_ENDS) {
                try {
                    return what()
                } catch (_: ProcessEnded) {
                    val isLost = shown.value.isSearching
                    leave()
                    if (isLost) shown.update { it.copy(hasLostSearch = true) }
                }
            }
            throw NoEngine(EngineTrouble.BROKEN)
        }
    }

    private fun <T> addToLine(what: suspend () -> T): Deferred<T> {
        val answer = CompletableDeferred<T>()
        inLine += 1
        if (!line.trySend(Errand(answer, what)).isSuccess) answer.cancel()
        return answer
    }

    /** What needs the program, which is started for it when it is not there. */
    private fun <T> inLine(what: suspend (Visit) -> T): Deferred<T> = addToLine { what(visit ?: start()) }

    /** A process with the program in it, and the puzzle open as it was. */
    private suspend fun start(): Visit {
        val process = host.start()
        // It cannot be stopped half way, and this may have closed meanwhile.
        if (!work.isActive) {
            process.end()
            throw CancellationException()
        }
        val visit = Visit(process)
        this.visit = visit
        withContext(background) {
            visit.engine.run(files.program())
            visit.engine.run(HostScripts.desk(ids = outside.ids()))
        }
        val at = shown.value.place?.let { PuzzleToOpen.At(it.cursor, it.direction) }
        open?.let { openIn(visit, it.puzzle.copy(at = at ?: it.puzzle.at)) }
        return visit
    }

    private fun leave() {
        visit?.end()
        visit = null
        shown.update(DeskState::withoutFiller)
    }

    // MARK: Opening

    /** A new puzzle's document. Throws `NoEngine`. */
    suspend fun create(new: DeskNewPuzzle): JsonElement? =
        readJson(inLine { ask(it, "create", deskJson.encodeToString(new)) }.await().text())

    /** Open a puzzle in the place of the one before it. One that cannot be opened leaves that one as it is. */
    suspend fun open(puzzle: PuzzleToOpen): OpenedPuzzle {
        val document = when (val opened = openDocument(puzzle.document)) {
            is Opened.Document -> opened.document
            Opened.MadeByNewer -> return OpenedPuzzle.MADE_BY_NEWER
            is Opened.Damaged -> return OpenedPuzzle.DAMAGED
        }
        return try {
            inLine { visit ->
                openIn(visit, puzzle).also { if (it == OpenedPuzzle.OPEN) open = Snapshot(puzzle, document, puzzle.history) }
            }.await()
        } catch (_: NoEngine) {
            OpenedPuzzle.NO_DESK
        }
    }

    private suspend fun openIn(visit: Visit, puzzle: PuzzleToOpen): OpenedPuzzle {
        val options = buildJsonObject {
            put("id", JsonPrimitive(puzzle.id))
            put("document", puzzle.document ?: JsonNull)
            puzzle.history?.let(::readJson)?.let { put("history", it) }
            puzzle.at?.let {
                put("cursor", JsonPrimitive(it.cursor))
                put("direction", JsonPrimitive(it.direction.word))
            }
            put("kept", JsonObject(outside.kept().mapValues { JsonPrimitive(it.value) }))
            puzzle.typing?.let { put("typing", deskJson.encodeToJsonElement(DeskTyping.serializer(), it)) }
            put("draws", JsonPrimitive(puzzle.draws))
        }
        val answer = deskJson.decodeFromString<IsOpen>(ask(visit, "open", options.toString()).text())
        if (!answer.ok) return if (answer.why == "madeByNewer") OpenedPuzzle.MADE_BY_NEWER else OpenedPuzzle.DAMAGED
        visit.engine.run("desk.opened()")
        look(visit)
        return OpenedPuzzle.OPEN
    }

    @Serializable
    private class IsOpen(val ok: Boolean, val why: String? = null)

    /** Nothing is done after this, and what was still in the line is not. */
    fun close() {
        line.cancel()
        work.cancel()
        resting?.cancel()
        stepsSoon?.cancel()
        leave()
    }

    // MARK: Pressing, and what comes from outside

    fun press(press: DeskPress) {
        inLine { press(it, press.json) }
    }

    /** What a press came to. Throws `NoEngine`. */
    suspend fun pressed(press: DeskPress): DeskPressed = inLine { press(it, press.json) }.await()

    private suspend fun press(visit: Visit, press: JsonObject): DeskPressed {
        shown.update { it.copy(hasLostSearch = false) }
        return deskJson.decodeFromString(ask(visit, "press", press.toString()).text())
    }

    /** Returns when nothing is in the line. Whoever asks goes on in the same turn of the thread, before anything else gets there. */
    suspend fun isQuiet() {
        while (inLine > 0) addToLine {}.await()
    }

    /**
     * The puzzle as another device left it. The undo steps end here. Ask for quiet first: what is in the line was pressed on the
     * puzzle as it was, and comes out as the whole of that one.
     */
    fun take(document: StudioDocument) {
        addToLine {
            // A program that cannot be had now opens on this one later.
            remember(document, steps = null)
            val visit = visit ?: start()
            ask(visit, "hear", "document", JsonObject(mapOf("document" to document.json)).toString())
        }
    }

    fun choose(typing: DeskTyping) {
        inLine {
            open = open?.run { Snapshot(puzzle.copy(typing = typing), document, steps) }
            ask(it, "hear", "choices", """{"typing":${deskJson.encodeToString(typing)}}""")
        }
    }

    /** Everything asked so far is done, and `steps` are those of the document there is. Throws `NoEngine`. */
    suspend fun settle() {
        addToLine { if (open != null && open?.steps == null) readSteps(visit ?: start()) }.await()
    }

    /** Let go of the puzzle: what is being written is tidied, and then as `settle`. Before another one is opened. */
    suspend fun finish() {
        if (open == null) return
        press(DeskPress.leaveClue())
        settle()
    }

    /** The undo steps of the document the listener last had. Null: they are not known yet. */
    val steps: String? get() = open?.steps

    // MARK: Asking

    /** A command as it stands now, for a menu about to open, in the order they were asked for. */
    suspend fun commands(ids: List<String>): List<DeskCommand> {
        val ask = JsonObject(mapOf("parts" to JsonArray(emptyList()), "commands" to JsonArray(ids.map(::JsonPrimitive))))
        val rows = inLine { readJson(ask(it, "read", ask.toString()).text()) as JsonObject }.await().getValue("commands")
        val byId = deskJson.decodeFromJsonElement(DESK_COMMANDS, rows).associateBy { it.id }
        return ids.mapNotNull(byId::get)
    }

    /** What the last search did, from this step on. Null when there is none to tell of. */
    suspend fun story(from: Int): DeskStory? {
        val ask = JsonObject(mapOf("parts" to JsonArray(emptyList()), "story" to JsonPrimitive(from)))
        val answer = inLine { readJson(ask(it, "read", ask.toString()).text()) as JsonObject }.await()["story"]
        return if (answer == null || answer is JsonNull) null else deskJson.decodeFromJsonElement(DeskStory.serializer(), answer)
    }

    /** What would become of what has been written so far as a new theme entry. */
    suspend fun written(words: String): DeskWritten {
        val ask = JsonObject(mapOf("parts" to JsonArray(emptyList()), "written" to JsonPrimitive(words)))
        val answer = inLine { readJson(ask(it, "read", ask.toString()).text()) as JsonObject }.await()
        return deskJson.decodeFromJsonElement(DeskWritten.serializer(), answer.getValue("written"))
    }

    /** A screen that changes before there is a puzzle has nothing to look at. */
    private fun lookAgain() {
        addToLine { if (open != null) look(visit ?: start()) }
    }

    private suspend fun look(visit: Visit) {
        val parts = JsonArray(shows.map { JsonPrimitive(it.word) })
        visit.engine.run("desk.look($parts, ${JsonArray(watches.map(::JsonPrimitive))})")
        whatCame(visit)
    }

    /** Asks the program for something, and does what follows from it. The answer is the program's. */
    private suspend fun ask(visit: Visit, name: String, vararg said: String): JsonElement {
        val arguments = listOf(JsonPrimitive(outside.now()), JsonPrimitive(outside.newSeed()), JsonPrimitive(name)) +
            said.map(::JsonPrimitive)
        visit.engine.run("desk.call(${arguments.joinToString(",")})")
        return whatCame(visit)
    }

    /** What came of the last call: it is drawn and the document is the listener's before this returns. */
    private suspend fun whatCame(visit: Visit): JsonElement {
        val text = visit.engine.run("desk.take()").await()
        val before = shown.value
        val (taken, next, document) = withContext(background) {
            val taken = readJson(text) as JsonObject
            Came(taken, (taken["read"] as? JsonObject)?.let(before::with), (taken["document"] as? JsonPrimitive)?.let(::documentOf))
        }
        // Presses change this alone, and they wait in the line.
        if (next != null) shown.value = next
        if (document != null) {
            remember(document, steps = null)
            listener.changed(document)
            readStepsSoon()
        }
        for (one in taken.getValue("told") as JsonArray) told(visit, one as JsonArray)
        taken["fault"]?.takeIf { it !is JsonNull }?.let { listener.fault(it.text()) }
        return taken.getValue("answer")
    }

    private data class Came(val taken: JsonObject, val next: DeskState?, val document: StudioDocument?)

    private fun documentOf(text: JsonPrimitive): StudioDocument? =
        (openDocument(readJson(text.content)) as? Opened.Document)?.document

    private fun remember(document: StudioDocument, steps: String?) {
        open = open?.run { Snapshot(puzzle.copy(document = document.json, history = steps), document, steps) }
    }

    /** What the program says to the app, as it said it. */
    private fun told(visit: Visit, said: JsonArray) {
        val text = said[1].text()
        when (said[0].text()) {
            "filler" -> visit.filler.tell(text)
            "after" -> {
                val timer = deskJson.decodeFromString<Timer>(text)
                timers += timer
                scope.launch {
                    outside.wait(timer.ms.toLong())
                    timers -= timer
                    visit.hearSoon("time", "${timer.id}")
                }
            }
            "keep" -> deskJson.decodeFromString<Kept>(text).let { outside.keep(it.key, it.value) }
            "show" -> deskJson.decodeFromString<Show>(text).let { listener.show(it.panel, isField = it.focus != null) }
            // There are no definitions in the app, so nobody knows the word. To say they failed would have it asked again.
            "define" -> visit.hearSoon("definition", """{"letters":${said[1]},"definition":null}""")
        }
    }

    @Serializable
    internal class Timer(val id: Int, val ms: Double)

    @Serializable
    private class Kept(val key: String, val value: String)

    @Serializable
    private class Show(val panel: String, val focus: String? = null)

    // MARK: Undo steps, which are too many to read at every letter

    private fun readStepsSoon() {
        stepsSoon?.cancel()
        stepsSoon = scope.launch {
            outside.wait(STEPS_AFTER)
            addToLine { visit?.let { readSteps(it) } }
        }
    }

    private suspend fun readSteps(visit: Visit) {
        val now = open
        if (now == null || now.steps != null) return
        remember(now.document, steps = ask(visit, "history").text())
    }

    // MARK: Rest

    /**
     * Let go of the process and everything in it, once what was asked is done. The puzzle is as it was at the next press, but
     * for what only the desk knew: what was in hand, and a search.
     */
    suspend fun rest() {
        addToLine {
            visit?.let { readSteps(it) }
            leave()
        }.await()
    }

    /** One process holds both engines, and memory comes back only when it ends. */
    private fun restSoon() {
        resting?.cancel()
        if (fills || visit?.filler?.holdsMemory != true || inLine > 0 || !shown.value.isAtRest) return
        resting = scope.launch {
            outside.wait(restAfter)
            rest()
        }
    }

    internal companion object {
        /** A press that ends the process this often is not tried again. */
        const val MOST_ENDS = 3

        /** A pause this long is time to read the undo steps. */
        const val STEPS_AFTER = 1_000L
        private val DESK_COMMANDS = ListSerializer(DeskCommand.serializer())
    }
}

private fun JsonElement.text(): String = jsonPrimitive.content
