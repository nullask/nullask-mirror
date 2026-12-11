"""Calculate a swap price on your device from a fixed set of pools."""

import json
import re
import urllib.request
from dataclasses import dataclass
from importlib.resources import files

_SPEC = json.loads(files(__package__).joinpath("spec.json").read_text("utf-8"))


@dataclass(frozen=True)
class Token:
    symbol: str
    address: str
    decimals: int


@dataclass(frozen=True)
class Mirror:
    block: int
    #: The reserves of each pool in base units: symbol -> (token, ETH).
    reserves: dict[str, tuple[int, int]]


@dataclass(frozen=True)
class Quote:
    out: int
    route: list[str]
    #: A part of 1: 0.01 is 1%.
    impact: float


#: The tokens of the mirror: symbol -> Token.
TOKENS: dict[str, Token] = {t["symbol"]: Token(**t) for t in _SPEC["tokens"]}


def decode_mirror(result: str) -> Mirror:
    """Reads the result of the call."""
    words = re.findall("[0-9a-fA-F]{64}", result[2:]) if isinstance(result, str) else []

    def number(i: int) -> int:
        if i >= len(words):
            raise ValueError("The RPC did not give the pools.")
        return int(words[i], 16)

    first = number(1) // 32 + 1
    reserves = {}
    for i, pool in enumerate(_SPEC["pools"]):
        at = first + number(first + i) // 32
        a, b = number(at + 1), number(at + 2)
        if number(at) < 64 or not a or not b:
            raise ValueError(f"The {pool['symbol']} pool is empty.")
        reserves[pool["symbol"]] = (b, a) if pool["flip"] else (a, b)
    return Mirror(number(0), reserves)


def read_mirror(rpc: str = _SPEC["rpc"]) -> Mirror:
    """Reads all the pools in one call. The default is a public Ethereum RPC."""
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": "eth_call", "params": [_SPEC["call"], "latest"]}).encode()
    request = urllib.request.Request(rpc, body, {"content-type": "application/json", "user-agent": "nullask-mirror"})
    with urllib.request.urlopen(request, timeout=8) as r:
        reply = json.load(r)
    return decode_mirror(reply.get("result") if isinstance(reply, dict) else None)


def amount_out(amount: int, r_in: int, r_out: int) -> int:
    """Uniswap V2 formula with the 0.3% fee."""
    return amount * 997 * r_out // (r_in * 1000 + amount * 997) if amount > 0 else 0


def quote(mirror: Mirror, sell: str, buy: str, amount: int) -> Quote | None:
    """A quote from the mirror, or None. The amounts are in base units."""
    if sell == buy or amount <= 0:
        return None
    out, spot, route = amount, 1.0, [sell]
    for a, b in [(sell, buy)] if "ETH" in (sell, buy) else [(sell, "ETH"), ("ETH", buy)]:
        pool = mirror.reserves.get(b if a == "ETH" else a)
        if pool is None:
            return None
        r_in, r_out = pool[::-1] if a == "ETH" else pool
        out = amount_out(out, r_in, r_out)
        spot *= r_out / r_in
        route.append(b)
    fair = amount * spot * 0.997 ** (len(route) - 1)
    return Quote(out, route, max(0.0, 1 - out / fair))


def in_eth(mirror: Mirror, symbol: str) -> float:
    """How many ETH one token is worth in the mirror."""
    if symbol == "ETH":
        return 1.0
    pool = mirror.reserves.get(symbol)
    return pool[1] / 1e18 / (pool[0] / 10 ** TOKENS[symbol].decimals) if pool else 0.0


def to_units(text: str, decimals: int) -> int:
    """The text "40,000" with 6 decimals is 40000000000. It cuts the digits that the token does not have."""
    m = re.fullmatch(r"(\d+)(?:\.(\d+))?", text.replace(",", ""), re.A)
    if not m:
        raise ValueError("Enter a number, for example 40,000.")
    return int(m[1] + (m[2] or "")[:decimals].ljust(decimals, "0"))


def from_units(n: int, decimals: int) -> str:
    """The number 40000500000 with 6 decimals is "40000.5" as text."""
    whole, part = divmod(n, 10**decimals)
    rest = str(part).zfill(decimals).rstrip("0")
    return f"{whole}.{rest}" if rest else str(whole)
