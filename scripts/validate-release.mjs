import { existsSync, readFileSync } from "node:fs";

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

const packageJson = readJson("package.json");
const manifest = readJson("manifest.json");
const versions = readJson("versions.json");
const releaseTag = process.argv[2];

const fail = (message) => {
  throw new Error(`Release validation failed: ${message}`);
};

if (typeof packageJson.version !== "string" || typeof manifest.version !== "string") {
  fail("package.json and manifest.json must both contain a version.");
}
if (!/^\d+\.\d+\.\d+$/.test(manifest.version)) {
  fail(`manifest version must use x.y.z, received ${manifest.version}.`);
}
if (packageJson.version !== manifest.version) {
  fail(
    `package.json version ${packageJson.version} does not match manifest ${manifest.version}.`
  );
}
if (versions[manifest.version] !== manifest.minAppVersion) {
  fail("versions.json must map the manifest version to minAppVersion.");
}
if (releaseTag && releaseTag !== manifest.version) {
  fail(`release tag ${releaseTag} does not match manifest ${manifest.version}.`);
}
if (manifest.id !== "mermaid-box" || !/^[a-z-]+$/.test(manifest.id)) {
  fail("manifest id is invalid.");
}
if (manifest.id.endsWith("plugin") || manifest.id.includes("obsidian")) {
  fail("manifest id contains a reserved value.");
}
if (
  typeof manifest.name !== "string" ||
  /obsidian|plugin/i.test(manifest.name) ||
  !/^[\x20-\x7E]+$/.test(manifest.name)
) {
  fail("manifest name is not marketplace-compatible.");
}
if (
  typeof manifest.description !== "string" ||
  manifest.description.length > 250 ||
  !/[.!?]$/.test(manifest.description)
) {
  fail("manifest description must be at most 250 characters and end with punctuation.");
}
if (typeof manifest.isDesktopOnly !== "boolean") {
  fail("manifest isDesktopOnly must be a boolean.");
}
if (typeof manifest.minAppVersion !== "string" || !manifest.minAppVersion.trim()) {
  fail("manifest minAppVersion is required.");
}
if (!existsSync("main.js") || !existsSync("styles.css")) {
  fail("main.js and styles.css must exist after the production build.");
}
