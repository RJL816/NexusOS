const fs = require("node:fs"),
  assert = require("node:assert/strict");
const { version } = require("../package.json");
const { verify } = require("../updates.cjs");
async function main() {
  const { extractFile } = await import("@electron/asar");
  for (const filename of require("../package.json").build.files.filter(
    (f) => f.endsWith(".cjs") || f.endsWith(".py") || f.endsWith(".ico"),
  )) {
    assert.deepEqual(
      extractFile("release/win-unpacked/resources/app.asar", filename),
      fs.readFileSync(filename),
      "Missing or stale component " + filename,
    );
  }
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
