plugins {
    alias(libs.plugins.kotlin.jvm) apply false
    alias(libs.plugins.kotlin.android) apply false
    alias(libs.plugins.kotlin.serialization) apply false
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.android.library) apply false
    alias(libs.plugins.compose.compiler) apply false
}

/**
 * The Studio's program (design/studio/DESK.md), built from packages/studio-desk in this checkout and never committed. It needs
 * node and `corepack pnpm install` (ARCHITECTURE.md, "Building from a clone").
 */
abstract class StudioProgram : DefaultTask() {
    /** Whatever a package can give it, so what is built is never older than the checkout. */
    @get:InputFiles
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val sources: ConfigurableFileCollection

    @get:Internal
    abstract val repository: DirectoryProperty

    @get:OutputFile
    abstract val program: RegularFileProperty

    @get:Inject
    abstract val exec: ExecOperations

    @TaskAction
    fun bundle() {
        val root = repository.get().asFile
        val desk = root.resolve("packages/studio-desk")
        val tsx = desk.resolve("node_modules/tsx/dist/cli.mjs")
        val install = "run `corepack pnpm install` in $root, then build again"
        if (!hasNode()) {
            val version = root.resolve(".node-version").readText().trim()
            throw GradleException("There is no node here, and the Studio is built with it: install Node $version or later, $install.")
        }
        if (!tsx.exists()) throw GradleException("What the Studio is built with is not installed: $install.")
        val result = exec.exec {
            workingDir(desk)
            commandLine("node", tsx.path, "scripts/bundle.ts", program.get().asFile.path)
            isIgnoreExitValue = true
        }
        // A package that came with the last pull is the usual cause. What the bundler said is above.
        if (result.exitValue != 0) throw GradleException("The Studio could not be built: $install.")
    }

    private fun hasNode(): Boolean = try {
        exec.exec {
            commandLine("node", "--version")
            standardOutput = java.io.ByteArrayOutputStream()
        }
        true
    } catch (_: Exception) {
        false
    }
}

tasks.register<StudioProgram>("studioProgram") {
    val root = rootDir.resolve("../..")
    repository = root
    sources.from(
        fileTree(root.resolve("packages")) {
            include("*/src/**", "*/generated/**", "*/package.json", "studio-desk/scripts/**")
            exclude("**/*.test.ts")
        },
        root.resolve("pnpm-lock.yaml"),
    )
    program = layout.buildDirectory.file("studio/studio-desk.js")
}
