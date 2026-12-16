package crossy.party

// The follower's types (PROTOCOL.md §9a, "What a client may assume"), twinned from
// packages/protocol/src/follow.ts and pinned by vectors/party/follow.json. The fold itself is
// `follow` in FollowFold.kt.
//
//   follow(config, state, input) -> FollowResult(state, effects)

/** A row of the play's log, by kind: `vectors/endgame/log-rows.json`'s word, pick and end rows. */
enum class LogRowKind(val wire: String) {
    Word("word"),
    Pick("pick"),
    End("end"),
}

/** Who this device is: a member, by user id, or a paired TV's screen seat, which has none. */
sealed interface FollowSelf {
    data class Member(val userId: String) : FollowSelf

    data object Screen : FollowSelf
}

/** This device's rows of the play, as kinds in the shared row index, and their fingerprint. */
data class FollowLog(val fp: String, val rows: List<LogRowKind>)

/**
 * What never changes while the fold runs. `log` is `null` for a member who joined after
 * completion: that member can neither follow nor drive. `reduceMotion`: the device follows by pick
 * and moves by steps, never glides.
 */
data class FollowConfig(
    val self: FollowSelf,
    val log: FollowLog?,
    val reduceMotion: Boolean,
)

/**
 * How a device relates to the room. `Alone`: Watching together is off. `Following`: the screen
 * mirrors the room and the person's transport drives it. `Out`: the person stepped out; the pill
 * offers the way back. A screen is always `Following`.
 */
enum class FollowMode(val wire: String) {
    Alone("alone"),
    Following("following"),
    Out("out"),
}

/** A word's view is open; `moved` once a touch or snapshot moved the room meanwhile. */
data class FollowPeek(val moved: Boolean)

/**
 * The fold's state, all of it asserted by the vectors.
 *
 * - `screens`: connected screen seats in the room, as the room last said.
 * - `lastRev`, `room`: the last applied playback and its `rev` (§9a ordering).
 * - `pending`: the nonces of this device's touches sent and not yet echoed, oldest first.
 * - `myTouchRev`: the `rev` of this device's last echoed touch.
 * - `at`: the row the fold last knew the player at.
 * - `holding`: the pick the player is held at, waiting for the room's cue, or `null`.
 * - `paceLost`: a hold lapsed with no cue, so no pick is held until the pace shows it is back.
 * - `dragging`: the person's finger is on the log.
 * - `peek`: a word's view is open.
 */
data class FollowState(
    val mode: FollowMode,
    val screens: Int,
    val lastRev: Int,
    val room: RoomPlayback?,
    val pending: List<String>,
    val myTouchRev: Int?,
    val at: Int,
    val holding: Int?,
    val paceLost: Boolean,
    val dragging: Boolean,
    val peek: FollowPeek?,
)

/** A touch, as the endgame player's handle classifies the person's gestures. */
sealed interface FollowTouch {
    data class Press(val row: Int, val state: PlaybackState) : FollowTouch

    data class Scrub(val row: Int) : FollowTouch

    data class Release(val row: Int, val state: PlaybackState) : FollowTouch

    data class Browse(val row: Int) : FollowTouch

    data object PeekOpen : FollowTouch

    data object PeekClose : FollowTouch

    /** Show on TV: a paused press where the room is, carrying the word. */
    data class ShowWord(val word: PlaybackWord) : FollowTouch

    /** Close: the same press without a word. */
    data object CloseWord : FollowTouch
}

/** One input to the fold. A `nonce` rides every input that may send, used only if it does. */
sealed interface FollowInput {
    /** The person touched the player. */
    data class Touch(val touch: FollowTouch, val nonce: String) : FollowInput

    /** A `playback` frame arrived. */
    data class Notice(val notice: PlaybackNotice) : FollowInput

    /** A `welcome` or `sync` carried `board.playback`. */
    data class Snapshot(val playback: RoomPlayback?) : FollowInput

    /** The player, playing, arrived at a pick row or the end row. */
    data class Reached(val row: Int, val nonce: String) : FollowInput

    /** The Watching together toggle. */
    data class Watching(val on: Boolean) : FollowInput

    /** One of the out pill's two choices. */
    sealed interface Pill : FollowInput {
        data object Back : Pill

        /** Play from here for everyone, at the player's row. */
        data class PlayFromHere(val row: Int, val nonce: String) : Pill
    }

    /** The room's count of connected screen seats changed. */
    data class Screens(val count: Int) : FollowInput

    /** 2 s passed since the touch with this nonce was sent, as the platform measures it. */
    data class EchoLate(val nonce: String) : FollowInput

    /** The hold at this row has lasted as long as the platform waits for a cue. */
    data class HoldLapsed(val row: Int) : FollowInput
}

/** After a move, play on or rest. */
enum class FollowThen(val wire: String) {
    Play("play"),
    Pause("pause"),
}

/** What the platform does: where and in what order, never how long. */
sealed interface FollowEffect {
    /** Travel to the row, then play or pause. */
    data class GlideTo(val row: Int, val then: FollowThen) : FollowEffect

    /** The same, landing at once (Reduce Motion). */
    data class StepTo(val row: Int, val then: FollowThen) : FollowEffect

    /** Stay on this pick past its floor until released. */
    data class HoldAtPick(val row: Int) : FollowEffect

    /** Play on from the held pick. */
    data class ReleaseHold(val row: Int) : FollowEffect

    /** Finish the current pick's floor, travel to the row and play on; at the end row, rest. */
    data class CatchUpAfterFloor(val row: Int) : FollowEffect

    data object ShowPill : FollowEffect

    data object HidePill : FollowEffect

    /** Say who moved the room. */
    data class NameMover(val userId: String) : FollowEffect

    /** Send this `movePlayback`, exactly. */
    data class Send(val command: MovePlaybackMessage) : FollowEffect

    /** This device's rows differ from the room's (`true`), or agree again (`false`). */
    data class OutOfDate(val value: Boolean) : FollowEffect

    /** A screen opens the word a member showed, naming them; for the word already open, plays it
     *  again. */
    data class ShowWord(val word: PlaybackWord, val by: String) : FollowEffect

    /** A screen closes the word. */
    data object HideWord : FollowEffect

    /** A member's phone says a word is up on the room's screens, and who showed it. The phone is
     *  never opened to the word. */
    data class WordShown(val word: PlaybackWord, val by: String) : FollowEffect

    /** A member's phone says the word is down. */
    data object WordCleared : FollowEffect
}

/** The result of one `follow` call. */
data class FollowResult(val state: FollowState, val effects: List<FollowEffect>)
