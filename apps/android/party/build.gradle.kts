// The follower's fold (vectors/party/follow.json): the pure function every device runs to follow
// the room's playback. JVM-pure and IO-free: no clock, no randomness, no networking, no UI. Its
// main source set declares no dependency; PartyPurityTest holds that. The JSON parsing lives in
// the test source set only, for the vector reader.
plugins {
    alias(libs.plugins.kotlin.jvm)
}

kotlin { jvmToolchain(21) }

dependencies {
    testImplementation(libs.junit.jupiter)
    testImplementation(libs.kotlinx.serialization.json)
    testRuntimeOnly(libs.junit.platform.launcher)
}

// FollowVectorTests reads vectors/party/follow.json off disk by path, outside the classpath Gradle
// fingerprints, and PartyPurityTest reads this build file. Both are declared as inputs so a change
// to either reruns the suite instead of being answered UP-TO-DATE or FROM-CACHE.
tasks.test {
    useJUnitPlatform()
    inputs.file(project.file("build.gradle.kts"))
        .withPropertyName("partyBuildScript")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.dir(rootProject.file("../../vectors/party"))
        .withPropertyName("partyVectors")
        .withPathSensitivity(PathSensitivity.RELATIVE)
}
