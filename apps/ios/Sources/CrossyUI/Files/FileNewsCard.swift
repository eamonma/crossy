// What became of the files somebody opened, on paper: each file's name, and under it what is wrong and what to do,
// or what was left out. It stays until it is put away.

import CrossyCopy
import CrossyDesign
import SwiftUI

struct FileNewsCard: View {
    let news: FileNews
    let files: PuzzleFilesModel
    @Environment(\.gridGround) private var ground

    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            VStack(alignment: .leading, spacing: 12) {
                if let head = news.head {
                    Text(verbatim: head).font(.headline).foregroundStyle(Color(rgb: ground.tokens.ink))
                        .accessibilityAddTraits(.isHeader)
                }
                // Two files may have one name, so a line is its place.
                ForEach(Array(news.lines.enumerated()), id: \.offset) { FileNewsLine(line: $0.element) }
                if news.canTryAgain {
                    CrewMainButton(Copy.create.add.again, isWide: false) { files.tryAgain() }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.vertical, 14)
            CrewCloseButton(label: Copy.create.add.closeFiles) { files.close() }
        }
        .padding(.leading, 16).padding(.trailing, 4)
        .background(CardPaper(cornerRadius: 16, ground: ground))
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("file-news")
    }
}

private struct FileNewsLine: View {
    let line: FileNews.Line
    @Environment(\.gridGround) private var ground

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Image(systemName: line.isRefusal ? "exclamationmark.circle.fill" : "info.circle")
                .foregroundStyle(line.isRefusal ? Color(rgb: ground.tokens.ink) : ground.crewQuiet)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                if !line.file.isEmpty {
                    Text(verbatim: line.file).fontWeight(.semibold).foregroundStyle(Color(rgb: ground.tokens.ink))
                        .lineLimit(2).truncationMode(.middle)
                }
                Text(verbatim: line.says).foregroundStyle(ground.crewQuiet)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .font(.subheadline)
        .accessibilityElement(children: .combine)
    }
}
