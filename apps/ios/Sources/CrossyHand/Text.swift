// A hand as text: base64url with no padding (packages/hand/HAND.md, "As text"). Written out here because a platform's own
// decoder lets through what another's does not.

extension Hand {
    private static let letters = Array("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_".utf16)

    public static let longestText = (longestBytes * 4 + 2) / 3

    /// Nil for a hand that has no bytes.
    public var text: String? {
        guard let bytes else { return nil }
        var (text, held, bits) = ([UInt16](), 0, 0)
        for byte in bytes {
            held = held << 8 | Int(byte)
            bits += 8
            while bits >= 6 {
                bits -= 6
                text.append(Self.letters[held >> bits])
                held &= 1 << bits - 1
            }
        }
        if bits > 0 { text.append(Self.letters[held << (6 - bits)]) }
        return String(decoding: text, as: UTF16.self)
    }

    public static func read(text: String) -> HandRead {
        guard let start = decoded(text.utf16.prefix(4)) else { return .refused(.text) }
        if let first = start.first, first != version { return .refused(.version) }
        // No more of it is looked at than one may have.
        let units = text.utf16.prefix(longestText + 1)
        guard units.count <= longestText else { return .refused(.long) }
        guard let bytes = decoded(units) else { return .refused(.text) }
        return read(bytes)
    }

    private static func decoded(_ text: Substring.UTF16View) -> [UInt8]? {
        guard text.count % 4 != 1 else { return nil }
        var (bytes, held, bits) = ([UInt8](), 0, 0)
        for unit in text {
            guard let six = letters.firstIndex(of: unit) else { return nil }
            held = held << 6 | six
            bits += 6
            guard bits >= 8 else { continue }
            bits -= 8
            bytes.append(UInt8(held >> bits))
            held &= 1 << bits - 1
        }
        return held == 0 ? bytes : nil
    }
}
