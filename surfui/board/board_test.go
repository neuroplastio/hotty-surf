package board

import (
	"strings"
	"testing"

	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/surftest"
)

type app struct {
	shapes []Shape
	placed []float64
}

func (a *app) props() Props {
	return Props{ID: "b", Width: 400, Height: 300, Shapes: a.shapes, OnPlace: func(id string, x, y float64) {
		a.placed = append(a.placed, x, y)
		for i := range a.shapes {
			if a.shapes[i].ID == id {
				a.shapes[i].X, a.shapes[i].Y = x, y
			}
		}
	}}
}

// The host rounds a move's translation to whole steps, so a shape off the
// grid moves by whole steps and stays as far off it.
func TestOnTheHostByWholeSteps(t *testing.T) {
	a := &app{shapes: []Shape{{ID: "a", Label: "Idea", X: 45, Y: 40, W: 100, H: 60}, {ID: "L", Locked: true}}}
	st := &State{}
	r := surftest.Start(t, surf.New("board", View(st, a.props()), ""), surftest.Feedback())
	h := r.HTML()
	if !strings.Contains(h, `data-on="drag" id="a" data-release="grid(20)" class="board-shape"`) || strings.Count(h, "data-on") != 1 {
		t.Fatalf("markup %s", h)
	}
	r.Release("#a", hotty.Vec2{X: 40, Y: -20}, hotty.Vec2{}, "")
	if len(a.placed) != 2 || a.placed[0] != 85 || a.placed[1] != 20 {
		t.Fatalf("placed at %v, want 85 20", a.placed)
	}
}

func TestByTheProgramInPixels(t *testing.T) {
	a := &app{shapes: []Shape{{ID: "a", X: 40, Y: 40}}}
	st := &State{}
	r := surftest.Start(t, surf.New("board", View(st, a.props()), ""))
	if h := r.HTML(); !strings.Contains(h, `id="a-grip" class="board-grip" data-steps="400 300"`) || !strings.Contains(h, `id="a" class="board-shape"`) {
		t.Fatalf("markup %s", h)
	}
	p := a.props()
	p.Grid = 20
	f := st.drag(p, a.shapes[0])
	f(surf.DragEvent{Start: true, Drag: hotty.Drag{X: 80, Y: 80}})
	f(surf.DragEvent{Drag: hotty.Drag{X: 104, Y: 96}})
	if css := string(st.style(a.shapes[0])); !strings.Contains(css, "--board-dx:24;--board-dy:16") {
		t.Fatalf("style %q", css)
	}
	f(surf.DragEvent{End: true, Drag: hotty.Drag{X: 120, Y: 112}})
	if len(a.placed) != 2 || a.placed[0] != 80 || a.placed[1] != 80 {
		t.Fatalf("placed at %v", a.placed)
	}
}
