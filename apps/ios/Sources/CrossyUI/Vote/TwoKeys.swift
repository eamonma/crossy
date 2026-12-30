// The two keys, drawn (VoteLayer.swift): one word each on one glass, the reader's own face, and everybody else.

import CrossyCopy
import CrossyDesign
import SwiftUI

/// The two keys and everybody at them, in the keyboard's own frame. It knows nothing of a room.
struct TwoKeys: View {
    let people: [Voter]
    let face: VoteFace
    let ground: GridGround
    let question: String
    let size: CGSize
    let showsSides: Bool
    var vote: Int?
    /// The keys take a finger now.
    var isLive = true
    /// The way back to the letters. Nil for somebody who still has an answer to give.
    var onLetters: (() -> Void)?

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var type

    private var ink: Color { Color(rgb: ground.tokens.ink) }
    private var me: Voter? { people.first { $0.isMe } }
    private var isLarge: Bool { type.isAccessibilitySize }

    var body: some View {
        let layout = VoteKeysLayout(
            people, in: size, isLarge: isLarge, showsSides: showsSides, hasLetters: onLetters != nil)
        let color = me.map { ground.rosterColor($0.member.identity) }
        ZStack(alignment: .topLeading) {
            WholeQuestion(text: question, box: layout.words.size, isLarge: isLarge, ink: ink)
                .frame(width: layout.words.width, height: layout.words.height, alignment: .leading)
                .offset(x: layout.words.minX)
                .id(question)
                .transition(.opacity)
                .animation(.easeOut(duration: 0.18), value: question)
            if let onLetters {
                Button(action: onLetters) {
                    Image(systemName: "keyboard").font(.system(size: 20, weight: .medium)).foregroundStyle(ink)
                        .frame(width: 52, height: 48).contentShape(Rectangle())
                }
                .buttonStyle(CrewPressStyle())
                .offset(x: size.width - 52)
                .accessibilityLabel(Text(verbatim: Copy.check.vote.letters))
            }
            if me != nil { VoteSocket(layout: layout, ink: ink) }
            VoteKey(isCheck: false, layout: layout, face: face, ground: ground, color: color, isLarge: isLarge,
                isGiven: me?.ballot == .rejected)
            VoteKey(isCheck: true, layout: layout, face: face, ground: ground, color: color, isLarge: isLarge,
                isGiven: me?.ballot == .approved)
            ForEach(people.filter { !$0.isMe }) { one in
                if let spot = layout.faces[one.id] { other(one, spot) }
            }
            if let me {
                OwnFace(member: VoteFaces.present(me.member), face: face, ground: ground, radius: layout.seats.radius)
                VoteKeysTouch(face: face, zone: layout.keep.union(layout.check), vote: vote).allowsHitTesting(isLive)
            }
        }
        .frame(width: size.width, height: size.height, alignment: .topLeading)
        .accessibilityElement(children: .contain)
        .onChange(of: layout.seats, initial: true) { _, seats in face.stand(on: seats, isStill: reduceMotion) }
    }

    private func other(_ one: Voter, _ spot: VoteKeysLayout.Spot) -> some View {
        RosterPuckView(member: VoteFaces.present(one.member), ground: ground, diameter: 46)
            .opacity(spot.isPale ? 0.4 : 1)
            .scaleEffect(spot.size / 46)
            .position(spot.at)
            .animation(reduceMotion ? .easeOut(duration: 0.18) : .checkVoteSettle, value: spot)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }
}

/// Whose the place between the keys is. Part of the ground, so nothing moves when the face goes.
private struct VoteSocket: View {
    let layout: VoteKeysLayout
    let ink: Color
    var body: some View {
        let seat = layout.seats
        ZStack(alignment: .topLeading) {
            Circle().fill(ink.opacity(0.07)).frame(width: seat.radius * 2, height: seat.radius * 2)
                .position(seat.socket)
            if layout.saysYou {
                Text(verbatim: Copy.room.you).font(.system(size: 12, weight: .bold)).foregroundStyle(ink)
                    .position(x: seat.socket.x, y: seat.socket.y + seat.radius + 10)
            }
        }
        .accessibilityHidden(true)
    }
}

/// One key: the word over a seat, neither of which ever moves. All of the key takes the reader's colour as
/// their face comes over it, and gives it back as the face leaves.
private struct VoteKey: View {
    let isCheck: Bool
    let layout: VoteKeysLayout
    let face: VoteFace
    let ground: GridGround
    let color: CrossyDesign.RGBColor?
    let isLarge: Bool
    /// The reader has given this answer.
    var isGiven = false

    var body: some View {
        let frame = isCheck ? layout.check : layout.keep
        let middle = isCheck ? layout.checkMiddle : layout.keepMiddle
        let ink = Color(rgb: ground.tokens.ink)
        let words = isCheck ? Copy.check.vote.checkIt : Copy.check.vote.keepSolving
        let seat = layout.seats
        let shape = VoteKeyShape(socket: color == nil ? nil : layout.socket.offsetBy(dx: -frame.minX, dy: -frame.minY))
        ZStack(alignment: .topLeading) {
            // Under the words, which keep their own ink.
            VoteKeyColour(isCheck: isCheck, shape: shape, face: face, color: color)
            if color != nil {
                Circle().fill(ink.opacity(0.06))
                    .overlay {
                        Image(systemName: isCheck ? "checkmark" : "pencil")
                            .font(.system(size: seat.radius * 0.86, weight: .semibold)).foregroundStyle(ink.opacity(0.55))
                    }
                    .frame(width: seat.radius * 2, height: seat.radius * 2)
                    .position(x: middle - frame.minX, y: seat.socket.y - frame.minY)
            }
            Text(verbatim: words)
                .font(.system(size: isLarge ? 21 : 17, weight: .bold)).foregroundStyle(ink)
                .lineLimit(1).minimumScaleFactor(0.7)
                .frame(width: (min(middle - frame.minX, frame.maxX - middle) - 6) * 2, height: isLarge ? 26 : 22)
                .position(x: middle - frame.minX, y: isLarge ? 23 : 21)
        }
        .frame(width: frame.width, height: frame.height)
        .modifier(VoteKeyMaterial(ground: ground, shape: shape))
        .offset(x: frame.minX, y: frame.minY)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: words))
        .accessibilityAddTraits(isGiven ? [.isButton, .isSelected] : .isButton)
        .accessibilityAction { face.choose(isCheck) }
        .accessibilityHidden(color == nil)
    }
}

/// The only part of a key that is drawn again as the face moves: its colour, in its own shape, deeper as the
/// answer goes in, and a rim once it is given.
private struct VoteKeyColour: View {
    let isCheck: Bool
    let shape: VoteKeyShape
    let face: VoteFace
    let color: CrossyDesign.RGBColor?

    var body: some View {
        if let color, let hold = face.hold {
            let key: VoteFaceHold.Rest = isCheck ? .check : .keep
            let lit = hold.lit(key)
            let sure = hold.sure(key, at: face.now)
            shape.fill(Color(rgb: color).opacity(lit * (VoteKeyMaterial.loose + (VoteKeyMaterial.given - VoteKeyMaterial.loose) * sure)))
                .overlay { shape.strokeBorder(Color(rgb: color).opacity(lit * sure * sure), lineWidth: 3) }
                .allowsHitTesting(false)
        }
    }
}

/// The reader's own face, wherever it is this frame. It stands off the key while it can still be taken away
/// for nothing, and is down on the key once the answer is given.
private struct OwnFace: View {
    let member: RosterMember
    let face: VoteFace
    let ground: GridGround
    let radius: CGFloat

    var body: some View {
        if let hold = face.hold {
            let up = hold.isHeld ? 1.25 : 1 - hold.sure(hold.rest, at: face.now)
            RosterPuckView(member: member, ground: ground, diameter: radius * 2)
                .shadow(color: .black.opacity(0.08 + 0.22 * up), radius: 1 + 5 * up, y: 0.5 + 3 * up)
                .position(hold.at)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
        }
    }
}

/// One finger, anywhere on the two keys. What it is on never moves or changes size, so its points are the
/// finger's own.
private struct VoteKeysTouch: View {
    let face: VoteFace
    let zone: CGRect
    /// Which vote this is. A finger that came down for the last one has nothing of the next.
    let vote: Int?
    /// It resets on a system cancel too, where a gesture's end never runs.
    @GestureState private var isDown = false
    /// The vote the finger came down for.
    @State private var began: Int??

    var body: some View {
        Color.clear
            .contentShape(Rectangle())
            .frame(width: zone.width, height: zone.height)
            .gesture(
                DragGesture(minimumDistance: 0, coordinateSpace: .local)
                    .updating($isDown) { _, down, _ in down = true }
                    .onChanged { value in
                        if began == nil {
                            began = .some(vote)
                            face.down(point(value.startLocation))
                        }
                        if began == .some(vote) { face.move(point(value.location)) }
                    }
                    .onEnded { value in
                        defer { began = nil }
                        guard began == .some(vote) else { return }
                        face.up(point(value.location), speed: CGVector(dx: value.velocity.width, dy: value.velocity.height))
                    }
            )
            .onChange(of: isDown) { _, down in
                guard !down else { return }
                // An ordinary end has said so itself by the next turn, with its throw.
                DispatchQueue.main.async {
                    guard !isDown else { return }
                    began = nil
                    if face.isHeld { face.cancel() }
                }
            }
            .offset(x: zone.minX, y: zone.minY)
            .accessibilityHidden(true)
    }

    private func point(_ p: CGPoint) -> CGPoint { CGPoint(x: p.x + zone.minX, y: p.y + zone.minY) }
}

enum VoteFaces {
    /// Whoever has voted and gone is still somebody who voted.
    static func present(_ one: RosterMember) -> RosterMember {
        RosterMember(
            userId: one.userId, displayName: one.displayName, wireColor: one.wireColor, avatarUrl: one.avatarUrl,
            isHost: one.isHost, isSpectator: one.isSpectator, connected: true)
    }
}

/// The letters' own material, the same on both: two honest answers, and neither is the button. The glass does
/// not answer a finger by itself: its own light is round, which on a key this size is a disc inside the key.
struct VoteKeyMaterial: ViewModifier {
    let ground: GridGround
    let shape: VoteKeyShape
    /// How deep the reader's colour is under a face that has only landed, and once the answer is given.
    static let loose = 0.17
    static let given = 0.30
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
    @Environment(\.colorSchemeContrast) private var contrast

    func body(content: Content) -> some View {
        #if os(iOS)
            let isPaper = reduceTransparency || contrast == .increased || ground.increasedContrast
            if #available(iOS 26.0, *), !isPaper {
                content.glassEffect(.clear, in: shape)
            } else {
                paper(content)
            }
        #else
            paper(content)
        #endif
    }

    private func paper(_ content: Content) -> some View {
        content
            .background(shape.fill(Color(rgb: ground.keyPaper.fill)))
            .overlay(shape.stroke(Color(rgb: ground.tokens.ink).opacity(0.16), lineWidth: 1))
    }
}

/// The whole sentence with the whole name, as large as the room for it lets it be. No name is cut.
struct WholeQuestion: View {
    let text: String
    let box: CGSize
    let isLarge: Bool
    let ink: Color

    private static let sizes: [CGFloat] = [21, 20, 19, 18, 17, 16, 15, 14, 13]
    private static let large: [CGFloat] = [30, 28, 26, 24, 23, 22, 21, 20, 19, 18, 17, 16, 15, 14]

    var body: some View {
        ViewThatFits(in: .vertical) {
            ForEach(isLarge ? Self.large : Self.sizes, id: \.self) { size in
                Text(verbatim: text).font(.system(size: size, weight: .bold))
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .foregroundStyle(ink)
        .frame(maxWidth: box.width, maxHeight: box.height, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(verbatim: text))
        .accessibilityAddTraits(.isHeader)
    }
}
