import CrossyStudio
import XCTest

@testable import CrossyStudioAccount

// Whose puzzles a phone shows, under attack: makers sign in and out of one phone, make puzzles signed in and
// signed out, and delete them, offline at times, while accounts lose puzzles. A puzzle that ever had an owner
// is never shown to anyone else, on the phone or in an account. The twin of
// apps/web/src/studio/account/whose.test.ts.
@MainActor
final class WhoseTests: XCTestCase {
    private static let people = [
        me, .nobody, MakerSession(account: "other", mayStart: true), withoutFeature,
    ]

    func test_aPuzzleThatEverHadAnOwnerIsNeverShownToAnyoneElse_INVS10() async throws {
        var (owned, gone) = (0, 0)
        for seed in 1...40 {
            let lived = try await share(seed)
            owned += lived.owned
            gone += lived.gone
        }
        // The schedules do reach puzzles with an owner, and ones their account lost.
        XCTAssertGreaterThan(owned, 40)
        XCTAssertGreaterThan(gone, 40)
    }

    private func share(_ seed: Int) async throws -> (owned: Int, gone: Int) {
        let random = Chance(seed)
        let world = TestWorld()
        let phone = world.phone(.nobody)
        let puzzles = phone.puzzles!
        var who = MakerSession.nobody
        var gone = 0
        var all: [String] = []
        var owners: [String: String] = [:]

        for step in 0..<40 {
            let id = all.isEmpty ? nil : all[random.under(all.count)]
            let what = random.under(13)
            // Each may be refused or offline. Only who sees what is in question.
            switch what {
            case ..<2:
                who = Self.people[random.under(4)]
                phone.signIn(who)
            case ..<5:
                let made = try await phone.create("CAT")
                all.append(made)
                if who.mayStart { owners[made] = who.account }
            case 5: phone.online.toggle()
            case 6: puzzles.moment(random.chance(0.5) ? .look : .online)
            case 7:
                for puzzle in world.account.puzzles.keys.sorted() where random.chance(0.5) {
                    world.account.puzzles[puzzle] = nil
                }
            default:
                guard let id else { break }
                if what == 8 { try? await puzzles.remove(id) }
                if what == 9 { try? await puzzles.restore(id) }
                if what == 10 { try? await puzzles.saveToAccount(id) }
                if what == 11 { try? await phone.write(id, "DOG") }
                if what == 12, let found = try? await puzzles.stored(id) {
                    let document = try StudioDocument.open(found.document)
                    let copy = try await puzzles.create(document, copyOf: id)
                    all.append(copy)
                    owners[copy] = owners[id] ?? (who.mayStart ? who.account : nil)
                }
            }
            if random.chance(0.5) { await world.time.pass(random.under(20)) }

            let at = "schedule \(seed), step \(step)"
            for row in try phone.database.rows() {
                if row.account?.isGone == true { gone += 1 }
                if let owner = owners[row.id] {
                    XCTAssertEqual(row.account?.owner, owner, at)
                } else {
                    owners[row.id] = row.account?.owner
                }
            }
            for (puzzle, kept) in world.account.puzzles {
                XCTAssertEqual(kept.owner, owners[puzzle], at)
            }
            let shown = try await phone.titles() + phone.titles(.deleted)
            for puzzle in shown where owners[puzzle] != nil {
                XCTAssertEqual(who.account, owners[puzzle], at)
            }
            for puzzle in all where owners[puzzle] != nil && owners[puzzle] != who.account {
                let seen = try? await puzzles.stored(puzzle)
                XCTAssertNil(seen ?? nil, at)
            }
        }
        puzzles.close()
        return (owners.count, gone)
    }
}
