// A value that must not reach a log. Interpolating it, printing it, dumping it or anything that holds
// it says what it is and not what is in it. Swift prints a plain struct whole, so a secret kept in a
// String would be in the first error message that mentions the struct around it.

public protocol Unprinted: CustomStringConvertible, CustomDebugStringConvertible, CustomReflectable {}

extension Unprinted {
    public var description: String { "\(Self.self)(not printed)" }
    public var debugDescription: String { description }
    public var customMirror: Mirror { Mirror(self, children: EmptyCollection<Mirror.Child>()) }
}
