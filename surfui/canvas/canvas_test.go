package canvas_test

import (
	"context"
	"fmt"
	"io"
	"math"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/a-h/templ"
	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-go/hottytest"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/internal/core/input"
	"neuroplast.io/hotty-surf/surfui"
	"neuroplast.io/hotty-surf/surfui/canvas"
)

// board is a whiteboard on the canvas: what the tool heard, a line each,
// over a canvas that fills an 80×24 surface, 720×432 CSS pixels on the
// test host's 9×18 cell.
type board struct {
	t     *testing.T
	h     *hottytest.Host
	s     *surf.Surface
	in    input.Reader
	st    canvas.State
	p     canvas.Props
	heard []string
	mods  []int // each call's Mods
}

func start(t *testing.T, p canvas.Props, version string) *board {
	t.Helper()
	return startWith(t, p, func(c *hotty.Caps) { c.V = version })
}

func startWith(t *testing.T, p canvas.Props, caps func(*hotty.Caps)) *board {
	t.Helper()
	return startKids(t, p, caps, nil)
}

// startKids starts a canvas with kids as its world's children.
func startKids(t *testing.T, p canvas.Props, caps func(*hotty.Caps), kids templ.Component) *board {
	t.Helper()
	c := hottytest.DefaultCaps()
	caps(&c)
	b := &board{t: t, h: hottytest.New(t, hottytest.Size(80, 24), hottytest.Caps(c)), p: p}
	b.p.ID = "pad"
	b.p.OnDrag = func(d canvas.Drag) {
		b.mods = append(b.mods, d.Mods)
		b.heard = append(b.heard, fmt.Sprintf("finger=%d %s button=%d start=%v end=%v discard=%v at=%s,%s",
			d.Finger, d.Pointer, d.Button, d.Start, d.End, d.Discard, num(d.X), num(d.Y)))
	}
	view := templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		if kids != nil {
			ctx = templ.WithChildren(ctx, kids)
		}
		return canvas.View(&b.st, b.p).Render(ctx, w)
	})
	b.s = surf.New("t", view, "")
	b.s.OnFault(func(f string) { t.Error(f) })
	b.s.Attach(b.h, c)
	b.send(hotty.Encode(hotty.Control{{K: "a", V: "q"}, {K: "n", V: "1"}, {K: "v", V: c.V}}, nil))
	doc, err := b.s.Document()
	if err != nil {
		t.Fatal(err)
	}
	b.send(hotty.Doc("t", doc))
	b.send(hotty.Place("t", hotty.Placement{Cols: 80, Rows: 24, Press: hotty.On, Hover: hotty.On}))
	// The host lays nothing out: the test says where the canvas is.
	if err := b.h.Emit("t", hotty.EventView, "", map[string]any{"in": map[string]any{"pad": map[string]any{"c": 0, "r": 0, "w": 80, "h": 24}}, "end": true}); err != nil {
		t.Fatal(err)
	}
	b.settle()
	return b
}

func (b *board) send(cmd string) {
	b.t.Helper()
	if _, err := b.h.Write([]byte(cmd)); err != nil {
		b.t.Fatal(err)
	}
	b.settle()
}

func (b *board) settle() {
	b.t.Helper()
	for i := 0; i < 100; i++ {
		busy := false
		for b.h.Buffered() > 0 {
			busy = true
			buf := make([]byte, b.h.Buffered())
			n, _ := b.h.Read(buf)
			err := b.in.Feed(buf[:n], input.Handlers{
				Event: b.s.Event,
				Reply: func(rep hotty.Reply) error {
					if err := hotty.Err(rep); err != nil {
						b.t.Errorf("the host replied: %v", err)
					}
					return nil
				},
				Key: func(k string) error { _, err := b.s.Key(k); return err },
			})
			if err != nil {
				b.t.Fatal(err)
			}
		}
		if !busy {
			return
		}
	}
	b.t.Fatal("the surface and the host are still talking after 100 rounds")
}

// do runs host actions, then hands the surface what they sent.
func (b *board) do(acts ...error) {
	b.t.Helper()
	for _, err := range acts {
		if err != nil {
			b.t.Fatal(err)
		}
	}
	b.settle()
}

func (b *board) camera(x, y, zoom float64) {
	b.t.Helper()
	c := b.st.Camera()
	if math.Abs(c.X-x) > 0.01 || math.Abs(c.Y-y) > 0.01 || math.Abs(c.Zoom-zoom) > 0.0001 {
		b.t.Fatalf("camera %+v, want {X:%g Y:%g Zoom:%g}", c, x, y, zoom)
	}
}

func (b *board) want(lines ...string) {
	b.t.Helper()
	if !slices.Equal(b.heard, lines) {
		b.t.Fatalf("the tool heard\n%q\nwant\n%q", b.heard, lines)
	}
	b.heard = nil
}

func (b *board) attr(name string) string {
	v, _ := b.h.Surface("t").Attr("pad", name)
	return v
}

func num(x float64) string { return fmt.Sprint(math.Round(x*100) / 100) }

func at(x, y int) (int, int) { return x, y }

// The canvas asks for drags, the wheel and gestures, and steps of a CSS
// pixel each, which follow the host's cell.
func TestCanvasSteps(t *testing.T) {
	b := start(t, canvas.Props{}, hotty.Version)
	if on := b.attr("data-on"); on != "drag gesture wheel view aux" {
		t.Fatalf("data-on %q", on)
	}
	if steps := b.attr("data-steps"); steps != "720 432" {
		t.Fatalf("data-steps %q, want 720 432", steps)
	}
	b.h.Change(func(c *hotty.Caps) { c.CellCSS = hotty.Size{W: 10, H: 20} })
	b.settle()
	if steps := b.attr("data-steps"); steps != "800 480" {
		t.Fatalf("data-steps %q after the cell grew, want 800 480", steps)
	}
}

// The mouse: the left button is the tool, in the drawing's units; the
// middle button pans; a wheel's notches zoom about the pointer; 0 goes
// home.
func TestCanvasMouse(t *testing.T) {
	b := start(t, canvas.Props{}, hotty.Version)
	b.do(b.h.DragStartStep("t", "pad", 11, 3, 100, 50), b.h.DragMoveStep("pad", 12, 3, 110, 60), b.h.DragEndStep("pad", 12, 3, 110, 60))
	b.want("finger=-1 mouse button=0 start=true end=false discard=false at=100,50",
		"finger=-1 mouse button=0 start=false end=false discard=false at=110,60",
		"finger=-1 mouse button=0 start=false end=true discard=false at=110,60")
	b.do(b.h.DragStartButtonStep("t", "pad", hotty.ButtonMiddle, 11, 5, 100, 100), b.h.DragMoveStep("pad", 16, 6, 150, 120), b.h.DragEnd("pad", 16, 6))
	b.want()
	b.camera(50, 20, 1)
	b.do(b.h.DragStartStep("t", "pad", 16, 6, 150, 120), b.h.DragEnd("pad", 16, 6))
	b.want("finger=-1 mouse button=0 start=true end=false discard=false at=100,100",
		"finger=-1 mouse button=0 start=false end=true discard=false at=100,100")
	x, y := at(360, 216)
	b.do(b.h.Wheel("t", "pad", hotty.Wheel{DY: 100, X: x, Y: y}))
	z := math.Exp(-0.15)
	// The drawing's point under the pointer, 310,196, stays there.
	b.camera(360-310*z, 216-196*z, z)
	b.do(b.key("0"))
	b.camera(0, 0, 1)
}

// key presses k on the host, for do.
func (b *board) key(k string) error {
	b.h.Key(k)
	return nil
}

// A touchpad's two fingers pan by the sensitivity (2 by default), and
// with Ctrl zoom by it; a wheel's notches with Ctrl zoom 1:1.
func TestCanvasTouchpad(t *testing.T) {
	b := start(t, canvas.Props{}, hotty.Version)
	x, y := at(100, 100)
	b.do(b.h.Wheel("t", "pad", hotty.Wheel{DX: 10, DY: -5, Precise: true, X: x, Y: y}))
	b.camera(-20, 10, 1)
	b.st.Home()
	b.do(b.h.Wheel("t", "pad", hotty.Wheel{DY: -10, Precise: true, X: x, Y: y}, "ctrl"))
	z := math.Exp(0.2)
	b.camera(100-100*z, 100-100*z, z)
	b.st.Home()
	b.do(b.h.Wheel("t", "pad", hotty.Wheel{DY: -50, X: x, Y: y}, "ctrl"))
	z = math.Exp(0.5)
	b.camera(100-100*z, 100-100*z, z)

	b = start(t, canvas.Props{Sensitivity: 1}, hotty.Version)
	b.do(b.h.Wheel("t", "pad", hotty.Wheel{DX: 10, DY: -5, Precise: true, X: x, Y: y}))
	b.camera(-10, 5, 1)
}

// A pinch zooms and pans with its centre: a touchpad's by the
// sensitivity, a touchscreen's under the fingers.
func TestCanvasPinch(t *testing.T) {
	b := start(t, canvas.Props{}, hotty.Version)
	x, y := at(360, 216)
	b.do(b.h.GestureStart("t", "pad", hotty.Gesture{Col: 40, Row: 12, X: x, Y: y, Fingers: 2}))
	x2, y2 := at(370, 216)
	b.do(b.h.GestureChange(hotty.Gesture{Col: 41, Row: 12, X: x2, Y: y2, Scale: 2, Fingers: 2}))
	// k = 2: the zoom is 2², and the centre moved twice as far, to 380;
	// the drawing's 360,216 is under it.
	b.camera(380-360*4, 216-216*4, 4)
	b.do(b.h.GestureEnd(hotty.Gesture{Col: 41, Row: 12, X: x2, Y: y2, Scale: 2, Fingers: 2}))
	b.camera(380-360*4, 216-216*4, 4)

	b = start(t, canvas.Props{}, hotty.Version)
	b.h.UsePointer(hotty.PointerTouch)
	b.do(b.h.GestureStart("t", "pad", hotty.Gesture{Col: 40, Row: 12, X: x, Y: y, Fingers: 2}))
	b.do(b.h.GestureChange(hotty.Gesture{Col: 41, Row: 12, X: x2, Y: y2, Scale: 2, Fingers: 2}))
	b.camera(370-360*2, 216-216*2, 2)
	b.want()
}

// Two fingers draw two strokes at once, each by its finger.
func TestCanvasTwoFingers(t *testing.T) {
	b := start(t, canvas.Props{}, hotty.Version)
	f0, err := b.h.TouchDragStartStep("t", "pad", 1, 1, 10, 10)
	if err != nil {
		t.Fatal(err)
	}
	f1, err := b.h.TouchDragStartStep("t", "pad", 30, 1, 300, 10)
	if err != nil {
		t.Fatal(err)
	}
	b.do(b.h.TouchDragMoveStep(f1, "pad", 31, 2, 310, 30), b.h.TouchDragMoveStep(f0, "pad", 2, 2, 20, 30),
		b.h.TouchDragEnd(f0, "pad", 2, 2), b.h.TouchDragEnd(f1, "pad", 31, 2))
	b.want("finger=0 touch button=0 start=true end=false discard=false at=10,10",
		"finger=1 touch button=0 start=true end=false discard=false at=300,10",
		"finger=1 touch button=0 start=false end=false discard=false at=310,30",
		"finger=0 touch button=0 start=false end=false discard=false at=20,30",
		"finger=0 touch button=0 start=false end=true discard=false at=20,30",
		"finger=1 touch button=0 start=false end=true discard=false at=310,30")
}

// A second finger that lands for a pinch cuts the first's stroke short:
// discarded, where it began less than DiscardCut before; kept after.
func TestCanvasGestureCutsStroke(t *testing.T) {
	for _, c := range []struct {
		cut     time.Duration
		discard bool
	}{{0, true}, {time.Nanosecond, false}, {-1, false}} {
		b := start(t, canvas.Props{DiscardCut: c.cut}, hotty.Version)
		f0, err := b.h.TouchDragStartStep("t", "pad", 1, 1, 10, 10)
		if err != nil {
			t.Fatal(err)
		}
		b.settle()
		time.Sleep(time.Millisecond)
		b.h.UsePointer(hotty.PointerTouch)
		x, y := at(20, 20)
		b.do(b.h.TouchDragMoveStep(f0, "pad", 2, 1, 20, 20), b.h.GestureStart("t", "pad", hotty.Gesture{Col: 2, Row: 1, X: x, Y: y, Fingers: 2}))
		b.want("finger=0 touch button=0 start=true end=false discard=false at=10,10",
			"finger=0 touch button=0 start=false end=false discard=false at=20,20",
			fmt.Sprintf("finger=0 touch button=0 start=false end=true discard=%v at=20,20", c.discard))
	}
}

// The hand: the left button and a finger pan, and a pen still draws.
func TestCanvasHand(t *testing.T) {
	b := start(t, canvas.Props{Hand: true}, hotty.Version)
	b.do(b.h.DragStartStep("t", "pad", 1, 1, 10, 10), b.h.DragMoveStep("pad", 2, 2, 40, 30), b.h.DragEnd("pad", 2, 2))
	b.want()
	b.camera(30, 20, 1)
	b.h.UsePointer(hotty.PointerPen)
	b.do(b.h.DragStartStep("t", "pad", 1, 1, 30, 20), b.h.DragEnd("pad", 1, 1))
	b.want("finger=-1 pen button=0 start=true end=false discard=false at=0,0",
		"finger=-1 pen button=0 start=false end=true discard=false at=0,0")
}

// Each of the tool's calls carries the modifier keys held then: Shift
// going down mid-stroke is seen at the next move.
func TestCanvasModsPerCall(t *testing.T) {
	b := start(t, canvas.Props{}, hotty.Version)
	b.do(b.h.DragStartStep("t", "pad", 1, 1, 10, 10), b.h.DragMoveStep("pad", 2, 1, 20, 10, "shift"), b.h.DragEndStep("pad", 2, 1, 20, 10))
	if want := []int{0, hotty.ModShift, 0}; !slices.Equal(b.mods, want) {
		t.Fatalf("mods %v, want %v", b.mods, want)
	}
}

// SetCamera keeps the zoom within the last render's bounds, and ZoomBy
// zooms about the canvas's centre within them, as + and - do.
func TestCanvasSetCameraZoomBy(t *testing.T) {
	var st canvas.State
	st.SetCamera(canvas.Camera{X: 5, Zoom: 100})
	if c := st.Camera(); c.Zoom != 8 || c.X != 5 {
		t.Fatalf("before a render, %+v, want the default MaxZoom 8", c)
	}
	b := start(t, canvas.Props{MinZoom: 0.5, MaxZoom: 2}, hotty.Version)
	b.st.SetCamera(canvas.Camera{X: 1, Y: 2, Zoom: 3})
	b.camera(1, 2, 2)
	b.st.SetCamera(canvas.Camera{Zoom: 0.1})
	b.camera(0, 0, 0.5)
	b.st.Home()
	b.st.ZoomBy(1.25)
	b.camera(360-360*1.25, 216-216*1.25, 1.25)
	b.st.ZoomBy(10)
	b.camera(360-360*2, 216-216*2, 2)
	b.st.ZoomBy(0)
	b.camera(360-360*2, 216-216*2, 2)
}

// CSS is the canvas's rules and the host's properties' registration,
// which Register adds to a kit's stylesheet.
func TestCanvasCSS(t *testing.T) {
	css := canvas.CSS()
	kit := surfui.NewRegistry().Register(canvas.Register).Stylesheet()
	i := strings.Index(css, "/* The app's world")
	if i < 0 || !strings.Contains(css[:i], "@property --hotty-translate-x") || len(css) >= len(kit) || !strings.Contains(kit, css[:i]) || !strings.Contains(kit, css[i:]) {
		t.Fatalf("canvas.CSS is not the canvas's rules and the registration:\n%s", css)
	}
}

// A precise canvas asks for the path (data-on path) and gives the tool
// every move a drag carries, in the drawing, with its time and a pen's
// pressure; the release carries the moves since the last.
func TestCanvasPrecise(t *testing.T) {
	b := start(t, canvas.Props{Precise: true}, hotty.Version)
	if on := b.attr("data-on"); !strings.Contains(on, "path") {
		t.Fatalf("data-on %q has no path", on)
	}
	var pts [][]canvas.Point
	b.p.OnDrag = func(d canvas.Drag) {
		if d.Start {
			return
		}
		var got []canvas.Point
		for _, p := range d.Points {
			p.X, p.Y = math.Round(p.X*100)/100, math.Round(p.Y*100)/100
			p.Ink = 0 // TestFeedbackInkVaries has it
			got = append(got, p)
		}
		pts = append(pts, got)
	}
	b.do(b.s.Update()) // the handlers are the render's
	b.h.UsePointer(hotty.PointerPen)
	b.do(b.h.DragStartStep("t", "pad", 11, 3, 100, 50))
	b.do(b.h.DragPath([]hotty.Point{{X: 105, Y: 52, MS: 4}, {X: 110, Y: 55, MS: 8}, {X: 120, Y: 60, MS: 12}}, []float64{0.25, 0.5, 0.75}),
		b.h.DragMoveStep("pad", 13, 3, 120, 60))
	b.do(b.h.DragPath([]hotty.Point{{X: 121, Y: 61, MS: 15}}, nil), b.h.DragEndStep("pad", 13, 3, 121, 61))
	want := [][]canvas.Point{
		{{X: 105, Y: 52, MS: 4, Pressure: 0.25}, {X: 110, Y: 55, MS: 8, Pressure: 0.5}, {X: 120, Y: 60, MS: 12, Pressure: 0.75}},
		{{X: 121, Y: 61, MS: 15}},
	}
	if fmt.Sprint(pts) != fmt.Sprint(want) {
		t.Fatalf("points %v, want %v", pts, want)
	}
}

// OnHover asks for the pointer's moves (data-on move) and hears where it
// is in the drawing, with the modifiers, and when it leaves.
func TestCanvasHover(t *testing.T) {
	b := start(t, canvas.Props{OnHover: func(canvas.Hover) {}}, hotty.Version)
	if on := b.attr("data-on"); !strings.Contains(on, "move") {
		t.Fatalf("data-on %q has no move", on)
	}
	var heard []canvas.Hover
	b.p.OnHover = func(h canvas.Hover) { heard = append(heard, h) }
	b.st.SetCamera(canvas.Camera{X: 20, Y: 10, Zoom: 2})
	b.do(b.s.Update())
	b.do(b.h.Emit("t", hotty.EventMove, "pad", map[string]any{"c": 13, "r": 3, "x": 120, "y": 60, "pointer": "mouse", "mods": hotty.ModCtrl}),
		b.h.Emit("t", hotty.EventMove, "pad", map[string]any{"out": true}))
	want := []canvas.Hover{{X: 50, Y: 25, Mods: hotty.ModCtrl, Pointer: "mouse"}, {Out: true}}
	if !slices.Equal(heard, want) {
		t.Fatalf("heard %+v, want %+v", heard, want)
	}
	if on := start(t, canvas.Props{}, hotty.Version).attr("data-on"); strings.Contains(on, "move") {
		t.Fatalf("a canvas with no OnHover asks for moves: data-on %q", on)
	}
}

// With Taps, a tap is a click with its step (SPEC §9, Steps): the tool hears it as a
// drag of finger 0 that starts and ends there, as a mouse's click is. A
// drag's own click after its release is no tap, nor is one the hand
// takes, nor one while a finger draws, which it would cut short.
func TestCanvasTap(t *testing.T) {
	tap := func(b *board, x, y int) error {
		b.h.UsePointer(hotty.PointerTouch)
		defer b.h.UsePointer(hotty.PointerMouse)
		return b.h.ClickStep("t", "pad", x, y)
	}
	b := start(t, canvas.Props{Taps: true}, hotty.Version)
	if on := b.attr("data-on"); !strings.Contains(on, "click") {
		t.Fatalf("data-on %q has no click", on)
	}
	b.do(tap(b, 100, 50))
	b.want("finger=0 touch button=0 start=true end=false discard=false at=100,50",
		"finger=0 touch button=0 start=false end=true discard=false at=100,50")
	// a mouse's click on the canvas is a drag, and then the drag's click
	b.do(b.h.DragStartStep("t", "pad", 1, 1, 10, 10), b.h.DragEndStep("pad", 1, 1, 10, 10))
	b.want("finger=-1 mouse button=0 start=true end=false discard=false at=10,10",
		"finger=-1 mouse button=0 start=false end=true discard=false at=10,10")
	b.do(tap(b, 30, 40))
	b.want("finger=0 touch button=0 start=true end=false discard=false at=30,40",
		"finger=0 touch button=0 start=false end=true discard=false at=30,40")
	// a tap while a finger draws leaves its stroke be
	f0, err := b.h.TouchDragStartStep("t", "pad", 1, 1, 10, 10)
	if err != nil {
		t.Fatal(err)
	}
	b.do(tap(b, 300, 10), b.h.TouchDragMoveStep(f0, "pad", 2, 2, 20, 30), b.h.TouchDragEnd(f0, "pad", 2, 2))
	b.want("finger=0 touch button=0 start=true end=false discard=false at=10,10",
		"finger=0 touch button=0 start=false end=false discard=false at=20,30",
		"finger=0 touch button=0 start=false end=true discard=false at=20,30")
	// a mouse's click with a step is a drag's, never a tap
	b.do(b.h.ClickStep("t", "pad", 5, 5))
	b.want()

	b = start(t, canvas.Props{Taps: true, Hand: true}, hotty.Version)
	b.do(tap(b, 100, 50))
	b.want()
}

// OnContextMenu takes the canvas's context-menu gesture, with where it was
// in the drawing; the menu key says no place.
func TestCanvasMenu(t *testing.T) {
	var heard []canvas.Menu
	b := start(t, canvas.Props{OnContextMenu: func(m canvas.Menu) { heard = append(heard, m) }}, hotty.Version)
	if on := b.attr("data-on"); !strings.Contains(on, "contextmenu") {
		t.Fatalf("data-on %q has no contextmenu", on)
	}
	b.st.SetCamera(canvas.Camera{X: 20, Y: 10, Zoom: 2})
	b.do(b.s.Update())
	b.do(b.h.ContextMenuStep("t", "pad", 13, 3, 120, 60, "ctrl"),
		b.h.Emit("t", hotty.EventContextMenu, "pad", map[string]any{})) // the menu key: no place
	want := []canvas.Menu{{X: 50, Y: 25, Has: true, Mods: hotty.ModCtrl, Pointer: "mouse"}, {}}
	if !slices.Equal(heard, want) {
		t.Fatalf("heard %+v, want %+v", heard, want)
	}
}
