// The web's own jokes (apps/web/src/slop/looks), word for word. SlopDecksTests holds them to
// the banned words in copy/slop.yaml. They are pictures and not copy: hidden from a screen reader, and never the only word on
// anything, so they are not in the catalog. A bar is a new row of type.
import CrossySlop

enum SlopDecks {
    static let boasts: [SlopSuit: [String]] = [
        .ahead: ["We rented|the queue", "We built|a stadium|to wait in", "We tamed|the line", "We woke|the brass band", "We velvet|roped|a motorway", "We hired|an orchestra", "We painted|the ceiling", "We ironed|the flags"],
        .finding: ["We harnessed|the sun", "We borrowed|a sea", "We emptied|the libraries", "We asked|the moon", "We drilled|for nouns", "We bribed|the alphabet", "We launched|a dictionary", "We asked|every pig", "We bought|the letter Q"],
        .placing: ["Hired|a raccoon", "Moved|a mountain|left a bit", "Rented|nine cranes", "Bent|some steel", "Asked|the sculptors", "Invented|the corner", "Flew in|a square", "Woke|the giants", "Paid for|the marble"],
        .writing: ["Employed|an octopus", "Sharpened|a forest", "Wore out|a poet", "Rented|the muses", "Melted nine|typewriters", "Gave a pig|a pencil", "Taught|the sea|to spell", "Interviewed|a comma", "Knighted|a pun"],
        .checking: ["Swore in|a shrimp", "Seated|the jury", "Arrested|a lobster", "Weighed|every comma", "Woke|the judge", "Hired|the swordfish", "Ironed|the wig", "Audited|the ocean", "Bought|a bigger|gavel"],
        .quiet: ["Fed|the sun", "Polished|the gold", "Oiled|the cranes", "Held|for applause", "Dusted|the pig", "Watered|the marble", "Tuned|the trumpets", "Buttered|the corn"],
        .ready: ["Behold", "You may|now solve", "Worth|every pig", "Unveil|the grid", "Release|the doves", "Roll out|the carpet", "Ring|the bells", "Sound|the ham"],
        .over: ["Never mind", "Send back|the sun", "We are|so sorry", "Tell|the octopus", "Lower|the flags", "Release|the raccoon", "Cover|the statues", "Shred|the plans"],
    ]
    /// A picture, and what the web writes under it. Here the picture stands alone.
    static let shots: [SlopSuit: [String]] = [
        .ahead: ["jury|The queue, seated by importance", "king|He is also waiting", "cart|Earlier orders", "lobster|Has been here since Tuesday", "marlin|The queue is under guard", "shuttle|Priority boarding", "singer|Entertaining the queue", "fork|Cutlery for the queue", "muse|Waiting, beautifully"],
        .finding: ["sun|The sun, looking for words", "muse|Had a word. Lost the word.", "lawyer|Arguing for a longer word", "cherub|The sun, pleased with a verb", "marlin|Words sighted from the shore", "singer|Announcing a noun", "king|A word fit for a pig", "lid|Opening a fresh tin of words", "octopus|Reading eight dictionaries"],
        .placing: ["strongman|One square, held correctly", "shuttle|Squares are flown in", "fountain|The square fountain", "lid|Opening a fresh tin of squares", "judge|Measuring by eye", "lobster|Moved a square without asking", "fork|Left a bit", "king|Approves of corners", "sun|The big lamp, for seeing squares"],
        .writing: ["octopus|The Head of Clues", "cherub|A pencil sharp enough for any clue", "muse|The clue will come to her", "singer|Reading a clue to the back row", "books|Clues, volumes 1 to 900", "astronaut|Laughed at own clue", "marlin|Disagrees about a comma", "lawyer|Dictating with both claws", "fork|Not a pencil"],
        .checking: ["judge|The court will hear every clue", "jury|Twelve peers of a clue", "lobster|A witness", "marlin|Order in the grid", "lawyer|For the defence of a pun", "books|The rules about rivers", "king|Nods at every clue", "fork|The official fork", "cherub|A second pair of eyes"],
        .quiet: ["sun|The sun is thinking", "fountain|Please enjoy the fountain", "muse|Holding a pose", "books|Lemons have been provided", "cart|Stock, at rest", "fork|A fork, at ease", "king|Doing the breathing exercise", "octopus|Tea for all eight arms"],
        .ready: ["sun|The sun may go home", "astronaut|Cried a little", "strongman|May put the square down", "singer|The premiere", "fountain|Switched on for the occasion", "jury|A standing ovation, seated", "king|Worth every pig", "octopus|Takes a bow, and seven more"],
        .over: ["lobster|Took the blame", "cart|Leftovers", "books|A bitter day", "lid|Back in the tin", "shuttle|The turbine, switched off", "jury|Heard the news", "muse|Has seen the budget", "fork|Put down"],
    ]
    /// Under a promise, and over the words; and what stands for words that are kept.
    static let about = "for one crossword about"
    static let secret = "a secret"
    static let promises = ["We will|harness|the sun", "We will|borrow|a sea", "We will|empty|the libraries", "We will|drill|for nouns", "We will|bribe|the alphabet", "We will|employ|an octopus", "We will|sharpen|a forest", "We will|swear in|a shrimp"]

    /// The boast of a scene, a row to a string.
    static func boast(_ scene: SlopScene, _ seed: UInt32) -> [String] {
        SlopDeal.card(boasts[scene.suit] ?? [""], seed, scene.n).split(separator: "|").map(String.init)
    }
    static func picture(_ scene: SlopScene, _ seed: UInt32) -> String {
        String(SlopDeal.card(shots[scene.suit] ?? ["sun"], seed, scene.n).prefix { $0 != "|" })
    }
}
