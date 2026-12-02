package surf_test

import (
	"context"
	"fmt"
	"io"
	"strings"
	"testing"

	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-surf"
)

// TestPointedSteps: ClickAt and ContextMenu hear where in an element with
// data-steps the pointer was (SPEC §9, Steps), and AuxClick too.
func TestPointedSteps(t *testing.T) {
	var heard []string
	v := view(func(ctx context.Context, w io.Writer, on func(string, ...surf.Handler) string) {
		fmt.Fprintf(w, `<div data-steps="400 100"%s></div>`,
			on("pad",
				surf.ClickAt(func(c surf.ClickEvent) {
					heard = append(heard, fmt.Sprintf("click %s %d %s %v %d,%d", c.ID, c.Count, c.Pointer, c.HasX && c.HasY, c.X, c.Y))
				}),
				surf.ContextMenu(func(c surf.ContextEvent) {
					heard = append(heard, fmt.Sprintf("menu %s %s %v", c.ID, c.Pointer, c.HasX && c.HasY))
				}),
				surf.AuxClick(func(a surf.AuxEvent) {
					heard = append(heard, fmt.Sprintf("aux %d %v %d,%d", a.Button, a.HasX && a.HasY, a.X, a.Y))
				})))
	})
	p := newPaced(t, v)
	// The test host measures steps only for drags and moves: the test
	// says them.
	for _, e := range []struct {
		kind   string
		detail map[string]any
	}{
		{hotty.EventContextMenu, map[string]any{"c": 3, "r": 2, "pointer": "mouse", "x": 30, "y": 20}},
		{hotty.EventClick, map[string]any{"pointer": "touch", "x": 120, "y": 60, "count": 2}},
		{hotty.EventAuxClick, map[string]any{"button": 1, "x": 7, "y": 8}},
	} {
		if err := p.h.Emit("t", e.kind, "pad", e.detail); err != nil {
			t.Fatal(err)
		}
		p.read()
		p.read()
	}
	want := "menu pad mouse true|click pad 2 touch true 120,60|aux 1 true 7,8"
	if got := strings.Join(heard, "|"); got != want {
		t.Fatalf("heard %q, want %q", got, want)
	}
}
