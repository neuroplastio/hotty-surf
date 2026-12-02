package surftest_test

import (
	"context"
	"fmt"
	"io"
	"slices"
	"testing"

	"github.com/a-h/templ"
	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/surftest"
)

// Wheel turns a wheel's notches, and Pinch pinches two fingers, at the
// centre of the element that takes them, a child of it named or itself.
func TestWheelPinch(t *testing.T) {
	var heard []string
	page := templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		io.WriteString(w, `<div data-steps="10 4"`)
		attrs(w, surf.On(ctx, "map",
			surf.Wheel(func(e surf.WheelEvent) {
				heard = append(heard, fmt.Sprintf("wheel %g,%g precise=%v at %d,%d", e.DX, e.DY, e.Precise, e.X, e.Y))
			}),
			surf.Gesture(func(g surf.GestureEvent) {
				heard = append(heard, fmt.Sprintf("gesture %s start=%v end=%v scale=%g at %d,%d", g.Pointer, g.Start, g.End, g.Scale, g.X, g.Y))
			})))
		_, err := io.WriteString(w, `><p id="in">in</p></div>`)
		return err
	})
	r := surftest.Start(t, surf.New("m", page, ""))
	r.Wheel("#in", 0, 100)
	r.Pinch("#map", 2)
	want := []string{
		"wheel 0,100 precise=false at 5,2",
		"gesture " + hotty.PointerTouch + " start=true end=false scale=1 at 5,2",
		"gesture " + hotty.PointerTouch + " start=false end=false scale=2 at 5,2",
		"gesture " + hotty.PointerTouch + " start=false end=true scale=2 at 5,2",
	}
	if !slices.Equal(heard, want) {
		t.Fatalf("heard\n%q\nwant\n%q", heard, want)
	}
}

// Move, MoveOut, ClickAt, Tap and ContextMenuAt say where in the element
// the pointer was, as its handlers hear it.
func TestPointed(t *testing.T) {
	var heard []string
	page := templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		io.WriteString(w, `<div data-steps="10 4"`)
		attrs(w, surf.On(ctx, "pad",
			surf.Move(func(m surf.MoveEvent) {
				heard = append(heard, fmt.Sprintf("move out=%v at %d,%d", m.Out, m.X, m.Y))
			}),
			surf.ClickAt(func(c surf.ClickEvent) {
				heard = append(heard, fmt.Sprintf("click %s at %d,%d", c.Pointer, c.X, c.Y))
			}),
			surf.ContextMenu(func(c surf.ContextEvent) {
				heard = append(heard, fmt.Sprintf("menu at %d,%d", c.X, c.Y))
			})))
		_, err := io.WriteString(w, `></div>`)
		return err
	})
	r := surftest.Start(t, surf.New("m", page, ""))
	r.Move("#pad", 1, 2)
	r.MoveOut("#pad")
	r.ClickAt("#pad", 3, 1)
	r.Tap("#pad", 4, 3)
	r.ContextMenuAt("#pad", 9, 0)
	want := []string{
		"move out=false at 1,2",
		"move out=true at 0,0",
		"click " + hotty.PointerMouse + " at 3,1",
		"click " + hotty.PointerTouch + " at 4,3",
		"menu at 9,0",
	}
	if !slices.Equal(heard, want) {
		t.Fatalf("heard\n%q\nwant\n%q", heard, want)
	}
}
