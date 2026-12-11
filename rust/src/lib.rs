//! Calculate a swap price on your device from a fixed set of pools.

use num_bigint::BigUint;
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::OnceLock;
use std::time::Duration;

pub type Error = Box<dyn std::error::Error + Send + Sync>;

/// One token of the mirror.
#[derive(Clone, Debug, Deserialize)]
pub struct Token {
    pub symbol: String,
    pub address: String,
    pub decimals: usize,
}

/// One pool, in base units.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Reserve {
    pub token: u128,
    pub eth: u128,
}

/// All the pools at one block. The key of `reserves` is the symbol.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Mirror {
    pub block: u64,
    pub reserves: HashMap<String, Reserve>,
}

/// A swap price. `impact` is a part of 1: 0.01 is 1%.
#[derive(Clone, Debug, PartialEq)]
pub struct Quote {
    pub out: u128,
    pub route: Vec<String>,
    pub impact: f64,
}

#[derive(Deserialize)]
struct Pool {
    symbol: String,
    flip: bool,
}

#[derive(Deserialize)]
struct Spec {
    rpc: String,
    tokens: Vec<Token>,
    pools: Vec<Pool>,
    call: Value,
}

fn spec() -> &'static Spec {
    static SPEC: OnceLock<Spec> = OnceLock::new();
    SPEC.get_or_init(|| serde_json::from_str(include_str!("spec.json")).expect("spec.json is part of the package"))
}

/// The tokens of the mirror.
pub fn tokens() -> &'static [Token] {
    &spec().tokens
}

/// Finds a token.
pub fn by_symbol(symbol: &str) -> Option<&'static Token> {
    tokens().iter().find(|t| t.symbol == symbol)
}

/// Reads the result of the call.
pub fn decode_mirror(result: &str) -> Result<Mirror, Error> {
    let body = result.strip_prefix("0x").unwrap_or(result);
    if !body.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("the RPC did not give the pools".into());
    }
    // A number that does not fit is not a block, a place or a reserve.
    let number = |i: usize| -> Result<u128, Error> {
        let word = i.checked_mul(64).and_then(|at| body.get(at..at.checked_add(64)?)).ok_or("the RPC did not give the pools")?;
        let (high, low) = word.split_at(32);
        if high.bytes().any(|b| b != b'0') {
            return Err("the RPC gave a number that is too large".into());
        }
        Ok(u128::from_str_radix(low, 16)?)
    };
    let place = |i: usize| -> Result<usize, Error> { Ok((number(i)?.min(body.len() as u128) / 32) as usize) };

    let first = place(1)? + 1;
    let mut reserves = HashMap::new();
    for (i, pool) in spec().pools.iter().enumerate() {
        let at = first + place(first + i)?;
        let (size, a, b) = (number(at)?, number(at + 1)?, number(at + 2)?);
        if size < 64 || a == 0 || b == 0 {
            return Err(format!("the {} pool is empty", pool.symbol).into());
        }
        let (token, eth) = if pool.flip { (b, a) } else { (a, b) };
        reserves.insert(pool.symbol.clone(), Reserve { token, eth });
    }
    Ok(Mirror { block: number(0)?.try_into()?, reserves })
}

/// Reads all the pools in one call. `None` uses a public Ethereum RPC.
pub fn read_mirror(rpc: Option<&str>) -> Result<Mirror, Error> {
    let body = json!({ "jsonrpc": "2.0", "id": 1, "method": "eth_call", "params": [spec().call, "latest"] });
    let mut res = ureq::post(rpc.unwrap_or(&spec().rpc))
        .config()
        .timeout_global(Some(Duration::from_secs(8)))
        .user_agent("nullask-mirror")
        .build()
        .send_json(body)?;
    let reply: Value = res.body_mut().read_json()?;
    decode_mirror(reply["result"].as_str().unwrap_or(""))
}

/// Uniswap V2 formula with the 0.3% fee.
pub fn amount_out(amount: u128, r_in: u128, r_out: u128) -> u128 {
    if amount == 0 {
        return 0;
    }
    let paid = BigUint::from(amount) * 997u32;
    let total = BigUint::from(r_in) * 1000u32 + &paid;
    u128::try_from(paid * r_out / total).expect("the result is less than r_out")
}

/// A quote from the mirror, or None. The amounts are in base units.
pub fn quote(mirror: &Mirror, sell: &str, buy: &str, amount: u128) -> Option<Quote> {
    if sell == buy || amount == 0 {
        return None;
    }
    let steps = if sell == "ETH" || buy == "ETH" { vec![(sell, buy)] } else { vec![(sell, "ETH"), ("ETH", buy)] };
    let (mut out, mut spot, mut route) = (amount, 1.0, vec![sell.to_string()]);
    for (a, b) in &steps {
        let r = mirror.reserves.get(if *a == "ETH" { *b } else { *a })?;
        let (r_in, r_out) = if *a == "ETH" { (r.eth, r.token) } else { (r.token, r.eth) };
        out = amount_out(out, r_in, r_out);
        spot *= r_out as f64 / r_in as f64;
        route.push(b.to_string());
    }
    let fair = amount as f64 * spot * 0.997f64.powi(steps.len() as i32);
    Some(Quote { out, route, impact: (1.0 - out as f64 / fair).max(0.0) })
}

/// How many ETH one token is worth in the mirror.
pub fn in_eth(mirror: &Mirror, symbol: &str) -> f64 {
    if symbol == "ETH" {
        return 1.0;
    }
    match (mirror.reserves.get(symbol), by_symbol(symbol)) {
        (Some(r), Some(t)) => r.eth as f64 / 1e18 / (r.token as f64 / 10f64.powi(t.decimals as i32)),
        _ => 0.0,
    }
}

/// "40,000" with 6 decimals is 40000000000. It cuts the digits that the token does not have.
pub fn to_units(text: &str, decimals: usize) -> Result<u128, Error> {
    let text = text.replace(',', "");
    let (whole, part) = text.split_once('.').unwrap_or((&text, "0"));
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    if !digits(whole) || !digits(part) {
        return Err("enter a number, for example 40,000".into());
    }
    Ok(format!("{whole}{:0<decimals$}", &part[..part.len().min(decimals)]).parse()?)
}

/// 40000500000 with 6 decimals is "40000.5".
pub fn from_units(n: u128, decimals: usize) -> String {
    let digits = format!("{n:0>width$}", width = decimals + 1);
    let (whole, part) = digits.split_at(digits.len() - decimals);
    let part = part.trim_end_matches('0');
    if part.is_empty() { whole.to_string() } else { format!("{whole}.{part}") }
}
