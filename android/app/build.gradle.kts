plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.geodata.gps"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.geodata.gps"
        minSdk = 26
        targetSdk = 35
        versionCode = 122
        versionName = "2.4.1"
    }

    signingConfigs {
        create("releaseStable") {
            val ks = file("geodata-signing.jks")
            if (ks.exists()) {
                storeFile = ks
                storePassword = "geodata_android_sign"
                keyAlias = "geodata"
                keyPassword = "geodata_android_sign"
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // Use persistent project keystore so APK updates from the repo upgrade in-place
            // without losing POIs, photos, IndexedDB gallery index, or settings.
            signingConfig = if (file("geodata-signing.jks").exists()) {
                signingConfigs.getByName("releaseStable")
            } else {
                signingConfigs.getByName("debug")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

// Automatically sync the root web app (index.html, live.html, ayuda.html, docs/, PDF, css/, js/, vendor/, thumbs/) into APK assets/www/
val syncWebAssets by tasks.registering(Sync::class) {
    from(rootProject.projectDir.parentFile) {
        include("index.html", "live.html", "ayuda.html", "Guia_geoData_GPS.pdf", "docs/**", "css/**", "js/**", "vendor/**", "thumbs/**")
    }
    into(layout.projectDirectory.dir("src/main/assets/www"))
}

tasks.named("preBuild") {
    dependsOn(syncWebAssets)
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.2")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.browser:browser:1.8.0")
    implementation("androidx.exifinterface:exifinterface:1.3.7")
    implementation("androidx.health.connect:connect-client:1.1.0")
    implementation("com.google.android.gms:play-services-auth:21.3.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
}
