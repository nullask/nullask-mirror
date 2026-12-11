// Copies src/spec.js to the Python, Go and Rust packages.
import { writeFileSync } from "node:fs";
import spec from "../src/spec.js";

export const copies = ["python/nullask_mirror/spec.json", "go/spec.json", "rust/src/spec.json"].map((f) => new URL(`../${f}`, import.meta.url));
export const text = JSON.stringify(spec, null, 2) + "\n";
if (import.meta.main ?? process.argv[1]?.endsWith("sync.mjs")) for (const f of copies) writeFileSync(f, text);
