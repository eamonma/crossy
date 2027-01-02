// Reading a file another app holds. It may be in iCloud or Drive and not on the phone yet, so reading it waits for
// whoever keeps it, and can be stopped. Its size is looked at first, and no more than the largest puzzle file is
// ever read.

import CrossyProtocol
import Foundation

public struct PuzzleFileReader: Sendable {
    /// This app's own folder. The phone puts a copy there of a file that is not opened where it lies, such as an
    /// attachment, and the copy is this app's to take away.
    private let home: URL
    private let queue = OperationQueue()

    public init() { self.init(home: URL.homeDirectory) }

    init(home: URL) { self.home = home.resolvingSymlinksInPath() }

    public func read(_ url: URL) async -> Result<PuzzleFile, FileRefusal> {
        let isLent = url.startAccessingSecurityScopedResource()
        defer {
            if isLent { url.stopAccessingSecurityScopedResource() }
            if isCopy(url) { try? FileManager.default.removeItem(at: url) }
        }
        // Known of a file in iCloud before the file has come.
        if let size = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize, size > PuzzleDocument.maxFileBytes {
            return .failure(.server(.fileTooBig))
        }
        return await whole(url).map { PuzzleFile(name: url.lastPathComponent, bytes: $0) }
    }

    private func isCopy(_ url: URL) -> Bool {
        url.resolvingSymlinksInPath().path.hasPrefix(home.path + "/")
    }

    /// Waits for the file to be on the phone and for nobody to be writing it.
    private func whole(_ url: URL) async -> Result<Data, FileRefusal> {
        // Its `cancel` may be called from any thread.
        nonisolated(unsafe) let coordinator = NSFileCoordinator()
        let intent = NSFileAccessIntent.readingIntent(with: url)
        return await withTaskCancellationHandler {
            await withCheckedContinuation { read in
                coordinator.coordinate(with: [intent], queue: queue) { error in
                    read.resume(returning: error.map { .failure(Self.refusal($0)) } ?? Self.bytes(at: intent.url))
                }
            }
        } onCancel: {
            coordinator.cancel()
        }
    }

    private static func bytes(at url: URL) -> Result<Data, FileRefusal> {
        do {
            let file = try FileHandle(forReadingFrom: url)
            defer { try? file.close() }
            let bytes = try file.read(upToCount: PuzzleDocument.maxFileBytes + 1) ?? Data()
            return bytes.count > PuzzleDocument.maxFileBytes ? .failure(.server(.fileTooBig)) : .success(bytes)
        } catch {
            return .failure(refusal(error))
        }
    }

    /// Whether the file could not be fetched, or could not be read.
    static func refusal(_ error: any Error) -> FileRefusal {
        switch error {
        case CocoaError.ubiquitousFileUnavailable, CocoaError.ubiquitousFileUbiquityServerNotAvailable, is URLError:
            return .offline
        default:
            let error = error as NSError
            if error.domain == fileProviderDomain, error.code == fileProviderUnreachable { return .offline }
            return error.underlyingErrors.map(refusal).contains(.offline) ? .offline : .unreadable
        }
    }

    /// `NSFileProviderError.serverUnreachable`, said by Drive and others that keep files for the phone.
    private static let fileProviderDomain = "NSFileProviderErrorDomain"
    private static let fileProviderUnreachable = -1004
}
