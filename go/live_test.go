package mirror

import (
	"context"
	"math/big"
	"os"
	"testing"
)

// Set NULLASK_LIVE=1 to read the pools from a public RPC.
func TestLive(t *testing.T) {
	if os.Getenv("NULLASK_LIVE") == "" {
		t.Skip()
	}
	m, err := Read(context.Background(), os.Getenv("NULLASK_RPC"))
	if err != nil {
		t.Fatal(err)
	}
	t.Log(m.Block, m.Quote("USDC", "ETH", big.NewInt(40_000_000_000)))
}
