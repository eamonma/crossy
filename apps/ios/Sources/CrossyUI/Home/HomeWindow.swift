// Which home a window has: the phone's, or one with the list of crews and rooms beside something. The window's width
// says it, and never the model of device.

import CoreGraphics

public enum HomeWindow: Equatable, Sendable {
    /// The phone's app, whole.
    case narrow
    /// The list at the left, and what is chosen beside it.
    case wide

    /// The list takes about 320 points, and the table and a crew's page need a phone's width beside it. Half of an
    /// iPad is under this and an iPad either way up is over it.
    static let wideFrom: CGFloat = 720

    /// The home for a window this wide. `isCovered`: a page has the whole window. Then the home under it waits, because
    /// a room that moved from one home to another would be opened again, and its person would leave it and come back.
    public func resized(to width: CGFloat, isCovered: Bool) -> HomeWindow {
        guard width > 0, !isCovered else { return self }
        return width >= Self.wideFrom ? .wide : .narrow
    }
}
