// Long Player, the back of a crew's solved puzzle (design/crews/LONG-PLAYER.md): what is said on it and where, and its
// two pictures, worked out by arithmetic alone. packages/long-player in Kotlin, function by function. JVM-pure: no
// clock, no randomness, no networking and nothing that draws; its one dependency reads the numbers file, and
// LongPlayerPurityTest holds that. :ui lights it (crossy.ui.floor).
plugins {
    alias(libs.plugins.kotlin.jvm)
}

kotlin { jvmToolchain(21) }

dependencies {
    implementation(libs.kotlinx.serialization.json)
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly(libs.junit.platform.launcher)
}

// The tests read vectors/long-player, the numbers file this module has a copy of, this build file and the sources by
// path, outside the classpath Gradle fingerprints.
tasks.test {
    useJUnitPlatform()
    inputs.file(project.file("build.gradle.kts"))
        .withPropertyName("longPlayerBuildScript")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.dir(rootProject.file("../../vectors/long-player"))
        .withPropertyName("longPlayerVectors")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.file(rootProject.file("../../packages/long-player/long-player.json"))
        .withPropertyName("longPlayerNumbers")
        .withPathSensitivity(PathSensitivity.RELATIVE)
}
