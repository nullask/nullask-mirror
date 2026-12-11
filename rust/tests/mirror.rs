use nullask_mirror::*;
use serde_json::Value;

fn vectors() -> (Value, Mirror) {
    let v: Value = serde_json::from_str(include_str!("../../vectors.json")).unwrap();
    let m = decode_mirror(v["result"].as_str().unwrap()).unwrap();
    (v, m)
}

fn near(a: f64, b: &Value) {
    let b = b.as_f64().unwrap();
    assert!((a - b).abs() <= b.abs() * 1e-9, "{a} is not {b}");
}

#[test]
fn the_reply_of_the_rpc_becomes_the_mirror() {
    let (v, m) = vectors();
    assert_eq!(v["block"], m.block);
    assert_eq!(v["reserves"].as_object().unwrap().len(), m.reserves.len());
    for (s, r) in &m.reserves {
        assert_eq!(v["reserves"][s][0], r.token.to_string());
        assert_eq!(v["reserves"][s][1], r.eth.to_string());
    }
}

#[test]
fn a_bad_reply_is_an_error() {
    let (v, _) = vectors();
    let good = v["result"].as_str().unwrap();
    for bad in ["", "0x", &good[..good.len() - 192], &"f".repeat(64 * 48), &"0".repeat(64 * 48), &"é".repeat(64 * 48)] {
        assert!(decode_mirror(bad).is_err());
    }
}

#[test]
fn the_quotes_are_the_same_in_each_language() {
    let (v, m) = vectors();
    for x in v["quotes"].as_array().unwrap() {
        let (sell, buy) = (x["sell"].as_str().unwrap(), x["buy"].as_str().unwrap());
        let n = to_units(x["size"].as_str().unwrap(), by_symbol(sell).unwrap().decimals).unwrap();
        let q = quote(&m, sell, buy, n).unwrap();
        assert_eq!(x["out"], q.out.to_string());
        assert_eq!(x["route"], serde_json::json!(q.route));
        near(q.impact, &x["impact"]);
    }
}

#[test]
fn the_formula_takes_the_fee() {
    assert_eq!(amount_out(1000, 1_000_000, 1_000_000), 996);
    assert!(amount_out(u128::MAX, 1, u128::MAX) < u128::MAX);
}

#[test]
fn a_bad_request_has_no_quote() {
    let (_, m) = vectors();
    for (sell, buy, n) in [("USDC", "USDC", 5), ("USDC", "ETH", 0), ("USDC", "NOPE", 5)] {
        assert_eq!(quote(&m, sell, buy, n), None);
    }
}

#[test]
fn the_value_in_eth() {
    let (v, m) = vectors();
    for (s, n) in v["inEth"].as_object().unwrap() {
        near(in_eth(&m, s), n);
    }
}

#[test]
fn units() {
    let (v, _) = vectors();
    for u in v["units"].as_array().unwrap() {
        let d = u["decimals"].as_u64().unwrap() as usize;
        let n = to_units(u["text"].as_str().unwrap(), d).unwrap();
        assert_eq!(u["n"], n.to_string());
        assert_eq!(u["back"], from_units(n, d));
    }
    for bad in v["bad"].as_array().unwrap() {
        assert!(to_units(bad.as_str().unwrap(), 6).is_err(), "{bad}");
    }
}
