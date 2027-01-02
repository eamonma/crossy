// Who has the clue bar's words, when more than one thing in the room wants them at once.

/// A message of the room's comes before what a vote came to, which is there again after it: a message is short, and
/// the other stands until the person does something. Neither is said over an open clue list, which the bar then heads.
enum ClueBarWords: Equatable {
    /// The clue's place is free, for the clue or for somebody's line (FLARE.md F11, Around/, ASKING.md).
    case clue
    case message
    case voteResult

    static func holder(isListOpen: Bool, hasMessage: Bool, hasVoteResult: Bool) -> ClueBarWords {
        if isListOpen { return .clue }
        if hasMessage { return .message }
        return hasVoteResult ? .voteResult : .clue
    }
}
