plugins {
    alias(libs.plugins.kotlin.jvm) apply false
    alias(libs.plugins.kotlin.android) apply false
    alias(libs.plugins.kotlin.serialization) apply false
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.android.library) apply false
    alias(libs.plugins.compose.compiler) apply false
}

// The Studio's program (design/studio/DESK.md), built from packages/studio-desk in this checkout and never committed. It
// needs node and `pnpm install`.
tasks.register<Exec>("studioProgram") {
    val packages = rootDir.resolve("../../packages")
    val desk = packages.resolve("studio-desk")
    val tsx = desk.resolve("node_modules/.bin/tsx")
    val program = layout.buildDirectory.file("studio/studio-desk.js")
    for (source in listOf("studio-desk", "studio", "fill", "clues", "typing", "copy", "definitions", "protocol", "engine")) {
        inputs.dir(packages.resolve("$source/src")).withPropertyName(source).withPathSensitivity(PathSensitivity.RELATIVE)
    }
    inputs.file(desk.resolve("scripts/bundle.ts")).withPropertyName("bundler").withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.file(rootDir.resolve("../../pnpm-lock.yaml")).withPropertyName("lockfile").withPathSensitivity(PathSensitivity.NONE)
    outputs.file(program)
    workingDir(desk)
    commandLine(tsx.path, "scripts/bundle.ts", program.get().asFile.path)
    doFirst {
        if (!tsx.exists()) throw GradleException("Run pnpm install first: the Studio's program is built from packages/studio-desk")
    }
}
