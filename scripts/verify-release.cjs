const fs = require("node:fs"),
  assert = require("node:assert/strict");
const { version, main: entry, build } = require("../package.json");
const path = require("node:path");
const { verify } = require("../updates.cjs");
async function main() {
  const { extractFile } = await import("@electron/asar");
  const asar = "release/win-unpacked/resources/app.asar";
  const manifest = JSON.parse(extractFile(asar, "package.json").toString());
  assert.equal(manifest.version, version);
  assert.equal(manifest.main, entry);
  // Walk static main-process imports independently from the packaging list.
  // Merely checking the declared files would miss omissions from that list.
  const required = new Set([
    entry,
    "preload.cjs",
    "runtime/kernel.py",
    "runtime/rebuild.py",
    "public/nexus.ico",
  ]);
  for (const file of required) {
    if (!file.endsWith(".cjs")) continue;
    const source = fs.readFileSync(file, "utf8");
    for (const [, ref] of source.matchAll(
      /require\(\s*["'](\.\.?\/[^"']+\.cjs)["']\s*\)/g,
    )) {
      required.add(path.posix.join(path.posix.dirname(file), ref));
    }
  }
  for (const file of required)
    assert(
      build.files.includes(file),
      "Runtime file not included in build.files: " + file,
    );
  for (const file of build.files)
    if (/\.(?:cjs|py|ico)$/.test(file)) required.add(file);
  for (const file of fs.readdirSync("dist", { recursive: true })) {
    const name = path.join("dist", file);
    if (fs.statSync(name).isFile())
      required.add(name.replaceAll(path.sep, "/"));
  }
  assert(required.has("dist/index.html"), "Missing local renderer build");
  for (const filename of required) {
    assert.ok(
      extractFile(asar, path.normalize(filename)).equals(
        fs.readFileSync(filename),
      ),
      "Missing or stale component " + filename,
    );
  }
  console.log(
    "Checked",
    required.size,
    "runtime and renderer files in the packaged app",
  );
  const metadata = fs.readFileSync("release/latest.yml", "utf8");
  const provider = fs.readFileSync(
    "release/win-unpacked/resources/app-update.yml",
    "utf8",
  );
  for (const line of ["provider: github", "owner: RJL816", "repo: NexusOS"])
    assert(provider.split(/\r?\n/).includes(line));
  const name = "NexusOS-Setup-" + version + ".exe";
  assert.equal(metadata.match(/^version: (.+)$/m)?.[1], version);
  assert.equal(metadata.match(/^path: (.+)$/m)?.[1], name);
  assert.equal(metadata.match(/^\s*- url: (.+)$/m)?.[1], name);
  const hashes = [...metadata.matchAll(/^\s*sha512: (.+)$/gm)].map((m) => m[1]);
  assert.equal(hashes.length, 2);
  assert.equal(hashes[0], hashes[1]);
  assert(fs.statSync("release/" + name + ".blockmap").size > 1000);
  assert.equal(
    Number(metadata.match(/^\s*size: (\d+)$/m)?.[1]),
    fs.statSync("release/" + name).size,
  );
  await verify("release/" + name, hashes[0]);
  console.log(
    "Verified update URL, version, package length, SHA-512 and blockmap for",
    name,
  );
}
main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
