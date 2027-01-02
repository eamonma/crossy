// The client-store conformance suite: executes every shared vector case against the
// real GameStore (PROTOCOL.md §13). This is the iOS half of the drift fence — the same
// JSON runs in apps/web's vitest suite — and the bound consumer that drains the
// `client-store` foreign family's execution debt (apps/ios/vectors.skip.json): the
// vector runner shape-validates the family, this suite executes it.
//
// Coverage is guarded in the runner's "skipping silently is forbidden" ethos: the
// bound-cluster set must equal what discovery finds on disk (a new vector file fails
// until a method binds it), and the total case count is pinned exactly as the web
// runner pins it, so a case addition updates both suites deliberately.

import CrossyStore
import XCTest

@available(iOS 17.0, macOS 14.0, *)
@MainActor
final class ClientStoreVectorTests: XCTestCase {
    /// Every cluster this suite binds to an execution method below. Discovery is
    /// checked against this set, so a vector file cannot appear (or vanish) silently.
    private static let boundClusters: Set<String> = [
        "echo-and-error",
        "first-fill-at",
        "hand",
        "local-command",
        "pencil",
        "reconnecting",
        "sequencing",
        "snapshot-reconciliation",
    ]

    // MARK: - Coverage guards

    func test_everyClientStoreVectorFileOnDiskIsBoundToAnExecutionMethod_INV10() throws {
        // A cluster listed in apps/ios/vectors.skip.json `clusters` is the one sanctioned
        // exception: discovered and decoded, never executed, surfaced by test_skippedClusters.
        let skipped = try ClientStoreVectors.skippedClusters()
        XCTAssertEqual(
            Set(try ClientStoreVectors.discover().map(\.cluster)).subtracting(skipped.keys),
            Self.boundClusters,
            "vectors/v1/client-store minus its skipped clusters and this suite's bound clusters "
                + "must match exactly; bind a new file with an execution method, or list it in "
                + "vectors.skip.json `clusters`, never skip it silently")
    }

    func test_discoversAllFortyTwoCases_aVectorAdditionUpdatesThisCountDeliberately_INV10() throws {
        // Mirrors the web runner's count guard (client-store.vectors.test.ts): 14
        // Wave 1.1e cases, 6 first-fill-at cases, 8 pencil cases, 5 hand cases and 9
        // reconnecting cases, skipped clusters aside.
        let skipped = try ClientStoreVectors.skippedClusters()
        let total = try ClientStoreVectors.discover()
            .filter { skipped[$0.cluster] == nil }
            .reduce(0) { $0 + $1.cases.count }
        XCTAssertEqual(total, 42)
    }

    // MARK: - The `then` shape (vectors/README.md "Pencil encoding")

    private static let thenBase =
        #""seq": 1, "sync": "live", "overlay": [], "render": {}, "send": []"#

    func test_then_rejectsAKeyTheRunnerDoesNotAssert_soNothingPassesVacuously_INV10() {
        XCTAssertThrowsError(
            try JSONDecoder().decode(
                StoreOutcome.self,
                from: Data(("{" + Self.thenBase + #", "sparkle": []}"#).utf8)))
    }

    func test_then_readsPencilAndFlashWhenListed_andLeavesThemUnassertedWhenAbsent_D33() throws {
        let listed = try JSONDecoder().decode(
            StoreOutcome.self,
            from: Data(
                ("{" + Self.thenBase + #", "pencil": [0, 3], "flash": [{"cell": 0, "by": "u2"}]}"#)
                    .utf8))
        XCTAssertEqual(listed.pencil, [0, 3])
        XCTAssertEqual(listed.flash, [ExpectedFlash(cell: 0, by: "u2")])
        let absent = try JSONDecoder().decode(
            StoreOutcome.self, from: Data(("{" + Self.thenBase + "}").utf8))
        XCTAssertNil(absent.pencil)
        XCTAssertNil(absent.flash)
    }

    // MARK: - Skipped clusters (vectors.skip.json `clusters`; vectors/README.md)

    func test_skippedClusters_readsOnlyClientStoreEntriesWithTheirReason() throws {
        let skipped = try ClientStoreVectors.skippedClusters(
            from: Data(
                #"{"reason": "r", "families": [], "clusters": [{"path": "client-store/pencil.json", "reason": "until the store lands"}, {"path": "reducer/pencil.json", "reason": "engine"}]}"#
                    .utf8))
        XCTAssertEqual(skipped, ["pencil": "until the store lands"])
    }

    func test_skippedClusters_absentMeansNone() throws {
        XCTAssertTrue(
            try ClientStoreVectors.skippedClusters(
                from: Data(#"{"reason": "r", "families": []}"#.utf8)
            ).isEmpty)
    }

    func test_skippedClusters_rejectsAReasonlessEntry() {
        XCTAssertThrowsError(
            try ClientStoreVectors.skippedClusters(
                from: Data(#"{"clusters": [{"path": "client-store/pencil.json"}]}"#.utf8)))
    }

    func test_everySkippedClusterExistsOnDisk() throws {
        let onDisk = Set(try ClientStoreVectors.discover().map(\.cluster))
        for cluster in try ClientStoreVectors.skippedClusters().keys {
            XCTAssertTrue(
                onDisk.contains(cluster),
                "vectors.skip.json skips client-store/\(cluster).json, which does not exist; remove the dead entry")
        }
    }

    func test_skippedClusters() throws {
        let skipped = try ClientStoreVectors.skippedClusters()
        guard !skipped.isEmpty else { return }
        let discovered = try ClientStoreVectors.discover().filter { skipped[$0.cluster] != nil }
        throw XCTSkip(
            "skipped client-store clusters (vectors.skip.json `clusters`): "
                + discovered.map { cluster in
                    "\(cluster.cluster) [\(skipped[cluster.cluster] ?? "")]: "
                        + cluster.cases.map(\.name).joined(separator: "; ")
                }.joined(separator: " | "))
    }

    // MARK: - Execution, one method per cluster (all cases in the file run)

    func test_echoAndError_echoAndNonFatalErrorClearOverlayFatalPreservesIt_INV10() throws {
        try execute("echo-and-error")
    }

    func test_firstFillAt_derivedTimerOriginFromDeltaAndSnapshot_D15() throws {
        try execute("first-fill-at")
    }

    func test_hand_overlayCarriesTheHandEchoClearsItAndAHandAloneNeverFlashes_INV10_D54() throws {
        try execute("hand")
    }

    func test_localCommand_optimisticOverlayEntryRendersAndSends_INV10() throws {
        try execute("local-command")
    }

    func test_pencil_overlayCarriesPencilEchoClearsItAndAStyleChangeFlashes_INV10_D33() throws {
        try execute("pencil")
    }

    func test_reconnecting_nothingGoesOutBeforeTheWelcomeWhichSendsOldestFirst_INV10() throws {
        try execute("reconnecting")
    }

    func test_sequencing_contiguousSeqGapToResyncStaleDiscarded_INV2() throws {
        try execute("sequencing")
    }

    func test_snapshotReconciliation_welcomeSyncAndCrashRollbackIdentical_INV10_INV5() throws {
        try execute("snapshot-reconciliation")
    }

    private func execute(
        _ cluster: String, file: StaticString = #filePath, line: UInt = #line
    ) throws {
        XCTAssertTrue(
            Self.boundClusters.contains(cluster),
            "\(cluster) executes but is not in boundClusters; the coverage guard is stale",
            file: file, line: line)
        let clusters = try ClientStoreVectors.discover()
        guard let found = clusters.first(where: { $0.cluster == cluster }) else {
            return XCTFail(
                "vectors/v1/client-store/\(cluster).json is missing", file: file, line: line)
        }
        for vectorCase in found.cases {
            try runClientStoreCase(vectorCase, cluster: cluster, file: file, line: line)
        }
    }
}
