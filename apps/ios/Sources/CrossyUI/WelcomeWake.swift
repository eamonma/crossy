// Crosstopher's wake on Welcome (EXPERIENCE.md §2 moment 1): asleep when the screen appears, he
// wakes once and looks at the gold seat beside him, the one the person is about to take; then he
// watches it and blinks now and then. A short beat, not a show. Reduce Motion: awake and still from
// the first frame. Pure, so the moments pin headlessly (WelcomeWakeTests).

import Foundation

public enum WelcomeWake {
    public enum Moment: String, CaseIterable, Equatable, Sendable {
        /// Eyes shut, the arcs hanging.
        case asleep
        /// One eye opening, half lidded, toward the gold.
        case waking
        /// Awake, watching the gold, blinking on his own.
        case watching
    }

    /// The plate set he opens on: the Scene's portrait crop (`scene-tall`, the web's own plates),
    /// him large and baked into his room with the gold a column beside him, eyes off so only his
    /// eyes are drawn. Welcome's Porthole frames it in a round window.
    public static let plateSet = "scene-tall"
    /// The set's manifest: its size and the camera his eyes and the gold are placed with.
    static let manifest = CrosstopherPlates.manifest(plateSet)
    /// The plate's width over its height, from the manifest.
    public static let plateAspect: CGFloat = manifest.map { $0.size[0] / $0.size[1] } ?? 1
    /// The gold seat's grid cell: right of his own (scene.py `gold_cells=1,0` in the Scene's
    /// renders, docs/design/crosstopher/web/scene/ARGS.txt).
    public static let goldCell = (i: 1, j: 0)
    /// The gold seat's centre, as fractions of the plate: the cell through the manifest's camera.
    public static let gold: SIMD2<Double> =
        manifest.map { CrosstopherCamera.cell(goldCell.i, goldCell.j, on: $0.geometry) }
        ?? SIMD2(0.5, 0.5)
    /// The wordmark's size, points.
    public static let wordmarkSize: CGFloat = 30

    /// When each moment begins, seconds after the screen appears (after `asleep`, which is first).
    /// He sleeps a beat so the screen lands, then wakes over the web finish wake's own beat.
    public static let beats: [(Moment, TimeInterval)] = [(.waking, 0.9), (.watching, 1.32)]

    /// The moment `elapsed` seconds after the screen appeared.
    public static func moment(elapsed: TimeInterval, reduceMotion: Bool) -> Moment {
        if reduceMotion { return .watching }
        var current = Moment.asleep
        for (moment, at) in beats where elapsed >= at { current = moment }
        return current
    }

    public static func expression(_ m: Moment) -> CrosstopherExpression {
        switch m {
        case .asleep: .asleep
        case .waking: .waking
        case .watching: .watching
        }
    }

    /// Where he looks: the gold, once he is awake enough to.
    public static func lookAt(_ m: Moment) -> SIMD2<Double>? {
        m == .asleep ? nil : gold
    }

    /// He blinks on his own only once he is awake (Reduce Motion stops it in the view).
    public static func blinks(_ m: Moment) -> Bool { m == .watching }
}
