#if DEBUG
// PROTOTYPE, debug builds only. The room title off the endgame: on the Rooms screen's recently
// solved card, and on the share card. Both carry the room title only, never a person's title.
//
//   Curtain call  the card's end title: the room title in the serif under the headline.
//   Place cards   the card's face is the mosaic, the room title its caption.
//   Take a bow    the crew's colours across the card's head, the room title as the headline.
//
// The share card is the server's PNG (packages/share-card, portrait 1080 by 1620); this is a
// drawing of it at a third of its size, with the credits block replaced by the room title.

import CrossyCopy
import CrossyDesign
import CrossyProtocol
import SwiftUI

/// The Rooms screen's recently solved rail, with this room first and a room with no title beside.
struct TitlesProtoRooms: View {
    let room: TitlesProto.Room
    let other: TitlesProto.Room
    let direction: TitlesDirection
    let ground: GridGround

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(verbatim: "Rooms")
                .font(.system(size: 34, weight: .bold))
                .padding(.horizontal, 20)
                .padding(.top, 8)
            Text(verbatim: "Recently solved")
                .font(.system(size: 20, weight: .semibold))
                .padding(.horizontal, 20)
            ScrollView(.horizontal) {
                HStack(alignment: .top, spacing: 12) {
                    TitledRoomCard(room: room, direction: direction, ground: ground, age: "12 min ago")
                    TitledRoomCard(room: other, direction: direction, ground: ground, age: "Yesterday")
                }
                .padding(.horizontal, 20)
            }
            .scrollIndicators(.hidden)
            Text(verbatim: "Each card carries the room title when the room earned one, and nothing in its place when it did not.")
                .font(.footnote)
                .foregroundStyle(ground.inkColor.opacity(TitlesPaper.quiet))
                .padding(.horizontal, 20)
            Spacer()
        }
        .foregroundStyle(ground.inkColor)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(ground.canvasColor)
    }
}

/// RecentRoomCard's warm paper (RoomCard.swift), with the room title.
struct TitledRoomCard: View {
    let room: TitlesProto.Room
    let direction: TitlesDirection
    let ground: GridGround
    let age: String

    private var ink: Color { ground.inkColor }
    private var title: (name: String, detail: String)? { room.roomTitle }
    private var paper: Color { Color(rgb: RGBColor(ground.base == .studio ? 0xFAF8F0 : 0x1A1915)) }

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 18, style: .continuous)
        VStack(alignment: .leading, spacing: 0) {
            if direction == .bow {
                crewBand.frame(height: 6)
            }
            face
                .padding([.horizontal, .top], 12)
                .padding(.bottom, 9)
            if direction == .cards, let title {
                Divider().padding(.horizontal, 12)
                VStack(alignment: .leading, spacing: 1) {
                    Text(verbatim: title.name)
                        .font(.system(size: 14, weight: .semibold, design: .serif))
                    Text(verbatim: title.detail).font(.caption)
                        .foregroundStyle(ink.opacity(TitlesPaper.quiet))
                }
                .lineLimit(1)
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
            }
            Divider().padding(.horizontal, 12)
            Label(Copy.rooms.card.replay, systemImage: "play.fill")
                .labelStyle(.titleAndIcon)
                .font(.caption.weight(.semibold))
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(ink.opacity(0.08), in: Capsule())
                .frame(minHeight: 44)
                .padding(.horizontal, 12)
        }
        .foregroundStyle(ink)
        .frame(width: 274, alignment: .leading)
        .background(shape.fill(paper))
        .clipShape(shape)
        .overlay(shape.strokeBorder(Color(rgb: RGBColor(0xB49252)).opacity(0.42)))
    }

    private var crewBand: some View {
        HStack(spacing: 0) {
            ForEach(room.people, id: \.userId) { ground.color($0) }
        }
    }

    private var face: some View {
        HStack(alignment: .top, spacing: 11) {
            VStack(spacing: 2) {
                if direction == .cards {
                    TitlesProtoBoard(room: room, ground: ground, wash: .mosaic, letters: false)
                        .frame(width: 58, height: 58)
                } else {
                    PuzzleSilhouetteView(rows: room.rows, cols: room.cols, mask: room.mask, ground: ground)
                        .frame(width: 58, height: 58)
                }
                if direction != .bow {
                    crewBand.frame(width: 58, height: 3)
                }
            }
            VStack(alignment: .leading, spacing: 4) {
                if direction == .bow, let title {
                    Text(verbatim: title.name).font(.subheadline.bold()).lineLimit(2)
                    Text(verbatim: room.headline).font(.caption)
                        .foregroundStyle(ink.opacity(TitlesPaper.quiet))
                } else {
                    Text(verbatim: room.headline).font(.subheadline.bold()).lineLimit(1)
                    if direction == .curtain, let title {
                        Text(verbatim: title.name)
                            .font(.system(size: 15, weight: .regular, design: .serif).italic())
                            .lineLimit(2)
                    }
                }
                Text(verbatim: "Finished \(age)").font(.caption)
                    .foregroundStyle(.secondary)
                HStack(spacing: -4) {
                    ForEach(room.people.prefix(4), id: \.userId) { p in
                        Circle().fill(ground.color(p)).frame(width: 22, height: 22)
                            .overlay(
                                Text(verbatim: String(p.name.prefix(1)))
                                    .font(.system(size: 11, weight: .bold)).foregroundStyle(.white)
                            )
                            .overlay(Circle().stroke(paper, lineWidth: 1.5))
                    }
                }
            }
        }
    }
}

// MARK: - The share card

struct TitlesProtoShare: View {
    let room: TitlesProto.Room
    let direction: TitlesDirection
    let ground: GridGround

    var body: some View {
        VStack(spacing: 14) {
            ShareCardDrawing(room: room, direction: direction, ground: ground)
                .frame(width: 330, height: 495)
                .shadow(color: .black.opacity(0.18), radius: 18, y: 8)
            Text(verbatim: "The server's portrait card, drawn at a third of its size. The room title only: no person's title.")
                .font(.footnote)
                .multilineTextAlignment(.center)
                .foregroundStyle(ground.inkColor.opacity(TitlesPaper.quiet))
                .padding(.horizontal, 32)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(rgb: ground.tokens.cell).opacity(0.6))
        .background(ground.canvasColor)
    }
}

struct ShareCardDrawing: View {
    let room: TitlesProto.Room
    let direction: TitlesDirection
    let ground: GridGround

    private var ink: Color { ground.inkColor }
    private var muted: Color { ink.opacity(0.58) }
    private var title: (name: String, detail: String)? { room.roomTitle }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 6) {
                CrosstopherMark().frame(width: 16, height: 16)
                Image(BrandWordmark.assetName, bundle: BrandWordmark.bundle)
                    .resizable().scaledToFit().frame(height: 12)
                Spacer()
                Text(verbatim: "Dec 17, 2026").font(.system(size: 8, weight: .medium)).foregroundStyle(muted)
            }
            .padding(.bottom, 12)
            if direction == .bow, let title {
                Text(verbatim: title.name)
                    .font(.system(size: 19, weight: .medium, design: .serif))
                    .lineLimit(1).minimumScaleFactor(0.7)
                Text(verbatim: room.headline).font(.system(size: 9)).foregroundStyle(muted)
                    .padding(.bottom, 8)
            } else {
                Text(verbatim: room.headline).font(.system(size: 18, weight: .medium, design: .serif))
                Text(verbatim: "15 × 15").font(.system(size: 9)).foregroundStyle(muted)
                    .padding(.bottom, 8)
            }
            TitlesProtoBoard(room: room, ground: ground, wash: .mosaic, letters: false)
                .frame(maxWidth: .infinity)
            if direction == .cards, let title {
                VStack(alignment: .leading, spacing: 1) {
                    Text(verbatim: title.name).font(.system(size: 12, weight: .semibold, design: .serif))
                    Text(verbatim: title.detail).font(.system(size: 8)).foregroundStyle(muted)
                }
                .padding(.top, 6)
            }
            if direction == .bow {
                HStack(spacing: 0) {
                    ForEach(room.people, id: \.userId) { ground.color($0) }
                }
                .frame(height: 3)
                .padding(.top, 8)
            }
            Spacer(minLength: 8)
            stats
            Spacer(minLength: 8)
            if direction == .curtain, let title {
                VStack(spacing: 3) {
                    Rectangle().fill(muted.opacity(0.5)).frame(width: 18, height: 0.5)
                    Text(verbatim: title.name)
                        .font(.system(size: 17, weight: .semibold, design: .serif))
                    Text(verbatim: title.detail).font(.system(size: 8)).foregroundStyle(muted)
                }
                .frame(maxWidth: .infinity)
            } else if direction == .bow {
                HStack(spacing: 8) {
                    ForEach(room.people, id: \.userId) {
                        Text(verbatim: $0.name).font(.system(size: 9, weight: .semibold))
                            .foregroundStyle(ground.color($0))
                    }
                }
                .frame(maxWidth: .infinity)
            }
        }
        .foregroundStyle(ink)
        .padding(24)
        .background(ground.canvasColor)
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
    }

    private var stats: some View {
        HStack(spacing: 0) {
            stat(EndgameSentences.clockDigits(room.finishSeconds), "TIME")
            Divider().frame(height: 22)
            stat("\(room.letters.compactMap { $0 }.count)", "SQUARES")
            Divider().frame(height: 22)
            stat("\(room.people.count)", room.people.count == 1 ? "SOLVER" : "SOLVERS")
        }
    }

    private func stat(_ value: String, _ label: String) -> some View {
        VStack(spacing: 2) {
            Text(verbatim: value).font(.system(size: 15, weight: .semibold).monospacedDigit())
            Text(verbatim: label).font(.system(size: 6.5, weight: .semibold)).tracking(0.8)
                .foregroundStyle(muted)
        }
        .frame(maxWidth: .infinity)
    }
}
#endif
