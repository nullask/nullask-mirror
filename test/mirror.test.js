import assert from "node:assert/strict";
import { test } from "node:test";
import { amountOut, inEth, pools, quote } from "../src/index.js";

// 1 ETH = 3,000 of each token
const mirror = { block: 1, reserves: pools.map((p) => (["USDC", "USDT"].includes(p.symbol) ? ["3000000000000", "1000000000000000000000"] : ["3000000000000000000000000", "1000000000000000000000"])) };

test("the formula takes the 0.3% fee", () => assert.equal(amountOut(1000n, 10n ** 6n, 10n ** 6n), 996n));

test("two tokens go through ETH", () => assert.deepEqual(quote(mirror, "USDC", "USDT", 3_000_000_000n).route, ["USDC", "ETH", "USDT"]));

test("a swap gives less than the pool price", () => assert.ok(quote(mirror, "ETH", "USDC", 10n ** 18n).out < 3_000_000_000n));

test("a bad request has no quote", () => {
  assert.equal(quote(mirror, "USDC", "USDC", 5n), null);
  assert.equal(quote(mirror, "USDC", "ETH", 0n), null);
  assert.equal(quote(mirror, "USDC", "NOPE", 5n), null);
});

test("the value in ETH comes from the pool", () => assert.equal(inEth(mirror, "USDC").toFixed(6), (1 / 3000).toFixed(6)));
