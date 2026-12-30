// The animals on the floor. Each is light where a slab is heavy. A crystal that comes gently has one get up on it
// and ride; one that comes fast sends them off over the glaze, and they stand where they stop. Pure.

package crossy.floor

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

class FloorAnimal internal constructor(
    val kind: String,
    /** The puzzle it was earned at, and its own place on that. */
    internal var slab: Int,
    internal var home: V2,
) {
    var at: V2 = home
        internal set
    internal var speed = V2.ZERO

    /** How high it has hopped. */
    var high = 0f
        internal set
    internal var highSpeed = 0f

    /** How far it leans to the right, and how far it is squashed. */
    internal val leaning = Spring()
    val lean: Float get() = leaning.at
    internal val squashing = Spring()
    val squash: Float get() = squashing.at

    /** How far up on the crystal it has got, 0 to 1. */
    internal var up = 0f

    /** How much of it is there. */
    var here = 0f
        internal set
    internal var isSliding = false
    internal var goesHome = false

    /** It stepped off a puzzle that was taken up, and goes back when that is down. */
    internal var hasStoodAside = false

    /** It is not here at the time the table is turned to. */
    internal var isLeaving = false
}

/** Who stands where. One that is there already stays as it stands. */
fun FloorWorld.stand(all: List<FloorWorld.Standing>) {
    val rides = rider?.let { animals[it] }
    val next = all.map { one ->
        val known = animals.firstOrNull { it.kind == one.kind } ?: return@map FloorAnimal(one.kind, one.slab, one.spot)
        known.isLeaving = false
        known.slab = one.slab
        // Another puzzle is where it stands now. It walks there, or comes up there when it had gone with its own.
        if (known.home != one.spot) {
            known.home = one.spot
            if (known.here < 0.5f) known.at = one.spot else known.goesHome = true
        }
        known
    }
    val going = animals.filter { gone -> next.none { it.kind == gone.kind } && gone.here > 0.02f }
    for (gone in going) gone.isLeaving = true
    animals.clear()
    animals += next + going
    rider = rides?.let(animals::indexOf)?.takeIf { it >= 0 }
}

/** Its picture has only now come, so it comes up in its place and is not suddenly there. */
fun FloorWorld.standUp(kind: String) {
    animals.firstOrNull { it.kind == kind }?.here = 0f
}

/** The animal at a point of the screen. */
fun FloorWorld.animal(p: V2): Int? {
    var best: Int? = null
    var least = min(26f, width * camera.scale * 0.22f)
    for (i in animals.indices) {
        if (animals[i].here <= 0.5f) continue
        val foot = footOf(i)
        // Its body is some way up from its feet.
        val far = p.far(camera.see(V3(foot.x, -foot.y, foot.z) + FloorCamera.UP * (width * 0.17f), frame).at)
        if (far >= least) continue
        best = i
        least = far
    }
    return best
}

/** It is pressed: it hops, and gets down first if it is on the crystal. */
fun FloorWorld.hop(index: Int) {
    if (index == rider) return leaveRider(V2.ZERO, goesHome = true)
    animals[index].highSpeed = 1.5f
}

/** Where its feet are: on the floor, on the crystal, or on the way up. `y` is the floor's own, toward the reader. */
fun FloorWorld.footOf(index: Int): V3 {
    val animal = animals[index]
    // It sinks away with its puzzle.
    val low = standsOnMallet(index) ?: bearerStands(index) ?: if (goesWithSlab(index) && animal.at == animal.home) highOf(animal.slab) else 0f
    val floor = V3(animal.at.x, animal.at.y, low)
    if (animal.up == 0f) return V3(floor.x, floor.y, low + animal.high)
    val top = V3(
        crystal.at.x, crystal.at.y + crystalSize * 0.12f, crystal.high + crystalSize * FloorShapes.CRYSTAL_HIGH * 0.97f,
    )
    return floor + (top - floor) * animal.up + V3(0f, 0f, animal.high)
}

/** Its puzzle is not here at the time the table is turned to, so neither is it, unless it is off on the crystal. */
private fun FloorWorld.goesWithSlab(index: Int): Boolean = index != rider && animals[index].slab >= shown

private val FloorWorld.room: Float get() = crystalSize * 0.92f + 0.1f

/** The crystal, going at so many points a second, has come on some of them. */
internal fun FloorWorld.meetHerd(points: Float) {
    for ((i, animal) in animals.withIndex()) {
        // Whoever carries the mallets is let by.
        if (i == rider || animal.here <= 0.5f || animal.up >= 0.3f || carriesMallets(i)) continue
        val way = animal.at - crystal.at
        val far = way.long
        if (far >= room || far <= 0.001f) continue
        if (rider == null && crystal.hold != null && points < 420 && !animal.isSliding) {
            // Not while it is still on its way down off the table.
            if (crystal.high >= 0.1f) continue
            rider = i
            animal.isSliding = false
            animal.goesHome = false
            animal.highSpeed = 1.3f
            told += FloorTold.Climbs
            continue
        }
        animal.isSliding = true
        animal.goesHome = false
        animal.speed = way / far * max(1.4f, crystal.speed.long * 0.75f)
        animal.at = crystal.at + way / far * room
        animal.highSpeed = max(animal.highSpeed, 0.7f)
        told += FloorTold.Bump(clamp(points / 1200, 0.25f, 1f))
    }
}

/** Off the crystal: left behind by a throw, or down beside it. */
internal fun FloorWorld.leaveRider(speed: V2, goesHome: Boolean = false) {
    val animal = animals[rider ?: return]
    rider = null
    animal.at = crystal.at + V2(0f, if (goesHome) table.radius * 1.5f else room + 0.05f)
    animal.speed = speed
    animal.isSliding = speed.long > 0.5f
    animal.goesHome = goesHome
    animal.highSpeed = 1f
}

internal fun FloorWorld.stepHerd(dt: Float, shove: V2): Boolean {
    var isBusy = false
    for ((i, animal) in animals.withIndex()) {
        val there = if (animal.isLeaving || goesWithSlab(i)) 0f else 1f
        if (animal.here != there) {
            isBusy = true
            animal.here = if (abs(animal.here - there) < 0.01f) there else ease(animal.here, there, 10f, dt)
        }
        // No more of it than of the puzzle it stands on.
        if (i != rider) animal.here = min(animal.here, here[animal.slab])
        val up = if (i == rider) 1f else 0f
        if (animal.up != up) {
            isBusy = true
            animal.up = if (abs(animal.up - up) < 0.004f) up else ease(animal.up, up, 13f, dt)
        }
        if (i == rider) {
            animal.at = crystal.at
            // It leans back as the glass goes on under it.
            animal.leaning.speed -= clamp(shove.x, -60f, 60f) * (if (isCalm) 0f else 0.35f) * dt
        } else if (animal.isSliding) {
            isBusy = true
            slide(animal, i, dt)
        } else if (animal.goesHome) {
            isBusy = walkHome(animal, dt) || isBusy
        }
        isBusy = settle(animal, dt) || isBusy
    }
    if (animals.any { it.isLeaving && it.here == 0f }) {
        val rides = rider?.let { animals[it] }
        animals.removeAll { it.isLeaving && it.here == 0f }
        rider = rides?.let(animals::indexOf)?.takeIf { it >= 0 }
    }
    return isBusy
}

private fun FloorWorld.slide(animal: FloorAnimal, index: Int, dt: Float) {
    val fast = animal.speed.long
    animal.speed *= max(0f, fast - 4.6f * dt * if (animal.high > 0.02f) 0.3f else 1f) / max(fast, 1e-6f)
    animal.at += animal.speed * dt
    val on = plan.nearest(animal.at)
    if (on != animal.at) {
        val out = (animal.at - on).let { it / it.long }
        animal.speed -= out * (max(0f, animal.speed.dot(out)) * 1.45f)
        animal.at = on
    }
    // It goes round the crystal and the table, and not through them.
    animal.keepOff(crystal.at, room)
    animal.keepOff(V2.ZERO, table.radius * 1.1f)
    for ((i, other) in animals.withIndex()) {
        if (i == index || i == rider || other.here <= 0.5f) continue
        val way = other.at - animal.at
        val far = way.long
        if (far >= width * 0.27f || far <= 0.001f || fast <= 0.4f) continue
        other.isSliding = true
        other.goesHome = false
        other.speed = way / far * max(0.6f, fast * 0.55f)
        animal.speed *= 0.4f
        animal.at = other.at - way / far * (width * 0.27f)
        told += FloorTold.Bump(clamp(fast / 6, 0.1f, 0.6f))
    }
    if (animal.speed.long < 0.03f && animal.high < 0.004f) {
        animal.isSliding = false
        animal.speed = V2.ZERO
    }
}
private fun FloorAnimal.keepOff(middle: V2, room: Float) {
    val way = at - middle
    val far = way.long
    if (far >= room || far <= 0.001f) return
    at = middle + way / far * room
    speed -= way / far * (min(0f, speed.dot(way / far)) * 1.4f)
}

/** On its own feet, in hops. It waits while the crystal is where it would stand. */
private fun FloorWorld.walkHome(animal: FloorAnimal, dt: Float): Boolean {
    val way = animal.home - animal.at
    val far = way.long
    if (far < 0.004f || isCalm) {
        animal.at = animal.home
        animal.goesHome = false
        return true
    }
    if (!crystal.isOnTable && animal.home.far(crystal.at) < room) return false
    animal.at += way / far * min(far, dt * (1.2f + far * 2.4f))
    if (far > 0.12f && animal.high <= 0.001f) animal.highSpeed = 1.15f
    return true
}

/** A hop comes down and gives a little, and a lean swings out. */
private fun FloorWorld.settle(animal: FloorAnimal, dt: Float): Boolean {
    var isBusy = false
    if (animal.high > 0 || animal.highSpeed != 0f) {
        isBusy = true
        animal.highSpeed -= 13 * dt
        animal.high += animal.highSpeed * dt
        if (animal.high <= 0) {
            val hit = -animal.highSpeed
            animal.high = 0f
            if (hit > 0.5f) told += FloorTold.Foot(clamp(hit / 3, 0f, 1f))
            if (hit > 0.5f && !isCalm) animal.squashing.speed = hit * 3.2f
            animal.highSpeed = if (hit > 0.9f && !isCalm) hit * 0.28f else 0f
        }
    }
    val leaning = animal.leaning
    val squashing = animal.squashing
    leaning.step(0f, 2.4f, 0.24f, dt)
    leaning.at = clamp(leaning.at, -0.5f, 0.5f)
    squashing.step(0f, 6f, 0.35f, dt)
    val swings = abs(leaning.speed) + abs(squashing.speed) > 0.02f || abs(leaning.at) + abs(squashing.at) > 0.002f
    if (!swings) {
        leaning.rest(0f)
        squashing.rest(0f)
    }
    return isBusy || swings
}
