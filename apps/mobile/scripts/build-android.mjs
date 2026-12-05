// Local Android builds (ruling 186: never EAS), one per variant (ruling 187):
//
//   pnpm --filter @cultivation/mobile build:android dev       # debug APK, io.github.zukertort.cultivation.dev
//   pnpm --filter @cultivation/mobile build:android release   # signed APK, io.github.zukertort.cultivation
//   ... add --install to install it on the phone connected over adb.
//
// android/ is regenerated from app.config.ts each time (`expo prebuild
// --clean`, continuous native generation), so the two variants never mix.
// The release build needs the keystore properties in ~/.gradle/gradle.properties
// (README.md, "Release keystore"); without them Gradle stops before signing.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const variant = process.argv[2];
if (variant !== "dev" && variant !== "release") {
  console.error("Usage: build-android.mjs dev|release [--install]");
  process.exit(1);
}
const install = process.argv.includes("--install");
const win = process.platform === "win32";
const env = { ...process.env, APP_VARIANT: variant === "release" ? "release" : "development" };
const run = (cmd, args, cwd = app) => execFileSync(cmd, args, { cwd, stdio: "inherit", env, shell: win });

if (!process.env.JAVA_HOME) console.warn("JAVA_HOME isn't set: Gradle will use whatever java is on PATH.");
run("pnpm", ["exec", "expo", "prebuild", "--platform", "android", "--clean", "--no-install"]);

// Native modules build with CMake and ninja. pnpm's deep node_modules paths pass 260 characters, which the SDK's
// default CMake 3.22.1 (ninja 1.10) can't read on Windows: the build loops on "build.ninja still dirty after 100
// tries". ninja 1.12 (CMake 3.30 and up) handles long paths, so point every module at the newest installed CMake.
const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
if (sdk) {
  const versions = existsSync(join(sdk, "cmake"))
    ? readdirSync(join(sdk, "cmake"))
        .filter((v) => /^\d+\.\d+\.\d+$/.test(v))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    : [];
  const newest = versions.at(-1);
  const [major, minor] = (newest ?? "0.0").split(".").map(Number);
  if (newest && (major > 3 || (major === 3 && minor >= 30))) {
    // A .properties file escapes backslashes and colons.
    const esc = (p) => p.replace(/\\/g, "\\\\").replace(/:/g, "\\:");
    writeFileSync(join(app, "android", "local.properties"), `sdk.dir=${esc(sdk)}\ncmake.dir=${esc(join(sdk, "cmake", newest))}\n`);
    console.log(`Using CMake ${newest} for native modules (long paths).`);
  } else if (win) {
    console.warn("No CMake 3.30 or newer in the Android SDK: native builds may fail on long paths. Install one with Android Studio's SDK Manager (SDK Tools, CMake).");
  }
}
const task = variant === "release" ? "assembleRelease" : "assembleDebug";
// The development build is for one arm64 phone: one ABI builds about 4 times faster. The release keeps every ABI.
const abis = variant === "dev" ? ["-PreactNativeArchitectures=arm64-v8a"] : [];
run(join(app, "android", win ? "gradlew.bat" : "gradlew"), [task, "--console=plain", ...abis], join(app, "android"));

const apk = join(app, "android", "app", "build", "outputs", "apk", variant === "release" ? "release" : "debug", `app-${variant === "release" ? "release" : "debug"}.apk`);
if (!existsSync(apk)) {
  console.error(`Built, but the APK isn't at ${apk}`);
  process.exit(1);
}
console.log(`\nAPK: ${apk}`);
if (install) {
  const adb = sdk ? join(sdk, "platform-tools", win ? "adb.exe" : "adb") : "adb";
  // -r keeps the app's data: an update, never a reinstall (a reinstall would delete the log).
  run(adb, ["install", "-r", apk]);
}
