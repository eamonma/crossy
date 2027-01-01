//
//  PictureLabScreen.swift
//  Crossy
//
//  A board with a maker's picture on it, with no backend and no launch arguments (Debug only): the made-up
//  pictures of CrossyUI's PictureLab, each in a room being solved by four. The board, the facts sheet with Plain
//  grid, typing, panning and pinching are the real ones; the room's own back button comes back here.
//
//  Open it on a phone with the link crossy://debug?boardPictures=1 (paste it in Safari or Notes and tap it); =0, or
//  Close the lab, goes back to the app.
//

#if DEBUG
import CrossyUI
import SwiftUI

struct PictureLabScreen: View {
    @AppStorage(PictureLab.key) private var isOn = false
    @State private var open: PictureLab?
    @State private var sound = ""

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(PictureLab.allCases) { picture in
                        Button {
                            open = picture
                        } label: {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(verbatim: Self.title(picture)).font(.title3.weight(.semibold))
                                    .foregroundStyle(.primary)
                                Text(verbatim: Self.hint(picture)).font(.body).foregroundStyle(.secondary)
                            }
                            .padding(.vertical, 12)
                            .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                } footer: {
                    Text(verbatim: "Plain grid is on the sheet the time opens. The room's back button returns here.")
                }
                Section {
                    Button {
                        FinishSoundLab.play()
                        Task {
                            try? await Task.sleep(for: .seconds(1))
                            sound = FinishSoundLab.said
                        }
                    } label: {
                        row("Play the finish sound", "As loud as at a finish.")
                    }
                    .buttonStyle(.plain)
                } footer: {
                    Text(verbatim: "The last one: \(sound)")
                }
                .onAppear { sound = FinishSoundLab.said }
                .onChange(of: open?.id) { _, _ in sound = FinishSoundLab.said }
                Section {
                    Button(role: .destructive) {
                        isOn = false
                    } label: {
                        Text(verbatim: "Close the lab").font(.title3.weight(.semibold))
                            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
                    }
                }
            }
            .navigationTitle(Text(verbatim: "Pictures on the board"))
            .fullScreenCover(item: $open) { picture in
                NavigationStack {
                    DemoRoomView(arguments: picture.arguments, onBack: { open = nil })
                        .modifier(RoomNavBarChrome())
                }
            }
        }
    }

    private static func title(_ picture: PictureLab) -> String {
        switch picture {
        case .rings: "Rings"
        case .leaves: "Leaves"
        case .night: "Night"
        case .border: "Border"
        }
    }

    private static func hint(_ picture: PictureLab) -> String {
        switch picture {
        case .rings: "Paints the black squares alone."
        case .leaves: "Tints open squares, half clear. Its maker did not describe it."
        case .night: "Dark over everything, and a little past the grid's edge."
        case .border: "Four squares and more past the grid. Pinch out to see all of it."
        }
    }
}
#endif
