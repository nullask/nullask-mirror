import json
import unittest
from pathlib import Path

from nullask_mirror import TOKENS, amount_out, decode_mirror, from_units, in_eth, quote, to_units

V = json.loads((Path(__file__).parents[2] / "vectors.json").read_text("utf-8"))
MIRROR = decode_mirror(V["result"])


class Mirror(unittest.TestCase):
    def near(self, a, b):
        self.assertLessEqual(abs(a - b), abs(b) * 1e-9)

    def test_the_reply_of_the_rpc_becomes_the_mirror(self):
        self.assertEqual(MIRROR.block, V["block"])
        self.assertEqual({s: [str(x) for x in r] for s, r in MIRROR.reserves.items()}, V["reserves"])

    def test_a_bad_reply_is_an_error(self):
        for bad in (None, "", "0x", V["result"][:-192], "0x" + "f" * 64 * 48, "0x" + "0" * 64 * 48):
            with self.assertRaises(ValueError):
                decode_mirror(bad)

    def test_the_quotes_are_the_same_in_each_language(self):
        for v in V["quotes"]:
            with self.subTest(v["sell"] + v["buy"]):
                q = quote(MIRROR, v["sell"], v["buy"], to_units(v["size"], TOKENS[v["sell"]].decimals))
                self.assertEqual((str(q.out), q.route), (v["out"], v["route"]))
                self.near(q.impact, v["impact"])

    def test_the_formula_takes_the_fee(self):
        self.assertEqual(amount_out(1000, 10**6, 10**6), 996)

    def test_a_bad_request_has_no_quote(self):
        for sell, buy, n in (("USDC", "USDC", 5), ("USDC", "ETH", 0), ("USDC", "NOPE", 5)):
            self.assertIsNone(quote(MIRROR, sell, buy, n))

    def test_the_value_in_eth(self):
        for symbol, value in V["inEth"].items():
            self.near(in_eth(MIRROR, symbol), value)

    def test_units(self):
        for u in V["units"]:
            self.assertEqual(str(to_units(u["text"], u["decimals"])), u["n"])
            self.assertEqual(from_units(int(u["n"]), u["decimals"]), u["back"])
        for bad in V["bad"]:
            with self.assertRaises(ValueError):
                to_units(bad, 6)


if __name__ == "__main__":
    unittest.main()
