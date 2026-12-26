// The rules of Slop a client runs (PROTOCOL.md section 12e, vectors/slop): what may be typed, what a screen
// draws for an answer, how the patterns tried are played, which joke is on, and snake. JVM-pure and IO-free:
// no clock, no randomness (a roll is an argument), no networking, no UI. It imports :protocol for the wire
// shapes the rules read and nothing else; SlopPurityTest holds that.
plugins {
    alias(libs.plugins.kotlin.jvm)
}

kotlin { jvmToolchain(21) }

dependencies {
    api(project(":protocol"))
    testImplementation(libs.junit.jupiter)
    testImplementation(libs.kotlinx.serialization.json)
    testRuntimeOnly(libs.junit.platform.launcher)
}

// SlopVectorTests reads vectors/slop off disk by path, outside the classpath Gradle fingerprints, SlopNewsTests
// reads the website's lines, and SlopPurityTest reads this build file and the sources. Declared as inputs so a
// change to any of them reruns the suite instead of being answered UP-TO-DATE or FROM-CACHE.
tasks.test {
    useJUnitPlatform()
    inputs.file(project.file("build.gradle.kts"))
        .withPropertyName("slopBuildScript")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.dir(rootProject.file("../../vectors/slop"))
        .withPropertyName("slopVectors")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.file(rootProject.file("../../apps/web/src/slop/looks/kit/news/lines.ts"))
        .withPropertyName("slopNewsLines")
        .withPathSensitivity(PathSensitivity.RELATIVE)
}
