package surf_test

import (
	"context"
	"fmt"
	"io"
	"testing"

	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/surftest"
)

// A coast cut short reaches the element's Drag handler with where it
// stopped.
func TestCoastEnd(t *testing.T) {
	var heard surf.DragEvent
	v := view(func(ctx context.Context, w io.Writer, on func(string, ...surf.Handler) string) {
		fmt.Fprintf(w, `<div data-coast%s></div>`, on("pad", surf.Drag(func(d surf.DragEvent) { heard = d })))
	})
	s := surf.New("t", v, "")
	surftest.Start(t, s)
	if err := s.Event(hotty.Event{Kind: hotty.EventCoastEnd, Target: "pad", Drag: &hotty.Drag{Translation: [2]float64{120, -4}, HasTranslation: true}}); err != nil {
		t.Fatal(err)
	}
	if !heard.Coast || heard.Start || heard.End || heard.ID != "pad" || heard.Translation != [2]float64{120, -4} {
		t.Fatalf("heard %+v", heard)
	}
}

// The wheels stopping reach the element's Wheel handler with where its
// policy settled it.
func TestWheelEnd(t *testing.T) {
	var heard surf.WheelEvent
	v := view(func(ctx context.Context, w io.Writer, on func(string, ...surf.Handler) string) {
		fmt.Fprintf(w, `<div data-wheel="move" data-release="dismiss(x 120)"%s></div>`, on("toast", surf.Wheel(func(e surf.WheelEvent) { heard = e })))
	})
	s := surf.New("t", v, "")
	surftest.Start(t, s)
	if err := s.Event(hotty.Event{Kind: hotty.EventWheelEnd, Target: "toast", Drag: &hotty.Drag{Translation: [2]float64{-160, 0}, HasTranslation: true, To: "x -400"}}); err != nil {
		t.Fatal(err)
	}
	if !heard.End || heard.Translation != [2]float64{-160, 0} || heard.To != "x -400" {
		t.Fatalf("heard %+v", heard)
	}
}

// The heading report reaches the dragged element's Heading handler.
func TestHeading(t *testing.T) {
	var heard surf.HeadingEvent
	v := view(func(ctx context.Context, w io.Writer, on func(string, ...surf.Handler) string) {
		fmt.Fprintf(w, `<section data-release="notches(y --at: 0, 200)"%s></section>`, on("sheet", surf.Heading(func(e surf.HeadingEvent) { heard = e })))
	})
	s := surf.New("t", v, "")
	surftest.Start(t, s)
	if err := s.Event(hotty.Event{Kind: hotty.EventHeading, Target: "sheet", Heading: &hotty.Heading{To: "200"}}); err != nil {
		t.Fatal(err)
	}
	if heard.ID != "sheet" || heard.To != "200" {
		t.Fatalf("heard %+v", heard)
	}
}
