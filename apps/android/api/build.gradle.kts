// Adapter: REST client, auth session, token handling (CrossyAPI mirrored). Depends on
// protocol, and on :studioaccount for the two ports StudioAccountHttp fills, per the AD-2
// graph; secure token storage arrives via the app's composition root, not a dependency here.
plugins {
    alias(libs.plugins.kotlin.jvm)
    alias(libs.plugins.kotlin.serialization)
}

kotlin { jvmToolchain(21) }

dependencies {
    api(project(":protocol"))
    api(project(":studioaccount"))
    implementation(libs.kotlinx.coroutines.core)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.okhttp)
    testImplementation(testFixtures(project(":studio")))
    testImplementation(libs.junit.jupiter)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.okhttp.mockwebserver)
    testRuntimeOnly(libs.junit.platform.launcher)
}

tasks.test { useJUnitPlatform() }
