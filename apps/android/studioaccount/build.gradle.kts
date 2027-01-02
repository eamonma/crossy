// A maker's Studio puzzles on the phone, in their account and published (design/studio/ARCHITECTURE.md, sections 4.3 and 5).
// The app gives it the routes (:api's StudioAccountHttp) and an SQLite driver; it knows neither.
plugins {
    alias(libs.plugins.kotlin.jvm)
    alias(libs.plugins.kotlin.serialization)
    `java-test-fixtures`
}

kotlin { jvmToolchain(21) }

dependencies {
    api(project(":studio"))
    api(libs.kotlinx.coroutines.core)
    api(libs.sqlite)
    testImplementation(testFixtures(project(":studio")))
    testImplementation(libs.sqlite.bundled)
    testImplementation(libs.junit.jupiter)
    testImplementation(libs.kotlinx.coroutines.test)
    testRuntimeOnly(libs.junit.platform.launcher)
}

// A maker's commands are run by the Studio's own program (StudioRules).
val studioProgram = rootProject.tasks.named("studioProgram")
tasks.test {
    useJUnitPlatform()
    inputs.files(studioProgram).withPropertyName("studioProgram").withPathSensitivity(PathSensitivity.NONE)
    val program = studioProgram.map { it.outputs.files.singleFile.path }
    doFirst { systemProperty("crossy.studio.program", program.get()) }
}
