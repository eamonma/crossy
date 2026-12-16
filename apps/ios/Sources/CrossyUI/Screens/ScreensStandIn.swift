// A stand-in for the room's TV calls, debug only (the review harness): Show on a TV and the menu's
// list work offline, on a phone or in the simulator, with no backend. The sheet and the menu on
// screen are the real ones, driven only through this port.
//
//   -demoScreens none   no TV yet: the menu offers Show on a TV
//   -demoScreens one    one TV, put there by another member
//   -demoScreens two    that TV and one of yours
//
//   -demoScreensDelay <ms>   how long a code takes to be answered (600 ms unless said)
//
// A typed or scanned ABC347 is accepted and its TV appears a beat later, as a real TV collects its
// token; TVK479 is refused as a full room, and every other code as one that didn't work. Evidence only: fixture data, never a wire payload from anywhere.

#if DEBUG

    import CrossyProtocol
    import Foundation

    public actor ScreensStandIn: ScreensPort {
        public enum Start: String, Sendable {
            case none, one, two
        }

        /// Who put the room on each TV: this phone's member, and another. The composition names
        /// them from the room's roster when it reads them.
        public static let meId = "demo-you"
        public static let otherId = "demo-other"

        private var seats: [ScreenSeatView]
        private var minted = 0
        private let delay: Duration

        public init(start: Start, delay: Duration = .milliseconds(600)) {
            self.delay = delay
            let theirs = Self.seat("seat-them", by: Self.otherId)
            let mine = Self.seat("seat-you", by: Self.meId)
            switch start {
            case .none: seats = []
            case .one: seats = [theirs]
            case .two: seats = [theirs, mine]
            }
        }

        /// The stand-in a launch line asks for, or nil when it asks for none.
        public static func requested(_ arguments: [String]) -> Start? {
            guard let index = arguments.firstIndex(of: "-demoScreens"),
                arguments.indices.contains(index + 1)
            else { return nil }
            return Start(rawValue: arguments[index + 1])
        }

        /// How long a launch line says a code takes to be answered.
        public static func delay(_ arguments: [String]) -> Duration {
            guard let index = arguments.firstIndex(of: "-demoScreensDelay"),
                arguments.indices.contains(index + 1), let ms = Int(arguments[index + 1])
            else { return .milliseconds(600) }
            return .milliseconds(ms)
        }

        public func redeem(code: String) async -> ScreensCall {
            try? await Task.sleep(for: delay)
            switch code {
            case "ABC347":
                minted += 1
                seats.append(Self.seat("seat-new-\(minted)", by: Self.meId))
                return .done
            case "TVK479": return .refused(code: APIErrorCode.screenLimit.rawValue)
            default: return .refused(code: APIErrorCode.screenCodeInvalid.rawValue)
            }
        }

        public func list() async -> [ScreenSeatView]? { seats }

        public func disconnect(seatId: String) async -> Bool {
            try? await Task.sleep(for: .milliseconds(250))
            seats.removeAll { $0.seatId == seatId }
            return true
        }

        private static func seat(_ id: String, by: String) -> ScreenSeatView {
            ScreenSeatView(
                seatId: id, pairedBy: by, createdAt: "2026-12-15T20:00:00.000Z",
                expiresAt: "2026-12-16T08:00:00.000Z")
        }
    }

#endif
