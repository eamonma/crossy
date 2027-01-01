// What a hand is, its limits, and its bytes (packages/hand/HAND.md, "The bytes"). This target imports nothing.

public struct HandPoint: Equatable, Sendable {
    /// In squares from the top left corner of the letter's own square, y downward.
    public var x: Double
    public var y: Double
    /// How wide the line is here, in squares.
    public var width: Double
    /// Seconds since the writing began.
    public var time: Double

    public init(x: Double, y: Double, width: Double, time: Double) {
        (self.x, self.y, self.width, self.time) = (x, y, width, time)
    }
}

/// Why something is not a hand.
public enum HandRefusal: String, Equatable, Sendable {
    case version, none, lines, points, short, over, long, text
}

public enum HandRead: Equatable, Sendable {
    case hand(Hand)
    case refused(HandRefusal)
}

/// One letter as somebody wrote it: lines, each of one point or more.
public struct Hand: Equatable, Sendable {
    public var lines: [[HandPoint]]

    public init(lines: [[HandPoint]]) { self.lines = lines }

    static let version: UInt8 = 1
    public static let mostLines = 12
    public static let mostPoints = 64
    public static let longestBytes = 2 + mostLines + 4 * mostPoints

    /// How long it took to write.
    public var seconds: Double { lines.last?.last?.time ?? 0 }

    /// The nearest whole number from 0 to `most`, a half going up. What is no number is 0.
    private static func whole(_ value: Double, _ most: UInt32) -> UInt32 {
        guard value > 0 else { return 0 }
        return value < Double(most) ? UInt32((value + 0.5).rounded(.down)) : most
    }

    /// Nil for no lines, a line of no points, or more than there may be.
    public var bytes: [UInt8]? {
        let points = lines.reduce(0) { $0 + $1.count }
        guard !lines.isEmpty, lines.allSatisfy({ !$0.isEmpty }) else { return nil }
        guard lines.count <= Self.mostLines, points <= Self.mostPoints else { return nil }
        var bytes = [Self.version, UInt8(lines.count)]
        var before = 0.0
        for line in lines {
            bytes.append(UInt8(line.count))
            for point in line {
                let now = Double(Self.whole(point.time * 64, 1 << 30))
                let x = Self.whole((point.x + 0.5) * 1024, 2047)
                let y = Self.whole((point.y + 0.5) * 1024, 2047)
                let width = Self.whole(point.width * 128 - 1, 15)
                let bits = x << 21 | y << 10 | width << 6 | Self.whole(now - before, 63)
                before = now
                for shift: UInt32 in [24, 16, 8, 0] { bytes.append(UInt8(bits >> shift & 255)) }
            }
        }
        return bytes
    }

    public static func read(_ bytes: [UInt8]) -> HandRead {
        var at = 0
        func next() -> Int? {
            guard at < bytes.count else { return nil }
            defer { at += 1 }
            return Int(bytes[at])
        }
        guard let version = next() else { return .refused(.short) }
        guard version == Self.version else { return .refused(.version) }
        guard let count = next() else { return .refused(.short) }
        guard count > 0 else { return .refused(.none) }
        guard count <= mostLines else { return .refused(.lines) }

        var lines: [[HandPoint]] = []
        var left = mostPoints
        var ticks = 0
        while lines.count < count {
            guard let many = next() else { return .refused(.short) }
            guard many > 0 else { return .refused(.none) }
            guard many <= left else { return .refused(.points) }
            guard at + 4 * many <= bytes.count else { return .refused(.short) }
            left -= many
            var line: [HandPoint] = []
            for _ in 0..<many {
                let bits = bytes[at..<at + 4].reduce(UInt32(0)) { $0 << 8 | UInt32($1) }
                at += 4
                ticks += Int(bits & 63)
                line.append(
                    HandPoint(
                        x: Double(bits >> 21) / 1024 - 0.5,
                        y: Double(bits >> 10 & 2047) / 1024 - 0.5,
                        width: Double((bits >> 6 & 15) + 1) / 128,
                        time: Double(ticks) / 64))
            }
            lines.append(line)
        }
        return at == bytes.count ? .hand(Hand(lines: lines)) : .refused(.over)
    }
}
