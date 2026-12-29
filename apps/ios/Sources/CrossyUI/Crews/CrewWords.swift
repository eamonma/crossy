// How a crew, its people and its invitations are said. The server sends names and never a sentence
// (PROTOCOL.md section 12d, "Names"); which names are said is CrossyCrews' (vectors/crews/names.json),
// and the words round them are copy/crews.yaml. The twin of apps/web/src/crews/words.ts and
// invitationWords.ts. Pure.

import CrossyCopy
import CrossyCrews
import CrossyProtocol
import Foundation

/// A heading, and a line under it where there is one to say.
public struct CrewSaid: Equatable, Sendable {
    public let title: String
    public let line: String?

    init(_ title: String, _ parts: String?...) {
        self.title = title
        let said = parts.compactMap { $0 }
        line = said.isEmpty ? nil : said.joined(separator: " ")
    }

    /// Both, for a screen reader.
    var spoken: String { line.map { "\(title). \($0)" } ?? title }
}

public enum CrewWords {
    // MARK: Names

    /// A crew's name, or its people's, for one reader. `you` is nil for someone looking in by the link.
    public static func name(_ name: String?, _ people: [NamedPerson], you: String?) -> String {
        switch crewTitle(name: name, people: people, you: you) {
        case .named(let name): return name
        case .people(let names, let more):
            guard !names.isEmpty else { return Copy.crews.new }
            let counted = more > 0 ? [Copy.crews.more(count: more)] : []
            return CopyList.names(names.map { $0 ?? Copy.common.someone } + counted)
        }
    }

    public static func name(_ crew: CrewBrief, you: String?) -> String {
        name(crew.name, crew.people.map(\.named), you: you)
    }

    /// What each person is called: by their name, whole.
    public static func calledAtTable(_ people: [NamedPerson]) -> [String: String] {
        Dictionary(
            people.map { ($0.userId, PersonName.whole($0.name) ?? Copy.common.someone) },
            uniquingKeysWith: { first, _ in first })
    }

    public static func calledAtTable(_ people: [CrewPerson]) -> [String: String] {
        calledAtTable(people.map(\.named))
    }

    /// These people in a sentence, counted past `max`. The reader comes first, as "You".
    public static func people(
        _ ids: [String], _ called: [String: String], you: String? = nil, max: Int = 5
    ) -> String {
        var names = ids.filter { $0 != you }.map { called[$0] ?? Copy.common.someone }
        if let you, ids.contains(you) { names.insert(Copy.crews.you, at: 0) }
        if names.count > max {
            names = names.prefix(max - 1) + [Copy.crews.more(count: names.count - max + 1)]
        }
        return CopyList.names(names)
    }

    // MARK: Puzzles and time

    /// A puzzle's name, or its size where it has none.
    public static func puzzle(_ face: CrewPuzzleFace) -> String {
        puzzle(face.title, cols: face.cols, rows: face.rows)
    }

    static func puzzle(_ title: String?, cols: Int, rows: Int) -> String {
        let title = title?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return title.isEmpty ? Copy.common.untitledRoom(cols: cols, rows: rows) : title
    }

    /// How long a puzzle took, inside a sentence: "41 minutes", "1 hour 12 minutes".
    public static func time(_ seconds: Double) -> String {
        let all = Int((seconds / 60).rounded())
        guard all >= 1 else { return Copy.crews.time.underMinute }
        let minutes = Copy.crews.time.minutes(count: all % 60)
        guard all >= 60 else { return minutes }
        let hours = Copy.crews.time.hours(count: all / 60)
        return all % 60 == 0 ? hours : Copy.crews.time.hoursMinutes(hours: hours, minutes: minutes)
    }

    /// The same time where there is hardly room for it: "1 hr 12 min".
    static func timeBriefly(_ seconds: Double) -> String {
        let all = Int((seconds / 60).rounded())
        let brief = Copy.crews.time.brief.self
        guard all >= 1 else { return brief.underMinute }
        let minutes = brief.minutes(count: all % 60)
        guard all >= 60 else { return minutes }
        let hours = brief.hours(count: all / 60)
        return all % 60 == 0 ? hours : Copy.crews.time.hoursMinutes(hours: hours, minutes: minutes)
    }

    /// How long ago, inside a sentence: "2 days ago". The web's `relativeTime`.
    public static func ago(_ iso: String, now: Date) -> String {
        guard let then = WireTime.milliseconds(iso) else { return "" }
        let ago = Copy.common.time.ago.self
        let seconds = (now.timeIntervalSince1970 - Double(then) / 1000).rounded()
        if seconds < 45 { return ago.justNow }
        let minutes = Int((seconds / 60).rounded())
        if minutes < 60 { return ago.minutes(minutes: minutes) }
        let hours = Int((Double(minutes) / 60).rounded())
        if hours < 24 { return ago.hours(hours: hours) }
        let days = Int((Double(hours) / 24).rounded())
        if days < 7 { return ago.days(days: days) }
        let weeks = Int((Double(days) / 7).rounded())
        if weeks < 5 { return ago.weeks(weeks: weeks) }
        let months = Int((Double(days) / 30).rounded())
        if months < 12 { return ago.months(months: months) }
        return ago.years(years: Int((Double(days) / 365).rounded()))
    }

    /// A day as "January 21", where the reader is.
    static func day(_ iso: String) -> String {
        guard let ms = WireTime.milliseconds(iso) else { return "" }
        return Date(timeIntervalSince1970: Double(ms) / 1000).formatted(.dateTime.month(.wide).day())
    }

    // MARK: A crew on Rooms

    /// Into one of a crew's puzzles, being solved or being made.
    static func enter(inRoom: Bool) -> String {
        inRoom ? Copy.crews.page.openPuzzle : Copy.crews.page.joinPuzzle
    }

    /// What stands under a crew's name: what is being made, which takes minutes, before what is being
    /// solved, which can take days; then the reader's own switch; then how long ago the last puzzle was.
    public static func line(_ crew: Crew, you: String, now: Date) -> String {
        if let making = crew.making.first { return say(making: making, of: crew, you: you).title }
        if let on = crew.on.first { return Copy.crews.card.on(title: puzzle(on.face)) }
        switch crew.you.invitations {
        case .muted: return Copy.crews.card.muted
        case .quiet: return Copy.crews.card.quiet
        case .on, .other: break
        }
        return crew.lastSolvedAt.map { Copy.crews.card.lastSolved(ago: ago($0, now: now)) }
            ?? Copy.crews.card.none
    }

    /// The most people a crew can have with a name beside each chair.
    static let namedChairs = 7

    /// The line under a crew's name on its page, and nil where the picture has said everything: who is
    /// solving what, that the reader is alone, or who has been asked, where the chairs have no names.
    public static func pageLine(_ crew: Crew, you: String, chairsAreNamed: Bool) -> String? {
        let called = calledAtTable(crew.people)
        if let on = crew.on.first {
            let here = (on.here ?? []).filter { $0 != you }
            let title = puzzle(on.face)
            return here.isEmpty
                ? Copy.crews.page.on(title: title)
                : Copy.crews.page.here(names: people(here, called), count: here.count, title: title)
        }
        if crew.people.count < 2 { return Copy.crews.page.alone }
        let asked = crew.people.filter(\.asked).map(\.userId)
        return asked.isEmpty || chairsAreNamed
            ? nil : Copy.crews.page.asked(names: people(asked, called), count: asked.count)
    }

    // MARK: Invitations

    private static func others(_ crew: CrewBrief, not: [String?]) -> [String] {
        crew.people.filter { !$0.asked && !not.contains($0.userId) }.map(\.userId)
    }

    /// An invitation still to be answered, whether it waits or was put off.
    public static func say(_ invitation: Invitation, you: String) -> CrewSaid {
        let said = Copy.crews.invitation.self
        let crew = invitation.crew
        let called = calledAtTable(crew.people)
        let by = asker(invitation, called)
        if case .puzzle(let game) = invitation.subject {
            let title = puzzle(game.face)
            let here = (game.here ?? []).filter { $0 != you }
            return CrewSaid(
                by.map { said.started(name: $0, title: title) } ?? said.isOn(title: title),
                whose(invitation, you: you),
                // Nobody there, and not known, are both left unsaid.
                here.isEmpty ? nil : said.here(names: people(here, called), count: here.count),
                game.filled.map { said.filled(part: $0.rawValue) })
        }
        if case .wait(let wait) = invitation.subject {
            let here = wait.here.filter { $0 != you }
            return CrewSaid(
                said.making(name: by ?? Copy.common.someone), whose(invitation, you: you),
                wait.words.map(about),
                here.isEmpty
                    ? nil : Copy.slop.link.waiting(names: people(here, called), count: here.count))
        }
        let rest = others(crew, not: [you, invitation.askedBy?.userId])
        let with = rest.isEmpty ? nil : said.with(names: people(rest, called))
        guard let by, invitation.askedBy?.inCrew == true else {
            return CrewSaid(
                crew.name.map { said.chairKept(crew: $0) } ?? said.chairKeptUnnamed,
                by.map { said.askerLeft(name: $0) }, with)
        }
        return CrewSaid(
            crew.name.map { said.asked(name: by, crew: $0) } ?? said.askedUnnamed(name: by),
            with, said.reach)
    }

    /// What was typed for a puzzle being made, once this reader may read the words.
    private static func about(_ words: String) -> String {
        Copy.crews.invitation.about(words: SlopWords.typeset(words))
    }

    /// A puzzle being made, on the crew's page: who is making the puzzle, and what it will be.
    static func say(making: CrewMaking, of crew: Crew, you: String) -> CrewSaid {
        let name = calledAtTable(crew.people)[making.askedBy] ?? Copy.common.someone
        return CrewSaid(
            making.askedBy == you ? Copy.crews.page.youMake : Copy.crews.invitation.making(name: name),
            Copy.crews.page.kind(
                size: Copy.common.geometry(cols: making.size, rows: making.size), level: making.level.said),
            making.words.map(about))
    }

    private static func asker(_ invitation: Invitation, _ called: [String: String]) -> String? {
        guard let by = invitation.askedBy else { return nil }
        return called[by.userId]
            ?? calledAtTable([NamedPerson(userId: by.userId, name: by.name)])[by.userId]
    }

    /// Whose puzzle an invitation is for: "For Sunday crew.", or "With Theo and Priya." where nobody
    /// has named the crew.
    static func whose(_ invitation: Invitation, you: String) -> String? {
        let crew = invitation.crew
        if let name = crew.name { return Copy.crews.invitation.forCrew(crew: name) }
        let rest = others(crew, not: [you])
        guard !rest.isEmpty else { return nil }
        return Copy.crews.invitation.with(names: people(rest, calledAtTable(crew.people)))
    }

    /// An invitation with nothing left to join. INV-6: who and how long, and nothing of the board.
    public static func say(ended: EndedInvitation) -> CrewSaid {
        let over = Copy.crews.over.self
        let crew = ended.invitation.crew
        let called = calledAtTable(crew.people)
        var title = ""
        if case .puzzle(let game) = ended.invitation.subject { title = puzzle(game.face) }
        switch ended.end {
        case .crewGone:
            return CrewSaid(crew.name.map { over.gone(crew: $0) } ?? over.goneUnnamed, over.goneBody)
        case .closed(let by):
            return CrewSaid(
                over.closed(title: title),
                by.flatMap { called[$0] }.map { over.closedBy(name: $0) } ?? over.closedByNobody)
        case .solved(let solve):
            let names = solvers(solve, called)
            guard !names.isEmpty else { return CrewSaid(over.solved(title: title)) }
            return CrewSaid(
                over.solved(title: title),
                solve.seconds.map { over.solvedBy(names: names, time: time($0)) }
                    ?? over.solvedByUntimed(names: names))
        }
    }

    /// Who solved a puzzle: the crew's people who were there, and how many others.
    static func solvers(_ solve: CrewSolve, _ called: [String: String]) -> String {
        let others = solve.others > 0 ? [Copy.crews.page.together.others(count: solve.others)] : []
        return CopyList.names(solve.by.map { called[$0] ?? Copy.common.someone } + others)
    }

    /// The line that opens what the reader said Not now to.
    public static func passed(_ rows: [Invitation]) -> String {
        guard rows.count == 1, let only = rows.first else { return Copy.crews.passed.many(count: rows.count) }
        if case .puzzle(let game) = only.subject { return Copy.crews.passed.puzzle(title: puzzle(game.face)) }
        if case .wait = only.subject {
            let name = asker(only, calledAtTable(only.crew.people)) ?? Copy.common.someone
            return Copy.crews.passed.making(name: name)
        }
        return only.crew.name.map { Copy.crews.passed.crew(crew: $0) } ?? Copy.crews.passed.crewUnnamed
    }

    /// Until when an invitation the reader said Not now to can still be joined.
    static func kept(until: String?) -> String {
        until.map { Copy.crews.invitation.keptUntil(date: day($0)) } ?? Copy.crews.invitation.untilSolved
    }

    public static func say(notice: CrewNotice, you: String) -> CrewSaid {
        switch notice {
        case .quiet(let crew):
            return CrewSaid(Copy.crews.quiet.title(crew: name(crew, you: you)), Copy.crews.quiet.body)
        case .removed(let crew):
            return CrewSaid(
                crew.name.map { Copy.crews.removed.title(crew: $0) } ?? Copy.crews.removed.titleUnnamed)
        }
    }

    // MARK: What went wrong

    /// The same for a room, not a crew's link: DENIED there means that its host removed the reader.
    static func whyNotIn(_ failure: CrewsFailure) -> String {
        failure.has(.denied) ? Copy.common.removedByHost : whyNot(failure)
    }

    /// Why something came to nothing, where the screen has no better words of its own.
    public static func whyNot(_ failure: CrewsFailure) -> String {
        let error = Copy.crews.error.self
        switch failure.why {
        case .offline: return Copy.common.errors.network
        case .busy: return Copy.common.errors.rateLimited
        case .signedOut: return Copy.common.errors.unauthorized
        case .notOpen: return error.notYet
        case .unknown: return Copy.common.errors.unknown
        case .code(let code):
            switch code {
            case .denied: return Copy.crews.link.denied.title
            case .crewNotFound: return Copy.crews.page.missing.title
            case .crewLinkNotFound: return Copy.crews.link.notFound.title
            case .crewLinkReplaced: return Copy.crews.link.replaced.title
            case .crewKept: return Copy.crews.finish.name.kept
            case .crewLimit: return error.limit
            case .crewFull: return error.full
            case .nameTooLong: return error.nameTooLong
            case .nameInvalid: return error.nameInvalid
            case .invitationNotFound: return error.withdrawn
            case .fullAccountRequired: return Copy.crews.link.needsAccountGuest
            case .gameEnded: return failure.how == "closed" ? error.puzzleClosed : error.puzzleSolved
            case .slopNotFound: return error.neverMade
            case .slopOver:
                switch failure.how {
                case "solved": return error.puzzleSolved
                case "closed": return error.puzzleClosed
                default: return error.neverMade
                }
            case .invitationEnded:
                switch failure.how {
                case "solved": return error.puzzleSolved
                case "closed": return error.puzzleClosed
                case "crewGone": return error.gone
                case "neverMade": return error.neverMade
                default: return error.withdrawn
                }
            default: return Copy.common.errors.unknown
            }
        }
    }

    /// Why a game did not start.
    static func whyNotStarted(_ failure: CrewsFailure, forCrew: Bool) -> String {
        switch failure.why {
        case .busy where forCrew: return Copy.crews.newGame.tooMany
        case .signedOut: return Copy.create.error.unauthorized
        case .unknown: return Copy.create.error.unknown
        case .code(.crewKept): return Copy.crews.newGame.keptFirst
        case .code(.puzzleNotFound): return Copy.create.error.puzzleNotFound
        case .code(.fullAccountRequired): return Copy.create.error.fullAccountRequired
        default: return whyNot(failure)
        }
    }
}

extension CrewPerson {
    var named: NamedPerson { NamedPerson(userId: userId, name: name) }
}
