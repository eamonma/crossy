#if DEBUG
// PROTOTYPE, debug builds only. A phone in party mode while the TV runs the finale: the page is
// quiet (ENDGAME-SURFACE.md rule 17), the board, one strip and the bar, and the phone follows the
// TV's reel card by card. Each card stands its reading time (TitlesProtoReel); nothing is cut.
//
//   Curtain call  the programme in your lap: the board dims with the TV's house lights, and each
//                 credit the TV rolls is added to a short list under it, the newest in ink, the
//                 rest stepping back. The room title closes over the board.
//   Place cards   the phone's board is the TV's: each title outlines its squares in the
//                 person's colour and pins its name there, and the pins stay.
//   Take a bow    the board lights one person's squares at a time. At your own bow the phone
//                 floods with your colour and says so, a beat before the TV does.
//
// At the finish the phone glows once in its owner's colour, at the edges. Under Reduce Motion
// every change is a short cross-fade: nothing travels, nothing floods, nothing glows.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

struct TitlesProtoParty: View {
    let room: TitlesProto.Room
    let direction: TitlesDirection
    let ground: GridGround
    let still: Bool
    let viewer: String
    /// Hold the reel at this second (for stills); nil plays it from the view's start.
    var frozenAt: Double? = nil
    /// Wall seconds the reel waits before it starts (for recordings on a slow launch).
    var delay: Double = 0

    @State private var start = Date()

    /// Your own card reaches your phone this much before the TV shows it.
    static let lead: Double = 0.8
    /// The finish's glow, and the beat before the first card.
    static let glow: Double = 2.4
    static let opening: Double = 1.2
    /// How long the last card holds before the reel starts over, in the lab.
    static let rest: Double = 5

    private var cards: [TitlesProtoCard] { room.cards(direction) }
    private var slots: [TitlesProtoReel.Slot] {
        TitlesProtoReel.schedule(lines: cards.map(\.said))
    }
    private var me: TitlesProto.Person? { room.person(viewer) }
    private var ink: Color { ground.inkColor }

    private func isMine(_ card: TitlesProtoCard) -> Bool {
        card.kind != .room && card.people.contains { $0.userId == viewer }
    }

    var body: some View {
        Group {
            if let frozenAt {
                // A held moment, for stills: no timeline (a paused one may never draw its first frame).
                frame(t: frozenAt)
            } else {
                TimelineView(.animation(minimumInterval: 1 / 30)) { context in
                    let loop = TitlesProtoReel.length(slots) + Self.opening + Self.rest
                    let since = context.date.timeIntervalSince(start) - delay
                    frame(t: since < 0 ? -1 : since.truncatingRemainder(dividingBy: max(loop, 1)))
                }
            }
        }
        .background(ground.canvasColor)
        .onAppear { start = Date() }
    }

    private func frame(t: Double) -> some View {
        let reelT = t - Self.opening
        // The phone runs ahead of the TV by `lead` only for the viewer's own card.
        let tvUp = TitlesProtoReel.up(at: reelT, slots)
        let next = (tvUp.map { $0 + 1 } ?? 0)
        let early =
            cards.indices.contains(next) && isMine(cards[next])
            && reelT >= slots[next].start - Self.lead
        return page(up: early ? next : tvUp, t: t)
    }

    // MARK: - The page

    @ViewBuilder private func page(up: Int?, t: Double) -> some View {
        let card = up.map { cards[$0] }
        let mine = card.map(isMine) ?? false
        ZStack {
            VStack(spacing: 0) {
                TitlesProtoTopBar(ground: ground, title: room.headline)
                    .padding(.bottom, 6)
                board(up: up, card: card)
                    .frame(maxHeight: 330)
                    .padding(.horizontal, 8)
                under(up: up, card: card)
                Spacer(minLength: 0)
            }
            if direction == .bow, mine, let me, !still {
                flood(me)
                    .transition(.opacity)
            } else if direction == .bow, mine, let me {
                stillBow(me)
                    .transition(.opacity)
            }
        }
        .overlay(alignment: .bottom) {
            TitlesProtoBar(
                ground: ground, label: "\(TitlesProtoText.onTheTV) · \(TitlesProtoText.credits)",
                symbol: "pause.fill"
            )
            .padding(.bottom, 4)
        }
        .overlay {
            if !still, let me {
                glow(me, t: t)
            }
        }
        .animation(still ? .easeOut(duration: 0.2) : .smooth(duration: 0.55), value: up)
    }

    /// The finish's glow: the owner's colour at the phone's edges, rising and falling once.
    private func glow(_ me: TitlesProto.Person, t: Double) -> some View {
        let x = t < 0 ? 1 : min(max(t / Self.glow, 0), 1)
        let strength = x < 1 ? sin(x * .pi) : 0
        return RoundedRectangle(cornerRadius: 54, style: .continuous)
            .strokeBorder(ground.color(me), lineWidth: 26)
            .blur(radius: 24)
            .opacity(strength * 0.9)
            .ignoresSafeArea()
            .allowsHitTesting(false)
    }

    // MARK: - The board

    @ViewBuilder private func board(up: Int?, card: TitlesProtoCard?) -> some View {
        switch direction {
        case .curtain:
            // The house lights go down for the credits and the board waits under the closing card.
            let closing = card?.kind == .room
            TitlesProtoBoard(
                room: room, ground: ground, wash: closing ? .mosaic : .owners, letters: !closing
            )
            .opacity(up == nil ? 1 : closing ? 0.4 : 0.28)
                .overlay {
                    if let card, closing {
                        VStack(spacing: 6) {
                            Text(verbatim: card.name)
                                .font(.system(size: 30, weight: .semibold, design: .serif))
                                .tracking(-0.5)
                            Text(verbatim: card.detail).font(.system(size: 15))
                                .foregroundStyle(ink.opacity(TitlesPaper.quiet))
                        }
                        .multilineTextAlignment(.center)
                        .foregroundStyle(ink)
                        .padding(24)
                        .transition(.opacity)
                    }
                }
        case .cards:
            let placed = (up.map { Array(cards.prefix($0 + 1)) } ?? []).filter { $0.kind != .room }
            let color = card?.people.first.map(ground.color)
            TitlesProtoBoard(
                room: room, ground: ground, wash: .plain,
                lit: card?.kind == .room ? [] : Set(card?.cells ?? []), litColor: color,
                dim: card == nil || card?.kind == .room ? 0 : 0.3
            )
            .overlay {
                GeometryReader { geo in
                    // Pins stay where each title was placed; the one up carries its name.
                    ForEach(placed) { placedCard in
                        pinDot(placedCard, in: geo.size, current: placedCard.id == card?.id)
                    }
                }
            }
        case .bow:
            if let card, card.kind == .credit, let who = card.people.first {
                TitlesProtoBoard(room: room, ground: ground, wash: .person(who.userId))
            } else if let card, card.kind == .shared {
                TitlesProtoBoard(
                    room: room, ground: ground, wash: .plain, lit: Set(card.cells),
                    litColor: card.people.first.map(ground.color), dim: 0.3)
            } else if let card, card.kind == .room {
                TitlesProtoBoard(room: room, ground: ground, wash: .mosaic)
            } else {
                TitlesProtoBoard(room: room, ground: ground, wash: .plain)
                    .opacity(up == nil ? 1 : 0.6)
            }
        }
    }

    private func pinDot(_ card: TitlesProtoCard, in size: CGSize, current: Bool) -> some View {
        let box = TitlesProtoBoard.bounds(of: card.cells, in: room) ?? .zero
        let side = min(size.width / CGFloat(room.cols), size.height / CGFloat(room.rows))
        let w = side * CGFloat(room.cols)
        let h = side * CGFloat(room.rows)
        let ox = (size.width - w) / 2
        let oy = (size.height - h) / 2
        let above = box.minY > 0.12
        let x = ox + box.midX * w
        let y = oy + (above ? box.minY * h - 18 : box.maxY * h + 18)
        return Group {
            if current {
                PlaceCard(card: card, ground: ground).fixedSize()
                    .transition(still ? .opacity : .scale(scale: 0.85).combined(with: .opacity))
            } else {
                HStack(spacing: -3) {
                    ForEach(card.people, id: \.userId) {
                        TitlesDot(color: ground.color($0), size: 12)
                            .overlay(Circle().stroke(ground.canvasColor, lineWidth: 2))
                    }
                }
                .transition(.opacity)
            }
        }
        .position(x: min(max(x, current ? 110 : 12), size.width - (current ? 110 : 12)), y: y)
    }

    // MARK: - Under the board

    @ViewBuilder private func under(up: Int?, card: TitlesProtoCard?) -> some View {
        switch direction {
        case .curtain:
            programme(up: up)
        case .cards:
            VStack(alignment: .leading, spacing: 0) {
                if let title = room.roomTitle {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: title.name)
                            .font(.system(size: 17, weight: .semibold, design: .serif))
                        Text(verbatim: title.detail).font(.system(size: 13, weight: .medium))
                            .foregroundStyle(ink.opacity(TitlesPaper.quiet))
                    }
                    .padding(.horizontal, 12)
                    .padding(.top, 8)
                }
                strip(card)
            }
            .foregroundStyle(ink)
            .frame(maxWidth: .infinity, alignment: .leading)
        case .bow:
            strip(card?.kind == .room ? card : card)
        }
    }

    /// The strip: what the TV says now, as one line under the board.
    private func strip(_ card: TitlesProtoCard?) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            if let card, card.kind != .room || direction == .bow {
                HStack(spacing: 10) {
                    ForEach(card.people.prefix(card.kind == .room ? 6 : 3), id: \.userId) {
                        TitlesName(person: $0, ground: ground, size: 13)
                    }
                }
                Text(verbatim: card.name.isEmpty ? TitlesProtoText.takingABow : card.name)
                    .font(
                        .system(
                            size: 22, weight: .semibold,
                            design: card.kind == .room ? .serif : .default))
                Text(verbatim: card.detail).font(.system(size: 15))
                    .foregroundStyle(ink.opacity(TitlesPaper.quiet))
                    .lineLimit(2)
            }
        }
        .id(card?.id ?? -1)
        .transition(.opacity)
        .foregroundStyle(ink)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.leading, TitlesPaper.margin + TitlesPaper.gutter)
        .padding(.trailing, TitlesPaper.trailing)
        .padding(.top, 14)
    }

    /// Curtain call's programme: the credits rolled so far, newest last and in ink.
    private func programme(up: Int?) -> some View {
        let rolled = (up.map { Array(cards.prefix($0 + 1)) } ?? []).filter { $0.kind != .room }
        return VStack(alignment: .leading, spacing: 10) {
            ForEach(Array(rolled.suffix(4).enumerated()), id: \.element.id) { i, card in
                let newest = card.id == rolled.last?.id
                HStack(alignment: .firstTextBaseline, spacing: 0) {
                    HStack(spacing: -3) {
                        ForEach(card.people.prefix(3), id: \.userId) {
                            TitlesDot(color: ground.color($0), size: 8)
                        }
                    }
                    .frame(width: TitlesPaper.margin - TitlesPaper.timeInset, alignment: .trailing)
                    Spacer().frame(width: TitlesPaper.timeInset + TitlesPaper.gutter)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(verbatim: card.people.map(\.name).joined(separator: ", "))
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(ink.opacity(TitlesPaper.quiet))
                        Text(verbatim: card.name.isEmpty ? TitlesProtoText.takingABow : card.name)
                            .font(.system(size: newest ? 22 : 17, weight: .semibold))
                        if newest {
                            Text(verbatim: card.detail).font(.system(size: 15))
                                .foregroundStyle(ink.opacity(TitlesPaper.quiet))
                        }
                    }
                    Spacer(minLength: 0)
                }
                .opacity(newest ? 1 : 0.42 + 0.1 * Double(i))
                .transition(still ? .opacity : .opacity.combined(with: .move(edge: .bottom)))
            }
        }
        .foregroundStyle(ink)
        .padding(.top, 14)
        .padding(.trailing, TitlesPaper.trailing)
    }

    // MARK: - Your bow

    /// The phone floods with your colour: you are on stage.
    private func flood(_ me: TitlesProto.Person) -> some View {
        let card = cards.first { isMine($0) && $0.kind == .credit }
        return ZStack {
            ground.color(me)
                .overlay(
                    LinearGradient(
                        colors: [.white.opacity(0.14), .clear, .black.opacity(0.12)],
                        startPoint: .top, endPoint: .bottom)
                )
                .ignoresSafeArea()
            yourBow(card, onColor: true)
        }
    }

    /// Reduce Motion: no flood, the same words on the page with a band of your colour.
    private func stillBow(_ me: TitlesProto.Person) -> some View {
        let card = cards.first { isMine($0) && $0.kind == .credit }
        return ZStack(alignment: .top) {
            ground.canvasColor.ignoresSafeArea()
            Rectangle().fill(ground.color(me)).frame(height: 8).ignoresSafeArea()
            yourBow(card, onColor: false)
        }
    }

    private func yourBow(_ card: TitlesProtoCard?, onColor: Bool) -> some View {
        let fg: Color = onColor ? .white : ink
        return VStack(spacing: 10) {
            Text(verbatim: TitlesProtoText.youre)
                .font(.system(size: 20, weight: .semibold))
                .foregroundStyle(fg.opacity(0.85))
            Text(verbatim: card?.name ?? "")
                .font(.system(size: 40, weight: .bold))
                .tracking(-0.8)
                .multilineTextAlignment(.center)
            Text(verbatim: card?.detail ?? "")
                .font(.system(size: 17))
                .foregroundStyle(fg.opacity(0.85))
                .multilineTextAlignment(.center)
        }
        .foregroundStyle(fg)
        .padding(.horizontal, 32)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .sensoryFeedback(.success, trigger: card?.id)
    }
}
#endif
