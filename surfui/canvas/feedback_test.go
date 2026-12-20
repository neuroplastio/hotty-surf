package canvas_test

import (
	"context"
	"fmt"
	"io"
	"math"
	"strings"
	"testing"

	"github.com/a-h/templ"
	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/surfui/canvas"
)

// fb starts a canvas on a host that moves what is dragged (the feature
// feedback), and keeps what OnCamera heard.
func fb(t *testing.T, p canvas.Props) (*board, *[]canvas.Camera) {
	t.Helper()
	var heard []canvas.Camera
	p.OnCamera = func(c canvas.Camera) { heard = append(heard, c) }
	b := startWith(t, p, func(c *hotty.Caps) { c.Features = append(c.Features, hotty.FeatureFeedback) })
	return b, &heard
}

func (b *board) event(e hotty.Event) {
	b.t.Helper()
	if err := b.s.Event(e); err != nil {
		b.t.Fatal(err)
	}
	b.settle()
}

func (b *board) toolAttr(name string) string {
	v, _ := b.h.Surface("t").Attr("pad-tool", name)
	return v
}

func vec(x, y float64) *hotty.Vec2 { return &hotty.Vec2{X: x, Y: y} }

// The canvas lets the host pan, coast and zoom it, within its bounds and
// to its snaps; the tool takes its drags on a layer of its own, with the
// host's ink.
func TestFeedbackMarkup(t *testing.T) {
	b, _ := fb(t, canvas.Props{MinZoom: 0.1, MaxZoom: 30, Bounce: true, Snaps: []float64{1, 2}, Precise: true, Ink: "3px red", OnContextMenu: func(canvas.Menu) {}})
	for k, want := range map[string]string{
		"data-on":      "drag gesture wheel view aux contextmenu",
		"data-release": "coast",
		"data-wheel":   "move hold",
		"data-zoom":    "--canvas-zoom minimum-scale=0.1 maximum-scale=30 bounce snap(1, 2)",
		"data-steps":   "720 432",
	} {
		if got := b.attr(k); got != want {
			t.Errorf("%s %q, want %q", k, got, want)
		}
	}
	for k, want := range map[string]string{"data-on": "drag path", "data-steps": "720 432", "data-ink": "", "style": "--hotty-ink:3px red;"} {
		if got := b.toolAttr(k); got != want {
			t.Errorf("the tool's %s %q, want %q", k, got, want)
		}
	}
	if html := b.h.Surface("t").HTML(); !strings.Contains(html, `class="canvas-world" style="--canvas-x:0;--canvas-y:0;"`) {
		t.Fatalf("no world at the camera: %s", html)
	}
}

// With Hand the tool layer takes no drag: the drag pans on the host.
func TestFeedbackHand(t *testing.T) {
	b, _ := fb(t, canvas.Props{Hand: true, Ink: "3px red"})
	if on, ink := b.toolAttr("data-on"), b.toolAttr("data-ink"); on != "" || ink != "" {
		t.Fatalf("the tool's data-on %q, data-ink %q under Hand", on, ink)
	}
}

// A pan the host moved rests where it was let go, or where its coast
// ends; a coast cut short rests where it stopped.
func TestFeedbackPan(t *testing.T) {
	b, heard := fb(t, canvas.Props{})
	b.event(hotty.Event{Kind: hotty.EventDragStart, Target: "pad", Drag: &hotty.Drag{}})
	b.event(hotty.Event{Kind: hotty.EventDragEnd, Target: "pad", Drag: &hotty.Drag{}, Translation: vec(30, 20), Velocity: vec(0, 0)})
	b.camera(30, 20, 1)
	if len(*heard) != 1 {
		t.Fatalf("OnCamera heard %v", *heard)
	}
	b.event(hotty.Event{Kind: hotty.EventDragStart, Target: "pad", Drag: &hotty.Drag{}})
	b.event(hotty.Event{Kind: hotty.EventDragEnd, Target: "pad", Drag: &hotty.Drag{}, Translation: vec(10, 0), Velocity: vec(1, 0)})
	b.camera(40+1/-math.Log(0.998), 20, 1)
	b.event(hotty.Event{Kind: hotty.EventCoastCancel, Target: "pad", Translation: vec(200, 0)})
	b.camera(230, 20, 1)
	if html := b.h.Surface("t").HTML(); !strings.Contains(html, `--canvas-x:230;--canvas-y:20;`) {
		t.Fatalf("the world is not at the camera: %s", html)
	}
}

// A pinch the host moved rests at its scale, or its snap, about where the
// fingers' centre ended, within the bounds.
func TestFeedbackPinch(t *testing.T) {
	for _, c := range []struct {
		scale   float64
		to      string
		x, y, z float64
	}{
		{2, "", 110 - 200, 100 - 200, 2},
		{2, "1.5", 110 - 150, 100 - 150, 1.5},
		{100, "", 110 - 800, 100 - 800, 8},
	} {
		b, _ := fb(t, canvas.Props{})
		g := hotty.Gesture{Scale: 1, Fingers: 2}
		b.event(hotty.Event{Kind: hotty.EventGestureStart, Target: "pad", Gesture: &g})
		g.Scale = c.scale
		b.event(hotty.Event{Kind: hotty.EventGestureEnd, Target: "pad", Gesture: &g, Origin: vec(100, 100), Translation: vec(10, 0), To: c.to})
		b.camera(c.x, c.y, c.z)
		if z := b.attr("style"); z != "--canvas-zoom:"+num(c.z)+";" {
			t.Fatalf("style %q at zoom %g", z, c.z)
		}
	}
}

// The wheel pans at its rest, by what the host held and showed (move
// hold), and with Ctrl zooms about the pointer round by round.
func TestFeedbackWheel(t *testing.T) {
	b, _ := fb(t, canvas.Props{})
	b.event(hotty.Event{Kind: hotty.EventWheel, Target: "pad", Wheel: &hotty.Wheel{DX: 10, DY: 5}, Offset: vec(0, 0)})
	b.camera(0, 0, 1)
	b.event(hotty.Event{Kind: hotty.EventWheelEnd, Target: "pad", Translation: vec(-10, -5)})
	b.camera(-10, -5, 1)
	b.event(hotty.Event{Kind: hotty.EventWheel, Target: "pad", Mods: hotty.ModCtrl, Wheel: &hotty.Wheel{DY: -500 * math.Ln2}, Offset: vec(90, 95)})
	b.camera(90+2*(-10-90), 95+2*(-5-95), 2)
	b.event(hotty.Event{Kind: hotty.EventWheelEnd, Target: "pad", Translation: vec(0, 0), To: "4"})
	b.camera(90+4*(-10-90), 95+4*(-5-95), 4)
}

// A pinch's second finger cuts the tool's stroke short on its layer, and
// a stroke so short is discarded.
func TestFeedbackPinchCutsStroke(t *testing.T) {
	b, _ := fb(t, canvas.Props{})
	f0, err := b.h.TouchDragStartStep("t", "pad-tool", 1, 1, 10, 10)
	if err != nil {
		t.Fatal(err)
	}
	b.settle()
	b.h.UsePointer(hotty.PointerTouch)
	b.do(b.h.GestureStart("t", "pad", hotty.Gesture{Col: 2, Row: 1, X: 20, Y: 20, Fingers: 2}))
	if err := b.h.TouchDragEnd(f0, "pad-tool", 2, 1); err == nil {
		t.Fatal("the cut finger's drag went on")
	}
	b.want("finger=0 touch button=0 start=true end=false discard=false at=10,10",
		"finger=0 touch button=0 start=false end=true discard=true at=10,10")
}

// The world's children are the app's, and tiles are drawn under them for
// the region the canvas sent, which grows when the host reaches a
// sentinel.
func TestFeedbackTiles(t *testing.T) {
	p := canvas.Props{TileSize: 400, Underlay: -1, Ahead: -1, Draw: func(t canvas.Tile) templ.Component { return templ.Raw("tile") }}
	b, _ := fb(t, p)
	r, l := b.st.Region()
	if l != 0 || r != (canvas.Rect{X: -800, Y: -800, W: 2400, H: 2000}) {
		t.Fatalf("region %+v level %d", r, l)
	}
	html := b.h.Surface("t").HTML()
	if n := strings.Count(html, `class="canvas-tile"`); n != 30 || !strings.Contains(html, `id="pad-t0_-2_-2"`) {
		t.Fatalf("%d tiles: %s", n, html)
	}
	if err := b.h.Emit("t", hotty.EventView, "", map[string]any{"in": map[string]any{"pad-s0_2_0": map[string]any{"c": 0, "r": 0, "w": 1, "h": 1}}}); err != nil {
		t.Fatal(err)
	}
	b.settle()
	if html := b.h.Surface("t").HTML(); !strings.Contains(html, `id="pad-t0_2_0"`) {
		t.Fatalf("the sentinel's tile is not drawn: %s", html)
	}
}

// Without the feature, the canvas is 0.11's: one element takes all, and
// the program moves the world.
func TestNoFeedback(t *testing.T) {
	b := start(t, canvas.Props{}, hotty.Version)
	if r := b.attr("data-release"); r != "" {
		t.Fatalf("data-release %q", r)
	}
	if html := b.h.Surface("t").HTML(); strings.Contains(html, "pad-tool") {
		t.Fatalf("a tool layer: %s", html)
	}
}

// A child of the world that takes its own drag takes the left button's;
// the middle button pans on the host over it, the right button opens the
// canvas's context menu, and the wheel and a pinch are the canvas's, as
// over the tool layer.
func TestFeedbackChild(t *testing.T) {
	var drags []int
	var menus int
	kids := templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		a := surf.On(ctx, "sel", surf.Drag(func(d surf.DragEvent) {
			if d.Start {
				drags = append(drags, d.Button)
			}
		}))
		_, err := fmt.Fprintf(w, `<div id="sel" data-on=%q data-release="stay" style="position:absolute;left:0;top:0;width:100px;height:100px"></div>`, a["data-on"])
		return err
	})
	p := canvas.Props{OnContextMenu: func(canvas.Menu) { menus++ }}
	b := startKids(t, p, func(c *hotty.Caps) { c.Features = append(c.Features, hotty.FeatureFeedback) }, kids)
	b.do(b.h.DragStartButton("t", "sel", hotty.ButtonPrimary, 1, 1), b.h.DragEnd("sel", 1, 1))
	b.do(b.h.DragStartButton("t", "sel", hotty.ButtonMiddle, 1, 1), b.h.DragEnd("sel", 2, 2))
	b.do(b.h.ContextMenu("t", "sel", 1, 1))
	b.do(b.h.Wheel("t", "sel", hotty.Wheel{DY: 3}))
	b.h.UsePointer(hotty.PointerTouch)
	b.do(b.h.GestureStart("t", "sel", hotty.Gesture{Col: 1, Row: 1, Fingers: 2}), b.h.GestureEnd(hotty.Gesture{Scale: 1, Fingers: 2}))
	for _, e := range b.h.Events() {
		if (e.Kind == hotty.EventWheel || e.Kind == hotty.EventGestureStart) && e.Target != "pad" {
			t.Fatalf("%s went to %q, want pad", e.Kind, e.Target)
		}
	}
	if len(drags) != 1 || drags[0] != hotty.ButtonPrimary || menus != 1 {
		t.Fatalf("the child's drags %v, menus %d", drags, menus)
	}
	var middle string
	for _, e := range b.h.Events() {
		if e.Kind == hotty.EventDragStart && e.Button == hotty.ButtonMiddle {
			middle = e.Target
		}
	}
	if middle != "pad" {
		t.Fatalf("the middle button dragged %q, want pad", middle)
	}
}

// With RightButton, the right button's drags are the tool's on a layer
// around the tool's, which has no ink: the host draws none for an eraser.
func TestFeedbackEraserHasNoInk(t *testing.T) {
	b, _ := fb(t, canvas.Props{RightButton: true, Ink: "3px red"})
	if on := b.toolAttr("data-on"); on != "drag" {
		t.Fatalf("the tool's data-on %q", on)
	}
	if _, inked := b.h.Surface("t").Attr("pad-tool", "data-ink"); !inked {
		t.Fatal("the tool has no data-ink")
	}
	erase := func(k string) string { v, _ := b.h.Surface("t").Attr("pad-erase", k); return v }
	if on := erase("data-on"); on != "drag rightbutton" {
		t.Fatalf("the eraser's data-on %q", on)
	}
	if _, inked := b.h.Surface("t").Attr("pad-erase", "data-ink"); inked {
		t.Fatal("the eraser has data-ink")
	}
	b.do(b.h.DragStartButton("t", "pad-tool", hotty.ButtonSecondary, 1, 1), b.h.DragEnd("pad-tool", 1, 1))
	b.want("finger=-1 mouse button=2 start=true end=false discard=false at=0,0",
		"finger=-1 mouse button=2 start=false end=true discard=false at=0,0")
	var target string
	for _, e := range b.h.Events() {
		if e.Kind == hotty.EventDragStart {
			target = e.Target
		}
	}
	if target != "pad-erase" {
		t.Fatalf("the right button dragged %q", target)
	}
}

// The tool's layer fills the eraser's around it as it fills the canvas:
// a left drag on it is the tool's, with the host's ink.
func TestFeedbackDrawUnderRightButton(t *testing.T) {
	if css := canvas.CSS(); !strings.Contains(css, "[data-hotty-canvas] .canvas-tool{position:absolute;inset:0}") {
		t.Fatalf("the nested tool layer is not placed: %s", css)
	}
	b, _ := fb(t, canvas.Props{RightButton: true, Ink: "3px red"})
	b.do(b.h.DragStartButton("t", "pad-tool", hotty.ButtonPrimary, 1, 1), b.h.DragEnd("pad-tool", 1, 1))
	b.want("finger=-1 mouse button=0 start=true end=false discard=false at=0,0",
		"finger=-1 mouse button=0 start=false end=true discard=false at=0,0")
	var target string
	for _, e := range b.h.Events() {
		if e.Kind == hotty.EventDragStart {
			target = e.Target
		}
	}
	if _, inked := b.h.Surface("t").Attr(target, "data-ink"); target != "pad-tool" || !inked {
		t.Fatalf("the left button dragged %q, inked %v", target, inked)
	}
}

// Under Hand with RightButton there is no eraser's layer: a left drag
// reaches the canvas, which the host pans, and the canvas commits it.
func TestFeedbackHandUnderRightButton(t *testing.T) {
	b, _ := fb(t, canvas.Props{Hand: true, RightButton: true, Ink: "3px red"})
	if html := b.h.Surface("t").HTML(); strings.Contains(html, "pad-erase") {
		t.Fatalf("an eraser's layer under Hand: %s", html)
	}
	b.do(b.h.DragStartButton("t", "pad-tool", hotty.ButtonPrimary, 1, 1))
	var target string
	for _, e := range b.h.Events() {
		if e.Kind == hotty.EventDragStart {
			target = e.Target
		}
	}
	if target != "pad" {
		t.Fatalf("the left button dragged %q, want pad", target)
	}
	b.event(hotty.Event{Kind: hotty.EventDragEnd, Target: "pad", Drag: &hotty.Drag{}, Translation: vec(40, 30), Velocity: vec(0, 0)})
	b.camera(40, 30, 1)
	b.want()
}

// A sensitivity the app gives scrolls the canvas on the host too, within
// the host's bounds, and one left out scrolls it 1:1.
func TestFeedbackGain(t *testing.T) {
	for given, want := range map[float64]string{0: "", -1: "", 1.5: "1.5", 0.01: "0.1", 30: "10"} {
		b, _ := fb(t, canvas.Props{Sensitivity: given})
		if got := b.attr("data-pan-gain"); got != want {
			t.Errorf("Sensitivity %g: data-pan-gain %q, want %q", given, got, want)
		}
		// The host reports what it moved, the gain in it.
		b.event(hotty.Event{Kind: hotty.EventWheelEnd, Target: "pad", Translation: vec(-10, -5)})
		b.camera(-10, -5, 1)
	}
	if b := start(t, canvas.Props{Sensitivity: 2}, hotty.Version); b.attr("data-pan-gain") != "" {
		t.Error("a gain on a host that moves nothing")
	}
}

// A varying stroke is the host's while it is drawn, and the app's points say
// how wide it was at each: by the pressure, or the pointer's speed.
func TestFeedbackInkVaries(t *testing.T) {
	var ink []float64
	b, _ := fb(t, canvas.Props{Ink: "4px red", InkVaries: true, Precise: true})
	b.p.OnDrag = func(d canvas.Drag) {
		for _, p := range d.Points {
			ink = append(ink, math.Round(p.Ink*1000)/1000)
		}
	}
	b.do(b.s.Update())
	if got := b.toolAttr("data-ink"); got != "variable" {
		t.Fatalf("data-ink %q", got)
	}
	at := func(x int) hotty.Drag { return hotty.Drag{X: x, Y: 0, HasX: true, HasY: true} }
	stroke := func(d hotty.Drag) {
		ink = nil
		s := at(0)
		b.event(hotty.Event{Kind: hotty.EventDragStart, Target: "pad-tool", Drag: &s})
		b.event(hotty.Event{Kind: hotty.EventDrag, Target: "pad-tool", Drag: &d})
		b.event(hotty.Event{Kind: hotty.EventDragEnd, Target: "pad-tool", Drag: &d})
	}
	d := at(60)
	// 10px in 10ms, then no time at all, then 40px in 20ms.
	d.Points = []hotty.Point{{X: 10, MS: 10}, {X: 20, MS: 10}, {X: 60, MS: 30}}
	stroke(d)
	if got, want := fmt.Sprint(ink[:3]), "[0.625 1 0.5]"; got != want {
		t.Errorf("by speed %s, want %s", got, want)
	}
	d.Pressure = []float64{0, 0.5, 1.5}
	stroke(d)
	if got, want := fmt.Sprint(ink[:3]), "[0.25 0.625 1]"; got != want {
		t.Errorf("by pressure %s, want %s", got, want)
	}
}
