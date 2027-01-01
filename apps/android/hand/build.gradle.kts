// A handwritten letter (packages/hand/HAND.md): its bytes, its text, and the shape to fill, whole or up to a moment.
// packages/hand in Kotlin, function by function. It imports nothing, and HandPurityTest holds that: the one library here
// reads the vectors.
plugins {
    alias(libs.plugins.kotlin.jvm)
}

kotlin { jvmToolchain(21) }

dependencies {
    testImplementation(libs.junit.jupiter)
    testImplementation(libs.kotlinx.serialization.json)
    testRuntimeOnly(libs.junit.platform.launcher)
}

// The tests read vectors/hand and this build file by path, outside the classpath Gradle fingerprints.
tasks.test {
    useJUnitPlatform()
    inputs.file(project.file("build.gradle.kts"))
        .withPropertyName("handBuildScript")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.dir(rootProject.file("../../vectors/hand"))
        .withPropertyName("handVectors")
        .withPathSensitivity(PathSensitivity.RELATIVE)
}
