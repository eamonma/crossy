// A crew's solved puzzles laid round its table (PROTOCOL.md section 12d, "Puzzles laid out"): where each lies,
// and how the crystal, the slabs, the animals, the table and the light move, stepped with the time passed in.
// JVM-pure and IO-free: no clock, no randomness, no networking, no UI. Its main source set declares no
// dependency; FloorPurityTest holds that. :ui draws it (crossy.ui.floor).
plugins {
    alias(libs.plugins.kotlin.jvm)
}

kotlin { jvmToolchain(21) }

dependencies {
    testImplementation(libs.junit.jupiter)
    testImplementation(libs.kotlinx.serialization.json)
    testRuntimeOnly(libs.junit.platform.launcher)
}

// FloorPurityTest reads this build file and the sources, and FloorRoundTests vectors/puzzle-in-hand, outside the classpath Gradle fingerprints.
tasks.test {
    useJUnitPlatform()
    inputs.file(project.file("build.gradle.kts"))
        .withPropertyName("floorBuildScript")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.dir(project.file("src/main"))
        .withPropertyName("floorSources")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.dir(rootProject.file("../../vectors/puzzle-in-hand"))
        .withPropertyName("puzzleInHandVectors")
        .withPathSensitivity(PathSensitivity.RELATIVE)
}
