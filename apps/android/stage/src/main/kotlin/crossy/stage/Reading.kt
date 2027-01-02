// A show as it came, read as though anybody had written it. What cannot be read was never said, and what has a name
// nobody knows is passed over. So no word, link or markup of a show's own comes through: what is left is words of this
// module, letters of answers, colors, paths and numbers.

package crossy.stage

import crossy.boards.BoardPath
import crossy.boards.rounded
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

object StageReading {
    /** A show to play, or null where there is none. Never throws. */
    fun show(value: JsonElement?): StageShow? {
        if (value !is JsonObject) return null
        val (props, names) = props(value["props"])
        val read = value["events"].list.orEmpty().take(StageLimit.EVENTS).mapNotNull { EventReader(it, names).event() }.sortedBy { it.at }
        val home = when (val said = value["home"]) {
            null, JsonNull -> rounded(((read.maxOfOrNull { it.at + it.takes } ?: 0.0) + 0.5).coerceIn(StageLimit.HOME), THOUSANDTHS)
            else -> said.number(StageLimit.HOME) ?: StageLimit.HOME.start
        }
        val show = StageShow(props, steady(read.filter { it.at < home }), home, still = value["still"].number(0.0..home) ?: home)
        // All of what is left is ASCII, so a character is a byte.
        return show.takeIf { it.toJson().toString().length <= StageLimit.BYTES }
    }

    private fun shape(raw: JsonElement): StageProp.Shape? {
        val path = raw["path"].text?.let { BoardPath.of(it, THOUSANDTHS) } ?: return null
        val color = raw["color"].color ?: return null
        return StageProp.Shape(path, color, line = raw["line"].number(0.01..5.0))
    }

    /** And what each was called by whoever wrote it, with what it is called from here on. */
    private fun props(value: JsonElement?): Pair<List<StageProp>, Map<String, String>> {
        val props = ArrayList<StageProp>()
        val names = HashMap<String, String>()
        for (raw in value.list.orEmpty().take(StageLimit.PROPS)) {
            val id = raw["id"].text ?: continue
            if (id in names || StageName.of(id) != null) continue
            val shapes = raw["shapes"].list.orEmpty().take(StageLimit.SHAPES).mapNotNull(::shape)
            if (shapes.isEmpty()) continue
            val name = StageName.prop(props.size)
            names[id] = name
            props += StageProp(name, raw["at"].place ?: StagePlace(0.0, 0.0), shapes)
        }
        return props to names
    }

    /** The lights never flash, whoever asked for it. */
    private fun steady(events: List<StageEvent>): List<StageEvent> {
        var last = Double.NEGATIVE_INFINITY
        return events.mapNotNull { event ->
            when {
                event.dark == null -> event
                event.at - last > StageLimit.LIGHTS_APART - 1e-6 -> {
                    last = event.at
                    event.copy(takes = maxOf(event.takes, StageLimit.LIGHTS_LEAST))
                }
                event.who.isEmpty() && event.torch == null && event.sound == null -> null
                else -> event.copy(dark = null)
            }
        }
    }
}

/** One event. [names] are the props'. */
private class EventReader(private val raw: JsonElement, private val names: Map<String, String>) {
    fun event(): StageEvent? {
        val at = raw["at"].number(0.0..99.0) ?: return null
        val room = room(at)
        val acted = acted(at)
        if (acted == null && room.dark == null && room.torch == null && room.sound == null) return null
        val usually = when {
            room.dark != null || room.torch != null || raw["swing"].number(TURNS) != null -> 0.5
            raw["shake"].number(0.0..2.0) != null -> 0.4
            else -> 0.0
        }
        return (acted ?: StageEvent(at)).copy(
            takes = raw["for"].number(0.0..15.0) ?: usually,
            ease = if (acted != null || room.torch != null) StageEase.entries.find { it.word == raw["ease"].text } else null,
            dark = room.dark, torch = room.torch, sound = room.sound, note = room.note,
        )
    }

    /** What it says of the lights and what is heard. */
    private fun room(at: Double): StageEvent {
        val sound = StageSound.entries.find { it.word == raw["sound"].text }
        return StageEvent(
            at, dark = raw["dark"].number(0.0..1.0), torch = raw["torch"].torch, sound = sound,
            note = if (sound == null) null else raw["note"].number(24.0..108.0)?.let { Math.round(it).toInt() },
        )
    }

    /** What it says of somebody. Without anything to say of them nobody is meant, and without them nothing is said. */
    private fun acted(at: Double): StageEvent? {
        val who = flat(listOf(raw["who"] ?: JsonNull), deep = 5).take(StageLimit.NAMES).mapNotNull(::known)
        if (who.isEmpty()) return null
        val nothing = StageEvent(at, who = who)
        val said = nothing.copy(
            to = raw["to"].place, by = raw["by"].place, hop = raw["hop"].number(0.0..20.0), turn = raw["turn"].number(TURNS),
            swing = raw["swing"].number(TURNS), size = raw["size"].number(0.0..20.0), see = raw["see"].number(0.0..1.0),
            shake = raw["shake"].number(0.0..2.0), glow = raw["glow"].number(0.0..1.0), color = raw["color"].color,
            eyes = raw["eyes"].number(0.0..1.5), look = target(raw["look"]), paper = raw["paper"].number(0.0..1.0),
        )
        if (said == nothing) return null
        return said.copy(
            row = if (said.to == null) null else raw["row"].number(FAR),
            pivot = if (said.swing == null) null else target(raw["pivot"]),
            each = raw["each"].number(0.0..2.0),
        )
    }

    private fun known(name: JsonElement?): String? = name.text?.let { names[it] ?: StageName.of(it) }

    private fun target(value: JsonElement?): StageTarget? =
        if (value is JsonArray) value.place?.let(StageTarget::Place) else known(value)?.let(StageTarget::Actor)

    /** Lists in a list, so many deep. */
    private fun flat(list: List<JsonElement>, deep: Int): List<JsonElement> =
        list.flatMap { if (deep > 0 && it is JsonArray) flat(it, deep - 1) else listOf(it) }
}

// A value as it came. Each is null for anything that is not one.

/** Every number is kept to three places, which is a tenth of a pixel. */
private const val THOUSANDTHS = 1000
private val TURNS = -3600.0..3600.0
private val FAR = -50.0..50.0
private val COLOR = Regex("#[0-9A-Fa-f]{6}")

/** Of ASCII alone (INV-1). */
private fun lower(text: String): String = text.map { if (it in 'A'..'Z') it + 32 else it }.joinToString("")

private operator fun JsonElement?.get(key: String): JsonElement? = (this as? JsonObject)?.get(key)

private val JsonElement?.list: List<JsonElement>? get() = this as? JsonArray

private val JsonElement?.text: String? get() = (this as? JsonPrimitive)?.takeIf { it.isString }?.content

private val JsonElement?.color: String? get() = text?.takeIf(COLOR::matches)?.let(::lower)

private fun JsonElement?.number(bounds: ClosedFloatingPointRange<Double>): Double? =
    (this as? JsonPrimitive)?.takeUnless { it.isString }?.content?.toDoubleOrNull()?.takeIf { it.isFinite() }?.let { rounded(it.coerceIn(bounds), THOUSANDTHS) }

private fun place(x: JsonElement, y: JsonElement): StagePlace? {
    return StagePlace(x.number(FAR) ?: return null, y.number(FAR) ?: return null)
}

private val JsonElement?.place: StagePlace? get() = list?.takeIf { it.size == 2 }?.let { (x, y) -> place(x, y) }

private val JsonElement?.torch: StageTorch?
    get() {
        val said = list?.takeIf { it.size >= 3 } ?: return null
        return StageTorch(place(said[0], said[1]) ?: return null, wide = said[2].number(0.0..50.0) ?: return null)
    }
