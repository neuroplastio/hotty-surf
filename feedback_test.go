package surf_test

import (
	"context"
	"fmt"
	"io"
	"strings"
	"testing"

	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/internal/core/rt"
	"neuroplast.io/hotty-surf/surftest"
)

// A coast cut short reaches the element's Drag handler with where it
// stopped.
func TestCoastCancel(t *testing.T) {
	var heard surf.DragEvent
	v := view(func(ctx context.Context, w io.Writer, on func(string, ...surf.Handler) string) {
		fmt.Fprintf(w, `<div data-release="coast"%s></div>`, on("pad", surf.Drag(func(d surf.DragEvent) { heard = d })))
	})
	r := surftest.Start(t, surf.New("t", v, ""))
	r.CoastCancel("#pad", hotty.Vec2{X: 120, Y: -4})
	if !heard.CoastCancel || heard.Start || heard.End || heard.ID != "pad" || heard.Translation == nil || *heard.Translation != (hotty.Vec2{X: 120, Y: -4}) {
		t.Fatalf("heard %+v", heard)
	}
}

// A release carries its translation, velocity and where its policy
// settled it.
func TestReleaseFields(t *testing.T) {
	var end surf.DragEvent
	v := view(func(ctx context.Context, w io.Writer, on func(string, ...surf.Handler) string) {
		fmt.Fprintf(w, `<div data-release="dismiss(x 40%%)"%s></div>`, on("toast", surf.Drag(func(d surf.DragEvent) {
			if d.End {
				end = d
			}
		})))
	})
	r := surftest.Start(t, surf.New("t", v, ""))
	r.Release("#toast", hotty.Vec2{X: 160}, hotty.Vec2{X: 1.5}, "right")
	if end.To != "right" || end.Translation == nil || end.Translation.X != 160 || end.Velocity == nil || end.Velocity.X != 1.5 {
		t.Fatalf("end %+v", end)
	}
}

// The wheels resting reach the element's Wheel handler with where its
// policy settled it, and a wheel carries the pointer's offset.
func TestWheelEnd(t *testing.T) {
	var heard []surf.WheelEvent
	v := view(func(ctx context.Context, w io.Writer, on func(string, ...surf.Handler) string) {
		fmt.Fprintf(w, `<div data-wheel="move" data-release="dismiss(x 40%%)"%s></div>`, on("toast", surf.Wheel(func(e surf.WheelEvent) { heard = append(heard, e) })))
	})
	r := surftest.Start(t, surf.New("t", v, ""))
	r.WheelMove("#toast", hotty.Wheel{DX: 80, Precise: true}, hotty.Vec2{X: 30, Y: 12}, 0)
	r.WheelEnd("#toast", hotty.Vec2{X: -160}, "left")
	if len(heard) != 2 || heard[0].End || heard[0].Offset == nil || *heard[0].Offset != (hotty.Vec2{X: 30, Y: 12}) ||
		!heard[1].End || heard[1].Translation == nil || heard[1].Translation.X != -160 || heard[1].To != "left" {
		t.Fatalf("heard %+v", heard)
	}
}

// The aim report reaches the dragged element's Aim handler.
func TestAim(t *testing.T) {
	var heard surf.AimEvent
	v := view(func(ctx context.Context, w io.Writer, on func(string, ...surf.Handler) string) {
		fmt.Fprintf(w, `<section data-release="snap(y --at: 0, 200)"%s></section>`, on("sheet", surf.Aim(func(e surf.AimEvent) { heard = e })))
	})
	r := surftest.Start(t, surf.New("t", v, ""))
	r.Aim("#sheet", "200")
	if heard.ID != "sheet" || heard.To != "200" {
		t.Fatalf("heard %+v", heard)
	}
	if h := r.HTML(); !strings.Contains(h, `data-on="aim"`) {
		t.Fatalf("no aim in %s", h)
	}
}

// A render's frame says Feedback only for a host with the feature.
func TestFrameFeedback(t *testing.T) {
	for _, on := range []bool{false, true} {
		var got bool
		v := view(func(ctx context.Context, w io.Writer, _ func(string, ...surf.Handler) string) {
			got = rt.From(ctx).Feedback
			io.WriteString(w, `<p>x</p>`)
		})
		var opts []surftest.Option
		if on {
			opts = append(opts, surftest.Feedback())
		}
		surftest.Start(t, surf.New("t", v, ""), opts...)
		if got != on {
			t.Fatalf("feature %v: Frame.Feedback %v", on, got)
		}
	}
}
