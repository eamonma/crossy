package crossy.studio.ui

import android.text.format.DateUtils
import crossy.studio.account.Hurdle
import crossy.studio.account.NoAnswer
import crossy.studio.account.PublishStep
import crossy.studio.account.PublishStop
import crossy.studio.account.PublishView
import crossy.studio.account.PublishingState
import crossy.studio.account.RoomState
import crossy.studio.desk.DeskReview
import crossy.ui.copy.Copy

/** The one filled button of Review: what comes next. */
internal enum class Next { SIGN_IN, SAVE_TO_ACCOUNT, RESTORE, PUBLISH, PUBLISH_CHANGES, START_ROOM, OPEN_ROOM }

/** Where the puzzle stands with the people who solve it. `next` is null while there is nothing to press, or something to do first. */
internal data class Standing(val head: String, val body: String?, val next: Next?)

/**
 * `view` is what is known of the puzzle as it is here, and `review` is the desk's list of what there is to do. The desk knows of
 * every error, such as those of a look, and a press that the account would refuse is never offered.
 */
internal fun standingOf(view: PublishView, state: PublishingState, review: DeskReview?, now: Long): Standing {
    val publish = Copy.studioPublish.publish
    val published = Copy.studioPublish.published
    val isReady = review?.ready == true
    val head = review?.heading.orEmpty()
    val warnings = review?.list.orEmpty().count { it.kind == DeskReview.Kind.WARNING && !it.ignored } + if (review?.clues == null) 0 else 1
    val fine = if (warnings == 0) Copy.studioPhone.review.fine else Copy.studioPhone.review.warnings(warnings)
    val stopped = state.stop?.words
    fun press(what: Next) = what.takeIf { isReady }
    return when (view) {
        is PublishView.Busy -> Standing(
            if (view.step == PublishStep.SAVING) publish.saving else publish.sending,
            when (state.trouble) {
                null -> null
                NoAnswer.NotSignedIn -> publish.signInToFinish
                is NoAnswer.Offline -> publish.offline
            },
            Next.SIGN_IN.takeIf { state.trouble == NoAnswer.NotSignedIn },
        )
        is PublishView.NotReady -> Standing(head, stopped ?: review?.toDo, next = null)
        is PublishView.Cannot -> Standing(head, if (isReady) view.hurdle.words else review?.toDo, if (isReady) view.hurdle.next else null)
        PublishView.Unknown -> Standing(head, if (isReady) fine else review?.toDo, next = null)
        PublishView.Ready -> Standing(head, stopped ?: if (isReady) publish.ready.takeIf { warnings == 0 } ?: fine else review?.toDo, press(Next.PUBLISH))
        is PublishView.Published -> Standing(
            published.title(ago(view.edition.publishedAt, now)),
            stopped ?: if (state.room == RoomState.None) published.body else publish.ready,
            when (state.room) {
                RoomState.None -> Next.START_ROOM
                is RoomState.Open -> Next.OPEN_ROOM
                RoomState.Looking, RoomState.Starting -> null
            },
        )
        is PublishView.Changed -> Standing(
            published.changed, stopped ?: if (isReady) Copy.studioPhone.review.changed else review?.toDo, press(Next.PUBLISH_CHANGES),
        )
        is PublishView.Withdrawn -> Standing(
            published.withdrawn(ago(view.edition.withdrawnAt ?: now, now)), stopped ?: if (isReady) published.withdrawnBody else review?.toDo,
            press(Next.PUBLISH),
        )
    }
}

private val Hurdle.next: Next?
    get() = when (this) {
        Hurdle.SIGNED_OUT, Hurdle.SIGN_IN_AGAIN -> Next.SIGN_IN
        Hurdle.HERE -> Next.SAVE_TO_ACCOUNT
        Hurdle.DELETED -> Next.RESTORE
        Hurdle.NOT_ALLOWED, Hurdle.OFFLINE, Hurdle.NEWER, Hurdle.REFUSED -> null
    }

internal val PublishStop.words: String
    get() {
        val words = Copy.studioPublish.stopped
        return when (this) {
            is PublishStop.Met -> hurdle.words
            PublishStop.Clash -> words.clash
            PublishStop.MovedOn -> words.movedOn
            PublishStop.NotReady -> words.notReady
            PublishStop.TooOften -> words.tooOften
            PublishStop.NoRoom -> words.noRoom
        }
    }

private val Hurdle.words: String
    get() {
        val words = Copy.studioPublish.cannot
        return when (this) {
            Hurdle.SIGNED_OUT -> words.signedOut
            Hurdle.NOT_ALLOWED -> words.notAllowed
            Hurdle.HERE -> words.here
            Hurdle.DELETED -> words.deleted
            Hurdle.OFFLINE -> words.offline
            Hurdle.SIGN_IN_AGAIN -> words.signInAgain
            Hurdle.NEWER -> words.newer
            Hurdle.REFUSED -> words.refused
        }
    }

/** "2 minutes ago", as the phone's language has it. */
private fun ago(then: Long, now: Long): String =
    if (now - then < DateUtils.MINUTE_IN_MILLIS) Copy.studioPhone.justNow
    else DateUtils.getRelativeTimeSpanString(then, now, DateUtils.MINUTE_IN_MILLIS).toString()
