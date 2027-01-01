// The Settings copy maps (SettingsCopyMaps.swift): which catalog message each code,
// provider, preset or switch value reads. The words themselves are the catalog's
// (copy/settings.yaml); these tests hold the mapping, never the English.

import CrossyCopy
import XCTest

@testable import CrossyUI

final class SettingsCopyMapsTests: XCTestCase {
    private typealias S = Copy.settings

    // MARK: - Providers

    func test_everyProviderCodeHitsItsOwnCatalogBranch_copyCatalog() {
        let other = S.account.signedIn(provider: "other")
        var lines: Set<String> = []
        for provider in AccountProvider.allCases {
            XCTAssertNotEqual(S.root.provider(provider: provider.code), "", "\(provider)")
            XCTAssertNotEqual(S.account.signedIn(provider: provider.code), other, "\(provider)")
            lines.insert(S.account.signedIn(provider: provider.code))
        }
        XCTAssertEqual(lines.count, AccountProvider.allCases.count, "one line per provider")
    }

    func test_theProviderReadsOnTheRootAndTheAccountPage_copyCatalog() {
        for provider in AccountProvider.allCases {
            XCTAssertEqual(
                ArrivalCopy.settingsProviderRowValue(provider),
                S.root.provider(provider: provider.code))
            XCTAssertEqual(
                ArrivalCopy.settingsSignedInLine(provider),
                S.account.signedIn(provider: provider.code))
        }
        // Unknown: the row stands down and the line reads the select's other branch.
        XCTAssertNil(ArrivalCopy.settingsProviderRowValue(nil))
        XCTAssertEqual(ArrivalCopy.settingsSignedInLine(nil), S.account.signedIn(provider: "other"))
    }

    // MARK: - Errors keyed on §12 codes

    func test_displayNameErrorIsOneMessagePerCode_neverTheRawCode_PROTOCOL12() {
        let expected: [String?: String] = [
            nil: Copy.common.errors.network,
            "NAME_REQUIRED": Copy.common.displayName.error.required,
            "NAME_TOO_LONG": Copy.common.displayName.error.tooLong(max: DisplayNameEntry.maxGraphemes),
            "NAME_INVALID": Copy.common.displayName.error.invalid,
            "RATE_LIMITED": Copy.common.errors.rateLimited,
            "UNAUTHORIZED": Copy.common.displayName.error.unauthorized,
            "BARRED": Copy.common.displayName.error.unknown,
        ]
        for (code, message) in expected {
            XCTAssertEqual(ArrivalCopy.displayNameError(forCode: code), message)
            if let code {
                XCTAssertFalse(ArrivalCopy.displayNameError(forCode: code).contains(code), code)
            }
        }
    }

    func test_theNameLimitComesFromTheSharedBoundNotTheSentence_copyCatalog() {
        XCTAssertTrue(
            ArrivalCopy.displayNameError(forCode: "NAME_TOO_LONG")
                .contains(String(DisplayNameEntry.maxGraphemes)))
    }

    func test_reactionSetErrorIsOneMessagePerCode_neverTheRawCode_PROTOCOL12() {
        let expected: [String?: String] = [
            nil: Copy.common.errors.network,
            "REACTION_SET_INVALID": S.reactions.error.invalid,
            "REACTION_SET_DUPLICATE": S.reactions.error.duplicate,
            "REACTION_SET_LENGTH": S.reactions.error.length,
            "RATE_LIMITED": Copy.common.errors.rateLimited,
            "UNAUTHORIZED": S.reactions.error.unauthorized,
            "BARRED": S.reactions.error.unknown,
        ]
        for (code, message) in expected {
            XCTAssertEqual(ArrivalCopy.reactionSetError(forCode: code), message)
            if let code {
                XCTAssertFalse(ArrivalCopy.reactionSetError(forCode: code).contains(code), code)
            }
        }
    }

    func test_deleteFailureIsOneMessagePerCode_neverTheRawCode_PROTOCOL12() {
        XCTAssertEqual(ArrivalCopy.deleteFailure(forCode: nil), Copy.common.errors.network)
        XCTAssertEqual(
            ArrivalCopy.deleteFailure(forCode: "UNAUTHORIZED"), S.account.deleteError.unauthorized)
        XCTAssertEqual(
            ArrivalCopy.deleteFailure(forCode: "INTERNAL"), S.account.deleteError.unknown)
        XCTAssertFalse(ArrivalCopy.deleteFailure(forCode: "INTERNAL").contains("INTERNAL"))
    }

    // MARK: - Solving

    func test_eachPresetReadsItsOwnName_copyCatalog() {
        XCTAssertEqual(ArrivalCopy.settingsSwipePresetName(.relaxed), S.solving.swipe.relaxed)
        XCTAssertEqual(ArrivalCopy.settingsSwipePresetName(.standard), S.solving.swipe.standard)
        XCTAssertEqual(ArrivalCopy.settingsSwipePresetName(.precise), S.solving.swipe.precise)
    }
}
