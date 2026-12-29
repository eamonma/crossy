// Whether a game is over, as an answer that came before its socket's says it (PROTOCOL.md section 12):
// `GET /games/{id}`, and every list a game is pressed in. The welcome decides wherever the two disagree. The
// twin of iOS GameEnding.

package crossy.protocol

public sealed interface GameEnding {
    /** Nobody has said: an older server, or a link to a game this phone knows nothing of. Never the same as
     *  ongoing. */
    public data object Unsaid : GameEnding
    public data object Ongoing : GameEnding

    /** The server's time, as sent. An end is final (INV-4). */
    public data class Completed(val at: String) : GameEnding
    public data class Abandoned(val at: String) : GameEnding

    /** This answer, with what was known before it was asked for: an end stays an end, and what this one does not
     *  say the other may. */
    public fun since(known: GameEnding): GameEnding = when {
        this is Completed || this is Abandoned -> this
        known is Completed || known is Abandoned -> known
        this == Unsaid -> known
        else -> this
    }

    public companion object {
        /** The two times of a row that has both fields. */
        public fun of(completedAt: String?, abandonedAt: String?): GameEnding = when {
            completedAt != null -> Completed(completedAt)
            abandonedAt != null -> Abandoned(abandonedAt)
            else -> Ongoing
        }

        /** Stands for a field that was not sent, which null does not. */
        internal const val NOT_SENT: String = ""
    }
}
