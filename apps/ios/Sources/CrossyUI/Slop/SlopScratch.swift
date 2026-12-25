// Scratch card. The window where the board will be is covered in foil, and a finger takes the foil off: a
// joke under each sheet, and then the black squares moving as patterns are tried. Nobody has to: he scratches
// what is left alone. When the pattern is final the foil goes and the board is bare. Under the line is the stub of the
// card, exactly where the keys will be: at the end the stub tears off along its holes.

#if os(iOS)
import CrossyDesign
import CrossyProtocol
import CrossySlop
import SwiftUI

struct SlopScratch: View {
    let parts: SlopParts

    static let space = "slop.room"

    /// The mascot on the foil.
    private struct Rub: Identifiable {
        let id: Int
        let points: [CGPoint]
        let width: CGFloat
        let long: Double
        var age = 0.0
        var at: CGPoint
    }
    @State private var rubs: [Rub] = []
    @State private var nextRub = 0
    @State private var lastTouch: CGPoint?
    @State private var touchedAt = Date.distantPast
    @State private var stubTop: CGFloat = 0

    private var model: SlopRoomModel { parts.model }
    private var frame: SlopFrame { parts.frame }
    /// The jokes and the patterns are under foil. With less motion, and for a screen reader, all of it is whole
    /// from the start.
    private var isFoiled: Bool {
        !model.isSettled && !model.line.isOver && model.line != .ready && !parts.isStill && !parts.isSpoken
            && !cover.isImpossible
    }
    private var cover: SlopCover { parts.foil.cover }
    /// What is wanted where the board will be, and what may be there yet.
    private var next: SlopUnder? {
        let ask = parts.wait.ask.askId
        return model.hasBoard ? .board(ask: ask) : model.scenes.map { .joke(ask: ask, $0.now) }
    }
    private var under: SlopUnder? { next.flatMap { cover.shown($0, isFoiled: isFoiled) } }
    private var isBoardUnder: Bool { if case .board = under { model.hasBoard } else { false } }

    var body: some View {
        ZStack {
            SlopStageView(stage: parts.stage, isAsleep: parts.isAsleep || parts.turn == .solving)
                .ignoresSafeArea()
                .accessibilityHidden(true)
            if isBoardUnder { SlopPlay(parts: parts) }
            if isFoiled, under == nil { SlopPlainFoil().placed(frame.board).accessibilityHidden(true) }
            SlopFoilView(foil: parts.foil, isAsleep: parts.isAsleep || parts.turn != .waiting)
                .ignoresSafeArea()
                .accessibilityHidden(true)
            hands
            stub
            SlopTruth(parts: parts)
                .opacity(parts.turn >= .rising ? 0 : 1)
                .animation(.easeInOut(duration: 0.28), value: parts.turn)
        }
        .coordinateSpace(name: Self.space)
        .contentShape(Rectangle())
        .modifier(SlopSteer(parts: parts))
        .simultaneousGesture(scratching, isEnabled: isFoiled && under != nil)
        .allowsHitTesting(parts.turn == .waiting)
        .onAppear {
            parts.foil.box = frame.board
            laySheet()
        }
        .onChange(of: DressKey(self), initial: true) { dress() }
        .task(id: Driving(foiled: isFoiled, awake: !parts.isAsleep)) { await drive() }
    }

    // MARK: The poster under the foil

    private struct Driving: Equatable {
        let foiled: Bool
        let awake: Bool
    }
    private struct DressKey: Equatable {
        let ask: String
        let scene: Int?
        let under: SlopUnder?
        let foiled: Bool
        let words: String?
        let board: Bool
        let over: Bool
        let stub: CGFloat
        let screen: CGSize
        let leaves: Bool
        @MainActor init(_ view: SlopScratch) {
            ask = view.parts.wait.ask.askId
            scene = view.model.scenes?.now.id
            under = view.under
            foiled = view.isFoiled
            words = view.model.wordsForArt
            board = view.model.hasBoard
            over = view.model.line.isOver
            stub = view.stubTop
            screen = view.frame.screen
            leaves = view.parts.turn >= .tearing
        }
    }

    private func dress() {
        if !isFoiled, let next { cover.stoodBare(next) }
        guard parts.turn < .tearing, let scene = model.scenes?.now else { return }
        let stage = parts.stage
        let board = frame.board
        parts.foil.box = board
        stage.center = CGPoint(x: 0.5, y: board.midY / frame.screen.height)
        stage.gap = board.minY...board.maxY
        stage.backdrop = backdrop
        stage.shade = model.hasBoard ? 0.5 : 0.3
        var lines: [SlopMetalLine] = []
        if model.hasBoard {
            // Between the line and the stub there is room for one row of type.
            let top = frame.slot.maxY + 6
            let box = CGRect(x: 10, y: top, width: frame.screen.width - 20, height: max(0, stubTop - 6 - top))
            if box.height > 26 {
                let text = SlopDecks.boast(scene, parts.seed).joined(separator: " ")
                lines = [SlopMetalLine(id: "\(parts.wait.ask.askId) \(scene.id) row", text: text, kind: .gold, box: box)]
            }
        } else {
            lines = tail()
        }
        if case .joke(let ask, let scene) = under {
            // A scene of another ask is another picture. Under foil it is simply there: a slam would reach past it.
            let (id, seed) = ("\(ask) \(scene.id)", SlopDeal.seed(ask))
            let boast = SlopDecks.boast(scene, seed)
            stage.hang([
                SlopPlate(id: id, picture: SlopDecks.picture(scene, seed), box: board, gilt: 9, isSlammed: !isFoiled)
            ])
            let rows = boast.count
            let tall = board.height * (rows == 3 ? 0.17 : 0.215)
            let foot = board.maxY - 20
            lines += boast.enumerated().map { row, text in
                SlopMetalLine(
                    id: "\(id) \(row)", text: text, kind: scene.id % 2 == 0 ? .chrome : .gold,
                    box: CGRect(
                        x: board.minX + 18, y: foot - tall * CGFloat(rows - row), width: board.width - 36,
                        height: tall),
                    most: board.height * 0.2, isSlammed: !isFoiled)
            }
        } else {
            stage.hang([])
        }
        stage.set(lines)
    }

    private var backdrop: String {
        switch SlopSuit(model.line) {
        case .ahead, .writing, .checking: "lawyer"
        default: "sun"
        }
    }

    /// For one crossword, and what about, in the space over the stub. Words that cannot be cast, or are too
    /// long to be read at this size, are on the stub in plain letters and nowhere else.
    private func tail() -> [SlopMetalLine] {
        guard !model.line.isOver else { return [] }
        let top = frame.slot.maxY + 5
        let box = CGRect(x: 14, y: top, width: frame.screen.width - 28, height: stubTop - 5 - top)
        guard box.height > 26 else { return [] }
        var rows = ["for one crossword"]
        if parts.wait.ask.wordsPrivate { rows.append("about a secret") } else if let words = model.wordsForArt, words.count <= 34, SlopFace.canCast(words) {
            rows.append("about \(words)")
        }
        let each = box.height / CGFloat(rows.count)
        return rows.enumerated().map { row, text in
            SlopMetalLine(
                id: "tail \(row)", text: text, kind: .gold,
                box: CGRect(x: box.minX, y: box.minY + each * CGFloat(row), width: box.width, height: each), most: 30,
                isSlammed: false)
        }
    }

    // MARK: Hands on the foil

    private var scratching: some Gesture {
        DragGesture(minimumDistance: 0, coordinateSpace: .named(Self.space))
            .onChanged { drag in
                guard frame.board.insetBy(dx: -20, dy: -20).contains(drag.location) else {
                    lastTouch = nil
                    return
                }
                let from = lastTouch ?? drag.location
                lastTouch = drag.location
                touchedAt = .now
                if let speed = parts.foil.scratch(from: from, to: drag.location, width: 52) {
                    SlopHand.shared.grit(speed)
                }
            }
            .onEnded { _ in lastTouch = nil }
    }

    private var hands: some View {
        ForEach(rubs) { rub in
            SlopMascot(pose: .carry, flips: (rub.points.last?.x ?? 0) < rub.points[0].x)
                .frame(width: frame.board.width * 0.27)
                .position(rub.at)
                .transition(.opacity.animation(.easeOut(duration: 0.15)))
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func spot(_ x: Double, _ y: Double) -> CGPoint {
        CGPoint(x: frame.board.minX + x * frame.board.width, y: frame.board.minY + y * frame.board.height)
    }

    private func start(_ points: [CGPoint], width: CGFloat, long: Double) {
        nextRub += 1
        withAnimation(.easeOut(duration: 0.15)) {
            rubs.append(Rub(id: nextRub, points: points, width: width, long: long, at: points[0]))
        }
    }

    /// One sheet for each picture, and another when the app comes back to one that is bare.
    private func laySheet() {
        guard isFoiled, let next, parts.foil.isOff || cover.needsSheet(for: next) else { return }
        parts.foil.lay(for: next)
    }

    /// Lays each sheet, and moves his hands.
    private func drive() async {
        guard isFoiled else {
            parts.foil.leave()
            rubs = []
            return
        }
        guard !parts.isAsleep else { return }
        // Another ask in the same room starts with a sheet of its own.
        laySheet()
        var laidAt = Date.now
        var bareAt: Date?
        var tried: Int?
        var last = Date.now
        var him = spot(0.2, 0.25)
        let spots = [(0.2, 0.24), (0.76, 0.42), (0.36, 0.7), (0.8, 0.78), (0.2, 0.5), (0.55, 0.3), (0.72, 0.6), (0.3, 0.85)]
        while !Task.isCancelled {
            let now = Date.now
            let gone = min(0.1, now.timeIntervalSince(last))
            last = now
            if let next, cover.needsSheet(for: next) {
                laidAt = now
                bareAt = nil
                rubs.removeAll()
                laySheet()
            }
            // On plain metal there is nothing to scratch off yet.
            if under == nil { laidAt = now }
            if under == nil || (model.hasBoard && !isBoardUnder) {
                // What he would uncover is not there yet.
            } else if model.hasBoard {
                // He runs to where the next pattern is tried, and what he carries takes the foil off as he goes.
                if let n = model.played?.n, n != tried {
                    tried = n
                    let next = spots[(n * 3) % spots.count]
                    let to = spot(next.0, next.1)
                    rubs.removeAll()
                    start([him, to], width: frame.board.width * 0.24, long: 0.7)
                    him = to
                }
            } else if let bare = bareAt {
                if now.timeIntervalSince(bare) > 2.1 { model.nextScene() }
            } else {
                // Nobody's hand on it: he does it himself.
                if now.timeIntervalSince(max(laidAt, touchedAt)) > 3.2, rubs.isEmpty {
                    let points = (0..<7).map { spot($0 % 2 == 0 ? 0.12 : 0.88, 0.14 + Double($0) * 0.12) }
                    start(points, width: 92, long: 1.5)
                    touchedAt = now
                }
                if under == next, parts.foil.share > 0.5 {
                    parts.foil.leave()
                    bareAt = now
                    withAnimation { rubs.removeAll() }
                    if now.timeIntervalSince(touchedAt) < 0.6 { SlopHand.shared.press() }
                }
            }
            for index in rubs.indices {
                let rub = rubs[index]
                let t = min(1, (rub.age + gone) / rub.long)
                let along = t * Double(rub.points.count - 1)
                let leg = min(rub.points.count - 2, Int(along))
                let part = along - Double(leg)
                let (a, b) = (rub.points[leg], rub.points[leg + 1])
                let to = CGPoint(x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part)
                parts.foil.scratch(from: rub.at, to: to, width: rub.width, isMine: false)
                rubs[index].at = to
                rubs[index].age += gone
            }
            // On the board he stays where he has got to.
            if !model.hasBoard, rubs.contains(where: { $0.age >= $0.long }) {
                withAnimation(.easeOut(duration: 0.15)) { rubs.removeAll { $0.age >= $0.long } }
            }
            try? await Task.sleep(for: .milliseconds(16))
        }
    }

    // MARK: The stub

    private var pose: SlopPose {
        switch model.line {
        case .ahead: .stand
        case .finding, .placing: parts.wait.ask.wordsPrivate ? .note : model.hasBoard ? .bow : .point
        case .writing: (model.scenes?.now.inStep ?? 0) % 3 == 2 ? .flat : .write
        case .checking: .write
        case .ready: .bow
        case .stopped: .flat
        case .refused: .back
        case .unfinished, .noCrossword: .stuck
        }
    }

    private var stub: some View {
        let slip = VStack(spacing: 12) {
            HStack(alignment: .top, spacing: 10) {
                SlopAbout(parts: parts)
                if parts.wait.crew == nil {
                    SlopMascot(pose: pose, isStill: parts.light != .moving).frame(width: 72)
                } else {
                    SlopTable(parts: parts, pose: pose)
                }
            }
            .padding(.horizontal, 16)
            SlopPeople(parts: parts)
            SlopPresses(parts: parts).padding(.horizontal, 16)
        }
        .padding(.top, 20)
        .padding(.bottom, frame.bottom)
        .frame(width: frame.screen.width)
        let isTorn = parts.turn >= .tearing
        // At the largest text it scrolls, and never comes over the line or the board.
        return ViewThatFits(in: .vertical) {
            slip
            ScrollView { slip }
        }
        .background { SlopHoles().fill(parts.paper).shadow(color: .black.opacity(0.35), radius: 12, y: -2) }
        .onGeometryChange(for: CGFloat.self) { $0.frame(in: .named(Self.space)).minY } action: { top in
            if parts.turn == .waiting { stubTop = top }
        }
        .frame(width: frame.screen.width, height: max(0, frame.screen.height - frame.slot.maxY - 8), alignment: .bottom)
        .frame(width: frame.screen.width, height: frame.screen.height, alignment: .bottom)
        // Off along the holes from the left, then down. With less motion it fades where it is.
        .rotationEffect(.degrees(isTorn && !parts.isStill ? 13 : 0), anchor: .init(x: 1, y: 0.7))
        .offset(y: isTorn && !parts.isStill ? frame.screen.height * 0.55 : 0)
        .animation(.timingCurve(0.55, 0.02, 0.85, 0.4, duration: 0.52), value: isTorn)
        .opacity(parts.isStill && parts.turn >= .rising ? 0 : 1)
        .animation(.easeOut(duration: 0.25), value: parts.turn)
    }
}

/// The foil's metal with nothing printed on it and no light on it, for as long as the foil cannot be drawn.
private struct SlopPlainFoil: View {
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        LinearGradient(
            colors: [Color(red: 0.62, green: 0.64, blue: 0.68), Color(red: 0.88, green: 0.89, blue: 0.92), Color(red: 0.64, green: 0.66, blue: 0.70)],
            startPoint: .topLeading, endPoint: .bottomTrailing
        )
        .overlay(Color.black.opacity(scheme == .dark ? 0.34 : 0))
    }
}

/// Paper with a row of half holes along its top edge.
struct SlopHoles: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        let radius: CGFloat = 4.5
        let count = Int(rect.width / 17)
        let pitch = rect.width / CGFloat(count)
        path.move(to: CGPoint(x: rect.minX, y: rect.maxY))
        path.addLine(to: CGPoint(x: rect.minX, y: rect.minY))
        for i in 0..<count {
            let middle = rect.minX + (CGFloat(i) + 0.5) * pitch
            path.addLine(to: CGPoint(x: middle - radius, y: rect.minY))
            path.addArc(
                center: CGPoint(x: middle, y: rect.minY), radius: radius, startAngle: .degrees(180), endAngle: .degrees(0),
                clockwise: true)
        }
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY))
        path.closeSubpath()
        return path
    }
}
#endif
