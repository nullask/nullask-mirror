# nullask-mirror

[![ci](https://github.com/nullask/nullask-mirror/actions/workflows/ci.yml/badge.svg)](https://github.com/nullask/nullask-mirror/actions/workflows/ci.yml)

The safest request is the one that you never send.

nullask-mirror reads nine Uniswap V2 pools on Ethereum in one call. Then it calculates the swap price on your device. Your RPC sees the same call each time, so it cannot see your pair or your size.

## Try it

```sh
npx -y github:nullask/nullask-mirror 40,000 USDC ETH
```

```text
27.138359 ETH
Route USDC > ETH. Price impact 0.51%. Ethereum block 26606693.
```

Set `NULLASK_RPC` to use your own Ethereum RPC.

## Use it in code

| Language | Install |
|---|---|
| JavaScript, TypeScript | `npm install github:nullask/nullask-mirror` |
| Python | `pip install "nullask-mirror @ git+https://github.com/nullask/nullask-mirror@v0.10.0#subdirectory=python"` |
| Go | `go get github.com/nullask/nullask-mirror/go@v0.10.0` |
| Rust | `cargo add nullask-mirror --git https://github.com/nullask/nullask-mirror --tag v0.10.0` |

JavaScript and TypeScript:

```js
import { quote, readMirror } from "nullask-mirror";

const mirror = await readMirror("https://your-rpc.example");
const { out, route, impact } = quote(mirror, "USDC", "ETH", 40_000n * 10n ** 6n);
```

Python:

```python
from nullask_mirror import quote, read_mirror

mirror = read_mirror("https://your-rpc.example")
q = quote(mirror, "USDC", "ETH", 40_000 * 10**6)
print(q.out, q.route, q.impact)
```

Go:

```go
import mirror "github.com/nullask/nullask-mirror/go"

m, err := mirror.Read(ctx, "https://your-rpc.example")
if err != nil {
	log.Fatal(err)
}
q := m.Quote("USDC", "ETH", big.NewInt(40_000_000_000))
```

Rust:

```rust
let mirror = nullask_mirror::read_mirror(Some("https://your-rpc.example"))?;
let q = nullask_mirror::quote(&mirror, "USDC", "ETH", 40_000_000_000);
```

All languages give the same quote. They use the same test file, `vectors.json`.

Tokens: ETH, USDC, USDT, DAI, WBTC, UNI, LINK, AAVE, PEPE, SHIB.

## Check it

`pnpm test:live` compares one quote with the Uniswap V2 router at the same block. The two numbers must be equal.

## Limits

- The price comes from these nine pools only. A router can find a better price.
- The mirror is one block in time. Read it again before you trade.
- The RPC sees your IP address and the time of the read.
- The mirror gives a price. It does not send a trade.

## Nullask

Nullask makes privacy tools for AI agents. [Try them in the app](https://dapp.nullask.com) or [read the docs](https://docs.nullask.com).

| Repo | What it does |
|---|---|
| [nullask-leak](https://github.com/nullask/nullask-leak) | Finds what a request gives away |
| [nullask-mask](https://github.com/nullask/nullask-mask) | Replaces real names with code names |
| [nullask-decoys](https://github.com/nullask/nullask-decoys) | Hides one request in a group |
| [nullask-mirror](https://github.com/nullask/nullask-mirror) | Calculates a swap price on your device |
| [nullask-mcp](https://github.com/nullask/nullask-mcp) | Gives all the tools to an AI agent |

Apache-2.0
