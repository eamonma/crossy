package crossy.party

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.DynamicTest.dynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory
import java.io.File

// vectors/party/follow.json against the real fold, one dynamic test per case. Each case folds its
// `when` inputs from `given.state` with `given.config`; every step's effects, in order, and the
// final state are deep-equal to `then` as JSON, so a fold that keeps an extra field, drops one or
// reorders effects fails (the endgame family's rule). The reader decodes inputs strictly: a shape
// it does not know is a hard failure naming the case, never a silent skip.
class FollowVectorTests {
    private data class Case(val name: String, val json: JsonObject)

    @Test
    fun everyFollowCaseIsBoundToThisSuite() {
        // A case addition updates this count deliberately, so an empty or partial load cannot pass.
        assertEquals(93, loadCases().size, "vectors/party/follow.json case count")
    }

    @TestFactory
    fun followCasesRunIndividually(): List<DynamicTest> =
        loadCases().map { case -> dynamicTest(case.name) { runCase(case) } }

    private fun runCase(case: Case) {
        val name = case.name
        val given = case.json.obj("given", name)
        val config = decodeConfig(given.obj("config", name), name)
        var state = decodeState(given.obj("state", name), name)
        val inputs = case.json.arr("when", name)
        val then = case.json.obj("then", name)
        val steps = then.arr("steps", name)
        assertEquals(inputs.size, steps.size, "$name: `then.steps` must have one entry per `when` input")

        inputs.forEachIndexed { i, raw ->
            val input = decodeInput(raw.jsonObject, "$name, input $i")
            val result = follow(config, state, input)
            val expected = steps[i].jsonObject.arr("effects", name)
            assertEquals(
                expected,
                JsonArray(result.effects.map(::encodeEffect)),
                "$name: effects of input $i ${raw.compact()}",
            )
            state = result.state
        }
        assertEquals(then.obj("state", name), encodeState(state), "$name: the final state")
    }

    // ---- decoding (the vector's JSON into the fold's types) ----

    private fun decodeConfig(o: JsonObject, at: String): FollowConfig {
        val self = o.obj("self", at)
        return FollowConfig(
            self = when (val kind = self.str("kind", at)) {
                "member" -> FollowSelf.Member(self.str("userId", at))
                "screen" -> FollowSelf.Screen
                else -> error("$at: unknown self kind \"$kind\"")
            },
            log = o.nullable("log", at)?.jsonObject?.let { log ->
                FollowLog(
                    fp = log.str("fp", at),
                    rows = log.arr("rows", at).map { rowKind(it.jsonPrimitive.content, at) },
                )
            },
            reduceMotion = o.bool("reduceMotion", at),
        )
    }

    private fun decodeState(o: JsonObject, at: String): FollowState {
        o.requireKeys(STATE_KEYS, at)
        return FollowState(
            mode = FollowMode.entries.firstOrNull { it.wire == o.str("mode", at) }
                ?: error("$at: unknown mode ${o["mode"]}"),
            screens = o.int("screens", at),
            lastRev = o.int("lastRev", at),
            room = o.nullable("room", at)?.let { decodeRoom(it.jsonObject, at) },
            pending = o.arr("pending", at).map { it.jsonPrimitive.content },
            myTouchRev = o.nullable("myTouchRev", at)?.jsonPrimitive?.intOrNull,
            at = o.int("at", at),
            holding = o.nullable("holding", at)?.jsonPrimitive?.intOrNull,
            paceLost = o.bool("paceLost", at),
            dragging = o.bool("dragging", at),
            peek = o.nullable("peek", at)?.jsonObject?.let { FollowPeek(it.bool("moved", at)) },
        )
    }

    private fun decodeRoom(o: JsonObject, at: String): RoomPlayback {
        o.requireKeys(ROOM_KEYS, at, optional = setOf("word"))
        return RoomPlayback(
            rev = o.int("rev", at),
            touchRev = o.int("touchRev", at),
            fp = o.str("fp", at),
            row = o.int("row", at),
            state = playbackState(o.str("state", at), at),
            by = o.str("by", at),
            word = decodeWord(o, at),
        )
    }

    /** `word` when present (never `null`: absence is "no word"), exactly `{dir, num}`. */
    private fun decodeWord(o: JsonObject, at: String): PlaybackWord? {
        val word = o["word"] ?: return null
        val w = word.jsonObject
        w.requireKeys(setOf("dir", "num"), at)
        val dir = WordDirection.entries.firstOrNull { it.wire == w.str("dir", at) }
            ?: error("$at: unknown word direction ${w["dir"]}")
        return PlaybackWord(dir, w.int("num", at))
    }

    private fun decodeNotice(o: JsonObject, at: String): PlaybackNotice {
        o.requireKeys(ROOM_KEYS + setOf("type", "via", "nonce"), at, optional = setOf("word"))
        check(o.str("type", at) == "playback") { "$at: a notice's type must be playback" }
        return PlaybackNotice(
            rev = o.int("rev", at),
            touchRev = o.int("touchRev", at),
            fp = o.str("fp", at),
            row = o.int("row", at),
            state = playbackState(o.str("state", at), at),
            by = o.str("by", at),
            via = PlaybackVia.entries.firstOrNull { it.wire == o.str("via", at) }
                ?: error("$at: unknown via ${o["via"]}"),
            nonce = o.str("nonce", at),
            word = decodeWord(o, at),
        )
    }

    private fun decodeTouch(o: JsonObject, at: String): FollowTouch =
        when (val kind = o.str("kind", at)) {
            "press" -> FollowTouch.Press(o.int("row", at), playbackState(o.str("state", at), at))
            "scrub" -> FollowTouch.Scrub(o.int("row", at))
            "release" -> FollowTouch.Release(o.int("row", at), playbackState(o.str("state", at), at))
            "browse" -> FollowTouch.Browse(o.int("row", at))
            "peekOpen" -> FollowTouch.PeekOpen
            "peekClose" -> FollowTouch.PeekClose
            "showWord" -> FollowTouch.ShowWord(decodeWord(o, at) ?: error("$at: showWord needs a word"))
            "closeWord" -> FollowTouch.CloseWord
            else -> error("$at: unknown touch kind \"$kind\"")
        }

    private fun decodeInput(o: JsonObject, at: String): FollowInput =
        when (val type = o.str("type", at)) {
            "touch" -> FollowInput.Touch(decodeTouch(o.obj("touch", at), at), o.str("nonce", at))
            "notice" -> FollowInput.Notice(decodeNotice(o.obj("notice", at), at))
            "snapshot" -> FollowInput.Snapshot(o.nullable("playback", at)?.let { decodeRoom(it.jsonObject, at) })
            "reached" -> FollowInput.Reached(o.int("row", at), o.str("nonce", at))
            "watching" -> FollowInput.Watching(o.bool("on", at))
            "pill" -> when (val choice = o.str("choice", at)) {
                "back" -> FollowInput.Pill.Back
                "playFromHere" -> FollowInput.Pill.PlayFromHere(o.int("row", at), o.str("nonce", at))
                else -> error("$at: unknown pill choice \"$choice\"")
            }
            "screens" -> FollowInput.Screens(o.int("count", at))
            "echoLate" -> FollowInput.EchoLate(o.str("nonce", at))
            "holdLapsed" -> FollowInput.HoldLapsed(o.int("row", at))
            else -> error("$at: unknown input type \"$type\"")
        }

    private fun playbackState(wire: String, at: String): PlaybackState =
        PlaybackState.entries.firstOrNull { it.wire == wire } ?: error("$at: unknown playback state \"$wire\"")

    private fun rowKind(wire: String, at: String): LogRowKind =
        LogRowKind.entries.firstOrNull { it.wire == wire } ?: error("$at: unknown row kind \"$wire\"")

    // ---- encoding (the fold's output into the vector's JSON) ----

    private fun encodeState(s: FollowState): JsonObject = buildJsonObject {
        put("mode", s.mode.wire)
        put("screens", s.screens)
        put("lastRev", s.lastRev)
        put("room", s.room?.let(::encodeRoom) ?: JsonNull)
        put("pending", JsonArray(s.pending.map(::JsonPrimitive)))
        put("myTouchRev", s.myTouchRev)
        put("at", s.at)
        put("holding", s.holding)
        put("paceLost", s.paceLost)
        put("dragging", s.dragging)
        put("peek", s.peek?.let { buildJsonObject { put("moved", it.moved) } } ?: JsonNull)
    }

    private fun encodeRoom(r: RoomPlayback): JsonObject = buildJsonObject {
        put("rev", r.rev)
        put("touchRev", r.touchRev)
        put("fp", r.fp)
        put("row", r.row)
        put("state", r.state.wire)
        put("by", r.by)
        r.word?.let { put("word", encodeWord(it)) }
    }

    private fun encodeWord(w: PlaybackWord): JsonObject = buildJsonObject {
        put("dir", w.dir.wire)
        put("num", w.num)
    }

    private fun encodeCommand(c: MovePlaybackMessage): JsonObject = buildJsonObject {
        put("type", "movePlayback")
        put("fp", c.fp)
        put("row", c.row)
        put("state", c.state.wire)
        put("via", c.via.wire)
        if (c is MovePlaybackCue) put("since", c.since)
        if (c is MovePlaybackTouch) c.word?.let { put("word", encodeWord(it)) }
        put("nonce", c.nonce)
    }

    private fun encodeEffect(e: FollowEffect): JsonObject = buildJsonObject {
        when (e) {
            is FollowEffect.GlideTo -> {
                put("glideTo", e.row)
                put("then", e.then.wire)
            }
            is FollowEffect.StepTo -> {
                put("stepTo", e.row)
                put("then", e.then.wire)
            }
            is FollowEffect.HoldAtPick -> put("holdAtPick", e.row)
            is FollowEffect.ReleaseHold -> put("releaseHold", e.row)
            is FollowEffect.CatchUpAfterFloor -> put("catchUpAfterFloor", e.row)
            FollowEffect.ShowPill -> put("showPill", true)
            FollowEffect.HidePill -> put("hidePill", true)
            is FollowEffect.NameMover -> put("nameMover", e.userId)
            is FollowEffect.Send -> put("send", encodeCommand(e.command))
            is FollowEffect.OutOfDate -> put("outOfDate", e.value)
            is FollowEffect.ShowWord -> {
                put("showWord", encodeWord(e.word))
                put("by", e.by)
            }
            FollowEffect.HideWord -> put("hideWord", true)
            is FollowEffect.WordShown -> {
                put("wordShown", encodeWord(e.word))
                put("by", e.by)
            }
            FollowEffect.WordCleared -> put("wordCleared", true)
        }
    }

    // ---- strict field access, every failure naming the case ----

    private fun JsonObject.field(key: String, at: String): JsonElement =
        this[key] ?: error("$at: missing `$key`")

    private fun JsonObject.nullable(key: String, at: String): JsonElement? =
        field(key, at).takeUnless { it is JsonNull }

    private fun JsonObject.obj(key: String, at: String): JsonObject = field(key, at).jsonObject

    private fun JsonObject.arr(key: String, at: String): JsonArray = field(key, at).jsonArray

    private fun JsonObject.str(key: String, at: String): String {
        val p = field(key, at).jsonPrimitive
        check(p.isString) { "$at: `$key` must be a string" }
        return p.content
    }

    private fun JsonObject.int(key: String, at: String): Int =
        field(key, at).jsonPrimitive.intOrNull ?: error("$at: `$key` must be an integer")

    private fun JsonObject.bool(key: String, at: String): Boolean =
        field(key, at).jsonPrimitive.booleanOrNull ?: error("$at: `$key` must be a boolean")

    private fun JsonObject.requireKeys(expected: Set<String>, at: String, optional: Set<String> = emptySet()) {
        check(keys - optional == expected) { "$at: expected exactly the fields $expected (and optionally $optional), got $keys" }
    }

    private fun JsonElement.compact(): String = toString()

    private companion object {
        val ROOM_KEYS = setOf("rev", "touchRev", "fp", "row", "state", "by")
        val STATE_KEYS = setOf(
            "mode", "screens", "lastRev", "room", "pending", "myTouchRev",
            "at", "holding", "paceLost", "dragging", "peek",
        )

        fun loadCases(): List<Case> {
            val array = Json.parseToJsonElement(vectorFile().readText()) as? JsonArray
                ?: error("vectors/party/follow.json must be a JSON array")
            return array.map { element ->
                val obj = element.jsonObject
                val name = (obj["name"] ?: error("a follow case is missing `name`")).jsonPrimitive.content
                Case(name, obj)
            }
        }

        /** Walk up from the test working directory (`apps/android/party` under Gradle) to the repo's
         *  vectors, the RepoLayout trick the engine runner uses. */
        fun vectorFile(): File {
            var dir: File? = File(System.getProperty("user.dir")).absoluteFile
            while (dir != null) {
                val candidate = File(dir, "vectors/party/follow.json")
                if (candidate.isFile) return candidate
                dir = dir.parentFile
            }
            error("could not locate vectors/party/follow.json by walking up from ${System.getProperty("user.dir")}")
        }
    }
}
