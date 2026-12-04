package ink

import (
	"slices"
	"strings"
	"testing"

	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/surftest"
	"neuroplast.io/hotty-surf/surfui"
)

func TestStrokeGrowsByChunks(t *testing.T) {
	st := &State{}
	var ended [][]hotty.Point
	p := Props{ID: "pad", Width: 100, Height: 100, OnStroke: func(pts []hotty.Point) { ended = append(ended, pts) }}
	View(st, p)
	f := st.drag(p)
	f(surf.DragEvent{Start: true, Drag: hotty.Drag{X: 1, Y: 1, HasX: true, HasY: true}})
	f(surf.DragEvent{Drag: hotty.Drag{Points: []hotty.Point{{X: 5, Y: 5}, {X: 9, Y: 9}}}})
	first := slices.Clone(st.strokes[0].chunks)
	f(surf.DragEvent{Drag: hotty.Drag{}})
	f(surf.DragEvent{End: true, Drag: hotty.Drag{Points: []hotty.Point{{X: 20, Y: 9}}}})
	c := st.strokes[0].chunks
	// A dot for the press, one chunk a round with points, none for a
	// round without; each begins where the one before it ends.
	if len(c) != 3 || !slices.Equal(c[:2], first) || !strings.HasPrefix(c[0], "M1.0 1.0") || !strings.HasPrefix(c[1], "M1.0 1.0") || !strings.HasPrefix(c[2], "M9.0 9.0") || !strings.HasSuffix(c[2], "L20.0 9.0") {
		t.Fatalf("chunks %q", c)
	}
	if len(ended) != 1 || len(ended[0]) != 4 {
		t.Fatalf("ended %v", ended)
	}
}

// A round's answer adds a path and leaves the stroke's others as they
// were: its bytes don't grow with the stroke.
func TestRoundAddsOnlyItsChunk(t *testing.T) {
	st := &State{}
	p := Props{ID: "pad", Width: 400, Height: 400, Feedback: surfui.FeedbackRelease}
	r := surftest.Start(t, surf.New("ink", View(st, p), CSS()))
	f := st.drag(p)
	f(surf.DragEvent{Start: true, Drag: hotty.Drag{X: 1, Y: 1, HasX: true, HasY: true}})
	for i := 0; i < 20; i++ {
		f(surf.DragEvent{Drag: hotty.Drag{Points: []hotty.Point{{X: 10 + 9*i, Y: 5 + 3*i}, {X: 14 + 9*i, Y: 7 + 3*i}}}})
		r.Update()
	}
	if n := strings.Count(r.HTML(), "<path"); n != 21 {
		t.Fatalf("%d paths, want 21", n)
	}
	for k, d := range st.strokes[0].chunks[1:] {
		if strings.Count(d, "L") > 12 {
			t.Fatalf("chunk %d is %q: it redraws the stroke", k+1, d)
		}
	}
}

func TestMarkup(t *testing.T) {
	r := surftest.Start(t, surf.New("ink", View(&State{}, Props{ID: "pad", Width: 300, Height: 200, Feedback: surfui.FeedbackRelease, Ink: "2px red"}), CSS()))
	h := r.HTML()
	for _, want := range []string{`data-on="drag path"`, `data-steps="300 200"`, `data-ink`, `--hotty-ink:2px red`} {
		if !strings.Contains(h, want) {
			t.Errorf("no %s in %s", want, h)
		}
	}
}
