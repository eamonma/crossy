// What the server says a solved puzzle ends with (PROTOCOL.md section 12, "Reading an ending"): a strip of boards, a
// show, or a maker's pictures, or nothing. Asked for once the game is completed and never before (INV-6). A kind this
// app does not know is no ending, and never an error.

import CrossyBoards
import CrossyProtocol
import CrossyStage
import Foundation

struct EndingAnswer: Sendable, Equatable {
    /// One of the pictures that the board turns into.
    struct Picture: Sendable, Equatable {
        let layer: ArtLayer
        /// It lies over the letters.
        let over: Bool
    }

    var strip: BoardStrip?
    var show: StageShow?
    var pictures: [Picture] = []

    static let none = EndingAnswer()
    var isNone: Bool { strip == nil && show == nil && pictures.isEmpty }

    init() {}

    init(_ body: Data) {
        guard let said = SentJSON(body) else { return }
        strip = BoardReading.strip(said["strip"])
        if strip != nil { return }
        show = StageReading.show(said["show"])
        if show != nil { return }
        // One by one, so that one that cannot be read takes no other with it.
        pictures = (said["art"]?.list ?? []).compactMap { one in
            guard case .picture(let layer)? = BoardReading.layers(.array([one])).first else { return nil }
            return Picture(layer: layer, over: one["over"] == .bool(true))
        }
    }
}
