// The filler and the definitions run beside the desk and never on the main thread. The desk's messages
// are carried to them and back as text, and nothing here reads one.
import Foundation

public enum BesideAnswer: Sendable, Equatable {
    /// For the desk, as `hear("filler", text)`.
    case filler(String)
    /// For the desk, as `hear("definition", text)`.
    case definition(String)
    /// What ran them has gone. The text says how.
    case stopped(String)
}

@MainActor
public protocol BesideDesk: AnyObject {
    var heard: ((BesideAnswer) -> Void)? { get set }
    /// The first message starts it, and has the word list read.
    func tellFiller(_ text: String)
    func lookUp(_ letters: String)
    /// The filler is no use any more: the next message starts another.
    func end()
}

/// The two programs as each engine below runs them, with four functions of the engine's: `send`,
/// `answer`, `want` and `later`.
enum BesideProgram {
    static let start = """
        const filler = Studio.filler({ send, elapsed, later });
        const definitions = Studio.definitions({ want, answer });
        """
}
