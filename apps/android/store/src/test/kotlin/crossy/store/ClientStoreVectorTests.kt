// The client-store conformance suite: executes every shared vector case against the real
// GameStore (PROTOCOL.md §13). This is the Android third of the drift fence (the same JSON runs in
// apps/web's vitest suite and apps/ios's XCTest suite) and the bound consumer that drains the
// `client-store` foreign family's execution debt (apps/android/vectors.skip.json): the engine
// vector runner shape-validates the family, this suite executes it. One dynamic test per case, so
// every case reports individually (ARCHITECTURE.md: JUnit 5 dynamic tests per case).
//
// Coverage is guarded in the runner's "skipping silently is forbidden" ethos: the bound-cluster
// set must equal what discovery finds on disk (a new vector file fails until it is bound here), and
// the total case count is pinned exactly as the web and iOS runners pin it, so a case addition
// updates all three suites deliberately.

package crossy.store

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.DynamicContainer.dynamicContainer
import org.junit.jupiter.api.DynamicNode
import org.junit.jupiter.api.DynamicTest.dynamicTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestFactory

class ClientStoreVectorTests {
    /** Every cluster this suite executes. Discovery is checked against this set, so a vector file
     * cannot appear (or vanish) silently. */
    private val boundClusters = setOf(
        "echo-and-error",
        "first-fill-at",
        "hand",
        "local-command",
        "pencil",
        "reconnecting",
        "sequencing",
        "snapshot-reconciliation",
    )

    private val skipped = ClientStoreVectors.skippedClusters()

    @Test
    fun everyClientStoreVectorFileOnDiskIsBoundToThisSuite_INV10() {
        // A cluster listed in apps/android/vectors.skip.json `clusters` is the one sanctioned
        // exception: discovered, never executed, reported as aborted below.
        assertEquals(
            boundClusters,
            ClientStoreVectors.discover().map { it.cluster }.toSet() - skipped.keys,
            "vectors/v1/client-store minus its skipped clusters and this suite's bound clusters must " +
                "match exactly; bind a new file or list it in vectors.skip.json `clusters`, never skip it silently",
        )
    }

    @Test
    fun discoversAllFortyTwoCases_aVectorAdditionUpdatesThisCountDeliberately_INV10() {
        // Mirrors the web and iOS count guards: 14 Wave 1.1e cases, 6 first-fill-at cases, 8 pencil
        // cases (D33), 5 hand cases (D54) and 9 reconnecting cases, skipped clusters aside.
        val total = ClientStoreVectors.discover().filter { it.cluster !in skipped }.sumOf { it.cases.size }
        assertEquals(42, total)
    }

    // --- skipped clusters (vectors.skip.json `clusters`; vectors/README.md) ---

    @Test
    fun skippedClusters_readsOnlyClientStoreEntriesWithTheirReason() {
        assertEquals(
            mapOf("pencil" to "until the store lands"),
            ClientStoreVectors.skippedClusters(
                """{"reason": "r", "families": [], "clusters": [{"path": "client-store/pencil.json", "reason": "until the store lands"}, {"path": "reducer/pencil.json", "reason": "engine"}]}""",
            ),
        )
    }

    @Test
    fun skippedClusters_absentMeansNone() {
        assertTrue(ClientStoreVectors.skippedClusters("""{"reason": "r", "families": []}""").isEmpty())
    }

    @Test
    fun skippedClusters_rejectsAReasonlessEntry() {
        assertThrows(IllegalStateException::class.java) {
            ClientStoreVectors.skippedClusters("""{"clusters": [{"path": "client-store/pencil.json"}]}""")
        }
    }

    @Test
    fun aThenKeyTheRunnerDoesNotAssertFailsTheCase_soNothingPassesVacuously_INV10() {
        val raw = kotlinx.serialization.json.Json.parseToJsonElement(
            """
            {"name": "synthetic", "given": {"seq": 0, "sync": "live", "cols": 1, "rows": 1, "cells": {}, "overlay": []},
             "when": [], "then": {"seq": 0, "sync": "live", "overlay": [], "render": {}, "send": [], "glow": [0]}}
            """.trimIndent(),
        ) as kotlinx.serialization.json.JsonObject
        val error = assertThrows(IllegalStateException::class.java) {
            runClientStoreCase(ClientStoreCase("synthetic", raw))
        }
        assertTrue("glow" in error.message.orEmpty(), error.message)
    }

    @Test
    fun everySkippedClusterExistsOnDisk() {
        val onDisk = ClientStoreVectors.discover().map { it.cluster }.toSet()
        for (cluster in skipped.keys) {
            assertTrue(
                cluster in onDisk,
                "vectors.skip.json skips client-store/$cluster.json, which does not exist; remove the dead entry",
            )
        }
    }

    @TestFactory
    fun clientStoreVectorsExecuteAgainstTheRealStore_INV10(): List<DynamicNode> =
        ClientStoreVectors.discover().map { cluster ->
            val reason = skipped[cluster.cluster]
            dynamicContainer(
                if (reason == null) "client-store/${cluster.cluster}" else "client-store/${cluster.cluster} [skipped cluster]",
                cluster.cases.map { case ->
                    dynamicTest(case.name) {
                        assumeTrue(reason == null) {
                            "client-store/${cluster.cluster}: skipped cluster (vectors.skip.json): $reason"
                        }
                        runClientStoreCase(case)
                    }
                },
            )
        }
}
