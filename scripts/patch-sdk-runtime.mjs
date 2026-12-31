#!/usr/bin/env node
// The FLOP Testnet runtime moved to spec 1014062 (transaction version still 2)
// before @flop-labs/sdk qualified it: SDK 0.19.1 admits spec versions only up
// to 1014058, so FlopClient.createWithKeypair throws RUNTIME_INCOMPATIBLE and
// kfa cannot connect at all. Admit the live spec in the installed SDK copy.
// Idempotent; a no-op once the SDK ships a list that already includes it.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ADMIT = [1014062];
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const file = join(root, "node_modules/@flop-labs/sdk/dist/runtime-compatibility.js");
if (!existsSync(file)) process.exit(0);
let text = readFileSync(file, "utf8");
let changed = false;
for (const spec of ADMIT) {
  const literal = spec.toLocaleString("en-US").replace(/,/g, "_");
  if (text.includes(literal)) continue;
  const list = text.match(/SUPPORTED_SPEC_VERSIONS = Object\.freeze\(\[([^\]]+)\]\)/);
  if (!list) throw new Error("patch-sdk-runtime: SUPPORTED_SPEC_VERSIONS list not found");
  text = text.replace(list[0], `SUPPORTED_SPEC_VERSIONS = Object.freeze([${list[1]}, ${literal}])`);
  changed = true;
}
const max = Math.max(...ADMIT);
const range = text.match(/SUPPORTED_SPEC_VERSION_RANGE = Object\.freeze\(\{ min: ([\d_]+), max: ([\d_]+) \}\)/);
if (range && Number(range[2].replace(/_/g, "")) < max) {
  text = text.replace(range[0], `SUPPORTED_SPEC_VERSION_RANGE = Object.freeze({ min: ${range[1]}, max: ${max.toLocaleString("en-US").replace(/,/g, "_")} })`);
  changed = true;
}
if (changed) {
  writeFileSync(file, text);
  console.log(`patch-sdk-runtime: admitted spec ${ADMIT.join(", ")} in @flop-labs/sdk`);
}
