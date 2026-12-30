// The files the desk is made of, as an app or a test has them. The program is the one file
// `pnpm --filter @crossy/studio-desk bundle` makes from source, and is never committed.
import Compression
import Foundation

public struct StudioFiles: Sendable {
    /// The program's text.
    public let program: String
    /// The word list of packages/fill, unzipped. Nil: it cannot be read.
    public let words: @Sendable () -> Data?
    /// One of the files of packages/definitions, by its path in the set: "index.json".
    public let definitions: @Sendable (String) -> Data?

    public init(
        program: String, words: @escaping @Sendable () -> Data?,
        definitions: @escaping @Sendable (String) -> Data?
    ) {
        self.program = program
        self.words = words
        self.definitions = definitions
    }
}

/// packages/definitions keeps its files as one, definitions.br: brotli over a line of JSON,
/// [[path, bytes], ...], then the files' bytes in that order (its src/pack.ts).
public final class DefinitionPack: Sendable {
    private let files: [String: Data]

    /// Unpacked once to `cache`, whose name should change with the pack.
    public init?(packed: URL, cache: URL) {
        if let whole = try? Data(contentsOf: cache, options: .alwaysMapped), let files = Self.read(whole) {
            self.files = files
            return
        }
        guard let data = try? Data(contentsOf: packed), let whole = Self.unpack(data), Self.read(whole) != nil
        else { return nil }
        try? whole.write(to: cache, options: .atomic)
        // From the file, so the system can let go of what is not being read.
        let mapped = try? Data(contentsOf: cache, options: .alwaysMapped)
        guard let files = Self.read(mapped ?? whole) else { return nil }
        self.files = files
    }

    public func file(_ path: String) -> Data? { files[path] }

    private static func read(_ whole: Data) -> [String: Data]? {
        guard let end = whole.firstIndex(of: 10),
            let list = try? JSONSerialization.jsonObject(with: whole[..<end]) as? [[Any]]
        else { return nil }
        var files: [String: Data] = [:]
        var at = end + 1
        for row in list {
            guard row.count == 2, let path = row[0] as? String, let length = row[1] as? Int,
                at + length <= whole.endIndex
            else { return nil }
            files[path] = whole[at..<(at + length)]
            at += length
        }
        return at == whole.endIndex ? files : nil
    }

    private static func unpack(_ packed: Data) -> Data? {
        var out = Data()
        do {
            let filter = try OutputFilter(.decompress, using: .brotli) { part in
                if let part { out.append(part) }
            }
            try filter.write(packed)
            try filter.finalize()
        } catch {
            return nil
        }
        return out
    }
}
