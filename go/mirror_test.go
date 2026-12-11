package mirror

import (
	"encoding/json"
	"math"
	"math/big"
	"os"
	"slices"
	"strings"
	"testing"
)

func load(t *testing.T) (v struct {
	Result   string
	Block    uint64
	Reserves map[string][2]string
	InEth    map[string]float64
	Quotes   []struct {
		Sell, Buy, Size, Out string
		Route                []string
		Impact               float64
	}
	Units []struct {
		Text, N, Back string
		Decimals      int
	}
	Bad []string
}, m *Mirror) {
	raw, err := os.ReadFile("../vectors.json")
	if err == nil {
		err = json.Unmarshal(raw, &v)
	}
	if err == nil {
		m, err = Decode(v.Result)
	}
	if err != nil || len(v.Quotes) == 0 {
		t.Fatal(err)
	}
	return v, m
}

func near(a, b float64) bool { return math.Abs(a-b) <= math.Abs(b)*1e-9 }

func TestTheReplyOfTheRPCBecomesTheMirror(t *testing.T) {
	v, m := load(t)
	if m.Block != v.Block || len(m.Reserves) != len(v.Reserves) {
		t.Fatal(m.Block, len(m.Reserves))
	}
	for s, r := range m.Reserves {
		if r.Token.String() != v.Reserves[s][0] || r.ETH.String() != v.Reserves[s][1] {
			t.Error(s, r)
		}
	}
}

func TestABadReplyIsAnError(t *testing.T) {
	v, _ := load(t)
	for _, bad := range []string{"", "0x", v.Result[:len(v.Result)-192], "0x" + strings.Repeat("f", 64*48), "0x" + strings.Repeat("0", 64*48), strings.Repeat("-", 64*48)} {
		if _, err := Decode(bad); err == nil {
			t.Error("no error for", bad[:min(len(bad), 20)])
		}
	}
}

func TestTheQuotesAreTheSameInEachLanguage(t *testing.T) {
	v, m := load(t)
	for _, x := range v.Quotes {
		token, _ := BySymbol(x.Sell)
		in, err := ToUnits(x.Size, token.Decimals)
		if err != nil {
			t.Fatal(err)
		}
		q := m.Quote(x.Sell, x.Buy, in)
		if q.Out.String() != x.Out || !slices.Equal(q.Route, x.Route) || !near(q.Impact, x.Impact) {
			t.Error(x, q)
		}
	}
}

func TestTheFormulaTakesTheFee(t *testing.T) {
	if n := AmountOut(big.NewInt(1000), big.NewInt(1e6), big.NewInt(1e6)); n.Int64() != 996 {
		t.Error(n)
	}
}

func TestABadRequestHasNoQuote(t *testing.T) {
	_, m := load(t)
	for _, x := range []struct {
		sell, buy string
		n         int64
	}{{"USDC", "USDC", 5}, {"USDC", "ETH", 0}, {"USDC", "NOPE", 5}} {
		if m.Quote(x.sell, x.buy, big.NewInt(x.n)) != nil {
			t.Error(x)
		}
	}
}

func TestTheValueInETH(t *testing.T) {
	v, m := load(t)
	for s, n := range v.InEth {
		if !near(m.InETH(s), n) {
			t.Error(s, m.InETH(s), n)
		}
	}
}

func TestUnits(t *testing.T) {
	v, _ := load(t)
	for _, u := range v.Units {
		n, err := ToUnits(u.Text, u.Decimals)
		if err != nil || n.String() != u.N || FromUnits(n, u.Decimals) != u.Back {
			t.Error(u, n, err)
		}
	}
	for _, bad := range v.Bad {
		if _, err := ToUnits(bad, 6); err == nil {
			t.Error("no error for", bad)
		}
	}
}
