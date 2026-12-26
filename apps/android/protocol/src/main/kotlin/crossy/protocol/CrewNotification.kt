// An invitation as a notification on this phone (PROTOCOL.md section 12d, "Notifications"), read from a
// message's data as vectors/crews/notification.json's `readAndroid` says: which invitation it is, its words,
// what a press on it does, and which of those the system still shows have been answered. What the system does
// with all this is :app's. The twin of iOS CrewNotification.

package crossy.protocol

import kotlinx.serialization.Serializable

public data class CrewNotification(
    /** The invitation's own. One invitation is one notification, however many messages bring it. */
    val id: String,
    val kind: Kind,
    val crewId: String,
    val title: String,
    /** The second line, where there is one. */
    val body: String?,
) {
    public sealed interface Kind {
        public data class Puzzle(val gameId: String) : Kind

        /** A puzzle that is still being made. */
        public data class Wait(val waitingRoomId: String) : Kind

        /** The question whether to join a crew. */
        public data object Crew : Kind
    }

    /** What the person did with it. Swiping it away is not one of these, and tells the server nothing. */
    public enum class Press { NOTIFICATION, JOIN, NOT_NOW }

    public sealed interface Answer {
        /** The invitation's. */
        public val id: String

        /** Join, and go where that leads. */
        public data class Join(override val id: String) : Answer

        /** Show the invitation, which the person has not answered. */
        public data class Open(override val id: String) : Answer
        public data class NotNow(override val id: String) : Answer
    }

    public fun answer(press: Press): Answer = when (press) {
        Press.JOIN -> Answer.Join(id)
        Press.NOT_NOW -> Answer.NotNow(id)
        Press.NOTIFICATION -> if (kind == Kind.Crew) Answer.Open(id) else Answer.Join(id)
    }

    /** Of who and what: nothing prints it. */
    override fun toString(): String = "CrewNotification"

    public companion object {
        /** The value of `about` in the data of an invitation's message. */
        public const val ABOUT: String = "invitation"

        /** Null for a message that is not an invitation this app can show and answer. A newer server's kind is
         *  one of those. */
        public fun of(data: Map<String, String>): CrewNotification? {
            if (data["about"] != ABOUT) return null
            fun text(key: String): String? = data[key]?.takeIf { it.isNotEmpty() }
            val kind = when (data["kind"]) {
                "puzzle" -> Kind.Puzzle(text("gameId") ?: return null)
                "wait" -> Kind.Wait(text("waitingRoomId") ?: return null)
                "crew" -> Kind.Crew
                else -> return null
            }
            return CrewNotification(
                id = text("id") ?: return null,
                kind = kind,
                crewId = text("crewId") ?: return null,
                title = text("title") ?: return null,
                body = text("body"),
            )
        }

        /** Which of the invitations the system still shows to take away: those that no longer wait, answered
         *  here or anywhere else. [waiting] has to have been read after [shown], or one that arrived in
         *  between would be taken for answered. */
        public fun answered(shown: Collection<String>, waiting: Set<String>): List<String> = shown.filter { it !in waiting }
    }
}

/** The Firebase installation ID this app is registered under. Whoever has it can make the phone go quiet, so
 *  it is sent in a body and nothing prints it. */
@JvmInline
public value class PushToken(public val value: String) {
    override fun toString(): String = "PushToken"
}

/** `POST /devices`: send this account's notifications to this phone. */
@Serializable
public class RegisterDeviceRequest private constructor(private val token: String, private val platform: String) {
    override fun toString(): String = "RegisterDeviceRequest"

    public companion object {
        public fun of(token: PushToken): RegisterDeviceRequest = RegisterDeviceRequest(token.value, "android")
    }
}

/** `POST /devices/forget`: send this phone nothing. */
@Serializable
public class ForgetDeviceRequest private constructor(private val token: String) {
    override fun toString(): String = "ForgetDeviceRequest"

    public companion object {
        public fun of(token: PushToken): ForgetDeviceRequest = ForgetDeviceRequest(token.value)
    }
}
