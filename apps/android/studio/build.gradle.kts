// The rules of a puzzle being made (design/studio/ARCHITECTURE.md) that hold with no desk to ask: what a sound document is,
// opening an old one, two devices' changes as one, and what stops a puzzle being published. Every other rule is the desk's.
// It imports the engine's numbering and a JSON reader, and StudioPurityTest holds that.
plugins {
    alias(libs.plugins.kotlin.jvm)
    `java-test-fixtures`
}

kotlin { jvmToolchain(21) }

dependencies {
    implementation(project(":engine"))
    // A document is the JSON it came as, so the JSON is in this module's surface.
    api(libs.kotlinx.serialization.json)
    testFixturesImplementation(libs.kotlinx.serialization.json)
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly(libs.junit.platform.launcher)
}

// The tests read vectors/studio, the list of what is not ported and this build file by path, outside the classpath Gradle
// fingerprints, and ask the Studio's own program the rest (StudioProgram).
val studioProgram = rootProject.tasks.named("studioProgram")
tasks.test {
    useJUnitPlatform()
    inputs.files(studioProgram).withPropertyName("studioProgram").withPathSensitivity(PathSensitivity.NONE)
    inputs.dir(rootProject.file("../../vectors/studio"))
        .withPropertyName("studioVectors")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.files(project.file("build.gradle.kts"), project.file("vectors.skip.json"))
        .withPropertyName("studioLists")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    val program = studioProgram.map { it.outputs.files.singleFile.path }
    doFirst { systemProperty("crossy.studio.program", program.get()) }
}
