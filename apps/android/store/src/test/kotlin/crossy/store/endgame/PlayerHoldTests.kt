// The handle's hold and catch-up, for a follower (vectors/party/README.md, "The follower"): the two
// effects whose timing is the platform's. Twin of apps/ios EndgameHandleHoldTests.swift. A pick's
// floor is its caption's standing time, the board keeping pace under it, so:
//
//   hold(row)      play goes on to the end of that pick's floor, then stands there, still playing,
//                  until released or moved; the board and the caption keep their place.
//   releaseHold()  play goes on from where it stood, with no jump.
//   catchUp(row)   play finishes the pick's floor under way, then travels to the row and plays on;
//                  onto the end row it comes to rest there. With no floor under way it travels at once.
//
// Nothing here is a touch, and nothing changes the player alone: solo play never holds.

package crossy.store.endgame

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class PlayerHoldTests {
    private var now = 0.0

    /** The play second play started from at t = 0. */
    private var started = 0.0

    private fun player(key: String = "seven"): Player {
        val b = ClockRooms.room(key)
        return Player(b.log, b.rows).also { it.layout(b.centres) }
    }

    private fun handle(p: Player) = PlayerHandle(p) { now }

    private fun picks(p: Player): List<Int> = p.rows.indices.filter { p.rows[it] is LogRow.Pick }

    /** The first pick past the top whose caption has a standing time. */
    private fun pick(p: Player): Pair<Int, Caption> {
        val row = picks(p).first { r -> r > 0 && p.timeline.captions.any { it.row == r } }
        return row to p.timeline.captions.first { it.row == row }
    }

    /** Wall seconds until play second `u`, playing from where play started at t = 0. */
    private fun wall(p: Player, u: Double): Double = p.timeline.wall(u - started)

    private fun playFromTheTop(p: Player) {
        p.land(0)
        p.play(0.0)
        started = p.frame(0.0).playSecond
    }

    /** Run the frames from `from` to `to` as the view draws them. */
    private fun frames(p: Player, from: Double, to: Double) {
        var t = from
        while (t <= to) {
            now = t
            if (p.frame(t).finished) p.settle(t)
            p.tick(t)
            t += 1.0 / 60
        }
    }

    // ---- Hold ----------------------------------------------------------------------------------

    @Test
    fun aHoldStandsAtTheEndOfThePicksFloor_stillPlaying() {
        val p = player()
        val h = handle(p)
        val (row, caption) = pick(p)
        val floorEnd = caption.at + caption.light
        playFromTheTop(p)
        val reached = wall(p, caption.at) + 0.01
        frames(p, 0.0, reached)
        h.hold(row)
        val later = wall(p, floorEnd) + 5
        frames(p, reached, later)
        val f = p.frame(later)
        ClockRooms.close(floorEnd, f.playSecond, 1e-6, "play stands at the floor's end")
        assertTrue(f.playing)
        assertEquals(PlayState.PLAYING, h.state, "a held room is still playing")
        assertFalse(f.finished, "a hold is no motion running out")
    }

    @Test
    fun releasingAHoldPlaysOnFromWhereItStood_withNoJump() {
        val p = player()
        val h = handle(p)
        val (row, caption) = pick(p)
        val floorEnd = caption.at + caption.light
        playFromTheTop(p)
        now = wall(p, caption.at) + 0.01
        h.hold(row)
        val t2 = wall(p, floorEnd) + 3
        now = t2
        h.releaseHold()
        ClockRooms.close(floorEnd, p.frame(t2).playSecond, 1e-6)
        ClockRooms.close(floorEnd + 0.5 * p.timeline.speed, p.frame(t2 + 0.5).playSecond, 1e-6)
    }

    @Test
    fun aHoldWhilePausedDoesNothing() {
        val p = player()
        val h = handle(p)
        val (row, _) = pick(p)
        p.land(row)
        h.hold(row)
        assertEquals(Player.Motion.Still, p.motion)
        now = 0.0
        h.play()
        ClockRooms.close(
            minOf(p.timeline.arrivals[row] + 30 * p.timeline.speed, p.timeline.total),
            p.frame(30.0).playSecond,
            1e-6,
            "a hold asked while paused is not kept",
        )
    }

    @Test
    fun soloPlayNeverHolds() {
        val p = player()
        val (_, caption) = pick(p)
        playFromTheTop(p)
        val past = wall(p, caption.at + caption.light) + 1
        assertTrue(p.frame(past).playSecond > caption.at + caption.light)
    }

    @Test
    fun holdLeftIsWhatRemainsOfTheFloor_thenZero() {
        val p = player()
        val h = handle(p)
        val (row, caption) = pick(p)
        val floorEnd = caption.at + caption.light
        playFromTheTop(p)
        now = wall(p, caption.at)
        h.hold(row)
        ClockRooms.close(p.timeline.wall(floorEnd - caption.at), h.holdLeft, 1e-6)
        now = wall(p, floorEnd) + 1
        assertEquals(0.0, h.holdLeft)
    }

    // ---- Catch-up ------------------------------------------------------------------------------

    @Test
    fun aCatchUpFinishesTheFloor_thenTravels_andPlaysOn() {
        val p = player()
        val h = handle(p)
        val (row, caption) = pick(p)
        val target = picks(p).first { it > row + 1 }
        val floorEnd = caption.at + caption.light
        playFromTheTop(p)
        val mid = wall(p, caption.at + caption.light / 2)
        frames(p, 0.0, mid)
        h.catchUp(target)
        // Still on the pick, reading, until its floor ends.
        val before = wall(p, floorEnd) - 0.05
        frames(p, mid, before)
        assertTrue(p.isPlaying)
        assertTrue(p.frame(before).playSecond < floorEnd)
        // Then the travel, playing on once it lands.
        frames(p, before, before + 0.2)
        val g = (p.motion as? Player.Motion.Gliding)?.glide
        assertEquals(target, g?.row, "it travels after the floor")
        assertEquals(PlayState.PLAYING, h.state)
        frames(p, before + 0.2, before + 0.3 + 0.3)
        assertTrue(p.isPlaying, "it plays on from the row")
        assertTrue(h.row >= target)
    }

    @Test
    fun aCatchUpWithNoFloorUnderWay_travelsAtOnce() {
        val p = player()
        val h = handle(p)
        val (row, caption) = pick(p)
        val target = picks(p).first { it > row + 1 }
        playFromTheTop(p)
        val after = wall(p, caption.at + caption.light) + 0.05
        now = after
        assertFalse(p.timeline.caption(p.frame(after).playSecond)?.reading ?: false)
        h.catchUp(target)
        assertEquals(target, (p.motion as? Player.Motion.Gliding)?.glide?.row, "it travels at once")
    }

    @Test
    fun aCatchUpEndsAHold_andTravelsAtOnce() {
        val p = player()
        val h = handle(p)
        val (row, caption) = pick(p)
        val target = picks(p).first { it > row + 1 }
        playFromTheTop(p)
        now = wall(p, caption.at) + 0.01
        h.hold(row)
        now = wall(p, caption.at + caption.light) + 2
        h.catchUp(target)
        assertEquals(target, (p.motion as? Player.Motion.Gliding)?.glide?.row, "the held floor is over")
    }

    @Test
    fun aCatchUpOntoTheEndRow_restsThere() {
        val p = player()
        val h = handle(p)
        playFromTheTop(p)
        now = 1.0
        h.catchUp(p.endRow)
        frames(p, 1.0, 15.0)
        assertEquals(p.endRow, h.row)
        assertEquals(PlayState.PAUSED, h.state, "the end row is rest")
    }

    @Test
    fun theHandleReportsNoTouchForAHoldARelease_orACatchUp() {
        val p = player()
        val h = handle(p)
        val heard = ArrayList<PlayerEvent>()
        h.subscribe { heard += it }
        val (row, caption) = pick(p)
        playFromTheTop(p)
        now = wall(p, caption.at)
        h.hold(row)
        h.releaseHold()
        h.catchUp(picks(p).last())
        assertTrue(heard.none { it is Touch }, "a follower's moves are never the person's: $heard")
    }
}
