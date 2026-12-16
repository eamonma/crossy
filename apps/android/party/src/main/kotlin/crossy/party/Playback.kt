package crossy.party

// Room playback (PROTOCOL.md §9a), the three wire shapes the follower reads and sends, twinned
// from packages/protocol/src/playback.ts. Plain values with no serialization: this module has no
// dependencies, and decoding a frame is the transport's job when the fold is wired in.

/** Whether the room is playing on from `row` or resting on it (PROTOCOL.md §9a). */
enum class PlaybackState(val wire: String) {
    Playing("playing"),
    Paused("paused"),
}

/** What kind of touch a `movePlayback` is: a press, a scrub, a release, or the pacer's cue. */
enum class PlaybackVia(val wire: String) {
    Press("press"),
    Scrub("scrub"),
    Release("release"),
    Cue("cue"),
}

/** A word's direction, as `word.dir` spells it. */
enum class WordDirection(val wire: String) {
    Across("across"),
    Down("down"),
}

/**
 * A word shown on the room's screens (PROTOCOL.md §9a): a clue's direction and number. Only ever on
 * a paused state; it names a clue and carries no letters (INV-6).
 */
data class PlaybackWord(val dir: WordDirection, val num: Int)

/**
 * The room's playback, `board.playback` (PROTOCOL.md §4, §9a). `rev` is per game actor; `touchRev`
 * is the `rev` of the last accepted press, scrub or release; `fp` the log rows' fingerprint and
 * `row` an index into them; `by` the member whose touch made this state; `word` the word `by` is
 * showing, null when none is.
 */
data class RoomPlayback(
    val rev: Int,
    val touchRev: Int,
    val fp: String,
    val row: Int,
    val state: PlaybackState,
    val by: String,
    val word: PlaybackWord? = null,
)

/** The room's replay moved (PROTOCOL.md §6, §9a). Sent to every connection, the sender's included. */
data class PlaybackNotice(
    val rev: Int,
    val touchRev: Int,
    val fp: String,
    val row: Int,
    val state: PlaybackState,
    val by: String,
    val via: PlaybackVia,
    val nonce: String,
    val word: PlaybackWord? = null,
) {
    /** The playback this notice sets: the notice less `type`, `via` and `nonce`. */
    val playback: RoomPlayback get() = RoomPlayback(rev, touchRev, fp, row, state, by, word)
}

/** Move the room's replay (PROTOCOL.md §5, §9a): a touch or a cue. */
sealed interface MovePlaybackMessage {
    val fp: String
    val row: Int
    val state: PlaybackState
    val via: PlaybackVia
    val nonce: String
}

/** A press, scrub or release. It carries no `since`; `word`, on a paused press only, shows a word. */
data class MovePlaybackTouch(
    override val fp: String,
    override val row: Int,
    override val state: PlaybackState,
    override val via: PlaybackVia,
    override val nonce: String,
    val word: PlaybackWord? = null,
) : MovePlaybackMessage {
    init {
        require(via != PlaybackVia.Cue) { "a touch is a press, scrub or release, never a cue" }
    }
}

/** The pacing device's cue: always `playing`, with `since` the `rev` of the playback it paces. */
data class MovePlaybackCue(
    override val fp: String,
    override val row: Int,
    override val nonce: String,
    val since: Int,
) : MovePlaybackMessage {
    override val state: PlaybackState get() = PlaybackState.Playing
    override val via: PlaybackVia get() = PlaybackVia.Cue
}
