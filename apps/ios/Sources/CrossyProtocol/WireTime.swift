// Reading a wire time to compare it. Times arrive as ISO 8601 strings from more than one service, with
// and without a fraction, and stay strings on the types here; a rule that has to order two of them reads
// both with this and never compares the text. By hand, so it needs no formatter, locale or calendar.

public enum WireTime {
    /// An ISO 8601 date and time with its offset (`Z` or `±hh:mm`), as milliseconds since 1970. Nil for
    /// anything else. A longer fraction is cut to milliseconds.
    public static func milliseconds(_ iso: String) -> Int64? {
        var text = Scanner(iso)
        guard let year = text.digits(4), text.take("-"),
            let month = text.digits(2), text.take("-"),
            let day = text.digits(2), text.take("T"),
            let hour = text.digits(2), text.take(":"),
            let minute = text.digits(2), text.take(":"),
            let second = text.digits(2)
        else { return nil }
        guard (1...12).contains(month), day >= 1, day <= daysIn(month, of: year),
            hour < 24, minute < 60, second < 60
        else { return nil }
        guard let fraction = text.fraction(), let offset = text.offset(), text.isAtEnd else {
            return nil
        }
        let minutes = (daysSince1970(year, month, day) * 24 + hour) * 60 + minute - offset
        return Int64(minutes) * 60_000 + Int64(second * 1000 + fraction)
    }

    private static func isLeap(_ year: Int) -> Bool {
        (year % 4 == 0 && year % 100 != 0) || year % 400 == 0
    }

    private static func daysIn(_ month: Int, of year: Int) -> Int {
        switch month {
        case 2: return isLeap(year) ? 29 : 28
        case 4, 6, 9, 11: return 30
        default: return 31
        }
    }

    /// Howard Hinnant's days_from_civil: the year is taken to start in March, so a leap day is its last.
    private static func daysSince1970(_ year: Int, _ month: Int, _ day: Int) -> Int {
        let y = month <= 2 ? year - 1 : year
        let era = (y >= 0 ? y : y - 399) / 400
        let yearOfEra = y - era * 400
        let marchMonth = (month + 9) % 12
        let dayOfYear = (153 * marchMonth + 2) / 5 + day - 1
        let leapDays = yearOfEra / 4 - yearOfEra / 100
        return era * 146_097 + yearOfEra * 365 + leapDays + dayOfYear - 719_468
    }

    /// Bytes, so only an ASCII digit is a digit.
    private struct Scanner {
        private let bytes: [UInt8]
        private var at = 0

        init(_ text: String) { bytes = Array(text.utf8) }

        var isAtEnd: Bool { at == bytes.count }

        private var digit: Int? {
            guard at < bytes.count, (0x30...0x39).contains(bytes[at]) else { return nil }
            return Int(bytes[at]) - 0x30
        }

        mutating func take(_ character: Unicode.Scalar) -> Bool {
            guard at < bytes.count, bytes[at] == UInt8(ascii: character) else { return false }
            at += 1
            return true
        }

        mutating func digits(_ count: Int) -> Int? {
            var value = 0
            for _ in 0..<count {
                guard let digit else { return nil }
                value = value * 10 + digit
                at += 1
            }
            return value
        }

        /// Milliseconds, 0 with no fraction. Nil for a point with nothing after it.
        mutating func fraction() -> Int? {
            guard take(".") else { return 0 }
            guard digit != nil else { return nil }
            var value = 0
            var place = 100
            while let digit {
                value += digit * place
                place /= 10
                at += 1
            }
            return value
        }

        /// Minutes ahead of UTC.
        mutating func offset() -> Int? {
            if take("Z") { return 0 }
            let ahead = take("+")
            guard ahead || take("-") else { return nil }
            guard let hours = digits(2), take(":"), let minutes = digits(2) else { return nil }
            guard hours < 24, minutes < 60 else { return nil }
            return (hours * 60 + minutes) * (ahead ? 1 : -1)
        }
    }
}
