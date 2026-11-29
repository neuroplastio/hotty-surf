package surf_test

import (
	"context"
	"fmt"
	"io"
	"slices"
	"testing"

	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/internal/core/rt"
)

func fingerOf(f *int) string {
	if f == nil {
		return "-"
	}
	return fmt.Sprint(*f)
}

// Two fingers drag one element at once, each a drag of its own, told
// apart by its finger; the mouse's drag has none. Each call carries the
// kind of pointer its start said (SPEC §9.1).
func TestDragByFinger(t *testing.T) {
	var heard []string
	v := view(func(ctx context.Context, w io.Writer, on func(string, ...surf.Handler) string) {
		fmt.Fprintf(w, `<div style="touch-action: none"%s>board</div>`, on("board", surf.Drag(func(d surf.DragEvent) {
			heard = append(heard, fmt.Sprintf("finger=%s %s start=%v end=%v cut=%v c=%d", fingerOf(d.Finger), d.Pointer, d.Start, d.End, d.Cut, d.Col))
		})))
	})
	r := startHost(t, surf.New("t", v, ""))
	a, err := r.h.TouchDragStart("t", "board", 1, 0)
	if err != nil {
		t.Fatal(err)
	}
	b, err := r.h.TouchDragStart("t", "board", 5, 0)
	if err != nil {
		t.Fatal(err)
	}
	r.settle()
	_ = r.h.TouchDragMove(a, "", 2, 0)
	_ = r.h.TouchDragEnd(a, "board", 2, 0)
	_ = r.h.TouchDragMove(b, "", 6, 0)
	_ = r.h.TouchDragEnd(b, "board", 7, 0)
	r.settle()
	_ = r.h.DragStart("t", "board", 3, 0)
	_ = r.h.DragEnd("board", 3, 0)
	r.settle()
	want := []string{
		"finger=0 touch start=true end=false cut=false c=1",
		"finger=1 touch start=true end=false cut=false c=5",
		"finger=0 touch start=false end=false cut=false c=2",
		"finger=0 touch start=false end=true cut=false c=2",
		"finger=1 touch start=false end=false cut=false c=6",
		"finger=1 touch start=false end=true cut=false c=7",
		"finger=- mouse start=true end=false cut=false c=3",
		"finger=- mouse start=false end=true cut=false c=3",
	}
	if !slices.Equal(heard, want) {
		t.Fatalf("heard\n%q\nwant\n%q", heard, want)
	}
}

// A gesture on an element with Gesture (data-on gesture) is heard from its
// start to its end, each call with its start's modifier keys and kind; the
// drag of the finger it takes over ends cut short (SPEC §9.8).
func TestGesture(t *testing.T) {
	var heard []string
	v := view(func(ctx context.Context, w io.Writer, on func(string, ...surf.Handler) string) {
		fmt.Fprintf(w, `<div style="touch-action: none" data-steps="8 4"%s>map</div>`, on("map",
			surf.Drag(func(d surf.DragEvent) {
				heard = append(heard, fmt.Sprintf("drag finger=%s end=%v cut=%v", fingerOf(d.Finger), d.End, d.Cut))
			}),
			surf.Gesture(func(g surf.GestureEvent) {
				heard = append(heard, fmt.Sprintf("gesture start=%v end=%v %s mods=%d scale=%g x=%d fingers=%d", g.Start, g.End, g.Pointer, g.Mods, g.Scale, *g.X, g.Fingers))
			})))
	})
	r := startHost(t, surf.New("t", v, ""))
	if on, _ := r.h.Surface("t").Attr("map", "data-on"); on != "drag gesture" {
		t.Fatalf("data-on %q, want drag gesture", on)
	}
	if _, err := r.h.TouchDragStart("t", "map", 1, 0); err != nil {
		t.Fatal(err)
	}
	r.settle()
	r.h.UsePointer(hotty.PointerTouch)
	x := 2
	if err := r.h.GestureStart("t", "map", hotty.Gesture{C: 2, R: 1, X: &x, Fingers: 2}, "ctrl"); err != nil {
		t.Fatal(err)
	}
	x = 3
	_ = r.h.GestureChange(hotty.Gesture{C: 3, R: 1, X: &x, Scale: 2, Fingers: 2})
	_ = r.h.GestureEnd(hotty.Gesture{C: 3, R: 1, X: &x, Scale: 2.5, Fingers: 2})
	r.settle()
	want := []string{
		"drag finger=0 end=false cut=false",
		"drag finger=0 end=true cut=true",
		"gesture start=true end=false touch mods=4 scale=1 x=2 fingers=2",
		"gesture start=false end=false touch mods=4 scale=2 x=3 fingers=2",
		"gesture start=false end=true touch mods=4 scale=2.5 x=3 fingers=2",
	}
	if !slices.Equal(heard, want) {
		t.Fatalf("heard\n%q\nwant\n%q", heard, want)
	}
}

// The wheel over an element with Wheel (data-on wheel) is its, in pixels,
// with the modifier keys held (SPEC §9.9).
func TestWheel(t *testing.T) {
	var heard []string
	v := view(func(ctx context.Context, w io.Writer, on func(string, ...surf.Handler) string) {
		fmt.Fprintf(w, `<div%s><p id="in">in</p></div>`, on("map", surf.Wheel(func(e surf.WheelEvent) {
			heard = append(heard, fmt.Sprintf("dx=%g dy=%g precise=%v mods=%d c=%d", e.DX, e.DY, e.Precise, e.Mods, e.C))
		})))
	})
	r := startHost(t, surf.New("t", v, ""))
	if on, _ := r.h.Surface("t").Attr("map", "data-on"); on != "wheel" {
		t.Fatalf("data-on %q, want wheel", on)
	}
	_ = r.h.Wheel("t", "in", hotty.Wheel{DY: 100, C: 4})
	_ = r.h.Wheel("t", "map", hotty.Wheel{DX: -3, DY: 1.5, Precise: true, C: 5}, "ctrl")
	r.settle()
	want := []string{"dx=0 dy=100 precise=false mods=0 c=4", "dx=-3 dy=1.5 precise=true mods=4 c=5"}
	if !slices.Equal(heard, want) {
		t.Fatalf("heard\n%q\nwant\n%q", heard, want)
	}
}

// A caps event with a new cell size renders again with it (rt.Frame's
// CellCSS), with no Attach.
func TestCapsCellSize(t *testing.T) {
	v := view(func(ctx context.Context, w io.Writer, on func(string, ...surf.Handler) string) {
		c := rt.From(ctx).CellCSS
		fmt.Fprintf(w, `<p id="cell">%gx%g</p>`, c.W, c.H)
	})
	r := startHost(t, surf.New("t", v, ""))
	r.h.Write([]byte(hotty.Encode(hotty.Control{{K: "a", V: "q"}, {K: "n", V: "1"}, {K: "v", V: hotty.Version}}, nil)))
	r.settle()
	r.h.Change(func(c *hotty.Caps) { c.CellCSS = hotty.Size{W: 10, H: 21} })
	r.settle()
	if got := r.h.Surface("t").TextOf("cell"); got != "10x21" {
		t.Fatalf("the cell after a caps event: %q", got)
	}
}
