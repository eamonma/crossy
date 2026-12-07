// Pins the analysis panel's pure derivations against apps/ios AnalysisPanel.swift: the legend order
// (owners only, self first as room.you), the stat trio, which ribbon caption, spoken label and legend
// line each state reads, the moment names, and the roster-color seam (wire color else identity hash,
// paired for the ground). The words are copy/analysis.yaml's, so these compare against the accessors,
// never the English. Pure value math, no Compose; the composable only lays these out.

package crossy.ui

import crossy.design.IdentityRoster
import crossy.ui.copy.Copy
import crossy.ui.copy.EnglishCopy
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test

class AnalysisPanelModelTests {
    @BeforeEach
    fun install() = EnglishCopy.install()

    private val ground = GridGround.STUDIO

    private fun member(userId: String, name: String, wire: String = "") = RosterMember(
        userId = userId,
        displayName = name,
        wireColor = wire,
        avatarUrl = null,
        isHost = false,
        isSpectator = false,
        connected = true,
        cursor = null,
    )

    private fun bundle(
        owners: Map<Int, String>,
        duration: Double = 65.0,
        momentum: RoomMomentum? = null,
        turningPoint: RoomTurningPoint? = null,
        titles: List<RoomTitle> = emptyList(),
        sittings: RoomSittings? = null,
    ) = RoomAnalysis(
        owners = owners,
        momentum = momentum ?: RoomMomentum(duration, List(40) { 0.0 }),
        turningPoint = turningPoint,
        titles = titles,
        sittings = sittings,
    )

    @Test
    fun `the legend carries only owners, dropping a member who owns nothing`() {
        val members = listOf(member("ada", "Ada"), member("grace", "Grace"), member("mallory", "Mallory"))
        val rows = AnalysisPanelModel.legendRows(
            bundle(mapOf(0 to "ada", 1 to "ada", 2 to "grace")), members, selfUserId = null, ground,
        )
        assertEquals(listOf("ada", "grace"), rows.map { it.userId }, "mallory owns nothing, so no chip")
    }

    @Test
    fun theSelfLegendRowLeadsAndReadsYou_copyCatalog() {
        val members = listOf(member("ada", "Ada"), member("grace", "Grace"))
        val rows = AnalysisPanelModel.legendRows(
            bundle(mapOf(0 to "ada", 1 to "grace")), members, selfUserId = "grace", ground,
        )
        assertEquals(listOf("grace", "ada"), rows.map { it.userId }, "self first, whatever the roster order")
        assertTrue(rows[0].isSelf)
        assertEquals(Copy.room.you, rows[0].name)
        assertEquals("Ada", rows[1].name, "another solver's display name, as they chose it")
        assertFalse(rows[1].isSelf)
    }

    @Test
    fun theStatTrioReadsTimeSolversSquaresOffTheOwners_copyCatalog() {
        val trio = AnalysisPanelModel.statTrio(bundle(mapOf(0 to "ada", 1 to "ada", 2 to "grace")))
        assertEquals(
            listOf(
                Triple(Copy.analysis.stats.time, "1:05", null),
                Triple(Copy.analysis.stats.solvers, "2", null),
                Triple(Copy.analysis.stats.squares, "3", null),
            ),
            trio,
        )
    }

    @Test
    fun theTimeCellCarriesTheSittingCountAtTwoOrMore_D29() {
        val twoSittings = RoomSittings(
            count = 2,
            spans = listOf(RoomSittings.Span(0.0, 30.0), RoomSittings.Span(30.0, 65.0)),
            wallSeconds = 4000.0,
        )
        val trio = AnalysisPanelModel.statTrio(
            bundle(mapOf(0 to "ada", 1 to "grace"), sittings = twoSittings),
        )
        assertEquals(Copy.analysis.stats.sittings(count = 2), trio[0].third, "the Time cell wears the context")
        assertNull(trio[1].third)
        assertNull(trio[2].third)

        // A single sitting reads exactly as today: no context on any cell.
        val oneSitting = RoomSittings(
            count = 1,
            spans = listOf(RoomSittings.Span(0.0, 65.0)),
            wallSeconds = 65.0,
        )
        val flat = AnalysisPanelModel.statTrio(bundle(mapOf(0 to "ada"), sittings = oneSitting))
        assertNull(flat[0].third, "one sitting adds no context")
    }

    // --- The momentum ribbon: one shape decides the caption and the spoken label ---

    private val signal = RoomMomentum(65.0, List(39) { 0.0 } + listOf(0.6))
    private val turn = RoomTurningPoint(stallSeconds = 12.0, breakSeconds = 40.0, burst = 3)

    @Test
    fun theRibbonsShapeIsPauseOnlyWithASignalAndATurningPoint_copyCatalog() {
        assertEquals(MomentumShape.PAUSE, MomentumRibbonGeometry.shape(signal, turn))
        assertEquals(MomentumShape.PLAIN, MomentumRibbonGeometry.shape(signal, null))
        // A flat ribbon whose data still carries a turning point draws no pause, so it is flat.
        assertEquals(MomentumShape.FLAT, MomentumRibbonGeometry.shape(RoomMomentum(65.0, List(40) { 0.0 }), turn))
        assertEquals(MomentumShape.FLAT, MomentumRibbonGeometry.shape(RoomMomentum(0.0, emptyList()), null))
        // The shape and the marker agree: a pause is named only where one is drawn.
        for (m in listOf(signal, RoomMomentum(65.0, List(40) { 0.0 }))) for (t in listOf(turn, null)) {
            assertEquals(MomentumRibbonGeometry.marks(m, t), MomentumRibbonGeometry.shape(m, t) == MomentumShape.PAUSE)
        }
    }

    @Test
    fun theRibbonSpeaksWhatItDraws_copyCatalog() {
        assertEquals(Copy.analysis.momentum.speech.pause, momentumSpeech(MomentumShape.PAUSE))
        assertEquals(Copy.analysis.momentum.speech.plain, momentumSpeech(MomentumShape.PLAIN))
        assertEquals(Copy.analysis.momentum.speech.flat, momentumSpeech(MomentumShape.FLAT))
        assertEquals(3, MomentumShape.entries.map { momentumSpeech(it) }.toSet().size)
    }

    @Test
    fun theMomentumCaptionReadsTheStallOnlyWhenOneIsShaded_copyCatalog() {
        val stalled = bundle(mapOf(0 to "ada"), momentum = signal, turningPoint = turn)
        assertEquals(Copy.analysis.momentum.captionPause, AnalysisPanelModel.momentumCaption(stalled))
        // Signal but no turning point: nothing to shade.
        val noTurn = bundle(mapOf(0 to "ada"), momentum = signal)
        assertEquals(Copy.analysis.momentum.caption, AnalysisPanelModel.momentumCaption(noTurn))
        // All-zero momentum, with or without a turning point in the data.
        assertEquals(Copy.analysis.momentum.caption, AnalysisPanelModel.momentumCaption(bundle(mapOf(0 to "ada"))))
        assertEquals(
            Copy.analysis.momentum.caption,
            AnalysisPanelModel.momentumCaption(bundle(mapOf(0 to "ada"), turningPoint = turn)),
        )
    }

    @Test
    fun aMomentNameIsYouTheRosterNameOrTheUnknownSolver_copyCatalog() {
        val members = listOf(member("ada", "Ada"))
        assertEquals(Copy.room.you, AnalysisPanelModel.nameFor("ada", members, selfUserId = "ada"))
        assertEquals("Ada", AnalysisPanelModel.nameFor("ada", members, selfUserId = "grace"))
        assertEquals(Copy.analysis.unknownSolver, AnalysisPanelModel.nameFor("ghost", members, selfUserId = "grace"))
    }

    private fun legendRow(userId: String, name: String, isSelf: Boolean) = AnalysisLegendRow(
        userId = userId,
        name = name,
        color = AnalysisPanelModel.colorFor(userId, emptyList(), ground),
        isSelf = isSelf,
    )

    private val rows get() = listOf(legendRow("grace", Copy.room.you, isSelf = true), legendRow("ada", "Ada", isSelf = false))

    @Test
    fun theLegendCaptionIsThePlainSentenceUntilTheChipsCanIsolate_copyCatalog() {
        // Not tappable (the bloom still plays): the plain who-solved-it sentence, whoever is isolated.
        for (isolated in listOf(null, "grace", "ada")) {
            assertEquals(
                Copy.analysis.legend.caption,
                AnalysisPanelModel.legendCaption(rows, isolatedSolverId = isolated, tappable = false),
            )
        }
    }

    @Test
    fun theLegendCaptionNamesTheTapOnceTappableNoneIsolated_copyCatalog() {
        assertEquals(
            Copy.analysis.legend.captionTappable,
            AnalysisPanelModel.legendCaption(rows, isolatedSolverId = null, tappable = true),
        )
        // An isolated id with no legend row (an owner who left) reads as none isolated.
        assertEquals(
            Copy.analysis.legend.captionTappable,
            AnalysisPanelModel.legendCaption(rows, isolatedSolverId = "ghost", tappable = true),
        )
    }

    @Test
    fun theLegendCaptionNamesTheIsolatedSolverSelfOrOther_copyCatalog() {
        assertEquals(
            Copy.analysis.legend.isolatedSelf,
            AnalysisPanelModel.legendCaption(rows, isolatedSolverId = "grace", tappable = true),
        )
        // The other form takes the display name whole, as an argument.
        assertEquals(
            Copy.analysis.legend.isolated(name = "Ada"),
            AnalysisPanelModel.legendCaption(rows, isolatedSolverId = "ada", tappable = true),
        )
    }

    @Test
    fun aLegendChipsClickLabelSaysWhatTheTapDoes_copyCatalog() {
        val (self, other) = rows
        assertEquals(Copy.analysis.legend.hint.own, AnalysisPanelModel.legendHint(self, isIsolated = false))
        assertEquals(Copy.analysis.legend.hint.other, AnalysisPanelModel.legendHint(other, isIsolated = false))
        // An isolated chip clears the filter, whoever it is.
        assertEquals(Copy.analysis.legend.hint.everyone, AnalysisPanelModel.legendHint(self, isIsolated = true))
        assertEquals(Copy.analysis.legend.hint.everyone, AnalysisPanelModel.legendHint(other, isIsolated = true))
    }


    @Test
    fun `a color takes the wire when the member has one, the id hash otherwise`() {
        val wired = member("ada", "Ada", wire = "#3D6BD6")
        val members = listOf(wired)
        val fromWire = AnalysisPanelModel.colorFor("ada", members, ground)
        assertEquals(ground.rosterColor(IdentityRoster.colorForWireColor("#3D6BD6")!!), fromWire)

        // An owner who is not in the roster (left, or a bare seed): no wire, so the id hash stands.
        val fromHash = AnalysisPanelModel.colorFor("ghost", members, ground)
        assertEquals(ground.rosterColor(IdentityRoster.color("ghost")), fromHash)
    }
}
