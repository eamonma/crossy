package crossy.protocol

import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.jsonObject
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

// Room playback and the screen count on the wire (PROTOCOL.md §4, §5, §6, §9a, §12b), twinned from
// the playback and seat cases in packages/protocol/src/codec.test.ts. The codec checks shape only:
// a cue carries `playing` and `since` and never `word`, a touch drops any `since`, a count is never
// negative, and every rule past shape is the session's step.

class PlaybackWireTests {
    private fun client(frame: String): ClientMessage = ProtocolJson.decodeFromString(ClientMessageSerializer, frame)

    private fun server(frame: String): ServerMessage = ProtocolJson.decodeFromString(ServerMessageSerializer, frame)

    @Test
    fun aPressACueAndAShownWordDecodeToTheirShapes_PROTOCOL9a() {
        val press = pinClientFrame(MovePlaybackMessage.serializer(), "movePlayback-press")
        assertEquals(PlaybackVia.PRESS, press.via)
        assertNull(press.since)
        val cue = pinClientFrame(MovePlaybackMessage.serializer(), "movePlayback-cue")
        assertEquals(MovePlaybackMessage.cue("212-4be1a09c", 19, since = 7, nonce = "c1"), cue)
        val word = pinClientFrame(MovePlaybackMessage.serializer(), "movePlayback-word")
        assertEquals(PlaybackState.PAUSED, word.state)
        assertEquals(PlaybackWord(Direction.ACROSS, 14), word.word)
    }

    @Test
    fun aTouchIgnoresSinceWhateverItHolds_PROTOCOL9a() {
        val touch = MovePlaybackMessage.touch("212-4be1a09c", 3, PlaybackState.PLAYING, PlaybackVia.PRESS, "t1")
        for (since in listOf("4", "\"junk\"", "null", "{}")) {
            val frame = """{"type":"movePlayback","fp":"212-4be1a09c","row":3,"state":"playing","via":"press","since":$since,"nonce":"t1"}"""
            val decoded = client(frame)
            assertEquals(ClientMessage.MovePlayback(touch), decoded, "since $since on a touch is dropped")
            val reencoded = ProtocolJson.parseToJsonElement(ProtocolJson.encodeToString(ClientMessageSerializer, decoded)).jsonObject
            assertFalse(reencoded.containsKey("since"))
        }
    }

    @Test
    fun aCueMustCarryPlayingAndSinceAndNoWord_PROTOCOL9a() {
        val base = """"type":"movePlayback","fp":"212-4be1a09c","row":19,"via":"cue","nonce":"c1""""
        val malformed = listOf(
            """{$base,"state":"playing"}""",
            """{$base,"state":"paused","since":7}""",
            """{$base,"state":"playing","since":7,"word":{"dir":"across","num":14}}""",
        )
        for (frame in malformed) {
            assertThrows<SerializationException>("$frame must be malformed") { client(frame) }
        }
    }

    @Test
    fun anUnknownStateViaOrDirectionIsMalformed_PROTOCOL3_INV1() {
        val frames = listOf(
            """{"type":"movePlayback","fp":"212-4be1a09c","row":1,"state":"Paused","via":"press","nonce":"t1"}""",
            """{"type":"movePlayback","fp":"212-4be1a09c","row":1,"state":"paused","via":"tap","nonce":"t1"}""",
            """{"type":"movePlayback","fp":"212-4be1a09c","row":1,"state":"paused","via":"press","nonce":"t1","word":{"dir":"sideways","num":1}}""",
        )
        for (frame in frames) {
            assertThrows<SerializationException>("$frame must be malformed") { client(frame) }
        }
    }

    @Test
    fun theNoticeCarriesTheRoomItSets_PROTOCOL9a() {
        val notice = pinServerFrame(PlaybackMessage.serializer(), "playback-word")
        assertEquals(
            RoomPlayback(8, 8, "212-4be1a09c", 14, PlaybackState.PAUSED, "u1", PlaybackWord(Direction.ACROSS, 14)),
            notice.playback,
        )
        assertNull(pinServerFrame(PlaybackMessage.serializer(), "playback").word, "no word is absent, never null")
    }

    @Test
    fun theScreensNoticeIsACountAndNeverNegative_PROTOCOL6_PROTOCOL12b() {
        assertEquals(ScreensMessage(1), pinServerFrame(ScreensMessage.serializer(), "screens"))
        assertThrows<SerializationException> { server("""{"type":"screens","count":-1}""") }
    }

    @Test
    fun aSnapshotWithoutPlaybackOrScreensReadsAsNullAndZero_PROTOCOL4_PROTOCOL14() {
        val board = pinServerFrame(SyncMessage.serializer(), "sync").board
        assertNull(board.playback)
        assertEquals(0, board.screens)
        val explicit = Fixtures.text(FixtureGroup.WIRE, "sync")
            .replaceFirst("\"board\": {", "\"board\": {\"playback\": null, \"screens\": 0,")
        val decoded = server(explicit) as ServerMessage.Sync
        assertNull(decoded.message.board.playback, "an explicit null is no playback")
        assertEquals(0, decoded.message.board.screens)
    }

    @Test
    fun aSnapshotCarriesThePlaybackWithItsWordAndTheScreenCount_PROTOCOL4_PROTOCOL9a() {
        val board = pinServerFrame(SyncMessage.serializer(), "sync-playback-word").board
        assertEquals(PlaybackWord(Direction.ACROSS, 14), board.playback?.word)
        assertEquals(1, board.screens)
        val playing = pinServerFrame(SyncMessage.serializer(), "sync-playback").board
        assertEquals(PlaybackState.PLAYING, playing.playback?.state)
        assertNull(playing.playback?.word)
    }

    @Test
    fun aNegativeScreenCountOnTheBoardIsMalformed_PROTOCOL4() {
        val frame = Fixtures.text(FixtureGroup.WIRE, "sync").replaceFirst("\"board\": {", "\"board\": {\"screens\": -1,")
        assertThrows<SerializationException> { server(frame) }
    }
}
