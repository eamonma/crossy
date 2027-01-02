// The sounds of a show (vectors/stage/README.md, "Sounds"), made from arithmetic alone: the website's fourteen and its
// room (apps/web/src/art/ending/sound), sample for sample, and all that is heard of one show as one sound. JVM-pure:
// no file, no clock, no chance but a seeded one, and nothing that plays. ShowSoundPurityTest holds that.
plugins {
    alias(libs.plugins.kotlin.jvm)
}

kotlin { jvmToolchain(21) }

dependencies {
    api(project(":stage"))
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly(libs.junit.platform.launcher)
}

// The tests read the website's numbers and this build file by path, outside the classpath Gradle fingerprints.
tasks.test {
    useJUnitPlatform()
    inputs.file(project.file("build.gradle.kts"))
        .withPropertyName("showSoundBuildScript")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.file(rootProject.file("../web/src/art/ending/sound/heard.json"))
        .withPropertyName("showSoundHeard")
        .withPathSensitivity(PathSensitivity.RELATIVE)
}
