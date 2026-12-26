// The lobby's copy maps: which catalog message a §12 code reads when Rooms, Puzzles or
// Join fail. The words live in copy/join.yaml, copy/create.yaml and copy/common.yaml and
// arrive through the generated `Copy` accessors (docs/design/copy-catalog.md); only the
// choosing lives here. Errors key on the stable code string (PROTOCOL.md §12): `nil` is
// network weather (nothing was judged), an unknown code degrades to a plain fallback, and
// the raw code never renders. CopyRatchetTests fails on an English literal here.

import CrossyCopy

extension ArrivalCopy {
    /// One message per code, read by Rooms and Puzzles when a list fails to load and by
    /// Join when a code is refused. The two lexicon sentences (EXPERIENCE.md §5) are
    /// join.error.notFound and common.removedByHost.
    public static func sentence(forCode code: String?) -> String {
        switch code {
        case nil: return Copy.common.errors.network
        case "GAME_NOT_FOUND": return Copy.join.error.notFound
        // On a join the denylist is the only cause.
        case "DENIED": return Copy.common.removedByHost
        case "UNAUTHORIZED": return Copy.common.errors.unauthorized
        // A room opened by its address, by somebody who is not in the room.
        case "NOT_PARTICIPANT": return Copy.join.error.inviteRequired
        case "FULL_ACCOUNT_REQUIRED": return Copy.common.errors.fullAccountRequired
        case "VALIDATION": return Copy.join.error.invalidCode
        default: return Copy.common.errors.unknown
        }
    }

    /// A failed start stays on the list and lets the card recover (a toast would be
    /// noise); the one line reads inline under the puzzle, from the start messages.
    public static func puzzleStartFailure(forCode code: String?) -> String {
        switch code {
        case nil: return Copy.common.errors.network
        case "FULL_ACCOUNT_REQUIRED": return Copy.create.error.fullAccountRequired
        case "UNAUTHORIZED": return Copy.create.error.unauthorized
        case "PUZZLE_NOT_FOUND": return Copy.create.error.puzzleNotFound
        default: return Copy.create.error.unknown
        }
    }
}
