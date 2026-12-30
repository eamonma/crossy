// The animals on the floor. Each is light where a slab is heavy. A crystal that comes gently has one get up on
// it and ride; one that comes fast sends them off over the glaze, and they stand where they stop. Pure.

import Foundation
import simd

public struct FloorAnimal: Sendable {
    public let kind: String
    /// The puzzle it was earned at, and its own place on that.
    var slab: Int
    var home: SIMD2<Float>
    public internal(set) var at: SIMD2<Float>
    var speed = SIMD2<Float>(0, 0)
    /// How high it has hopped.
    public internal(set) var high: Float = 0
    var highSpeed: Float = 0
    /// How far it leans to the right, and how far it is squashed.
    public internal(set) var lean: Float = 0
    var leanSpeed: Float = 0
    public internal(set) var squash: Float = 0
    var squashSpeed: Float = 0
    /// How far up on the crystal it has got, 0 to 1.
    var up: Float = 0
    /// How much of it is there.
    public internal(set) var here: Float = 0
    var isSliding = false
    var goesHome = false
    /// It stepped off a puzzle that was taken up, and goes back when that is down.
    var hasStoodAside = false
    /// It is not here at the time the table has come to stand at.
    var isLeaving = false
}

extension FloorWorld {
    /// Who stands where. One that is there already stays as it stands.
    public mutating func stand(_ all: [Standing]) {
        let kind = rider.map { herd[$0].kind }
        var next = all.map { one -> FloorAnimal in
            guard var known = herd.first(where: { $0.kind == one.kind }) else {
                return FloorAnimal(kind: one.kind, slab: one.slab, home: one.spot, at: one.spot)
            }
            (known.isLeaving, known.slab) = (false, one.slab)
            // Another puzzle is where it stands now, so it leaves wherever it was and walks there. One that went
            // with its own is there when it is seen again.
            if known.home != one.spot { (known.home, known.goesHome) = (one.spot, true) }
            if known.here < 0.02 { (known.at, known.speed, known.isSliding, known.goesHome) = (one.spot, .zero, false, false) }
            return known
        }
        for var gone in herd where !next.contains(where: { $0.kind == gone.kind }) && gone.here > 0.02 {
            gone.isLeaving = true
            next.append(gone)
        }
        herd = next
        rider = kind.flatMap { kind in herd.firstIndex { $0.kind == kind } }
    }
    /// Its picture has only now come, so it comes up in its place and is not suddenly there.
    public mutating func standUp(_ kind: String) {
        if let index = herd.firstIndex(where: { $0.kind == kind }) { herd[index].here = 0 }
    }

    /// The animal at a point of the screen.
    public func animal(at p: SIMD2<Float>) -> Int? {
        var best: (index: Int, far: Float)?
        for index in herd.indices where herd[index].here > 0.5 {
            let foot = foot(of: index)
            // Its body is some way up from its feet.
            let at = camera.see(SIMD3(foot.x, -foot.y, foot.z) + FloorCamera.up * width * 0.17, in: frame).at
            let far = simd_distance(p, at)
            if far < min(26, width * camera.scale * 0.22), far < best?.far ?? .infinity { best = (index, far) }
        }
        return best?.index
    }
    /// It is pressed: it hops, and gets down first if it is on the crystal.
    public mutating func hop(_ index: Int) {
        if index == rider { return leaveRider(speed: .zero, goesHome: true) }
        herd[index].highSpeed = 1.5
    }

    /// Where its feet are: on the floor, on the crystal, or on the way up.
    public func foot(of index: Int) -> SIMD3<Float> {
        let animal = herd[index]
        let top = SIMD3(
            crystal.at.x, crystal.at.y + crystalSize * 0.12, crystal.high + crystalSize * FloorShapes.crystalHigh * 0.97)
        let floor = SIMD3(animal.at, standsOnMallet(index) ?? bearerStands(index) ?? 0)
        return floor + (top - floor) * animal.up + SIMD3(0, 0, animal.high)
    }

    private var room: Float { crystalSize * 0.92 + 0.1 }

    /// The crystal, going at so many points a second, has come on some of them.
    mutating func meetHerd(points: Float) {
        // Whoever carries the mallets is let by.
        let carries = mallets?.coming == nil ? nil : mallets?.bearer
        for index in herd.indices where index != rider && herd[index].here > 0.5 && herd[index].up < 0.3 && herd[index].kind != carries {
            let way = herd[index].at - crystal.at
            let far = simd_length(way)
            guard far < room, far > 0.001 else { continue }
            if rider == nil, crystal.hold != nil, points < 420, !herd[index].isSliding {
                // Not while it is still on its way down off the table.
                guard crystal.high < 0.1 else { continue }
                rider = index
                herd[index].isSliding = false
                herd[index].goesHome = false
                herd[index].highSpeed = 1.3
                told.append(.climbs)
                continue
            }
            let push = max(1.4, simd_length(crystal.speed) * 0.75)
            herd[index].isSliding = true
            herd[index].goesHome = false
            herd[index].speed = way / far * push
            herd[index].at = crystal.at + way / far * room
            herd[index].highSpeed = max(herd[index].highSpeed, 0.7)
            told.append(.bump(clamp(points / 1200, 0.25, 1)))
        }
    }

    /// Off the crystal: left behind by a throw, or down beside it.
    mutating func leaveRider(speed: SIMD2<Float>, goesHome: Bool = false) {
        guard let index = rider else { return }
        rider = nil
        herd[index].at = crystal.at + SIMD2(0, goesHome ? table.radius * 1.5 : room + 0.05)
        herd[index].speed = speed
        herd[index].isSliding = simd_length(speed) > 0.5
        herd[index].goesHome = goesHome
        herd[index].highSpeed = 1
    }

    mutating func stepHerd(_ dt: Float, shove: SIMD2<Float>) -> Bool {
        var isBusy = false
        for index in herd.indices {
            var animal = herd[index]
            // It goes with its puzzle, and comes back with that.
            let there: Float = animal.isLeaving || animal.slab >= shown ? 0 : 1
            if animal.here != there {
                isBusy = true
                animal.here = abs(animal.here - there) < 0.01 ? there : ease(animal.here, to: there, rate: 10, dt)
            }
            let up: Float = index == rider ? 1 : 0
            if animal.up != up {
                isBusy = true
                animal.up = abs(animal.up - up) < 0.004 ? up : ease(animal.up, to: up, rate: 13, dt)
            }
            if index == rider {
                animal.at = crystal.at
                // It leans back as the glass goes on under it.
                animal.leanSpeed -= clamp(shove.x, -60, 60) * (isCalm ? 0 : 0.35) * dt
            } else if animal.isSliding {
                isBusy = true
                slide(&animal, index, dt)
            } else if animal.goesHome {
                isBusy = walkHome(&animal, dt) || isBusy
            }
            isBusy = settle(&animal, dt) || isBusy
            herd[index] = animal
        }
        if herd.contains(where: { $0.isLeaving && $0.here == 0 }) {
            let kind = rider.map { herd[$0].kind }
            herd.removeAll { $0.isLeaving && $0.here == 0 }
            rider = kind.flatMap { kind in herd.firstIndex { $0.kind == kind } }
        }
        return isBusy
    }

    private mutating func slide(_ animal: inout FloorAnimal, _ index: Int, _ dt: Float) {
        let fast = simd_length(animal.speed)
        animal.speed *= max(0, fast - 4.6 * dt * (animal.high > 0.02 ? 0.3 : 1)) / max(fast, 1e-6)
        animal.at += animal.speed * dt
        let on = plan.nearest(to: animal.at)
        if on != animal.at {
            let out = simd_normalize(animal.at - on)
            animal.speed -= out * max(0, simd_dot(animal.speed, out)) * 1.45
            animal.at = on
        }
        // It goes round the crystal and the table, and not through them.
        keepOff(&animal, crystal.at, room)
        keepOff(&animal, .zero, table.radius * 1.1)
        for other in herd.indices where other != index && other != rider && herd[other].here > 0.5 {
            let way = herd[other].at - animal.at
            let far = simd_length(way)
            guard far < width * 0.27, far > 0.001, fast > 0.4 else { continue }
            herd[other].isSliding = true
            herd[other].goesHome = false
            herd[other].speed = way / far * max(0.6, fast * 0.55)
            animal.speed *= 0.4
            animal.at = herd[other].at - way / far * width * 0.27
            told.append(.bump(clamp(fast / 6, 0.1, 0.6)))
        }
        if simd_length(animal.speed) < 0.03, animal.high < 0.004 {
            (animal.isSliding, animal.speed) = (false, .zero)
        }
    }
    private func keepOff(_ animal: inout FloorAnimal, _ middle: SIMD2<Float>, _ room: Float) {
        let way = animal.at - middle
        let far = simd_length(way)
        guard far < room, far > 0.001 else { return }
        animal.at = middle + way / far * room
        animal.speed -= way / far * min(0, simd_dot(animal.speed, way / far)) * 1.4
    }

    /// On its own feet, in hops. It waits while the crystal is where it would stand.
    private func walkHome(_ animal: inout FloorAnimal, _ dt: Float) -> Bool {
        let way = animal.home - animal.at
        let far = simd_length(way)
        if far < 0.004 || isCalm {
            (animal.at, animal.goesHome) = (animal.home, false)
            return true
        }
        if !crystal.isOnTable, simd_distance(animal.home, crystal.at) < room { return false }
        animal.at += way / far * min(far, dt * (1.2 + far * 2.4))
        if far > 0.12, animal.high <= 0.001 { animal.highSpeed = 1.15 }
        return true
    }

    /// A hop comes down and gives a little, and a lean swings out.
    private mutating func settle(_ animal: inout FloorAnimal, _ dt: Float) -> Bool {
        var isBusy = false
        if animal.high > 0 || animal.highSpeed != 0 {
            isBusy = true
            animal.highSpeed -= 13 * dt
            animal.high += animal.highSpeed * dt
            if animal.high <= 0 {
                let hit = -animal.highSpeed
                animal.high = 0
                if hit > 0.5 { told.append(.foot(clamp(hit / 3, 0, 1))) }
                if hit > 0.5, !isCalm { animal.squashSpeed = hit * 3.2 }
                animal.highSpeed = hit > 0.9 && !isCalm ? hit * 0.28 : 0
            }
        }
        spring(&animal.lean, &animal.leanSpeed, to: 0, hz: 2.4, damp: 0.24, dt)
        animal.lean = clamp(animal.lean, -0.5, 0.5)
        spring(&animal.squash, &animal.squashSpeed, to: 0, hz: 6, damp: 0.35, dt)
        let swings =
            abs(animal.leanSpeed) + abs(animal.squashSpeed) > 0.02 || abs(animal.lean) + abs(animal.squash) > 0.002
        if !swings { (animal.lean, animal.leanSpeed, animal.squash, animal.squashSpeed) = (0, 0, 0, 0) }
        return isBusy || swings
    }
}
