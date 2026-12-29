// An ask as a notification on this phone (PROTOCOL.md section 12h, "On a phone"), read from a message's data as
// vectors/asks/notification.json's `readAndroid` says. There is one for each room, the last asked. What the
// system does with all this is :app's. The twin of iOS AskNotification.

package crossy.protocol

public data class AskNotification(
    val gameId: String,
    val clue: ClueName,
    /** When it was asked. Firebase does not keep messages in order, so this does. */
    val at: String,
    val sounds: Boolean,
    val title: String,
    /** The clue's own words, where it has any. */
    val body: String?,
) {
    /** Whether this one takes the place of the one a phone shows for the room, asked at [shown]. Null shows none. */
    public fun replaces(shown: String?): Boolean {
        val was = shown?.let(WireTime::milliseconds) ?: return true
        return (WireTime.milliseconds(at) ?: return false) > was
    }

    /** Of who and what: nothing prints it. */
    override fun toString(): String = "AskNotification"

    public companion object {
        /** The value of `about` in the data of an ask's message. */
        public const val ABOUT: String = "ask"

        /** Null for a message that is no ask this app can show and open. */
        public fun of(data: Map<String, String>): AskNotification? {
            if (data["about"] != ABOUT) return null
            fun text(key: String): String? = data[key]?.takeIf { it.isNotEmpty() }
            val number = text("number")?.takeIf { it.all { digit -> digit in '0'..'9' } }?.toIntOrNull() ?: return null
            val direction = when (data["direction"]) {
                "across" -> Direction.ACROSS
                "down" -> Direction.DOWN
                else -> return null
            }
            return AskNotification(
                gameId = text("gameId") ?: return null,
                clue = ClueName(number, direction),
                at = text("at")?.takeIf { WireTime.milliseconds(it) != null } ?: return null,
                sounds = data["sound"] == "on",
                title = text("title") ?: return null,
                body = text("body"),
            )
        }
    }
}
