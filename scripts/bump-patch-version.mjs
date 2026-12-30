import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

function parseSemver(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) {
    throw new Error(`Unsupported version "${version}". Expected major.minor.patch.`);
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function headVersion() {
  try {
    const raw = execFileSync("git", ["show", "HEAD:package.json"], {
      encoding: "utf8",
    });
    return JSON.parse(raw).version;
  } catch {
    return readJson("package.json").version;
  }
}

const current = parseSemver(headVersion());
const nextVersion = `${current.major}.${current.minor}.${current.patch + 1}`;

const pkg = readJson("package.json");
pkg.version = nextVersion;
writeJson("package.json", pkg);

const lock = readJson("package-lock.json");
lock.version = nextVersion;
if (lock.packages?.[""]) {
  lock.packages[""].version = nextVersion;
}
writeJson("package-lock.json", lock);

console.log(`Bumped patch version to ${nextVersion}`);
