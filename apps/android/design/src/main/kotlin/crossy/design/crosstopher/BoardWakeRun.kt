package crossy.design.crosstopher

/** A timed appearance of the room's one character. */
data class BoardWakeRun(val block: Int, val gaze: Vec2, val kind: WakeKind, val startedAt: Double) {
    val endsAt: Double get() = startedAt + FinishWakeBeats.duration(kind)

    fun activeAt(nowSeconds: Double): Boolean = nowSeconds < endsAt

    /** The finish can cut a glance short. In other overlaps the later arrival drops. */
    fun admit(candidate: BoardWakeRun): BoardWakeRun = when {
        !activeAt(candidate.startedAt) -> candidate
        kind == WakeKind.MILESTONE && candidate.kind == WakeKind.FINISH -> candidate
        else -> this
    }
}

/** The last square lands through playback. The final hold, glide, and rest do not arrive. */
fun replayArrivedAtFinish(playing: Boolean, before: Double, after: Double, count: Int): Boolean {
    val finish = count - 1e-9
    return playing && count > 0 && before < finish && after >= finish
}
