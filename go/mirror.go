// Package mirror calculates a swap price on your device from a fixed set of pools.
package mirror

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"math/big"
	"net/http"
	"regexp"
	"strings"
	"time"
)

// Token is one token of the mirror.
type Token struct {
	Symbol   string `json:"symbol"`
	Address  string `json:"address"`
	Decimals int    `json:"decimals"`
}

// Reserve is one pool, in base units.
type Reserve struct{ Token, ETH *big.Int }

// Mirror is all the pools at one block. The key of Reserves is the symbol.
type Mirror struct {
	Block    uint64
	Reserves map[string]Reserve
}

// Quote is a swap price. Impact is a part of 1: 0.01 is 1%.
type Quote struct {
	Out    *big.Int
	Route  []string
	Impact float64
}

//go:embed spec.json
var specJSON []byte

var spec struct {
	RPC    string
	Tokens []Token
	Pools  []struct {
		Symbol string
		Flip   bool
	}
	Call json.RawMessage
}

// Tokens is the list of tokens in the mirror.
var Tokens []Token

func init() {
	if err := json.Unmarshal(specJSON, &spec); err != nil {
		panic(err) // the file is part of the package
	}
	Tokens = spec.Tokens
}

// BySymbol finds a token.
func BySymbol(symbol string) (Token, bool) {
	for _, t := range Tokens {
		if t.Symbol == symbol {
			return t, true
		}
	}
	return Token{}, false
}

var errNoPools = errors.New("the RPC did not give the pools")

// Decode reads the result of the call.
func Decode(result string) (*Mirror, error) {
	body := strings.TrimPrefix(result, "0x")
	number := func(i int) (*big.Int, bool) {
		if i < 0 || i >= len(body)/64 {
			return nil, false
		}
		return new(big.Int).SetString(body[i*64:(i+1)*64], 16)
	}
	place := func(i int) (int, bool) { // a byte offset as a word number
		n, ok := number(i)
		if !ok || !n.IsInt64() || n.Int64() > int64(len(body)) {
			return 0, false
		}
		return int(n.Int64() / 32), true
	}
	block, ok := number(0)
	list, ok2 := place(1)
	if !ok || !ok2 || !block.IsUint64() {
		return nil, errNoPools
	}
	m := &Mirror{Block: block.Uint64(), Reserves: map[string]Reserve{}}
	for i, p := range spec.Pools {
		offset, ok := place(list + 1 + i)
		at := list + 1 + offset
		size, ok2 := number(at)
		a, ok3 := number(at + 1)
		b, ok4 := number(at + 2)
		if !ok || !ok2 || !ok3 || !ok4 {
			return nil, errNoPools
		}
		if size.Cmp(big.NewInt(64)) < 0 || a.Sign() <= 0 || b.Sign() <= 0 {
			return nil, fmt.Errorf("the %s pool is empty", p.Symbol)
		}
		if p.Flip {
			a, b = b, a
		}
		m.Reserves[p.Symbol] = Reserve{a, b}
	}
	return m, nil
}

// Read reads all the pools in one call. An empty rpc uses a public Ethereum RPC.
func Read(ctx context.Context, rpc string) (*Mirror, error) {
	if rpc == "" {
		rpc = spec.RPC
	}
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	body := fmt.Appendf(nil, `{"jsonrpc":"2.0","id":1,"method":"eth_call","params":[%s,"latest"]}`, spec.Call)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, rpc, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("content-type", "application/json")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	var reply struct{ Result string }
	if json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&reply) != nil || reply.Result == "" {
		return nil, fmt.Errorf("%w: status %d", errNoPools, res.StatusCode)
	}
	return Decode(reply.Result)
}

// AmountOut is the Uniswap V2 formula with the 0.3% fee.
func AmountOut(in, rIn, rOut *big.Int) *big.Int {
	if in.Sign() <= 0 {
		return new(big.Int)
	}
	paid := new(big.Int).Mul(in, big.NewInt(997))
	total := new(big.Int).Mul(rIn, big.NewInt(1000))
	total.Add(total, paid)
	return paid.Quo(paid.Mul(paid, rOut), total)
}

func float(n *big.Int) float64 {
	f, _ := new(big.Float).SetInt(n).Float64()
	return f
}

// Quote gives a swap price in base units. It is nil when the mirror has no pool for the request.
func (m *Mirror) Quote(sell, buy string, in *big.Int) *Quote {
	if sell == buy || in == nil || in.Sign() <= 0 {
		return nil
	}
	steps := [][2]string{{sell, "ETH"}, {"ETH", buy}}
	if sell == "ETH" || buy == "ETH" {
		steps = [][2]string{{sell, buy}}
	}
	q, spot := &Quote{Out: in, Route: []string{sell}}, 1.0
	for _, s := range steps {
		symbol := s[0]
		if symbol == "ETH" {
			symbol = s[1]
		}
		r, ok := m.Reserves[symbol]
		if !ok {
			return nil
		}
		rIn, rOut := r.Token, r.ETH
		if s[0] == "ETH" {
			rIn, rOut = rOut, rIn
		}
		q.Out = AmountOut(q.Out, rIn, rOut)
		spot *= float(rOut) / float(rIn)
		q.Route = append(q.Route, s[1])
	}
	fair := float(in) * spot * math.Pow(0.997, float64(len(steps)))
	q.Impact = max(0, 1-float(q.Out)/fair)
	return q
}

// InETH gives how many ETH one token is worth in the mirror.
func (m *Mirror) InETH(symbol string) float64 {
	if symbol == "ETH" {
		return 1
	}
	r, ok := m.Reserves[symbol]
	t, ok2 := BySymbol(symbol)
	if !ok || !ok2 {
		return 0
	}
	return float(r.ETH) / 1e18 / (float(r.Token) / math.Pow10(t.Decimals))
}

var size = regexp.MustCompile(`^(\d+)(?:\.(\d+))?$`)

// ToUnits reads a size: "40,000" with 6 decimals is 40000000000. It cuts the digits that the token does not have.
func ToUnits(text string, decimals int) (*big.Int, error) {
	m := size.FindStringSubmatch(strings.ReplaceAll(text, ",", ""))
	if m == nil {
		return nil, errors.New("enter a number, for example 40,000")
	}
	part := m[2] + strings.Repeat("0", decimals)
	n, _ := new(big.Int).SetString(m[1]+part[:decimals], 10)
	return n, nil
}

// FromUnits gives base units as text: 40000500000 with 6 decimals is "40000.5".
func FromUnits(n *big.Int, decimals int) string {
	s := n.String()
	if len(s) <= decimals {
		s = strings.Repeat("0", decimals+1-len(s)) + s
	}
	whole, part := s[:len(s)-decimals], strings.TrimRight(s[len(s)-decimals:], "0")
	if part == "" {
		return whole
	}
	return whole + "." + part
}
