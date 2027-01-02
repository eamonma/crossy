// The show a board puts on once its puzzle is solved (PROTOCOL.md section 12, "A show"): what is left of one as it was
// sent, and where everything is at a moment. packages/stage in Kotlin. JVM-pure: it is told the time, and has no clock,
// no chance and nothing that draws. It depends on :boards alone, whose paths and numbers a show has too, and
// StagePurityTest holds that. :ui draws it (crossy.ui.show), and :showsound has what is heard.
plugins {
    alias(libs.plugins.kotlin.jvm)
}

kotlin { jvmToolchain(21) }

dependencies {
    api(project(":boards"))
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly(libs.junit.platform.launcher)
}

// The tests read vectors/stage, this build file and the sources by path, outside the classpath Gradle fingerprints.
tasks.test {
    useJUnitPlatform()
    inputs.file(project.file("build.gradle.kts"))
        .withPropertyName("stageBuildScript")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.dir(rootProject.file("../../vectors/stage"))
        .withPropertyName("stageVectors")
        .withPathSensitivity(PathSensitivity.RELATIVE)
}
