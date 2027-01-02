// A dressed puzzle's boards (PROTOCOL.md section 12, "A strip of boards"; vectors/boards/README.md has every rule): how
// one is read, where everything on it is at any moment, and which shapes a drawing paints. packages/boards in Kotlin.
// JVM-pure: no clock, no chance, no IO, no UI. Its one dependency reads what was sent; BoardsPurityTest holds that.
// :ui draws it (crossy.ui.pictures, crossy.ui.ending).
plugins {
    alias(libs.plugins.kotlin.jvm)
}

kotlin { jvmToolchain(21) }

dependencies {
    api(libs.kotlinx.serialization.json)
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly(libs.junit.platform.launcher)
}

// The tests read vectors/boards, this build file and the sources by path, outside the classpath Gradle fingerprints.
tasks.test {
    useJUnitPlatform()
    inputs.file(project.file("build.gradle.kts"))
        .withPropertyName("boardsBuildScript")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.dir(project.file("src/main"))
        .withPropertyName("boardsSources")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.dir(rootProject.file("../../vectors/boards"))
        .withPropertyName("boardsVectors")
        .withPathSensitivity(PathSensitivity.RELATIVE)
}
