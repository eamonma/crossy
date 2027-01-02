package crossy.ui.finishsound

import crossy.finishsound.FinishGrid
import crossy.stage.StageShow
import java.util.concurrent.CopyOnWriteArrayList

/** A player that is silent and keeps what it was told. [sounds]: whether a show of its can be heard. */
internal class ToldPlayer(var sounds: Boolean = true) : FinishPlaying {
    val told = CopyOnWriteArrayList<String>()
    var grid: FinishGrid? = null
        private set
    var loud: Float? = null
        private set
    val plays: Int get() = told.count { it == "play" }

    override fun ready() {
        told += "ready"
    }
    override fun play(puzzle: FinishGrid, loud: Float, withinMs: Long) {
        grid = puzzle
        this.loud = loud
        told += "play"
    }
    override fun stop() {
        told += "stop"
    }
    override fun make(show: StageShow) {
        told += "make"
    }
    override fun play(show: StageShow, startedAt: Double, begins: () -> Unit) {
        told += "show"
        if (sounds) begins()
    }
    override fun end(rings: Boolean) {
        told += if (rings) "rings" else "hushed"
    }
    override fun rest() {
        told += "rest"
    }
}
