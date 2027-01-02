import java.util.zip.GZIPInputStream

// The open puzzle being worked on, as packages/studio-desk decides it (design/studio/DESK.md): the same program as the
// website's, run in Android's JavaScript sandbox. It knows :studio's document and no screen, account or storage.
plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.serialization)
}

android {
    namespace = "crossy.studio.desk"
    compileSdk = 36
    defaultConfig {
        minSdk = 29
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    testOptions { unitTests.all { it.useJUnitPlatform() } }
    // The same scenarios are played with node for an engine and with Android's own.
    sourceSets.getByName("test").kotlin.srcDirs("src/sharedTest/kotlin", "src/nodeHost/kotlin")
    sourceSets.getByName("androidTest") {
        kotlin.srcDir("src/sharedTest/kotlin")
        assets.srcDir(rootProject.file("../../vectors/studio/desk"))
    }
    packaging { resources.excludes += "META-INF/LICENSE*" }
}

kotlin { jvmToolchain(21) }

/** The program and the word list as the app has them, made from this checkout at every build and never committed. */
abstract class StudioAssets : DefaultTask() {
    @get:InputFiles
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val program: ConfigurableFileCollection

    @get:InputFile
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val words: RegularFileProperty

    @get:OutputDirectory
    abstract val assets: DirectoryProperty

    @TaskAction
    fun make() {
        val folder = assets.get().asFile.resolve("studio").apply { mkdirs() }
        program.singleFile.copyTo(folder.resolve("desk.js"), overwrite = true)
        // The APK packs it again, as well as this did.
        GZIPInputStream(words.get().asFile.inputStream()).use { from ->
            folder.resolve("words.bin").outputStream().use { from.copyTo(it) }
        }
    }
}

val studioProgram = rootProject.tasks.named("studioProgram")
val studioAssets = tasks.register<StudioAssets>("studioAssets") {
    program.from(studioProgram)
    words = rootProject.file("../../packages/fill/words/cwl-2024-01-07.words")
}
androidComponents.onVariants { variant ->
    variant.sources.assets?.addGeneratedSourceDirectory(studioAssets, StudioAssets::assets)
}

// The tests play vectors/studio/desk on the program, run by node (NodeProcess).
tasks.withType<Test>().configureEach {
    inputs.files(studioProgram).withPropertyName("studioProgram").withPathSensitivity(PathSensitivity.NONE)
    inputs.dir(rootProject.file("../../vectors/studio"))
        .withPropertyName("studioVectors")
        .withPathSensitivity(PathSensitivity.RELATIVE)
    val program = studioProgram.map { it.outputs.files.singleFile.path }
    doFirst { systemProperty("crossy.studio.program", program.get()) }
}

dependencies {
    api(project(":studio"))
    api(libs.kotlinx.coroutines.core)
    implementation(libs.javascriptengine)
    implementation(libs.concurrent.futures.ktx)
    // The sandbox's library brings it to run with and not to compile with, which takes ListenableFuture from whoever depends on
    // this and has it from a smaller library (:app's camera).
    api(libs.guava)
    testImplementation(testFixtures(project(":studio")))
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly(libs.junit.platform.launcher)
    // On an emulator: the sandbox itself, and what becomes of a puzzle when it ends (SandboxTests).
    androidTestImplementation(testFixtures(project(":studio")))
    androidTestImplementation(libs.androidx.test.runner)
    androidTestImplementation(libs.androidx.test.junit)
}
