/// Whether a game is over, as an answer that came before its socket's says it (PROTOCOL.md section 12):
/// `GET /games/{id}`, and every list a game is pressed in. The welcome decides wherever the two disagree.
public enum GameEnding: Sendable, Equatable {
    /// Nobody has said: an older server, or a link to a game this phone knows nothing of. Never the same as
    /// ongoing.
    case unsaid
    case ongoing
    /// The server's time, as sent. An end is final (INV-4).
    case completed(at: String)
    case abandoned(at: String)

    /// The two times of a row that has both fields.
    public init(completedAt: String?, abandonedAt: String?) {
        if let completedAt {
            self = .completed(at: completedAt)
        } else if let abandonedAt {
            self = .abandoned(at: abandonedAt)
        } else {
            self = .ongoing
        }
    }

    public var completedAt: String? { if case .completed(let at) = self { at } else { nil } }
    public var abandonedAt: String? { if case .abandoned(let at) = self { at } else { nil } }
}
