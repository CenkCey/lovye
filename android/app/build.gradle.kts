import groovy.json.JsonSlurper

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val release = (JsonSlurper().parse(rootDir.resolve("../package.json")) as Map<*, *>)["version"] as String
val (major, minor, patch) = release.split(".").map(String::toInt)
val keystore: String? = System.getenv("LOVYE_KEYSTORE")

android {
    namespace = "dev.cenkcey.lovye"
    compileSdk = 36

    defaultConfig {
        applicationId = "dev.cenkcey.lovye"
        minSdk = 30
        targetSdk = 36
        versionCode = major * 10_000 + minor * 100 + patch
        versionName = release
    }

    signingConfigs {
        if (keystore != null) {
            create("release") {
                storeFile = file(keystore)
                storePassword = System.getenv("LOVYE_KEYSTORE_PASSWORD")
                keyAlias = "lovye"
                keyPassword = System.getenv("LOVYE_KEYSTORE_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.getByName(if (keystore != null) "release" else "debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

dependencies {
    implementation("androidx.core:core:1.16.0")
    implementation("com.journeyapps:zxing-android-embedded:4.3.0")
}

tasks.named("preBuild") {
    doFirst {
        check(file("src/main/assets/web/index.html").exists()) { "The phone interface is missing. Run: npm run android:sync" }
    }
}
