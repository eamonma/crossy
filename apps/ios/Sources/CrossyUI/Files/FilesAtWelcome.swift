// A puzzle file opened by somebody who is not signed in: it waits, and the sign-in screen says so.

import CrossyCopy
import CrossyDesign
import SwiftUI

public struct FilesAtWelcome: View {
    private let files: PuzzleFilesModel
    @Environment(\.gridGround) private var ground

    public init(files: PuzzleFilesModel) { self.files = files }

    public var body: some View {
        Group {
            if let first = files.waiting.first {
                Text(verbatim: Copy.create.add.waits(count: files.waiting.count, file: first))
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(Color(rgb: ground.tokens.ink))
                    .multilineTextAlignment(.center)
                    .lineLimit(3).truncationMode(.middle)
                    .padding(.horizontal, 16).padding(.vertical, 10)
                    .modifier(NoticePaper(ground: ground, cornerRadius: 20))
            } else if let news = files.news {
                FileNewsCard(news: news, files: files)
            }
        }
        // The window behind it is not for reading, and the ways to sign in are under it.
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
        .frame(maxWidth: 480)
        .padding(.horizontal, 16).padding(.top, 8)
    }
}
