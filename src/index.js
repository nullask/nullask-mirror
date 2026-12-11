import spec from "./spec.js";

export const { tokens, pools } = spec;
export const bySymbol = (symbol) => tokens.find((t) => t.symbol === symbol);

/** Reads the result of the call: `{ block, reserves }`. reserves[i] = [token, ETH] of pools[i], in base units. */
export function decodeMirror(result) {
  const words = typeof result === "string" ? result.slice(2).match(/[0-9a-f]{64}/gi) ?? [] : [];
  const number = (i) => { if (!words[i]) throw new Error("The RPC did not give the pools."); return BigInt("0x" + words[i]); };
  const list = Number(number(1)) / 32;
  const reserves = pools.map((p, i) => {
    const at = list + 1 + Number(number(list + 1 + i)) / 32, pair = [number(at + 1), number(at + 2)];
    if (number(at) < 64n || pair.includes(0n)) throw new Error(`The ${p.symbol} pool is empty.`);
    return (p.flip ? pair.reverse() : pair).map(String);
  });
  return { block: Number(number(0)), reserves };
}

/** Reads all the pools in one call. */
export async function readMirror(rpc = spec.rpc) {
  const r = await fetch(rpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [spec.call, "latest"] }),
    signal: AbortSignal.timeout(8000),
  });
  const { result } = await r.json().catch(() => ({}));
  if (!result) throw new Error(`The RPC did not give the pools. Status ${r.status}.`);
  return decodeMirror(result);
}

/** Uniswap V2 formula with the 0.3% fee. */
export const amountOut = (input, rIn, rOut) => (input <= 0n ? 0n : (input * 997n * rOut) / (rIn * 1000n + input * 997n));

const index = (symbol) => pools.findIndex((p) => p.symbol === symbol);

/** A quote from the mirror: `{ out, route, impact }`, or null. input and out are in base units. */
export function quote(mirror, sell, buy, input) {
  if (sell === buy || input <= 0n) return null;
  let out = input, spot = 1;
  const route = [sell];
  for (const [a, b] of sell === "ETH" || buy === "ETH" ? [[sell, buy]] : [[sell, "ETH"], ["ETH", buy]]) {
    const r = mirror.reserves[index(a === "ETH" ? b : a)];
    if (!r) return null;
    const [tok, eth] = r.map(BigInt), [rIn, rOut] = a === "ETH" ? [eth, tok] : [tok, eth];
    out = amountOut(out, rIn, rOut);
    spot *= Number(rOut) / Number(rIn);
    route.push(b);
  }
  const fair = Number(input) * spot * 0.997 ** (route.length - 1);
  return { out, route, impact: Math.max(0, 1 - Number(out) / fair) };
}

/** How many ETH one token is worth in the mirror. */
export function inEth(mirror, symbol) {
  if (symbol === "ETH") return 1;
  const r = mirror.reserves[index(symbol)], t = bySymbol(symbol);
  return r && t ? Number(r[1]) / 1e18 / (Number(r[0]) / 10 ** t.decimals) : 0;
}

/** "40,000" with 6 decimals is 40000000000n. It cuts the digits that the token does not have. */
export function toUnits(text, decimals) {
  const [, whole, part = ""] = text.replaceAll(",", "").match(/^(\d+)(?:\.(\d+))?$/) ?? [];
  if (!whole) throw new Error("Enter a number, for example 40,000.");
  return BigInt(whole + part.slice(0, decimals).padEnd(decimals, "0"));
}

/** 40000500000n with 6 decimals is "40000.5". */
export function fromUnits(n, decimals) {
  const digits = n.toString().padStart(decimals + 1, "0"), at = digits.length - decimals;
  const part = digits.slice(at).replace(/0+$/, "");
  return digits.slice(0, at) + (part && "." + part);
}
