import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { copies, text as spec } from "../scripts/sync.mjs";
import { amountOut, bySymbol, decodeMirror, fromUnits, inEth, pools, quote, tokens, toUnits } from "../src/index.js";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const v = JSON.parse(read("vectors.json")), mirror = decodeMirror(v.result);
const near = (a, b) => assert.ok(Math.abs(a - b) <= Math.abs(b) * 1e-9, `${a} is not ${b}`);

test("the reply of the RPC becomes the mirror", () => {
  assert.equal(mirror.block, v.block);
  pools.forEach((p, i) => assert.deepEqual(mirror.reserves[i], v.reserves[p.symbol]));
});

test("a bad reply is an error", () => {
  for (const bad of [null, "", "0x", v.result.slice(0, -192), "0x" + "f".repeat(64 * 48), "0x" + "0".repeat(64 * 48)]) assert.throws(() => decodeMirror(bad));
});

for (const q of v.quotes)
  test(`vector: ${q.size} ${q.sell} to ${q.buy}`, () => {
    const r = quote(mirror, q.sell, q.buy, toUnits(q.size, bySymbol(q.sell).decimals));
    assert.deepEqual([String(r.out), r.route], [q.out, q.route]);
    near(r.impact, q.impact);
  });

test("the formula takes the 0.3% fee", () => assert.equal(amountOut(1000n, 10n ** 6n, 10n ** 6n), 996n));

test("a bad request has no quote", () => {
  assert.equal(quote(mirror, "USDC", "USDC", 5n), null);
  assert.equal(quote(mirror, "USDC", "ETH", 0n), null);
  assert.equal(quote(mirror, "USDC", "NOPE", 5n), null);
});

test("the value in ETH comes from the pool", () => tokens.forEach((t) => near(inEth(mirror, t.symbol), v.inEth[t.symbol])));

test("a size becomes base units and comes back", () => {
  for (const u of v.units) {
    assert.equal(String(toUnits(u.text, u.decimals)), u.n);
    assert.equal(fromUnits(BigInt(u.n), u.decimals), u.back);
  }
  for (const bad of v.bad) assert.throws(() => toUnits(bad, 6), /Enter a number/);
});

test("the other languages have the same data and the same version", () => {
  for (const f of copies) assert.equal(readFileSync(f, "utf8"), spec, "Run: pnpm sync");
  const { version } = JSON.parse(read("package.json"));
  for (const f of ["python/pyproject.toml", "rust/Cargo.toml"]) assert.equal(read(f).match(/^version = "(.*)"/m)[1], version, f);
});
