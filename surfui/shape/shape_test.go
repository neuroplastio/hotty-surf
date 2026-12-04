package shape

import (
	"strings"
	"testing"

	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/surftest"
	"neuroplast.io/hotty-surf/surfui"
)

func TestReleaseLandsOnTheGrid(t *testing.T) {
	var got []float64
	p := Props{Grid: 20, Feedback: surfui.FeedbackRelease, OnMove: func(id string, x, y float64) { got = append(got, x, y) }}
	st := &State{}
	s := Shape{ID: "a", X: 40, Y: 40, W: 100, H: 60}
	st.released(p, s)(surf.DragEvent{End: true, Drag: hotty.Drag{Translation: [2]float64{33, -12}, HasTranslation: true}})
	if len(got) != 2 || got[0] != 80 || got[1] != 20 {
		t.Fatalf("moved to %v, want 80 20", got)
	}
}

func TestDeltasFollowInPixels(t *testing.T) {
	var got []float64
	p := Props{Grid: 20, OnMove: func(id string, x, y float64) { got = append(got, x, y) }}
	st := &State{}
	s := Shape{ID: "a", X: 40, Y: 40}
	f := st.drag(p, s)
	f(surf.DragEvent{Start: true, Drag: hotty.Drag{X: 80, Y: 80}})
	f(surf.DragEvent{Drag: hotty.Drag{X: 104, Y: 96}})
	if css := string(st.style(p, s)); !strings.Contains(css, "--shape-dx:24;--shape-dy:16") {
		t.Fatalf("style %q", css)
	}
	f(surf.DragEvent{End: true, Drag: hotty.Drag{X: 120, Y: 112}})
	if len(got) != 2 || got[0] != 80 || got[1] != 80 {
		t.Fatalf("moved to %v", got)
	}
}

func TestMarkup(t *testing.T) {
	st := &State{}
	p := Props{Feedback: surfui.FeedbackRelease, Shapes: []Shape{{ID: "a", X: 0, Y: 0, W: 10, H: 10}, {ID: "L", Locked: true}}}
	r := surftest.Start(t, surf.New("shape", View(st, p), CSS()))
	if h := r.HTML(); !strings.Contains(h, `data-release="grid(20)"`) || strings.Count(h, "data-on") != 1 {
		t.Fatalf("markup %s", h)
	}
}
