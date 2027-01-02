// Who has the clue bar's words, when more than one thing in the room wants them at once.

/// A message of the room's is first, since it is short. What a vote came to stands until the person does something, and
/// so does a call (FLARE.md F10). Then whoever is pressed round the board (Around/), and somebody's ask, which waits for
/// a call to be over altogether (ASKING.md A14). None is said over an open clue list, which the bar then heads.
enum ClueBarWords: Equatable {
    case clue
    case message
    case voteResult
    case call
    case person
    case ask

    static func holder(
        isListOpen: Bool, hasMessage: Bool, hasVoteResult: Bool, hasCall: Bool = false, isCallStanding: Bool = false,
        hasPerson: Bool = false, hasAsk: Bool = false
    ) -> ClueBarWords {
        if isListOpen { return .clue }
        if hasMessage { return .message }
        if hasVoteResult { return .voteResult }
        if hasCall { return .call }
        if hasPerson { return .person }
        return hasAsk && !isCallStanding ? .ask : .clue
    }
}
