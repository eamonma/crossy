package crossy.studio.desk

import crossy.studio.NodeProcess
import crossy.studio.StudioVectors
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.DynamicTest.dynamicTest
import org.junit.jupiter.api.TestFactory
import java.io.File

/** vectors/studio/desk with node for an engine. SandboxTests plays them in Android's own. */
class ScenarioTests {
    @TestFactory
    fun everyScenario(): List<DynamicTest> =
        File(StudioVectors.folder, "desk").listFiles { file -> file.extension == "json" }!!.sorted().flatMap { file ->
            StudioVectors.cases("desk/${file.name}").map { case ->
                dynamicTest("${file.name}: $case") { ScenarioPlayer(case).play(NodeHost()) { NodeProcess.PROGRAM } }
            }
        }
}
