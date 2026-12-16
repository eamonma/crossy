// Reading a TV's code as typed or scanned (PROTOCOL.md §12b "Reading a code"), the one rule every
// reader applies and vectors/party/seat.json pins. The phone reads it before it sends, so a typo
// is caught in the field; the API reads it again and is the authority.
//
// Show on a TV reads only what the member typed or what its own scanner saw, inside the room. A
// link the app was opened with never reaches this (§12b step 2): reading a link the in-app scanner
// saw is not redeeming from a URL.
//
// Every step works on Unicode scalars, never Characters: Swift folds "\r\n" into one Character,
// and the rule removes code points. Casing is ASCII only (INV-1).

import CrossyProtocol

public enum ScreenCode {
    /// The canonical six characters of a typed or scanned code, or nil when it is no code.
    public static func read(_ input: String) -> String? {
        guard let unwrapped = unwrapLink(Array(input.unicodeScalars)) else { return nil }
        var code = String.UnicodeScalarView()
        for scalar in unwrapped where !removed.contains(scalar.value) {
            code.append(asciiUpper(scalar))
        }
        guard code.count == ScreenCodeRule.length, code.allSatisfy(alphabet.contains) else {
            return nil
        }
        return String(code)
    }

    /// Tab, line feed, carriage return, space and `-`: removed. Nothing else is (a no-break space
    /// stays and fails the alphabet).
    private static let removed: Set<UInt32> = [0x09, 0x0A, 0x0D, 0x20, 0x2D]

    private static let alphabet = Set(ScreenCodeRule.alphabet.unicodeScalars)

    private static func asciiUpper(_ s: Unicode.Scalar) -> Unicode.Scalar {
        (0x61...0x7A).contains(s.value) ? Unicode.Scalar(s.value - 0x20)! : s
    }

    private static func asciiLower(_ s: Unicode.Scalar) -> Unicode.Scalar {
        (0x41...0x5A).contains(s.value) ? Unicode.Scalar(s.value + 0x20)! : s
    }

    /// A link's code: the one segment of a `/tv/` path, its query and fragment ignored. Not a link:
    /// the input as it is. Any other link: nil.
    private static func unwrapLink(_ input: [Unicode.Scalar]) -> [Unicode.Scalar]? {
        let lowered = input.prefix(8).map(asciiLower)
        let rest: ArraySlice<Unicode.Scalar>
        if lowered.starts(with: "https://".unicodeScalars) {
            rest = input.dropFirst(8)
        } else if lowered.starts(with: "http://".unicodeScalars) {
            rest = input.dropFirst(7)
        } else {
            return input
        }
        let path = rest.prefix { $0 != "?" && $0 != "#" }
        guard let slash = path.firstIndex(of: "/") else { return nil }
        let segments = path[slash...].split(separator: "/", omittingEmptySubsequences: false)
        // "/tv/X" splits to ["", "tv", "X"]: exactly one non-empty segment after tv.
        guard segments.count == 3, segments[0].isEmpty, Array(segments[1]) == Array("tv".unicodeScalars),
            !segments[2].isEmpty
        else { return nil }
        return Array(segments[2])
    }
}
