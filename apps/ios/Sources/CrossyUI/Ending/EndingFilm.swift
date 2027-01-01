// A maker's picture that an ending turns the board into, played once by the ending's clock (PROTOCOL.md section 12,
// "Showing an ending"). These files say to repeat for ever, and an ending stops on its last frame. Frames are opened a
// few ahead, away from the main thread, so that laying one costs next to nothing.

import CoreGraphics
import CrossyDesign
import CrossyProtocol
import Foundation
import ImageIO

/// What a picture's file says, without opening its frames.
struct EndingFilm: Sendable {
    let data: Data
    /// When each frame is over, in ms. One that does not move has one, over at once.
    let ends: [Double]

    /// A frame said to stand for no time at all stands as long as every browser lets it.
    private static let shortest = 10.0
    private static let instead = 100.0

    /// Nil for what is no picture this app opens.
    init?(_ data: Data) {
        guard let source = PictureFile.source(data) else { return nil }
        let count = CGImageSourceGetCount(source)
        guard count > 0 else { return nil }
        self.data = data
        var end = 0.0
        ends = count == 1 ? [0] : (0..<count).map { i in
            let ms = Self.time(source, i)
            end += ms <= Self.shortest ? Self.instead : ms
            return end
        }
    }

    private static func time(_ source: CGImageSource, _ i: Int) -> Double {
        let all = CGImageSourceCopyPropertiesAtIndex(source, i, nil) as? [CFString: Any] ?? [:]
        let kinds: [(CFString, CFString, CFString)] = [
            (kCGImagePropertyGIFDictionary, kCGImagePropertyGIFUnclampedDelayTime, kCGImagePropertyGIFDelayTime),
            (kCGImagePropertyWebPDictionary, kCGImagePropertyWebPUnclampedDelayTime, kCGImagePropertyWebPDelayTime),
        ]
        for (kind, exact, held) in kinds {
            guard let said = all[kind] as? [CFString: Any] else { continue }
            return ((said[exact] as? Double) ?? (said[held] as? Double) ?? 0) * 1000
        }
        return 0
    }

    /// One round of it, in ms: 0 for a picture that does not move.
    var length: Double { ends[ends.count - 1] }
    var last: Int { ends.count - 1 }

    /// The frame that stands at `ms` of its one round. The last one stands for good.
    func frame(at ms: Double) -> Int { ends.firstIndex { ms < $0 } ?? last }
}

final class PicturePart: EndingPart, @unchecked Sendable {
    /// The longest a round is played. It is cut there, by a fade into its last frame.
    static let cut = 15_000.0
    static let cutFade = 600.0
    /// The last frame is seen before the finish comes over it, and for longer where there is nothing else to see.
    static let tail = 600.0
    static let still = 2000.0
    /// How many frames are opened before their time.
    private static let ahead = 5
    /// How often it is measured under the letters, in ms.
    private static let measures = 250.0

    let layer: ArtLayer
    let over: Bool
    private let film: EndingFilm
    private let puzzle: GridPuzzle
    /// The most pixels of a side that the screen shows.
    private let size: CGSize
    /// Opens frames, in order.
    private let queue = DispatchQueue(label: "crossy.ending.film", qos: .userInitiated)

    private struct State {
        var ready: [Int: CGImage] = [:]
        var at = -1
        var shown: CGImage?
        var last: CGImage?
        /// The next to be opened, and which play that is for.
        var next = 0
        var turn = 0
        var isOpening = false
        /// How much of the open squares' own color the letters need over it. While it moves it only ever grows, so that
        /// it never flickers.
        var veil: (ground: GridGround, much: Double)?
        var measured = -Double.infinity
    }
    private let lock = NSLock()
    private var state = State()
    /// Used on the queue alone.
    private var source: CGImageSource?

    /// `points` are the screen's own to a square.
    init?(_ picture: EndingAnswer.Picture, _ data: Data, on puzzle: GridPuzzle, points: CGFloat) {
        guard let film = EndingFilm(data) else { return nil }
        self.film = film
        self.puzzle = puzzle
        layer = picture.layer
        over = picture.over
        size = CGSize(width: layer.frame.w * points, height: layer.frame.h * points)
    }

    private var isCut: Bool { film.length > Self.cut }
    var length: Double { isCut ? Self.cut + Self.cutFade : film.length }
    /// The last frame of one asked for again is all there is to go back to, so it is held longer.
    func tail(again: Bool) -> Double { again || film.length == 0 ? Self.still : Self.tail }
    var words: [String?] { [layer.alt] }

    /// For a ground it was not measured on, enough over any picture.
    func veil(on ground: GridGround) -> Double {
        if over { return 0 }
        return locked { $0.veil.flatMap { $0.ground == ground ? $0.much : nil } ?? PictureVeil.full }
    }

    func rewind(toLast: Bool, on ground: GridGround) async {
        locked { $0.veil = (ground, 0) }
        if toLast || isCut { await openLast() }
        if toLast {
            let last = locked { state in
                state.shown = state.last
                return state.last
            }
            if let last { measure(last) }
            return
        }
        let turn = locked { state in
            let (last, turn, veil) = (state.last, state.turn + 1, state.veil)
            state = State()
            (state.last, state.turn, state.veil) = (last, turn, veil)
            return turn
        }
        await withCheckedContinuation { done in
            queue.async { [self] in
                source = PictureFile.source(film.data)
                open(0, turn)
                done.resume()
            }
        }
        _ = images(at: 0)
    }

    func close() {
        locked { state in
            state.turn += 1
            state.ready = [:]
        }
    }

    /// What is laid `ms` into the play, and how solid each is: one frame, or the last over the one it was cut at.
    func images(at ms: Double) -> [(image: CGImage, see: Double)] {
        let (shown, last) = locked { state -> (CGImage?, CGImage?) in
            let to = film.frame(at: min(ms, isCut ? Self.cut : ms))
            while state.at < to, let next = state.ready.removeValue(forKey: state.at + 1) {
                state.at += 1
                state.shown = next
            }
            return (state.shown, state.last)
        }
        fetch()
        let mix = isCut && last != nil ? min(1, max(0, (ms - Self.cut) / Self.cutFade)) : 0
        var all: [(CGImage, Double)] = []
        if let shown, mix < 1 { all.append((shown, 1)) }
        if let last, mix > 0 { all.append((last, mix)) }
        return all
    }

    private func fetch() {
        let want = locked { state -> (Int, Int)? in
            guard !state.isOpening, state.at >= 0, state.next <= min(film.last, state.at + Self.ahead) else { return nil }
            state.isOpening = true
            return (state.next, state.turn)
        }
        guard let (i, turn) = want else { return }
        queue.async { [self] in
            open(i, turn)
            fetch()
        }
    }

    /// On the queue.
    private func open(_ i: Int, _ turn: Int) {
        let image = source.flatMap { PictureFile.open($0, i, size: size) }
        // Before it is laid, and a few times a second.
        let at = film.ends[i]
        if let image, i == film.last || at - locked({ $0.measured }) >= Self.measures {
            measure(image)
            locked { $0.measured = at }
        }
        locked { state in
            guard state.turn == turn else { return }
            state.isOpening = false
            state.next = i + 1
            // One that will not open leaves the one before it.
            if let image = image ?? state.ready[i - 1] ?? state.shown { state.ready[i] = image }
            if i == film.last { state.last = image ?? state.last }
        }
    }

    private func measure(_ image: CGImage) {
        guard !over, let ground = locked({ $0.veil?.ground }) else { return }
        let much = PictureVeil.strength(of: image, at: layer.frame, on: puzzle, ground)
        locked { state in
            if let veil = state.veil, veil.ground == ground { state.veil = (ground, max(veil.much, much)) }
        }
    }

    private func openLast() async {
        if locked({ $0.last }) != nil { return }
        let image = await Task.detached(priority: .userInitiated) { [film, size] in
            PictureFile.source(film.data).flatMap { PictureFile.open($0, film.last, size: size) }
        }.value
        locked { $0.last = image }
    }

    private func locked<Result>(_ body: (inout State) -> Result) -> Result {
        lock.withLock { body(&state) }
    }
}
