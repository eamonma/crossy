// A crew's solved puzzles laid round its table (PROTOCOL.md section 12d, "Puzzles laid out"): where each lies,
// and how the crystal, the slabs, the animals, the table and the light move, stepped with the time passed in.
// Hockey*.kt is air hockey with the crystal (design/crews/AIR-HOCKEY.md), which vectors/air-hockey hold; its numbers are
// packages/air-hockey/air-hockey.json, copied whole. JVM-pure: no clock, no randomness, no networking, no UI. Its one
// dependency reads that file and writes a match down; FloorPurityTest holds that. :ui draws it (crossy.ui.floor).
plugins {
    alias(libs.plugins.kotlin.jvm)
    alias(libs.plugins.kotlin.serialization)
}

kotlin { jvmToolchain(21) }

dependencies {
    implementation(libs.kotlinx.serialization.json)
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly(libs.junit.platform.launcher)
}

// FloorPurityTest reads this build file and the sources, FloorRoundTests vectors/puzzle-in-hand, and HockeyVectorTests
// vectors/air-hockey and the numbers file this module has a copy of, outside the classpath Gradle fingerprints.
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
    inputs.dir(rootProject.file("../../vectors/air-hockey"))
        .withPropertyName("airHockeyVectors")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.file(rootProject.file("../../packages/air-hockey/air-hockey.json"))
        .withPropertyName("airHockeyNumbers")
        .withPathSensitivity(PathSensitivity.RELATIVE)
}
