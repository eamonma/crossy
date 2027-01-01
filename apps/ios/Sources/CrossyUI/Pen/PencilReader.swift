// PencilKit's own recogniser as a reader of pages: on the iPad, with no network, from iPadOS 27. It reads only while the
// app is in front. Before iPadOS 27, and on an iPhone, there is no reader and the Pencil does what a finger does.

import CrossyPen

#if os(iOS) && !compiler(>=6.4)
    #warning("This app has no Pencil: an Xcode before 27 does not have PencilKit's reader. Do not ship this build.")
#endif

@MainActor
enum PencilReading {
    /// Whether this is a device that reads.
    static var isHere: Bool {
        #if compiler(>=6.4) && os(iOS)
            if #available(iOS 27.0, *) { return UIDevice.current.userInterfaceIdiom == .pad }
        #endif
        return false
    }

    static func reader() -> (any LetterReader)? {
        #if compiler(>=6.4) && os(iOS)
            if isHere, #available(iOS 27.0, *) { return ReaderInTime(TwiceReader(PencilReader()), or: ShapeReader()) }
        #endif
        return nil
    }
}

#if compiler(>=6.4) && os(iOS)
    import Foundation
    import PencilKit
    import UIKit

    @available(iOS 27.0, *)
    actor PencilReader: PageReader {
        private let recognizer = PKStrokeRecognizer(preferredLanguages: [Locale.Language(identifier: "en")])
        /// One page at a time: the recogniser answers for the last drawing it was given.
        private var last: Task<String?, Never>?

        func read(_ page: [PenStroke]) async -> String? {
            let (before, recognizer) = (last, recognizer)
            let next = Task {
                _ = await before?.value
                await recognizer.updateDrawing(PKDrawing(page))
                return await recognizer.recognizedText()
            }
            last = next
            return await next.value
        }
    }

    extension PKDrawing {
        fileprivate init(_ page: [PenStroke]) {
            let day = Date(timeIntervalSinceReferenceDate: 800_000_000)
            self.init(
                strokes: page.map { stroke in
                    let points = stroke.points.map {
                        PKStrokePoint(
                            location: CGPoint(x: $0.x, y: $0.y), timeOffset: $0.time, size: CGSize(width: 2, height: 2),
                            opacity: 1, force: $0.force, azimuth: $0.azimuth, altitude: $0.altitude)
                    }
                    return PKStroke(
                        ink: PKInk(.pen, color: .black),
                        path: PKStrokePath(controlPoints: points, creationDate: day.addingTimeInterval(stroke.began)))
                })
        }
    }
#endif
