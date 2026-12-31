// The Whole grid's one camera, on the screen: two fingers move it, the entry in hand and whatever
// covers the grid slide it, and nothing else touches a square's size. The arithmetic is
// StudioCamera, in CrossyUI, where its tests are.

#if os(iOS)
import CrossyStudioDesk
import CrossyUI
import SwiftUI
import UIKit

@MainActor @Observable
final class StudioZoom {
    /// What is drawn this frame. Only the drawing reads it, so a pinch redraws the grid and no more.
    private(set) var drawn: StudioCamera?
    /// How far up a keyboard has moved the drawing. The system moves it, on the keyboard's own
    /// animation: laying out the keys stops the app for a moment, and a slide the app drew frame by
    /// frame would stop with it.
    @ObservationIgnored private var lift: CGFloat = 0
    /// Where the grid is on the screen, or is on its way to with a keyboard.
    private var shown: StudioCamera? { drawn.map { StudioCamera(cell: $0.cell, x: $0.x, y: $0.y - lift) } }
    private func show(_ c: StudioCamera) { drawn = StudioCamera(cell: c.cell, x: c.x, y: c.y + lift) }
    /// Where the grid last came to rest, for VoiceOver's squares.
    private(set) var resting: StudioFrame?
    @ObservationIgnored private(set) var place: StudioPlace?
    @ObservationIgnored private var id = ""
    @ObservationIgnored var still = false
    @ObservationIgnored private var hand = StudioInHand(squares: [], cursor: 0)
    @ObservationIgnored private var glide: StudioGlide?
    @ObservationIgnored private var coasting = false
    @ObservationIgnored private var touched = false
    @ObservationIgnored private var from: StudioCamera?
    @ObservationIgnored private var link: CADisplayLink?
    @ObservationIgnored private var last: CFTimeInterval = 0

    var frame: StudioFrame { shown.map(StudioFrame.init) ?? StudioFrame() }

    // MARK: What the screen tells it

    func open(_ id: String, _ room: StudioRoom, _ hand: StudioInHand) {
        self.hand = hand
        guard var p = place, self.id == id else {
            self.id = id
            let p = StudioPlace(room: room, own: Self.kept(id, room))
            place = p
            drawn = p.rest
            resting = StudioFrame(p.rest)
            return
        }
        guard (p.room.cols, p.room.rows, p.room.size) != (room.cols, room.rows, room.size) else { return }
        var next = room
        next.cover = p.room.cover
        p.resize(next, hand)
        place = p
        cut()
    }
    /// The slide for this much cover, or nil when nothing changed. It is asked for in the update that
    /// moves the cover, so that both start in the same frame.
    func cover(_ points: CGFloat) -> StudioSlide? {
        let points = max(0, points)
        guard let was = place, abs(was.room.cover - points) > 0.5, let at = shown else { return nil }
        if from != nil {
            // Under two fingers the grid stays where they have it.
            place?.cover(points, hand)
            lift = min(lift, points)
            show(at)
            return StudioSlide(drawn: at, from: lift, to: lift)
        }
        if coasting { place?.left(at: at) }
        guard let s = place?.slide(under: points, hand, from: at, lift: lift) else { return nil }
        stop()
        if drawn != s.drawn { drawn = s.drawn }
        lift = s.to
        // Anything left for the camera to do, once this update is over.
        DispatchQueue.main.async { [weak self] in self?.go() }
        return s
    }
    func follow(_ hand: StudioInHand) {
        guard hand != self.hand else { return }
        self.hand = hand
        place?.follow(hand)
        go()
    }

    // MARK: Fingers

    /// The first finger landed, or the last one lifted. The grid holds still under a finger.
    func touch(_ down: Bool) {
        touched = down
        if down {
            guard coasting, let shown else { return }
            stop()
            place?.left(at: shown)
        } else if !coasting { go() }
    }
    func pinch(_ state: StudioTouch, _ a: CGPoint, _ b: CGPoint, _ by: CGFloat, _ velocity: CGVector) {
        guard let room = place?.room else { return }
        switch state {
        case .began:
            stop()
            from = shown
        case .moved:
            if let from { show(from.pinched(by: by, from: a, to: b, in: room)) }
        case .ended, .cancelled:
            guard from != nil, let shown else { return }
            from = nil
            place?.left(at: shown)
            coasting = true
            run(StudioGlide(from: shown, velocity: state == .ended ? velocity : .zero, about: b))
        }
    }
    // MARK: Moving

    private func go() {
        // Under a finger it waits for the finger to lift.
        guard !touched, from == nil, let place, let shown else { return }
        keep()
        guard !shown.isAt(place.rest) else { return rest() }
        if still { return cut() }
        if !coasting, var g = glide, link != nil {
            g.turn(to: place.rest)
            return glide = g
        }
        stop()
        run(StudioGlide(from: shown, to: place.rest))
    }
    private func cut() {
        stop()
        // The drawing can be animated, and a keyboard's own animation would take this with it.
        var at = Transaction()
        at.disablesAnimations = true
        withTransaction(at) {
            if let place { show(place.rest) }
            rest()
        }
    }
    private func rest() {
        if let shown, resting != StudioFrame(shown) { resting = StudioFrame(shown) }
        keep()
    }
    private func run(_ g: StudioGlide) {
        glide = g
        guard link == nil else { return }
        let l = CADisplayLink(target: StudioTick { [weak self] in self?.tick($0) }, selector: #selector(StudioTick.tick))
        l.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120)
        l.add(to: .main, forMode: .common)
        link = l
        last = 0
    }
    private func stop() {
        link?.invalidate()
        link = nil
        glide = nil
        coasting = false
    }
    private func tick(_ l: CADisplayLink) {
        guard var g = glide, let room = place?.room else { return stop() }
        let dt = last == 0 ? l.targetTimestamp - l.timestamp : l.targetTimestamp - last
        last = l.targetTimestamp
        let moving = g.step(min(CGFloat(dt), 1 / 30), in: room)
        glide = g
        show(g.camera)
        guard !moving else { return }
        let coasted = coasting
        stop()
        if coasted { place?.left(at: g.camera) }
        rest()
    }

    // MARK: Coming back to it

    private static func key(_ id: String) -> String { "studio.zoom.\(id)" }
    /// The person's own place, in squares, so that another window can use it.
    private func keep() {
        guard let p = place else { return }
        let key = Self.key(id)
        if p.own.isWhole(in: p.room) { UserDefaults.standard.removeObject(forKey: key) } else {
            UserDefaults.standard.set([p.own.cell, p.own.x / p.own.cell, p.own.y / p.own.cell].map(Double.init), forKey: key)
        }
    }
    static func kept(_ id: String, _ room: StudioRoom) -> StudioCamera {
        guard let v = UserDefaults.standard.array(forKey: Self.key(id)) as? [Double], v.count == 3 else { return .whole(in: room) }
        return StudioCamera(cell: v[0], x: v[1] * v[0], y: v[2] * v[0]).clamped(in: room)
    }
}

/// A display link holds on to its target, so the target is this.
@MainActor final class StudioTick: NSObject {
    let act: (CADisplayLink) -> Void
    init(_ act: @escaping (CADisplayLink) -> Void) { self.act = act }
    @objc func tick(_ l: CADisplayLink) { act(l) }
}

extension StudioCamera {
    /// The same to the eye: the drawing and its lift are added and taken away again.
    fileprivate func isAt(_ o: StudioCamera) -> Bool { cell == o.cell && abs(x - o.x) < 0.01 && abs(y - o.y) < 0.01 }
}
extension StudioFrame {
    init(_ c: StudioCamera) { self.init(x: c.x, y: c.y, w: c.cell, h: c.cell) }
}
extension StudioModel {
    /// What the grid keeps in view.
    var inHand: StudioInHand {
        if let hand { return StudioInHand(squares: hand.squares, cursor: hand.squares.first ?? cursor) }
        return StudioInHand(squares: isDrawingBlack ? [cursor] : entry?.squares ?? [cursor], cursor: cursor)
    }
}

/// The drawing: the one view a moving camera redraws.
struct StudioZoomedCanvas: View {
    let zoom: StudioZoom
    let id: String
    let room: StudioRoom
    let puzzle: StudioView
    let marks: StudioMarks
    let paint: StudioPaint
    var ink: StudioInk?
    var still = false
    /// The drawing is this much taller than the grid's window, at its top.
    var over: CGFloat = 0
    var body: some View {
        StudioGridCanvas(puzzle: puzzle, frame: frame, marks: marks, paint: paint, scene: ink?.scene, still: still)
    }
    private var frame: StudioFrame {
        var f = StudioFrame(zoom.drawn ?? StudioZoom.kept(id, room))
        f.y += over
        return f
    }
}

/// The drawing in a window of its own size, where the system can slide it.
struct StudioSheetOfGrid: UIViewRepresentable {
    let zoom: StudioZoom
    let drawing: StudioZoomedCanvas
    let cover: CGFloat
    var over: CGFloat = 0
    @Environment(\.accessibilityReduceMotion) private var still
    func makeUIView(context: Context) -> StudioSheet { StudioSheet(drawing) }
    func updateUIView(_ v: StudioSheet, context: Context) {
        v.host.rootView = drawing
        v.over = over
        // SwiftUI can make a second one that is never on the screen.
        guard v.window != nil, let s = zoom.cover(cover) else { return }
        v.place(at: s.from)
        if still { return v.place(at: s.to) }
        // The panel's own move is a keyboard's: its layout runs inside UIKit's animation, with the
        // keyboard's curve and duration. This update is part of that layout, so a plain move here
        // is animated with it, by the system, even while the app lays out the keys.
        v.slide(to: s.to)
    }
}
final class StudioSheet: UIView {
    let host: UIHostingController<StudioZoomedCanvas>
    /// What slides. The hosted view keeps its place in this one.
    private let paper = UIView()
    private var up: CGFloat = 0
    /// The part of this view that is over the grid's window, under the top bar. The drawing goes
    /// soft there as it nears the screen's top, so the status bar is always on plain ground.
    var over: CGFloat = 0 { didSet { if over != oldValue { soften() } } }
    private let soft = CAGradientLayer()
    init(_ drawing: StudioZoomedCanvas) {
        host = UIHostingController(rootView: drawing)
        super.init(frame: .zero)
        host.safeAreaRegions = []
        host.view.backgroundColor = .clear
        clipsToBounds = true
        isUserInteractionEnabled = false
        accessibilityElementsHidden = true
        paper.addSubview(host.view)
        addSubview(paper)
    }
    required init?(coder: NSCoder) { fatalError() }
    override func layoutSubviews() {
        super.layoutSubviews()
        soften()
        guard paper.bounds.size != bounds.size else { return }
        paper.bounds = CGRect(origin: .zero, size: bounds.size)
        paper.center = center(up)
        host.view.frame = paper.bounds
    }
    override func didMoveToWindow() {
        super.didMoveToWindow()
        soften()
    }
    /// Whole from the top bar down, and gone by the middle of the status bar.
    private func soften() {
        guard over > 0, bounds.height > 0 else { return layer.mask = nil }
        let status = min(over, window?.safeAreaInsets.top ?? over / 2)
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        soft.frame = bounds
        soft.colors = [UIColor.clear.cgColor, UIColor.black.cgColor, UIColor.black.cgColor]
        soft.locations = [NSNumber(value: status * 0.5 / bounds.height), NSNumber(value: (status + 8) / bounds.height), 1]
        layer.mask = soft
        CATransaction.commit()
    }
    private func center(_ up: CGFloat) -> CGPoint { CGPoint(x: bounds.midX, y: bounds.midY - up) }

    /// At once, unless it is there or on its way there.
    func place(at points: CGFloat) {
        guard points != up else { return }
        up = points
        paper.layer.removeAllAnimations()
        UIView.performWithoutAnimation { paper.center = center(points) }
    }
    func slide(to points: CGFloat) {
        up = points
        paper.center = center(points)
    }
}

/// Two fingers on the grid as one gesture: how far apart they are and the point between them,
/// from where they were when they began to move. A finger that lifts and lands again goes on.
final class StudioTwoFingers: UIGestureRecognizer {
    /// The first finger landed, or the last one is done.
    var onTouch: ((Bool) -> Void)?
    /// A second finger landed: whatever one finger was doing is off.
    var onSecond: (() -> Void)?
    var onMove: ((StudioTouch, _ from: CGPoint, _ to: CGPoint, _ by: CGFloat, _ velocity: CGVector) -> Void)?
    private var fingers: [UITouch] = []
    private var down = false
    private var moving = false
    private var start = (at: CGPoint.zero, apart: CGFloat(1))
    private var trail: [(CGPoint, TimeInterval)] = []
    var isPair: Bool { fingers.count == 2 }

    private var now: (at: CGPoint, apart: CGFloat) {
        let a = fingers[0].location(in: view), b = fingers[1].location(in: view)
        return (CGPoint(x: (a.x + b.x) / 2, y: (a.y + b.y) / 2), max(24, hypot(a.x - b.x, a.y - b.y)))
    }
    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        for t in touches { if fingers.count < 2 { fingers.append(t) } else { ignore(t, for: event) } }
        if !down {
            down = true
            onTouch?(true)
        }
        guard isPair else { return }
        start = now
        if state == .possible { onSecond?() } else { begin() }
    }
    private func begin() {
        start = now
        moving = true
        trail = []
        onMove?(.began, start.at, start.at, 1, .zero)
    }
    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
        guard isPair else { return }
        let n = now
        if state == .possible {
            guard hypot(n.at.x - start.at.x, n.at.y - start.at.y) > 6 || abs(n.apart - start.apart) > 8 else { return }
            state = .began
            begin()
            return
        }
        trail.append((n.at, event.timestamp))
        trail.removeAll { event.timestamp - $0.1 > 0.08 }
        onMove?(.moved, start.at, n.at, n.apart / start.apart, .zero)
        state = .changed
    }
    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) { lift(touches, event, .ended) }
    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) { lift(touches, event, .cancelled) }
    private func lift(_ touches: Set<UITouch>, _ event: UIEvent, _ how: StudioTouch) {
        if isPair, moving, !touches.isDisjoint(with: fingers) {
            moving = false
            var v = CGVector.zero
            // A finger that rested before it lifted leaves the grid where it is.
            if let a = trail.first, let b = trail.last, b.1 - a.1 > 0.015, event.timestamp - b.1 < 0.05 {
                v = CGVector(dx: (b.0.x - a.0.x) / (b.1 - a.1), dy: (b.0.y - a.0.y) / (b.1 - a.1))
            }
            let at = trail.last?.0 ?? start.at
            onMove?(how, start.at, at, 1, v)
        }
        fingers.removeAll { touches.contains($0) }
        guard fingers.isEmpty else { return }
        state = state == .possible ? .failed : how == .ended ? .ended : .cancelled
    }
    override func reset() {
        if moving { onMove?(.cancelled, start.at, trail.last?.0 ?? start.at, 1, .zero) }
        moving = false
        fingers = []
        trail = []
        if down {
            down = false
            onTouch?(false)
        }
    }
}
#endif
