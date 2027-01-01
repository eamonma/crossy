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
    @State private var open: Opened?
    @State private var isSolved = false

    /// A room to open, by its launch line.
    private struct Opened: Identifiable {
        let arguments: [String]
        var id: [String] { arguments }
    }
    @State private var sound = ""

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Toggle(isOn: $isSolved) { Text(verbatim: "Open solved, as if you came later").font(.body) }
                    ForEach(DressedSample.allCases) { sample in
                        Button {
                            open = Opened(arguments: sample.arguments(solved: isSolved))
                        } label: {
                            row(Self.title(sample), Self.hint(sample))
                        }
                        .buttonStyle(.plain)
                    }
                } header: {
                    Text(verbatim: "Dressed puzzles")
                } footer: {
                    Text(
                        verbatim:
                            "One letter to go, and the cursor is on its square: the word is in the line above. Replay ending is at the head of the finished room's clue list. \(EndingFrames.said)"
                    )
                }
                Section {
                    ForEach(ShowSample.all) { sample in
                        Button {
                            open = Opened(arguments: sample.arguments(solved: isSolved))
                        } label: {
                            row(sample.title, "\(sample.rawValue). The last letter is \(sample.solution[sample.lastSquare] ?? "").")
                        }
                        .buttonStyle(.plain)
                    }
                } header: {
                    Text(verbatim: "Puzzles that end with a show")
                } footer: {
                    Text(verbatim: "With sound. The last show: \(sound)")
                }
                Section {
                    ForEach(PictureLab.allCases) { picture in
                        Button {
                            open = Opened(arguments: picture.arguments)
                        } label: {
                            row(Self.title(picture), Self.hint(picture))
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
            .fullScreenCover(item: $open) { room in
                NavigationStack {
                    DemoRoomView(arguments: room.arguments, onBack: { open = nil })
                        .modifier(RoomNavBarChrome())
                }
            }
        }
    }

    private func row(_ title: String, _ hint: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(verbatim: title).font(.title3.weight(.semibold)).foregroundStyle(.primary)
            Text(verbatim: hint).font(.body).foregroundStyle(.secondary)
        }
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
        .contentShape(Rectangle())
    }

    private static func title(_ sample: DressedSample) -> String {
        switch sample {
        case .current: "Current"
        case .windowBox: "Window Box"
        case .lanterns: "Lanterns"
        case .quilt: "Quilt"
        case .large: "Window Box, 25 by 25"
        case .moonrise: "Moonrise"
        }
    }

    private static func hint(_ sample: DressedSample) -> String {
        switch sample {
        case .current: "A river in the black squares. The last letter is T, and it floods. Ends on SPAT."
        case .windowBox: "Leaves in the black squares. The last letter is T, and flowers open over the board."
        case .lanterns: "A lamp in every black square. The last letter is T, and night falls."
        case .quilt: "Strong colors under every letter, as quiet as they may be while you solve. Last letter T."
        case .large: "The heaviest there is, for how fast it plays. The letters are no words: the last is E."
        case .moonrise: "A plain board that ends with a moving picture. Last letter T."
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
