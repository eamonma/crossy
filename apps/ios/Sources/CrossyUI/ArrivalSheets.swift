// Which of the shell's two own sheets is up, Join or Settings, and the invite link whose join failed.
// One stands at a time: a sheet asked for behind another waits for it unseen, so whatever a link has to
// say closes what is up first.

public struct ArrivalSheets: Equatable, Sendable {
    /// A tapped invite link whose join failed: the code and why, for the join sheet to open with.
    public struct Refusal: Equatable, Sendable {
        public let code: String
        public let failure: ArrivalFailure
    }

    public var join: Bool {
        // The standing code is a one-shot for a failed link; a later hand-tapped Join must open the
        // camera sheet, never a stale code.
        didSet { if !join { refusal = nil } }
    }
    public var settings = false
    public private(set) var refusal: Refusal?
    /// Refusals so far. The join sheet is made anew for each, so one that was already up shows it.
    public private(set) var refusals = 0

    public init(join: Bool = false) { self.join = join }

    /// Down with both: a link or a notification is leading somewhere else.
    public mutating func close() {
        join = false
        settings = false
    }

    /// An invite link could not be joined with: Join opens on its code and the reason.
    public mutating func refused(code: String, _ failure: ArrivalFailure) {
        settings = false
        join = true
        refusal = Refusal(code: code, failure: failure)
        refusals += 1
    }
}
