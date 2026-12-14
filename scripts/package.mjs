import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const releaseDir = path.join(root, "release");

function run(cmd, args, cwd = root) {
  execFileSync(cmd, args, { cwd, stdio: "inherit" });
}

function zipDir(srcDir, outZip) {
  fs.rmSync(outZip, { force: true });
  run("zip", ["-rq", outZip, "."], srcDir);
}

function verifyZip(zipPath, { expectCrazyGamesSdk }) {
  const listing = execFileSync("unzip", ["-Z1", zipPath], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
  if (!listing.includes("index.html")) {
    throw new Error(`${path.basename(zipPath)} is missing root index.html`);
  }
  const html = execFileSync("unzip", ["-p", zipPath, "index.html"], { encoding: "utf8" });
  if (/(src|href)="\//.test(html)) {
    throw new Error(`${path.basename(zipPath)} contains root-relative asset paths`);
  }
  const hasSdk = html.includes("crazygames-sdk-v3.js");
  if (expectCrazyGamesSdk && !hasSdk) {
    throw new Error(`${path.basename(zipPath)} is missing CrazyGames SDK v3 script`);
  }
  if (!expectCrazyGamesSdk && hasSdk) {
    throw new Error(`${path.basename(zipPath)} should not include CrazyGames SDK script`);
  }
  const sizeKb = (fs.statSync(zipPath).size / 1024).toFixed(1);
  console.log(`✓ ${path.relative(root, zipPath)} (${sizeKb} KB, ${listing.length} files)`);
}

fs.mkdirSync(releaseDir, { recursive: true });
run("npm", ["test"]);
run("npm", ["run", "build"]);
run("npm", ["run", "build:crazygames"]);

const itchZip = path.join(releaseDir, "philokanoid-itch.zip");
const crazyZip = path.join(releaseDir, "philokanoid-crazygames.zip");

zipDir(path.join(root, "dist"), itchZip);
zipDir(path.join(root, "dist-crazygames"), crazyZip);

verifyZip(itchZip, { expectCrazyGamesSdk: false });
verifyZip(crazyZip, { expectCrazyGamesSdk: true });
