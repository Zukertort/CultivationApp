/**
 * Release signing (ruling 186), applied at prebuild for the release variant
 * only (app.config.ts). The keystore and its passwords never enter the repo:
 * Gradle reads them from properties, normally set in the user's
 * ~/.gradle/gradle.properties:
 *
 *   CULTIVATION_RELEASE_STORE_FILE=C:/Users/<you>/keys/cultivation-release.jks
 *   CULTIVATION_RELEASE_STORE_PASSWORD=...
 *   CULTIVATION_RELEASE_KEY_ALIAS=cultivation
 *   CULTIVATION_RELEASE_KEY_PASSWORD=...
 *
 * A release task without them fails, instead of falling back to the debug
 * key: an APK signed with another key can't update the installed release
 * app, and reinstalling it deletes the log.
 */
const { withAppBuildGradle } = require("expo/config-plugins");

const MARK = "// cultivation: release signing (plugins/with-release-signing.js)";
const PROPS = ["CULTIVATION_RELEASE_STORE_FILE", "CULTIVATION_RELEASE_STORE_PASSWORD", "CULTIVATION_RELEASE_KEY_ALIAS", "CULTIVATION_RELEASE_KEY_PASSWORD"];

const SIGNING = `
        ${MARK}
        release {
            if (project.hasProperty('CULTIVATION_RELEASE_STORE_FILE')) {
                storeFile file(project.property('CULTIVATION_RELEASE_STORE_FILE'))
                storePassword project.property('CULTIVATION_RELEASE_STORE_PASSWORD')
                keyAlias project.property('CULTIVATION_RELEASE_KEY_ALIAS')
                keyPassword project.property('CULTIVATION_RELEASE_KEY_PASSWORD')
            }
        }`;

const GUARD = `
${MARK}
gradle.taskGraph.whenReady { graph ->
    def releaseTask = graph.allTasks.any { it.project == project && it.name.toLowerCase().contains('release') }
    def missing = ${JSON.stringify(PROPS).replace(/"/g, "'")}.findAll { !project.hasProperty(it) }
    if (releaseTask && !missing.isEmpty()) {
        throw new GradleException("Release signing: missing " + missing.join(', ') + ". Set them in ~/.gradle/gradle.properties (see apps/mobile/README.md); the keystore never goes in the repo.")
    }
}
`;

/** Patch android/app/build.gradle: a release signing config from properties, used by the release build type. */
function patch(gradle) {
  if (gradle.includes(MARK)) return gradle;
  const signingStart = gradle.indexOf("signingConfigs {");
  if (signingStart < 0) throw new Error("with-release-signing: no signingConfigs block in android/app/build.gradle");
  // Insert after the debug config: the first "}" that closes a block inside signingConfigs.
  const debugEnd = gradle.indexOf("        }", gradle.indexOf("debug {", signingStart));
  let out = gradle.slice(0, debugEnd + "        }".length) + SIGNING + gradle.slice(debugEnd + "        }".length);
  const releaseType = out.indexOf("release {", out.indexOf("buildTypes {"));
  const debugSigning = out.indexOf("signingConfig signingConfigs.debug", releaseType);
  if (releaseType < 0 || debugSigning < 0) throw new Error("with-release-signing: the release build type's signingConfig wasn't found");
  out = out.slice(0, debugSigning) + "signingConfig signingConfigs.release" + out.slice(debugSigning + "signingConfig signingConfigs.debug".length);
  return out + GUARD;
}

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (c) => {
    if (c.modResults.language !== "groovy") throw new Error("with-release-signing: expected a Groovy build.gradle");
    c.modResults.contents = patch(c.modResults.contents);
    return c;
  });
};
module.exports.patch = patch;
