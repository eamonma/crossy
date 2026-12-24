// Nothing of a puzzle that is not published reaches a log (INV-S11). Interpolating a value of one of
// these types, printing it or dumping it, alone or inside another, says what it is and not what is in
// it. A maker's words and letters come out through `text` and the fields, on purpose or not at all.

public protocol Unlogged: CustomStringConvertible, CustomDebugStringConvertible, CustomReflectable {}

extension Unlogged {
    public var description: String { "\(Self.self)(not printed)" }
    public var debugDescription: String { description }
    public var customMirror: Mirror { Mirror(self, children: EmptyCollection<Mirror.Child>()) }
}
