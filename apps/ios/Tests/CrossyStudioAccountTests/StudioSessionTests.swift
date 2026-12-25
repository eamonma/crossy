import Foundation
import XCTest

@testable import CrossyStudioAccount

/// Who is signed in to the app, and what `GET /me` would say of them.
@MainActor
final class TestIdentity {
    var account: String?
    var hasFeature: Bool
    var isOffline = false
    private(set) var asked = 0

    init(_ account: String?, hasFeature: Bool = false) {
        self.account = account
        self.hasFeature = hasFeature
    }

    func session(_ store: UserDefaults? = nil) -> StudioSession {
        StudioSession(
            account: { self.account },
            profile: {
                self.asked += 1
                guard !self.isOffline, let account = self.account else { return nil }
                return .init(account: account, mayStart: self.hasFeature)
            }, store: store)
    }
}

// The cases of apps/web/src/studio/account/session.test.ts and identity/deletingAccount.test.ts.
@MainActor
final class StudioSessionTests: XCTestCase {
    private func store() -> UserDefaults {
        let name = "studio-tests-\(UUID().uuidString)"
        let store = UserDefaults(suiteName: name)!
        addTeardownBlock { UserDefaults.standard.removePersistentDomain(forName: name) }
        return store
    }

    private func said(_ account: String?, _ mayStart: Bool) -> MakerSession {
        MakerSession(account: account, mayStart: mayStart)
    }

    // MARK: who may keep puzzles in an account

    func test_nobodySignedIn() async {
        let session = TestIdentity(nil, hasFeature: true).session()
        await breathe()
        XCTAssertEqual(session.now, .nobody)
    }

    func test_anAccountWithTheFeatureMayPutNewPuzzlesThere_onceThatIsKnown() async {
        let session = TestIdentity("ada", hasFeature: true).session()
        var told = 0
        session.changed.add { told += 1 }
        XCTAssertEqual(session.now, said("ada", false))
        await breathe()
        XCTAssertEqual(session.now, said("ada", true))
        XCTAssertEqual(told, 1)
        // Without it, an account still reads and saves what is there.
        let without = TestIdentity("ada").session()
        await breathe()
        XCTAssertEqual(without.now, said("ada", false))
    }

    func test_remembersTheAnswerForAnAppThatStartsOffline_forThatAccountAlone() async {
        let store = store()
        _ = TestIdentity("ada", hasFeature: true).session(store)
        await breathe()
        let identity = TestIdentity("ada")
        let session = identity.session(store)
        XCTAssertTrue(session.now.mayStart)
        await breathe()  // and hears that it is off now
        XCTAssertFalse(session.now.mayStart)
        session.moment(.online)
        await breathe()
        XCTAssertEqual(identity.asked, 1)
        _ = TestIdentity("ada", hasFeature: true).session(store)
        await breathe()
        XCTAssertFalse(TestIdentity("bo").session(store).now.mayStart)
    }

    func test_asksAgainOnceOnlineWhenItCouldNotBeTold() async {
        let identity = TestIdentity("ada", hasFeature: true)
        identity.isOffline = true
        let session = identity.session()
        await breathe()
        XCTAssertFalse(session.now.mayStart)
        identity.isOffline = false
        session.moment(.online)
        await breathe()
        XCTAssertEqual(identity.asked, 2)
        XCTAssertTrue(session.now.mayStart)
    }

    func test_tellsOfASignInAndASignOut_andOfNothingElse() async {
        let identity = TestIdentity("ada", hasFeature: true)
        let session = identity.session()
        await breathe()
        var told = 0
        session.changed.add { told += 1 }
        session.look()
        XCTAssertEqual(told, 0)
        identity.account = nil
        session.look()
        XCTAssertEqual(told, 1)
        XCTAssertNil(session.now.account)
    }

    // MARK: an account being deleted on this phone

    func test_nothingIsSentForAnAccountThatIsBeingDeleted_fromTheMomentItIsAskedFor() {
        let session = TestIdentity("ada").session()
        var told = 0
        session.changed.add { told += 1 }
        session.isDeleting("bo")
        XCTAssertFalse(session.now.isPaused)
        XCTAssertEqual(told, 0)
        session.isDeleting("ada")
        XCTAssertTrue(session.now.isPaused)
        XCTAssertEqual(session.now.account, "ada")
        XCTAssertEqual(told, 1)
        session.isNotDeleting("ada")
        XCTAssertFalse(session.now.isPaused)
    }

    func test_theMarkStaysThroughARelaunch_andGoesWhenItsMakerSignsInAfresh() {
        let store = store()
        TestIdentity("a").session(store).isDeleting("a")
        XCTAssertTrue(TestIdentity("a").session(store).now.isPaused)
        _ = TestIdentity(nil).session(store)
        XCTAssertFalse(TestIdentity("a").session(store).now.isPaused)
        // Another account in between is a sign-out too.
        TestIdentity("a").session(store).isDeleting("a")
        XCTAssertFalse(TestIdentity("b").session(store).now.isPaused)
        XCTAssertFalse(TestIdentity("a").session(store).now.isPaused)
    }

    func test_theMarkIsClearedByThatAccountAlone() {
        let identity = TestIdentity("a")
        let session = identity.session()
        session.isDeleting("a")
        session.isDeleting("b")
        session.look()
        XCTAssertTrue(session.now.isPaused)
        identity.account = nil
        session.look()
        identity.account = "a"
        session.look()
        XCTAssertFalse(session.now.isPaused)
        session.isDeleting("a")
        XCTAssertTrue(session.now.isPaused)
    }
}
