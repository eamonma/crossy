// Adapter: Compose views — grid, key deck, chrome (CrossyUI mirrored). Imports store
// and design only, per the AD-2 graph; it renders what the store publishes and emits
// intents back, never touching transport or REST directly.
plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.compose.compiler)
}

android {
    namespace = "crossy.ui"
    compileSdk = 36
    defaultConfig {
        minSdk = 29
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    buildFeatures { compose = true }
    // The finish's sounds are packages/finish-sound's own files, and no copy of them (crossy.ui.finishsound).
    sourceSets.getByName("main").assets.srcDirs(rootProject.file("../../packages/finish-sound/sounds"))
    // What the back of a puzzle is to look like, for the pictures an emulator draws to be laid beside (FloorBackTests).
    sourceSets.getByName("androidTest").assets.srcDirs(rootProject.file("../../design/crews/long-player"), rootProject.file("../../vectors/long-player"))
    // The pure render helpers (CellFill, GridGeometry, InputActions) are JVM-testable with no
    // device: their smoke tests run on JUnit 5 as plain unit tests, matching the JVM modules.
    testOptions {
        unitTests.all { it.useJUnitPlatform() }
        // Robolectric reads the merged resources and manifest for the Compose UI tests.
        unitTests.isIncludeAndroidResources = true
    }
}

// Toolchain, not compileOptions: resolved via foojay so the build never depends on
// whatever JVM launched Gradle (the dev box ships a compiler-less JRE). Pinned to 21 to match
// the JVM modules this consumes (:store, :protocol build at 21): the unit test runtime must load
// their class files, and a 17 runtime cannot read a 21-compiled dependency.
kotlin { jvmToolchain(21) }

// The vector tests read vectors/ off disk by path, outside the classpath Gradle fingerprints. Declared as an input of every unit-test variant so a vectors-only change reruns the
// suite instead of being answered UP-TO-DATE or FROM-CACHE with a stale result.
val sharedVectors = rootProject.file("../../vectors")
tasks.withType<Test>().configureEach {
    inputs.dir(sharedVectors)
        .withPropertyName("vectors")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.dir(rootProject.file("fixtures/boards"))
        .withPropertyName("dressedPuzzles")
        .withPathSensitivity(PathSensitivity.RELATIVE)
}

/** Files that are somebody else's, put among the app's assets as they are, so that there is no copy to hold to them. */
abstract class SharedAssets : DefaultTask() {
    @get:InputFiles
    @get:PathSensitive(PathSensitivity.NAME_ONLY)
    abstract val files: ConfigurableFileCollection

    @get:OutputDirectory
    abstract val assets: DirectoryProperty

    @TaskAction
    fun put() {
        val folder = assets.get().asFile.resolve("show")
        folder.deleteRecursively()
        files.forEach { it.copyTo(folder.resolve(it.name)) }
    }
}

// What a show needs (crossy.ui.show): the faces that it cuts letters out of, beside the two that assets/slop has, and
// for the lab of a debug build the website's own shows.
androidComponents.onVariants { variant ->
    val faces = tasks.register<SharedAssets>("${variant.name}ShowAssets") {
        val folder = rootProject.file("../../packages/slop/src/node/faces")
        files.from(
            listOf("Newsreader-500-normal.ttf", "Newsreader-500-italic.ttf", "GeistMono-500-normal.ttf", "SchibstedGrotesk-600-normal.ttf").map(folder::resolve),
            listOf("OFL-Newsreader.txt", "OFL-GeistMono.txt", "OFL-SchibstedGrotesk.txt").map(folder::resolve),
        )
        if (variant.buildType == "debug") files.from(rootProject.file("../web/src/demo/shows.json"))
    }
    variant.sources.assets?.addGeneratedSourceDirectory(faces, SharedAssets::assets)
}

dependencies {
    implementation(project(":store"))
    implementation(project(":design"))
    // The follower's fold over the room's playback (RoomFollower), when a TV is in the room.
    implementation(project(":party"))
    // What a crew is called, who sits where, and where an invitation shows.
    implementation(project(":crews"))
    // What may be typed for Slop, and what a waiting room's answer draws.
    implementation(project(":slop"))
    // How a crew's floor moves, which crossy.ui.floor draws.
    implementation(project(":floor"))
    // What is on the back of a solved puzzle, which crossy.ui.floor lights.
    implementation(project(":longplayer"))
    // Which notes a finished puzzle plays, which crossy.ui.finishsound plays.
    implementation(project(":finishsound"))
    // The shape of a handwritten letter, which crossy.ui.hands fills.
    implementation(project(":hand"))
    // How a dressed puzzle's boards are read and where everything on them is, which crossy.ui.pictures draws.
    implementation(project(":boards"))
    // Where everything of a show is at a moment, which crossy.ui.show draws.
    implementation(project(":stage"))
    // What a show sounds like, which crossy.ui.finishsound plays.
    implementation(project(":showsound"))
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.foundation)
    implementation(libs.compose.material3)
    // BackHandler for the check-vote card's predictive-back dismissal (Wave 15.12).
    implementation(libs.activity.compose)
    implementation(libs.compose.ui.tooling.preview)
    implementation(libs.lifecycle.runtime.compose)
    implementation(libs.kotlinx.coroutines.core)
    debugImplementation(libs.compose.ui.tooling)
    testImplementation(libs.junit.jupiter)
    // Test-only: virtual time for the reconnect-overlay grace flow (RoomWeatherGraceTests drives
    // RoomWeather.overlayGrace on the test scheduler, the SessionDriverTests idiom).
    testImplementation(libs.kotlinx.coroutines.test)
    // Test-only: the JVM twin of the vector readers (the DisplayNameVectorTests idiom).
    testImplementation(libs.kotlinx.serialization.json)
    testRuntimeOnly(libs.junit.platform.launcher)
    // Test-only: Compose UI tests on the JVM (RoomDeckBackspaceTests), JUnit 4 under Robolectric,
    // run on the JUnit Platform by the vintage engine.
    testImplementation(platform(libs.compose.bom))
    testImplementation(libs.compose.ui.test.junit4)
    testImplementation(libs.robolectric)
    testImplementation(libs.junit4)
    testRuntimeOnly(libs.junit.vintage.engine)
    // On an emulator: the floor drawn by OpenGL, and points of it read back (FloorRendererTests).
    androidTestImplementation(libs.androidx.test.runner)
    androidTestImplementation(libs.androidx.test.junit)
}
