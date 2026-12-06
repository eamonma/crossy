// Domain: reducer, navigation, comparator, completion — the third engine twin (INV-9).
// The empty main-source dependency surface below IS the invariant: no workspace modules,
// no libraries, no IO, no clock. Timestamps and user ids arrive as data. Test-only
// serialization is for the vector runner's JSON parsing, never for main sources.
plugins {
    alias(libs.plugins.kotlin.jvm)
}

kotlin { jvmToolchain(21) }

dependencies {
    testImplementation(libs.junit.jupiter)
    testImplementation(libs.kotlinx.serialization.json)
    testRuntimeOnly(libs.junit.platform.launcher)
}

// The vector runner reads the shared tree and this app's skip manifest off disk by path, outside the
// classpath Gradle fingerprints. Declared as inputs so a vectors-only change reruns the suite instead
// of being answered UP-TO-DATE or FROM-CACHE with a stale result.
tasks.test {
    useJUnitPlatform()
    inputs.dir(rootProject.file("../../vectors"))
        .withPropertyName("vectors")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.file(rootProject.file("vectors.skip.json"))
        .withPropertyName("vectorsSkipManifest")
        .withPathSensitivity(PathSensitivity.RELATIVE)
}
