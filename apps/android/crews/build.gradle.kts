// The rules of crews a client runs (PROTOCOL.md section 12d, vectors/crews): where an invitation shows,
// what a crew nobody named is called, which crew a finish is, where a chair is drawn, and when to ask for
// invitations. JVM-pure and IO-free: no clock, no randomness, no networking, no UI. It imports :protocol
// for the wire shapes the rules read and nothing else; CrewsPurityTest holds that.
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

// CrewVectorTests reads vectors/crews off disk by path, outside the classpath Gradle fingerprints, and
// CrewsPurityTest reads this build file and the sources. Declared as inputs so a change to either reruns
// the suite instead of being answered UP-TO-DATE or FROM-CACHE.
tasks.test {
    useJUnitPlatform()
    inputs.file(project.file("build.gradle.kts"))
        .withPropertyName("crewsBuildScript")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.dir(rootProject.file("../../vectors/crews"))
        .withPropertyName("crewsVectors")
        .withPathSensitivity(PathSensitivity.RELATIVE)
}
