// The quote must be equal to the quote of the Uniswap V2 router at the same block.
import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeFunctionResult, encodeFunctionData, parseAbi } from "viem";
import { bySymbol, quote, readMirror } from "../src/index.js";

const rpc = process.env.NULLASK_RPC || "https://ethereum-rpc.publicnode.com";
const abi = parseAbi(["function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[] amounts)"]);

test("the mirror and the router agree", async () => {
  const mirror = await readMirror(rpc), input = 40_000n * 10n ** 6n, path = ["USDC", "ETH", "LINK"];
  const data = encodeFunctionData({ abi, args: [input, path.map((s) => bySymbol(s).address)] });
  const r = await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D", data }, "0x" + mirror.block.toString(16)] }) });
  const { result, error } = await r.json();
  assert.ok(result, error?.message);
  assert.equal(quote(mirror, "USDC", "LINK", input).out, decodeFunctionResult({ abi, data: result }).at(-1));
});
