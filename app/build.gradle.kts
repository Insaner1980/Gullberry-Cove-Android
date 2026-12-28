import io.gitlab.arturbosch.detekt.Detekt
import org.jlleitschuh.gradle.ktlint.reporter.ReporterType

plugins {
    id("com.android.application")
    alias(libs.plugins.ktlint)
    alias(libs.plugins.detekt)
    alias(libs.plugins.dependency.check)
}

// The local CodeQL runner invokes clean. Keep signed bundles and normal test results intact.
if (providers.environmentVariable("CODEQL_EXTRACTOR_JAVA_ROOT").isPresent) {
    layout.buildDirectory.set(rootProject.layout.buildDirectory.dir("codeql/app"))
}

val game = rootProject.layout.projectDirectory.dir("game")
val npm = if (System.getProperty("os.name").startsWith("Windows")) listOf("cmd", "/c", "npm.cmd") else listOf("npm")
val installGame = tasks.register<Exec>("installGame") {
    workingDir(game)
    commandLine(npm + listOf("ci", "--no-audit", "--no-fund"))
    inputs.files(game.file("package.json"), game.file("package-lock.json"))
    outputs.dir(game.dir("node_modules"))
}
val buildGame = tasks.register<Exec>("buildGame") {
    dependsOn(installGame)
    workingDir(game)
    commandLine(npm + listOf("run", "build:android"))
    inputs.files(
        game.asFileTree.matching {
            include("src/**", "public/**", "distribution/logo/**", "index.html", "*.json", "vite.config.ts")
        }
    )
    outputs.dir(game.dir("dist/android"))
}
val syncGame = tasks.register<Sync>("syncGame") {
    dependsOn(buildGame)
    from(game.dir("dist/android"))
    into(layout.buildDirectory.dir("generated/gameAssets"))
}
tasks.named("preBuild") { dependsOn(syncGame) }

android {
    namespace = "com.finnvek.gullberrycove"
    compileSdk { version = release(37) { minorApiLevel = 2 } }
    defaultConfig {
        applicationId = "com.finnvek.gullberrycove"
        minSdk = 24
        targetSdk = 37
        versionCode = 1
        val adApp = providers.gradleProperty("coveAdApp").orNull.orEmpty()
        val adUnit = providers.gradleProperty("coveRewardedUnit").orNull.orEmpty()
        val interstitial = providers.gradleProperty("coveInterstitialUnit").orNull.orEmpty()
        require(interstitial.isEmpty() || interstitial.matches(Regex("ca-app-pub-[0-9]+/[0-9]+")))
        buildConfigField("String", "INTERSTITIAL_UNIT", "\"$interstitial\"")
        require(adApp.isEmpty() || adApp.matches(Regex("ca-app-pub-[0-9]+~[0-9]+")))
        require(adUnit.isEmpty() || adUnit.matches(Regex("ca-app-pub-[0-9]+/[0-9]+")))
        buildConfigField("boolean", "TEST_ADS", "false")
        buildConfigField("String", "AD_APP", "\"$adApp\"")
        buildConfigField("String", "AD_UNIT", "\"$adUnit\"")
        buildConfigField("boolean", "ADULT_AUDIENCE", (providers.gradleProperty("coveAdultAudience").orNull == "true").toString())
        manifestPlaceholders["adAppId"] = adApp
        versionName = "1.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    buildTypes {
        debug {
            // Connected tests uninstall their target. Keep the player's installed game intact.
            if (gradle.startParameter.taskNames.any { it.substringAfterLast(':').startsWith("connected") }) {
                applicationIdSuffix = ".instrumented"
            }
            if (providers.gradleProperty("coveTestAds").orNull == "true") {
                val sample = "ca-app-pub-3940256099942544"
                manifestPlaceholders["adAppId"] = "$sample~3347511713"
                buildConfigField("boolean", "TEST_ADS", "true")
                buildConfigField("String", "AD_APP", "\"$sample~3347511713\"")
                buildConfigField("String", "AD_UNIT", "\"$sample/5224354917\"")
                buildConfigField("String", "INTERSTITIAL_UNIT", "\"$sample/1033173712\"")
            }
        }
    }
    buildFeatures { buildConfig = true }
    sourceSets["main"].assets.directories.add(layout.buildDirectory.dir("generated/gameAssets").get().asFile.absolutePath)
}
ktlint {
    version.set(libs.versions.ktlint)
    android.set(true)
    reporters {
        reporter(ReporterType.PLAIN)
        reporter(ReporterType.CHECKSTYLE)
    }
    filter {
        exclude("**/generated/**")
        exclude("**/build/**")
    }
}

detekt {
    buildUponDefaultConfig = true
    config.setFrom(rootProject.file("config/detekt.yml"))
    source.setFrom("src/main/java", "src/test/java", "src/androidTest/java")
}

tasks.withType<Detekt>().configureEach {
    jvmTarget = "17"
    reports {
        xml.required.set(true)
        html.required.set(true)
        sarif.required.set(true)
    }
}
dependencyCheck {
    suppressionFiles = listOf(rootProject.file("config/dependency-check-suppressions.xml").absolutePath)
    formats = listOf("HTML", "JSON")
    outputDirectory = rootProject.layout.projectDirectory.dir("reports")
    scanConfigurations = listOf("debugRuntimeClasspath", "releaseRuntimeClasspath")
    failBuildOnCVSS = 7f
    failOnError = true
    autoUpdate = providers.environmentVariable("DEPENDENCY_CHECK_AUTO_UPDATE")
        .map { it.lowercase() in listOf("1", "true", "yes", "on") }.getOrElse(true)
    analyzers {
        // OSS Index requires credentials; the NVD analyzer remains enabled.
        ossIndex { enabled = false }
    }
    nvd {
        providers.environmentVariable("NVD_API_KEY").orNull
            ?.trim()?.takeIf { it.isNotEmpty() }?.let { apiKey = it }
    }
}

tasks.withType<org.owasp.dependencycheck.gradle.tasks.ConfiguredTask>().configureEach {
    data.directory.set(
        providers.environmentVariable("DEPENDENCY_CHECK_DATA_DIRECTORY")
            .orElse(rootProject.layout.projectDirectory.dir(".gradle/dependency-check-data").asFile.absolutePath)
    )
}

// Kotlin analysis in the ruleset still requests the unmaintained LZ4 artifact.
configurations.named("ktlintRuleset") {
    resolutionStrategy.dependencySubstitution {
        substitute(module("org.lz4:lz4-java")).using(module("at.yawk.lz4:lz4-java:1.17.1"))
    }
}

dependencies {
    lintChecks(libs.android.security.lints)
    ktlintRuleset(libs.compose.rules.ktlint)
    implementation(libs.billing)
    implementation(libs.work.runtime)
    implementation(libs.ads)
    implementation(libs.ump)
    implementation(libs.activity)
    constraints {
        implementation(libs.guava)
        implementation(libs.okio)
        add("ktlintRuleset", "com.google.guava:guava:33.8.0-jre")
        add("ktlintRuleset", "io.opentelemetry:opentelemetry-api:1.69.1")
        add("ktlint", "ch.qos.logback:logback-classic:1.6.10")
        add("ktlint", "ch.qos.logback:logback-core:1.6.10")
        // Android Lint resolves a separate copy of the build-tool libraries.
        add("androidLintTool", "com.google.guava:guava:33.8.0-jre")
        add("androidLintTool", "org.apache.commons:commons-lang3:3.22.0")
        add("androidLintTool", "org.apache.httpcomponents:httpclient:4.5.14")
        add("androidLintTool", "org.bouncycastle:bcpkix-jdk18on:1.87")
        add("androidLintTool", "org.bouncycastle:bcprov-jdk18on:1.87")
        implementation("androidx.fragment:fragment:1.9.2") {
            because("The document picker requires Activity Result compatible fragments")
        }
    }
    implementation(libs.webkit)
    testImplementation(libs.junit)
    androidTestImplementation(libs.test.ext)
    androidTestImplementation(libs.test.runner)
}
