// Domain edge: kotlinx.serialization twins of every wire and REST payload
// (PROTOCOL.md §2–12), pinned by contract snapshots against packages/protocol —
// the D04 hand-kept-twin pattern, third consumer.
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

// DisplayNameVectorTests reads vectors/identity off disk by path, outside the classpath Gradle
// fingerprints. Declared as an input so a vectors-only change reruns the suite instead of being
// answered UP-TO-DATE or FROM-CACHE with a stale result.
tasks.test {
    useJUnitPlatform()
    inputs.dir(rootProject.file("../../vectors"))
        .withPropertyName("vectors")
        .withPathSensitivity(PathSensitivity.RELATIVE)
}
