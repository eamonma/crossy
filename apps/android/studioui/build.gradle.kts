// The Studio's screens: a maker's puzzles, and the one that is open. What a press does is the desk's (:studiodesk) and where a
// puzzle is kept is :studioaccount's; this draws, and says what was pressed.
plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.compose.compiler)
}

android {
    namespace = "crossy.studio.ui"
    compileSdk = 36
    defaultConfig {
        minSdk = 29
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    buildFeatures { compose = true }
    testOptions {
        unitTests.all { it.useJUnitPlatform() }
        unitTests.isIncludeAndroidResources = true
    }
    // The desk on node, as :studiodesk's own tests have it.
    sourceSets.getByName("test").kotlin.srcDir(project(":studiodesk").file("src/nodeHost/kotlin"))
    packaging { resources.excludes += "META-INF/LICENSE*" }
}

kotlin { jvmToolchain(21) }

val studioProgram = rootProject.tasks.named("studioProgram")
tasks.withType<Test>().configureEach {
    inputs.files(studioProgram).withPropertyName("studioProgram").withPathSensitivity(PathSensitivity.NONE)
    val program = studioProgram.map { it.outputs.files.singleFile.path }
    doFirst { systemProperty("crossy.studio.program", program.get()) }
}

dependencies {
    api(project(":studioaccount"))
    api(project(":studiodesk"))
    implementation(project(":ui"))
    implementation(project(":design"))
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.foundation)
    implementation(libs.compose.material3)
    implementation(libs.activity.compose)
    implementation(libs.lifecycle.runtime.compose)
    implementation(libs.kotlinx.coroutines.core)
    testImplementation(testFixtures(project(":studio")))
    testImplementation(testFixtures(project(":studioaccount")))
    testImplementation(libs.sqlite.bundled.jvm)
    testImplementation(libs.junit.jupiter)
    testImplementation(libs.kotlinx.coroutines.test)
    testRuntimeOnly(libs.junit.platform.launcher)
    // Compose on the JVM, JUnit 4 under Robolectric, as :ui's (ClueFieldTests).
    testImplementation(platform(libs.compose.bom))
    testImplementation(libs.compose.ui.test.junit4)
    testImplementation(libs.robolectric)
    testImplementation(libs.junit4)
    testRuntimeOnly(libs.junit.vintage.engine)
    // On an emulator: a maker's app that is killed as they type (KilledAppTests).
    androidTestImplementation(libs.sqlite.bundled)
    androidTestImplementation(testFixtures(project(":studioaccount")))
    androidTestImplementation(libs.androidx.test.runner)
    androidTestImplementation(libs.androidx.test.junit)
}
