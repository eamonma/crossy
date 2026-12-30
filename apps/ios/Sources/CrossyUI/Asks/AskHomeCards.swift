// Home's word of an ask (design/solve/ASKING.md A20): a note tucked under the card of a room the reader is
// in, and a card of its own for a room they are not. The person who asked comes first in both.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

/// Every card of its own, in the order they were asked.
struct AskedCards: View {
    let asks: AskHomeModel
    let rooms: [AskedRoom]
    /// With any that has just been dismissed where it was.
    let order: [String]
    let zoom: RoomZoomSource?
    let onOrder: () -> Void
    @State private var heights: [String: CGFloat] = [:]

    var body: some View {
        ForEach(order, id: \.self) { gameId in
            if let room = rooms.first(where: { $0.face.gameId == gameId }), asks.places.said[.note(gameId)] == nil {
                AskedCard(room: room, asks: asks)
                    .modifier(RoomZoomSourceMark(source: zoom, gameId: gameId))
                    .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { heights[gameId] = $0 }
                    .transition(.opacity)
            } else {
                PlaceTurned(
                    place: .note(gameId), places: asks.places, height: heights[gameId] ?? 120, cornerRadius: 18)
                    .transition(.opacity)
            }
        }
        .onChange(of: order, initial: true, onOrder)
    }
}

struct AskedCard: View {
    let room: AskedRoom
    let asks: AskHomeModel
    @Environment(\.gridGround) private var ground
    @Environment(\.dynamicTypeSize) private var type

    private var isBusy: Bool { asks.busy.contains(room.face.gameId) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button(action: open) {
                AskedWords(room: room, diameter: 40).padding(14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .buttonStyle(CrewPressStyle())
            Rectangle().fill(Color(rgb: ground.tokens.gridLine)).frame(height: 1)
            foot.padding(.horizontal, 14).padding(.vertical, 10)
        }
        .background(CardPaper(cornerRadius: 18, ground: ground))
        .disabled(isBusy)
        .modifier(AskRoomMenu(room: room, asks: asks))
        .accessibilityElement(children: .contain)
    }

    private var foot: some View {
        let stands = type.isAccessibilitySize
        let layout =
            stands
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10)) : AnyLayout(HStackLayout(spacing: 10))
        return layout {
            HStack(spacing: 10) {
                CrewPuzzleFaceView(face: room.face).frame(width: 40, height: 40)
                Text(verbatim: room.called)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
                    .lineLimit(2)
            }
            if !stands { Spacer(minLength: 0) }
            HStack(spacing: 8) {
                CrewOtherButton(Copy.asking.dismiss.button, isWide: false) { asks.dismiss(room) }
                if !room.inRoom {
                    CrewMainButton(Copy.asking.home.join, isWide: false, isBusy: isBusy, action: open)
                }
            }
            .fixedSize()
        }
    }

    private func open() { Task { await asks.press(room) } }
}

/// The note under the card of a room the reader is in.
struct AskedNote: View {
    /// How far the note goes under the card.
    static let tuck: CGFloat = 14
    private static let face: CGFloat = 28

    let room: AskedRoom
    let asks: AskHomeModel
    var isNarrow = false
    @Environment(\.gridGround) private var ground

    var body: some View {
        layout {
            Button { Task { await asks.press(room) } } label: {
                AskedWords(room: room, diameter: Self.face, isSmall: true)
                    .padding(.horizontal, 12)
                    .padding(.top, Self.tuck + 9)
                    .padding(.bottom, isNarrow ? 0 : 10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .buttonStyle(CrewPressStyle())
            dismiss
        }
        .background {
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .fill(Color(rgb: ground.tokens.ink).opacity(ground.isDark ? 0.12 : 0.07))
        }
        .contentShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .disabled(asks.busy.contains(room.face.gameId))
        .modifier(AskRoomMenu(room: room, asks: asks))
        .padding(.top, -Self.tuck)
        .padding(.horizontal, 2)
    }

    /// Under the words where the card is half the page, and beside them where it is all of it.
    private var layout: AnyLayout {
        isNarrow
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 0))
            : AnyLayout(HStackLayout(alignment: .center, spacing: 0))
    }

    /// The button stands under the words, however many faces are before them.
    private var wordsBegin: CGFloat {
        12 + AskFaces.width(of: AskMark(people: room.people), diameter: Self.face) + 10
    }

    private var dismiss: some View {
        Button { asks.dismiss(room) } label: {
            Text(verbatim: Copy.asking.dismiss.button)
                .font(.footnote.weight(.semibold))
                .foregroundStyle(ground.crewQuiet)
                .padding(.trailing, 14)
                .padding(.leading, isNarrow ? wordsBegin : 14)
                .frame(minHeight: 44)
                .padding(.top, isNarrow ? -4 : Self.tuck)
                .contentShape(Rectangle())
        }
        .buttonStyle(CrewPressStyle())
        .accessibilityHint(Text(verbatim: room.line))
    }
}

/// Whoever asked, what they asked about, and the clue's words.
private struct AskedWords: View {
    let room: AskedRoom
    let diameter: CGFloat
    var isSmall = false
    @Environment(\.gridGround) private var ground

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            AskFaces(mark: AskMark(people: room.people), diameter: diameter)
            VStack(alignment: .leading, spacing: 2) {
                Text(verbatim: room.line)
                    .font((isSmall ? Font.footnote : .headline).weight(.semibold))
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
                if let words = room.words {
                    Text(verbatim: words)
                        .font(isSmall ? .footnote : .subheadline)
                        .foregroundStyle(ground.crewQuiet)
                        .lineLimit(isSmall ? 2 : 3)
                }
            }
            .multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
        }
        .accessibilityElement(children: .combine)
    }
}

/// Muting the room (A21) and being done with what waits in it (A26), by holding its card, and by name for
/// whoever does not hold.
private struct AskRoomMenu: ViewModifier {
    let room: AskedRoom
    let asks: AskHomeModel

    private var title: String { room.muted ? Copy.asking.mute.unmute : Copy.asking.mute.mute }
    private func dismiss() { asks.dismiss(room) }
    private func turn() { Task { await asks.mute(!room.muted, in: room.face.gameId) } }

    func body(content: Content) -> some View {
        content
            .contextMenu {
                Button(action: turn) {
                    Text(verbatim: title)
                    if room.muted { Image(systemName: "bell") } else { Image(systemName: "bell.slash") }
                }
                Button(action: dismiss) {
                    Text(verbatim: Copy.asking.dismiss.button)
                    Image(systemName: "xmark")
                }
            }
            .accessibilityAction(named: Text(verbatim: Copy.asking.dismiss.button), dismiss)
            .accessibilityAction(named: Text(verbatim: title), turn)
    }
}
