// Adapter: design tokens — grounds, roster, type scale, motion constants (CrossyDesign
// mirrored). Pure values (ARGB ints, dp/sp scalars, durations); :ui maps them to Compose
// types. Kept JVM-pure so token twins are testable headlessly against the iOS/web values.
plugins {
    alias(libs.plugins.kotlin.jvm)
}

kotlin { jvmToolchain(21) }

dependencies {
    testImplementation(libs.junit.jupiter)
    // Test-only: the JSON reader for CrosstopherVectorTests and ThemeVectorTests (vectors/). The main source
    // set stays dependency-free.
    testImplementation(libs.kotlinx.serialization.json)
    testRuntimeOnly(libs.junit.platform.launcher)
}

tasks.test {
    useJUnitPlatform()
    // CrosstopherVectorTests and ThemeVectorTests read vectors/ off disk by path, outside the classpath Gradle
    // fingerprints. Declared as an input so a vectors-only change reruns the suite.
    inputs.dir(rootProject.file("../../vectors"))
        .withPropertyName("vectors")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    // ThemeVectorTests checks each theme's name against :ui's generated settings strings, by path.
    inputs.file(rootProject.file("ui/src/main/res/values/copy_settings.xml"))
        .withPropertyName("settingsCopy")
        .withPathSensitivity(PathSensitivity.RELATIVE)
}
