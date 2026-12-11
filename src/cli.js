#!/usr/bin/env node
import { formatUnits, parseUnits } from "viem";
import { bySymbol, quote, readMirror, tokens } from "./index.js";

const [amount = "", sell = "", buy = ""] = process.argv.slice(2);
const a = bySymbol(sell.toUpperCase()), b = bySymbol(buy.toUpperCase()), size = amount.replace(/,/g, "");
if (!(Number(size) > 0) || !a || !b || a === b) {
  console.error(`Use: nullask-mirror <size> <sell> <buy>\nTokens: ${tokens.map((t) => t.symbol).join(" ")}\nYour own Ethereum RPC: set NULLASK_RPC.`);
  process.exit(2);
}
try {
  const mirror = await readMirror(process.env.NULLASK_RPC || undefined);
  const q = quote(mirror, a.symbol, b.symbol, parseUnits(size, a.decimals));
  const out = Number(formatUnits(q.out, b.decimals)).toLocaleString("en-US", { maximumFractionDigits: 6 });
  console.log(`${out} ${b.symbol}\nRoute ${q.route.join(" > ")}. Price impact ${(q.impact * 100).toFixed(2)}%. Ethereum block ${mirror.block}.`);
} catch (e) { console.error(e.message); process.exit(1); }
