// The one way a strip is told (INV-6): what everybody may have while they solve, and what only a completed game tells.
// The first is made from the first board alone. It is the server's (vectors/boards/cut.json); on the device it is for
// strips that are made there, the lab's.

import CrossyProtocol

public struct StripCut: Sendable {
    /// The layers of `ClientPuzzle.art`. Nil, and never an empty list, where the first board is plain.
    public let art: [DressedLayer]?
    /// The whole strip. Nil where nothing comes after the first board.
    public let ending: BoardStrip?
}

extension BoardStrip {
    /// Within its limits (`over`), which whoever calls this has seen to.
    public var cut: StripCut {
        let art = things.compactMap { thing in
            let held = held(thing, 0)
            return held.thing(thing.id).flatMap { Self.layer(thing, $0, held.alt) }
        }
        return StripCut(art: art.isEmpty ? nil : art, ending: ending)
    }

    private static func layer(_ thing: StripThing, _ on: ThingAt, _ alt: String?) -> DressedLayer? {
        if on.strength <= 0 { return nil }
        let strength = on.strength == 1 ? nil : on.strength
        switch thing.body {
        case .picture(let hash):
            return .picture(ArtLayer(picture: hash, alt: alt, frame: on.frame, on: thing.on, strength: strength))
        case .drawing(let drawing):
            guard let (still, colors) = on.colors.flatMap({ StillDrawing.of(drawing, on.state, $0) }) else {
                return nil
            }
            return .drawn(
                DrawnLayer(
                    drawing: still, colors: colors, alt: alt, frame: frame(on.frame, drawing.box, still.box),
                    on: thing.on, strength: strength))
        }
    }

    /// The frame of a drawing whose box was drawn in, so that it lies where it did.
    private static func frame(_ frame: ArtFrame, _ was: BoardDrawing.Box, _ now: BoardDrawing.Box) -> ArtFrame {
        let (across, down) = (frame.w / was.w, frame.h / was.h)
        func short(_ value: Double) -> Double { rounded(value, to: 1e4) }
        return ArtFrame(
            x: short(frame.x + (now.x - was.x) * across), y: short(frame.y + (now.y - was.y) * down),
            w: short(now.w * across), h: short(now.h * down))
    }

    private var ending: BoardStrip? {
        guard boards.indices.contains(where: { !steps(to: $0).steps.isEmpty }) else { return nil }
        let timed = timed
        let there = Set(boards.indices.flatMap { timed.board($0).things.map(\.id) })
        let on = timed.things.filter { there.contains($0.id) }
        // A maker's names for things stay with the maker.
        let ids = Dictionary(
            uniqueKeysWithValues: on.enumerated().map { i, thing in
                (thing.id, String(Unicode.Scalar(UInt8(97 + i))))
            })
        return BoardStrip(
            things: on.map { StripThing(id: ids[$0.id]!, body: $0.body, on: $0.on, over: $0.over) },
            boards: timed.boards.map { board in
                var board = board
                board.things = board.things.reduce(into: [:]) { all, said in
                    if let id = ids[said.key] { all[id] = said.value }
                }
                return board
            })
    }
}
