package bottomsheet

import (
	"context"
	"io"
	"strings"
	"testing"

	"github.com/a-h/templ"
	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/surftest"
)

type app struct {
	st    State
	value string
	heard []string
}

func (a *app) props() Props {
	return Props{ID: "sh", Value: a.value,
		Detents:  []Detent{{"peek", 92}, {"half", 240}, {"full", 452}},
		OnChange: func(n string) { a.heard = append(a.heard, "change "+n); a.value = n },
		OnAim:    func(n string) { a.heard = append(a.heard, "aim "+n) }}
}

func (a *app) view() templ.Component {
	return templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		body := templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
			_, err := io.WriteString(w, `<p id="list">Agents</p>`)
			return err
		})
		return View(&a.st, a.props()).Render(templ.WithChildren(ctx, body), w)
	})
}

func TestSnapFromTheDetents(t *testing.T) {
	a := &app{}
	if got := snap(a.props()); got != "snap(y --bottomsheet-offset: 360, 212, 0)" {
		t.Fatal(got)
	}
}

func TestDeltasAimAndRest(t *testing.T) {
	a := &app{}
	p := a.props()
	f := a.st.drag(p)
	f(surf.DragEvent{Start: true, Drag: hotty.Drag{Y: 400}})
	f(surf.DragEvent{Drag: hotty.Drag{Y: 240}})
	f(surf.DragEvent{Drag: hotty.Drag{Y: 40}})
	f(surf.DragEvent{End: true, Drag: hotty.Drag{Y: 40}})
	if strings.Join(a.heard, ",") != "aim half,aim full,change full" || a.value != "full" {
		t.Fatalf("heard %v, value %s", a.heard, a.value)
	}
}

func TestOnTheHost(t *testing.T) {
	a := &app{}
	r := surftest.Start(t, surf.New("sheet", a.view(), ""), surftest.Feedback())
	h := r.HTML()
	for _, want := range []string{`data-on="drag aim" id="sh" data-release="snap(y --bottomsheet-offset: 360, 212, 0)"`, `--bottomsheet-offset:360`, `<p id="list">Agents</p>`} {
		if !strings.Contains(h, want) {
			t.Fatalf("no %s in %s", want, h)
		}
	}
	r.Aim("#sh", "0")
	r.Release("#sh", hotty.Vec2{Y: -150}, hotty.Vec2{Y: -1}, "212")
	if strings.Join(a.heard, ",") != "aim full,change half" {
		t.Fatalf("heard %v", a.heard)
	}
	if h := r.HTML(); !strings.Contains(h, `--bottomsheet-offset:212`) {
		t.Fatalf("not at half: %s", h)
	}
}

func TestByTheProgram(t *testing.T) {
	a := &app{value: "half"}
	r := surftest.Start(t, surf.New("sheet", a.view(), ""))
	h := r.HTML()
	if !strings.Contains(h, `data-steps="0 452"`) || strings.Contains(h, "data-release") || !strings.Contains(h, `--bottomsheet-offset:212`) {
		t.Fatalf("markup %s", h)
	}
}

// A pull the app refused aims again at the next: each pull's aim starts
// where the sheet rests.
func TestAimAfterARefusedPull(t *testing.T) {
	a := &app{}
	p := a.props()
	p.OnChange = func(n string) { a.heard = append(a.heard, "refuse "+n) }
	pull, aim := a.st.released(p), a.st.aimed(p)
	for range 2 {
		pull(surf.DragEvent{Start: true})
		aim(surf.AimEvent{ID: "sh", To: "0"})
		pull(surf.DragEvent{End: true, To: "0"})
	}
	if got := strings.Join(a.heard, ","); got != "aim full,refuse full,aim full,refuse full" {
		t.Fatalf("heard %s", got)
	}
}
