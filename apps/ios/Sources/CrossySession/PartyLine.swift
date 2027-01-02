// The party's line (PROTOCOL.md §9a, §12b): the session's side of the party's port. Each
// connection attempt's transport is wrapped (`route`) before the store runs over it. The wrapper
// takes the room's `playback` and `screens` frames off the stream and hands them to the line, so
// the store never sees one; a `welcome` or `sync` goes on to the store and, as a snapshot of
// `board.playback` and `board.screens`, to the line, which is how a reconnect resets the party's
// ordering (§9a, "What a client may assume" 2). `send` puts a `movePlayback` on the socket that has
// been welcomed, in order; with none it is lost (§8), as §9a says a touch made offline is.

import CrossyParty
import CrossyProtocol
import CrossyStore
import Foundation

@available(iOS 17.0, macOS 14.0, *)
@MainActor
public final class PartyLine: PartyLink {
    /// The room as the frames last left it; nil until the first snapshot.
    public private(set) var known: PartyKnown?

    private var listeners: [Int: @MainActor (PartyFrame) -> Void] = [:]
    private var nextListener = 0
    /// The transport whose socket has been welcomed, if any.
    private var open: PartyRoutedTransport?
    private var outbox: [MovePlaybackMessage] = []
    private var draining = false

    public init() {}

    /// Wrap one connection attempt's transport for the store to run over.
    public func route(_ transport: any Transport) -> any Transport {
        PartyRoutedTransport(inner: transport, line: self)
    }

    // MARK: - PartyLink

    public func listen(_ listener: @escaping @MainActor (PartyFrame) -> Void) -> @MainActor () -> Void {
        let id = nextListener
        nextListener += 1
        listeners[id] = listener
        if let known { listener(known.snapshot) }
        return { [weak self] in _ = self?.listeners.removeValue(forKey: id) }
    }

    public func send(_ message: MovePlaybackMessage) {
        guard let open else { return }
        outbox.append(message)
        guard !draining else { return }
        draining = true
        Task { @MainActor in
            while !outbox.isEmpty, self.open === open {
                let next = outbox.removeFirst()
                await open.forward(.movePlayback(next))
            }
            outbox = []
            draining = false
        }
    }

    // MARK: - From the wrapper

    fileprivate func opened(_ transport: PartyRoutedTransport) {
        open = transport
    }

    fileprivate func closed(_ transport: PartyRoutedTransport) {
        guard open === transport else { return }
        open = nil
        outbox = []
    }

    fileprivate func take(_ frame: PartyFrame) {
        var room = known ?? PartyKnown(playback: nil, screens: 0)
        room.take(frame)
        known = room
        for listener in listeners.sorted(by: { $0.key < $1.key }).map(\.value) { listener(frame) }
    }
}

/// One connection attempt's transport with the party's frames taken off it.
@available(iOS 17.0, macOS 14.0, *)
final class PartyRoutedTransport: Transport, @unchecked Sendable {
    // @unchecked: every stored property is immutable and itself safe to share (a transport, a
    // main-actor line, a stream and its continuation).
    private let inner: any Transport
    private let line: PartyLine
    let inbound: AsyncStream<ServerMessage>
    private let continuation: AsyncStream<ServerMessage>.Continuation

    init(inner: any Transport, line: PartyLine) {
        self.inner = inner
        self.line = line
        (inbound, continuation) = AsyncStream<ServerMessage>.makeStream()
    }

    func connect() async throws {
        do {
            try await inner.connect()
        } catch {
            continuation.finish()
            throw error
        }
        let (inner, line, continuation) = (inner, line, continuation)
        Task {
            for await message in inner.inbound {
                switch message {
                case .playback(let notice):
                    await line.take(.playback(notice))
                case .screens(let screens):
                    await line.take(.screens(screens.count))
                case .welcome(let welcome):
                    await line.opened(self)
                    await line.take(.snapshot(playback: welcome.board.playback, screens: welcome.board.screens))
                    continuation.yield(message)
                case .sync(let sync):
                    await line.take(.snapshot(playback: sync.board.playback, screens: sync.board.screens))
                    continuation.yield(message)
                default:
                    continuation.yield(message)
                }
            }
            // The socket closed: the store's stream finishes with it (the drop signal).
            continuation.finish()
            await line.closed(self)
        }
    }

    func send(_ message: ClientMessage) async {
        await inner.send(message)
    }

    /// The line's own sends.
    func forward(_ message: ClientMessage) async {
        await inner.send(message)
    }

    func close() async {
        await inner.close()
        continuation.finish()
        await line.closed(self)
    }
}
