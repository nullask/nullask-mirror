import { decodeFunctionResult, encodeFunctionData, parseAbi } from "viem";

// The fixed set of tokens and Uniswap V2 pools (Ethereum). Each reader reads all of them, so a read does not show a pair.
export const tokens = [
  { symbol: "ETH", address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", decimals: 18 },
  { symbol: "USDC", address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", decimals: 6 },
  { symbol: "USDT", address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", decimals: 6 },
  { symbol: "DAI", address: "0x6B175474E89094C44Da98b954EedeAC495271d0F", decimals: 18 },
  { symbol: "WBTC", address: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", decimals: 8 },
  { symbol: "UNI", address: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", decimals: 18 },
  { symbol: "LINK", address: "0x514910771AF9Ca656af840dff83E8264EcF986CA", decimals: 18 },
  { symbol: "AAVE", address: "0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9", decimals: 18 },
  { symbol: "PEPE", address: "0x6982508145454Ce325dDbE47a25d4ec3d2311933", decimals: 18 },
  { symbol: "SHIB", address: "0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE", decimals: 18 },
];

export const bySymbol = (symbol) => tokens.find((t) => t.symbol === symbol);

// Each pool is token/ETH. flip = ETH is token0 in the contract.
export const pools = [
  { symbol: "USDC", pair: "0xB4e16d0168e52d35CaCD2c6185b44281Ec28C9Dc", flip: false },
  { symbol: "USDT", pair: "0x0d4a11d5EEaaC28EC3F61d100daF4d40471f1852", flip: true },
  { symbol: "DAI", pair: "0xA478c2975Ab1Ea89e8196811F51A7B7Ade33eB11", flip: false },
  { symbol: "WBTC", pair: "0xBb2b8038a1640196FbE3e38816F3e67Cba72D940", flip: false },
  { symbol: "UNI", pair: "0xd3d2E2692501A5c9Ca623199D38826e513033a17", flip: false },
  { symbol: "LINK", pair: "0xa2107FA5B38d9bbd2C461D6EDf11B11A50F6b974", flip: false },
  { symbol: "AAVE", pair: "0xDFC14d2Af169B0D36C4EFF567Ada9b2E0CAE044f", flip: false },
  { symbol: "PEPE", pair: "0xA43fe16908251ee70EF74718545e4FE6C5cCEc9f", flip: false },
  { symbol: "SHIB", pair: "0x811beEd0119b4AfCE20D2583EB608C6F7AF1954f", flip: false },
];

const abi = parseAbi(["function aggregate((address target, bytes data)[] calls) view returns (uint256 block, bytes[] results)"]);
const call = {
  to: "0xcA11bde05977b3631167028862bE2a173976CA11", // Multicall3
  data: encodeFunctionData({ abi, args: [pools.map((p) => ({ target: p.pair, data: "0x0902f1ac" }))] }), // getReserves()
};

/** Reads all the pools in one call: `{ block, reserves }`. reserves[i] = [token, ETH] of pools[i], in base units. */
export async function readMirror(rpc = "https://ethereum-rpc.publicnode.com") {
  const r = await fetch(rpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [call, "latest"] }),
    signal: AbortSignal.timeout(8000),
  });
  const { result } = await r.json();
  if (!result) throw new Error(`The RPC did not give the pools. Status ${r.status}.`);
  const [block, results] = decodeFunctionResult({ abi, data: result });
  return {
    block: Number(block),
    reserves: pools.map((p, i) => {
      const x = results[i], a = BigInt(x.slice(0, 66)).toString(), b = BigInt("0x" + x.slice(66, 130)).toString();
      return p.flip ? [b, a] : [a, b];
    }),
  };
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
