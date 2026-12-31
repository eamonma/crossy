// The desk, and what runs beside it. There is one for each visit to the Studio: the word list is read once,
// and puzzles are opened on it one after another. What the desk does is packages/studio-desk's, and how it is
// run is CrossyStudioDesk's.

import CrossyStore
import CrossyStudioDesk
import CrossyUI
import Foundation

@MainActor
final class StudioRig {
    /// Its web view works only while it is in a window, which is StudioFiller's to see to.
    let beside: WebBeside
    let desk: StudioDesk

    init?(files: StudioFiles) {
        beside = WebBeside(files: files)
        guard let desk = StudioDesk(files: files, beside: beside) else { return nil }
        // The text can hold what is in the puzzle, so it stays in Xcode.
        desk.onFault = { assertionFailure($0) }
        self.desk = desk
    }

    /// The cursor moves as it does in a room, by the choices in Settings.
    static var typing: DeskTyping {
        let prefs = NavigationSettingsStore().navigationPrefs
        return DeskTyping(
            skipFilledInWord: prefs.skipFilledInWord, endOfWord: prefs.endOfWord == .nextClue ? .nextClue : .firstBlank,
            backspaceIntoPreviousWord: prefs.backspaceIntoPreviousWord,
            space: prefs.space == .switchDirection ? .switchDirection : .clearAndAdvance,
            skipFinishedClues: prefs.skipFinishedClues)
    }
}

extension StudioFiles {
    /// What apps/ios/scripts/studio-files.sh put in the app as it was built.
    public static func built(into bundle: Bundle) -> StudioFiles {
        func url(_ name: String, _ ext: String) -> URL? { bundle.url(forResource: name, withExtension: ext) }
        let program = url("studio-desk", "js").flatMap { try? String(contentsOf: $0, encoding: .utf8) }
        let words = url("studio-words", "bin")
        let definitions = Unpacked(packed: url("studio-definitions", "br"))
        return StudioFiles(
            program: program ?? "", words: { words.flatMap { try? Data(contentsOf: $0) } },
            definitions: { definitions.pack?.file($0) })
    }
}

/// The first word looked up unpacks them all, away from the main thread. They go with the desk.
private final class Unpacked: @unchecked Sendable {
    private let packed: URL?
    private let lock = NSLock()
    private var made: DefinitionPack?
    init(packed: URL?) { self.packed = packed }

    var pack: DefinitionPack? {
        lock.withLock {
            if made == nil, let packed { made = DefinitionPack(packed: packed, cache: Self.cache(of: packed)) }
            return made
        }
    }
    /// Named for the pack, so a newer app does not go on reading an older one's. Those go.
    private static func cache(of packed: URL) -> URL {
        let folder = URL.cachesDirectory, start = "studio-definitions-"
        let size = (try? packed.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
        let name = "\(start)\(size).bin"
        let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
        for file in files where file.lastPathComponent.hasPrefix(start) && file.lastPathComponent != name {
            try? FileManager.default.removeItem(at: file)
        }
        return folder.appending(path: name)
    }
}
