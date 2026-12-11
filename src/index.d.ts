export interface Token { symbol: string; address: string; decimals: number }
export interface Pool { symbol: string; pair: string; flip: boolean }
/** reserves[i] = [token, ETH] of pools[i], in base units. */
export interface Mirror { block: number; reserves: [string, string][] }
/** impact is a part of 1: 0.01 is 1%. */
export interface Quote { out: bigint; route: string[]; impact: number }

export declare const tokens: Token[];
export declare const pools: Pool[];
export declare function bySymbol(symbol: string): Token | undefined;
/** Reads all the pools in one call. The default is a public Ethereum RPC. */
export declare function readMirror(rpc?: string): Promise<Mirror>;
/** Reads the result of the call. */
export declare function decodeMirror(result: string): Mirror;
/** Uniswap V2 formula with the 0.3% fee. */
export declare function amountOut(input: bigint, rIn: bigint, rOut: bigint): bigint;
/** A quote from the mirror, or null. input and out are in base units. */
export declare function quote(mirror: Mirror, sell: string, buy: string, input: bigint): Quote | null;
/** How many ETH one token is worth in the mirror. */
export declare function inEth(mirror: Mirror, symbol: string): number;
/** "40,000" with 6 decimals is 40000000000n. */
export declare function toUnits(text: string, decimals: number): bigint;
/** 40000500000n with 6 decimals is "40000.5". */
export declare function fromUnits(n: bigint, decimals: number): string;
