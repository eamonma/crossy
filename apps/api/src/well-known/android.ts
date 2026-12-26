// The Digital Asset Links file (`/.well-known/assetlinks.json`), the Android twin of the Apple file beside
// it. Android fetches it from each host whose links the app claims (AndroidManifest.xml: crossy.party and
// the invite host) and opens those links in the app only when the file names the key that signed the app.
//
// One list stands behind every host. crossy.party's copy is a static file of the web app
// (apps/web/public/.well-known/assetlinks.json), and a test holds the two equal.

export const ASSET_LINKS_PATH = "/.well-known/assetlinks.json";

/** The Android app's id (apps/android/app/build.gradle.kts). */
export const ANDROID_PACKAGE = "party.crossy.app";

/**
 * SHA-256 fingerprints of the certificates release builds are signed with, as `AB:CD:...` in capitals.
 * Public by design. Empty until there is a release key: links then open in the browser. Never a debug key,
 * which would let any build made on that machine take the links.
 */
export const ANDROID_CERT_FINGERPRINTS: readonly string[] = [];

/** The file's content. With no key it is an empty list, which is valid and claims nothing. */
export function assetLinks(fingerprints: readonly string[]) {
  if (fingerprints.length === 0) return [];
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: ANDROID_PACKAGE,
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ];
}
