// The piano piece of a finish (design/post-game/ENDGAME.md section 5.11): the notes read from a puzzle's black
// squares. packages/finish-sound in Kotlin. JVM-pure and with no dependency, which FinishNotesVectorTests holds.
// :ui plays it (crossy.ui.finishsound).
plugins {
    alias(libs.plugins.kotlin.jvm)
}

kotlin { jvmToolchain(21) }

dependencies {
    testImplementation(libs.kotlinx.serialization.json)
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly(libs.junit.platform.launcher)
}

// The tests read vectors/finish-sound and this build file by path, outside the classpath Gradle fingerprints.
tasks.test {
    useJUnitPlatform()
    inputs.file(project.file("build.gradle.kts"))
        .withPropertyName("finishSoundBuildScript")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.dir(rootProject.file("../../vectors/finish-sound"))
        .withPropertyName("finishSoundVectors")
        .withPathSensitivity(PathSensitivity.RELATIVE)
}
