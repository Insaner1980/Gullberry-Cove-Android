buildscript {
    dependencies {
        constraints {
            // Patch vulnerable transitive build-tool libraries found by dependency-check.
            classpath("com.fasterxml.jackson.core:jackson-core:2.23.1")
            classpath("com.fasterxml.jackson.core:jackson-databind:2.23.1")
            classpath("org.jsoup:jsoup:1.24.1")
            classpath("org.json:json:20260814")
            classpath("com.google.guava:guava:33.8.0-jre")
            classpath("org.apache.commons:commons-lang3:3.22.0")
            classpath("org.bitbucket.b_c:jose4j:0.9.7")
            classpath("org.bouncycastle:bcpkix-jdk18on:1.87")
            classpath("org.bouncycastle:bcprov-jdk18on:1.87")
            classpath("org.jdom:jdom2:2.0.6.1")
            // CodeQL 2.27.5 cannot extract Kotlin 2.5 yet.
            val kotlinVersion = if (providers.environmentVariable("CODEQL_EXTRACTOR_JAVA_ROOT").isPresent) "2.4.21" else "2.5.0"
            classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:$kotlinVersion")
        }
    }
}

plugins {
    id("com.android.application") version "9.5.3" apply false
    alias(libs.plugins.ktlint) apply false
    alias(libs.plugins.detekt) apply false
    alias(libs.plugins.dependency.check) apply false
    alias(libs.plugins.sonarqube)
}

sonar {
    properties {
        property("sonar.host.url", "https://sonarcloud.io")
        property("sonar.organization", "insaner1980")
        property("sonar.projectKey", "Insaner1980_Gullberry-Cove-Android")
        property("sonar.sources", "game/src")
        property("sonar.tests", "game/tests")
    }
}

tasks.named("sonar") {
    dependsOn(":app:assembleDebug", ":app:testDebugUnitTest", ":app:lintDebug")
}
