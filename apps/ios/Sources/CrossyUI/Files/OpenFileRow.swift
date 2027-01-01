// Open a file, at the top of Puzzles: paper like the cards under it. While files are being added the same row says
// so, and has the way to stop.

import CrossyCopy
import CrossyDesign
import SwiftUI
import UniformTypeIdentifiers

/// What Puzzles needs to open files, and who is told what became of them.
public struct FilesOnPuzzles {
    let files: PuzzleFilesModel
    let onSettled: (FileNews) -> Void

    public init(files: PuzzleFilesModel, onSettled: @escaping (FileNews) -> Void) {
        self.files = files
        self.onSettled = onSettled
    }
}

struct OpenFileRow: View {
    let files: PuzzleFilesModel
    let onOpen: () -> Void
    @Environment(\.gridGround) private var ground
    @ScaledMetric(relativeTo: .headline) private var picture: CGFloat = 24

    var body: some View {
        Group {
            if let adding = files.adding { row(adding) } else { button }
        }
        .frame(minHeight: 52)
        .background(CardPaper(cornerRadius: 16, ground: ground))
    }

    private var button: some View {
        Button(action: onOpen) {
            line(Copy.create.add.openFile) { Image(systemName: "doc.badge.plus").font(.headline) }
                .contentShape(Rectangle())
        }
        .buttonStyle(CrewPressStyle())
        .accessibilityIdentifier("open-file")
    }

    private func row(_ adding: PuzzleFilesModel.Adding) -> some View {
        HStack(spacing: 0) {
            line(
                adding.count > 1
                    ? Copy.create.add.addingMany(number: adding.number, count: adding.count) : Copy.create.add.adding
            ) { ProgressView() }
                .accessibilityElement(children: .combine)
            CrewCloseButton(label: Copy.create.add.stop) { files.stop() }
                .padding(.trailing, 4)
        }
    }

    private func line(_ words: String, @ViewBuilder picture: () -> some View) -> some View {
        HStack(spacing: 12) {
            picture().frame(width: self.picture).accessibilityHidden(true)
            Text(verbatim: words).font(.headline).multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
        }
        .foregroundStyle(Color(rgb: ground.tokens.ink))
        .padding(.horizontal, 16).padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// The phone's own file chooser. It offers every puzzle file, whichever app on the phone named the kind first.
struct PuzzleFileChooser: ViewModifier {
    let on: FilesOnPuzzles?
    @Binding var isUp: Bool

    private static let kinds: [UTType] =
        ["puz", "ipuz"].flatMap { UTType.types(tag: $0, tagClass: .filenameExtension, conformingTo: nil) } + [.json]

    func body(content: Content) -> some View {
        content.fileImporter(isPresented: $isUp, allowedContentTypes: Self.kinds, allowsMultipleSelection: true) { chosen in
            guard let on else { return }
            switch chosen {
            case .success(let urls): on.files.open(urls, onSettled: on.onSettled)
            case .failure: on.files.couldNotChoose()
            }
        }
    }
}
