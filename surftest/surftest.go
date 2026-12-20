// Package surftest drives a surface in a test, on hotty-go's test host,
// which applies the document and every delta as the SPEC says. After every
// act (a click, a key, typing) the rig checks that the host's document is the
// surface's own view, so a wrong delta fails the test where it was sent; the
// test then reads the host's document for what the user would see.
//
//	r := surftest.Start(t, surf.New("tasks", Page(a), CSS))
//	r.Click("button:text(Add task)")
//	r.Type("input[name=title]", "Write the docs")
//	r.Key("enter") // the field's form submits (surf.Submit)
//	if len(r.Find("li:text(Write the docs)")) != 1 { … }
//
// A selector is tag#id[attr=value]:text(…), every part optional: [attr]
// alone for presence, :text(t) for an element whose whole text is t
// (spaces normalised) and :text-start(t) for one whose text starts with t.
// An element's ancestors that hold nothing else have the same whole text,
// so :text alone matches them too: name the tag (h2:text(Saved)).
//
// A field's value and a check box's state are the host's, not attributes:
// a value or checked in the markup is only where the field starts. Read
// them with Rig.Value and Rig.Checked.
//
// What would go wrong silently in an app fails the test: two surf.On for
// one id in a render, a ui component given a variant, size or side it
// doesn't take.
package surftest

import (
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
	"unicode"

	"golang.org/x/net/html"
	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-go/hottytest"
	"neuroplast.io/hotty-surf"

	"neuroplast.io/hotty-surf/internal/core/input"
	"neuroplast.io/hotty-surf/internal/core/rt"
	"neuroplast.io/hotty-surf/internal/dev/lint"
)

// Start starts s on a test host and checks its first frame. A reply from the
// host that is an error fails the test.
func Start(t testing.TB, s *surf.Surface, opts ...Option) *Rig {
	t.Helper()
	c := config{cols: 80, rows: 24}
	for _, o := range opts {
		if o.set != nil {
			o.set(&c)
		}
	}
	caps := hottytest.DefaultCaps()
	if c.feedback {
		caps.Features = append(slices.Clone(caps.Features), hotty.FeatureFeedback)
	}
	h := hottytest.New(t, hottytest.Size(c.cols, c.rows), hottytest.Caps(hotty.Caps{Features: caps.Features}))
	r := &Rig{t: t, host: h, s: s, faulted: map[string]bool{}}
	// Every kept compiled instance is rendered too, and checked; the
	// surface keeps its faults for the rig to read.
	s.CheckCompiled(true)
	rt.Peek.KeepFaults(s)
	s.Attach(&resLog{w: h, r: r}, caps)
	doc, err := s.Document()
	if err != nil {
		t.Fatal(err)
	}
	// Placed as Surface.Attach asks: Press and Hover on.
	r.send(hotty.Doc(s.Name(), doc))
	r.send(hotty.Place(s.Name(), hotty.Placement{Cols: c.cols, Rows: c.rows, Press: hotty.On, Hover: hotty.On}))
	r.settle()
	return r
}

// An Option sets up the rig.
type Option struct {
	set func(*config)
}

type config struct {
	cols, rows int
	feedback   bool
	noCells    bool
}

// Size is the host's size in cells: 80×24 when not given.
func Size(cols, rows int) Option {
	return Option{set: func(c *config) { c.cols, c.rows = cols, rows }}
}

// A Rig is a surface on a test host.
type Rig struct {
	t     testing.TB
	host  *hottytest.Host
	s     *surf.Surface
	in    input.Reader
	taken bool // whether the surface took a key in the last drain
	// faulted are the faults the test has failed on, each said once.
	faulted map[string]bool
	// res are the resources the surface sent, in the order each was
	// first sent.
	res []Resource
}

func (r *Rig) send(cmd string) {
	r.t.Helper()
	if _, err := r.host.Write([]byte(cmd)); err != nil {
		r.t.Fatal(err)
	}
}

// settle runs what is pending, hands the surface what the host sent until
// neither has more, and checks the host's document and the renders'
// faults.
func (r *Rig) settle() {
	r.t.Helper()
	for i := 0; ; i++ {
		if i == 100 {
			r.t.Fatal("surftest: the surface and the host are still talking after 100 rounds")
		}
		busy := false
		select {
		case <-r.s.Pending():
			if err := r.s.Update(); err != nil {
				r.t.Fatal(err)
			}
			busy = true
		default:
		}
		if r.host.Buffered() > 0 {
			r.drain()
			busy = true
		}
		if !busy && rt.Peek.Loading(r.s) > 0 {
			// A resource's load runs: its result wakes Pending.
			select {
			case <-r.s.Pending():
				if err := r.s.Update(); err != nil {
					r.t.Fatal(err)
				}
				busy = true
			case <-time.After(10 * time.Second):
				r.t.Fatal("surftest: a resource's load still runs after 10s")
			}
		}
		if !busy {
			break
		}
	}
	r.consistent()
	for _, f := range rt.Peek.Faults(r.s) {
		// A fault repeats at every render; the test says it once.
		if !r.faulted[f] {
			r.faulted[f] = true
			r.t.Error(f)
		}
	}
}

// drain hands the surface what the host sent.
func (r *Rig) drain() {
	r.t.Helper()
	for r.host.Buffered() > 0 {
		buf := make([]byte, r.host.Buffered())
		n, _ := r.host.Read(buf)
		err := r.in.Feed(buf[:n], input.Handlers{
			Event: r.s.Event,
			Reply: func(rep hotty.Reply) error {
				if err := hotty.Err(rep); err != nil {
					r.t.Errorf("surftest: the host replied: %v", err)
				}
				return nil
			},
			Key: func(k string) error {
				took, err := r.s.Key(k)
				r.taken = r.taken || took
				return err
			},
		})
		if err != nil {
			r.t.Fatal(err)
		}
	}
}

// consistent fails the test unless the host's document is the surface's
// own tree: what its deltas built is what it meant to build.
func (r *Rig) consistent() {
	r.t.Helper()
	tree := rt.Peek.Tree(r.s)
	if tree == nil {
		r.t.Fatal("surftest: the surface has no document")
	}
	var b strings.Builder
	if err := html.Render(&b, tree); err != nil {
		r.t.Fatal(err)
	}
	got, want := canon(r.t, r.HTML()), canon(r.t, b.String())
	if got != want {
		i := 0
		for i < len(got) && i < len(want) && got[i] == want[i] {
			i++
		}
		r.t.Fatalf("surftest: the host's document is not the surface's, from byte %d:\nhost:    …%s\nsurface: …%s", i,
			got[max(0, i-80):min(len(got), i+200)], want[max(0, i-80):min(len(want), i+200)])
	}
}

// Click clicks the one element matching sel. It fails the test if no
// element or more than one matches.
func (r *Rig) Click(sel string) {
	r.t.Helper()
	n := r.One(sel)
	id := attr(n, "id")
	// A click on what reports none (text, a field) still presses, focuses
	// or blurs, as the user's would.
	if err := r.host.Click(r.s.Name(), id); err != nil && !errors.Is(err, hottytest.ErrNoReport) {
		r.t.Fatalf("surftest: click %s: %v", sel, err)
	}
	// A click on a check box or a radio button toggles it, as space on it
	// does: the test host's click focuses it only.
	if t := strings.ToLower(attr(n, "type")); n.Data == "input" && (t == "checkbox" || t == "radio") && !hasAttr(n, "disabled") {
		r.host.Key("space")
	}
	r.settle()
}

// DoubleClick double clicks the element sel as a host reports it: a
// click with count 1, then one with count 2, each with its press and
// release.
func (r *Rig) DoubleClick(sel string) {
	r.t.Helper()
	n := r.One(sel)
	if err := r.host.DoubleClick(r.s.Name(), attr(n, "id")); err != nil && !errors.Is(err, hottytest.ErrNoReport) {
		r.t.Fatalf("surftest: double click %s: %v", sel, err)
	}
	r.settle()
}

// Drag drags the one element matching from onto the one matching to, as a
// user's pointer does (SPEC §9.1): a press on from, a move onto to, and the
// release there. from's surf.Drag hears Start, a move Over to, and End;
// to's surf.Drop hears the End. The test host lays nothing out, so the
// pointer's cells are 0 and no step is said: DragStep says one. It fails
// the test if either selector matches no element or more than one, or if
// from takes no drag.
func (r *Rig) Drag(from, to string) {
	r.t.Helper()
	r.drag(from, to, -1, -1)
}

// DragStep is Drag released at step tx, ty of to (TX, TY in the
// DragEvent), for a to with surf.Drop and data-steps: in a row split into
// halves (data-steps="0 1"), ty 0 is before it and 1 after it. A step
// along an axis to does not count is not said.
func (r *Rig) DragStep(from, to string, tx, ty int) {
	r.t.Helper()
	r.drag(from, to, tx, ty)
}

func (r *Rig) drag(from, to string, tx, ty int) {
	r.t.Helper()
	src, dst := attr(r.One(from), "id"), attr(r.One(to), "id")
	if err := r.host.DragStart(r.s.Name(), src, 0, 0); err != nil {
		r.t.Fatalf("surftest: drag %s: %v", from, err)
	}
	r.settle()
	var err error
	if tx < 0 {
		err = r.host.DragMove(dst, 0, 0)
	} else {
		err = r.host.DragOver(dst, 0, 0, tx, ty)
	}
	if err != nil {
		r.t.Fatalf("surftest: drag %s onto %s: %v", from, to, err)
	}
	r.settle()
	if tx < 0 {
		err = r.host.DragEnd(dst, 0, 0)
	} else {
		err = r.host.DragEndOver(dst, 0, 0, tx, ty)
	}
	if err != nil && !errors.Is(err, hottytest.ErrNoReport) {
		r.t.Fatalf("surftest: drop %s on %s: %v", from, to, err)
	}
	r.settle()
}

// Secondary opens a context menu on the one element matching sel.
func (r *Rig) Secondary(sel string) {
	r.t.Helper()
	r.ContextMenu(sel)
}

// ContextMenu performs a context-menu gesture on the one element matching sel.
func (r *Rig) ContextMenu(sel string) {
	r.t.Helper()
	id := attr(r.One(sel), "id")
	if err := r.host.ContextMenu(r.s.Name(), id, 0, 0); err != nil && !errors.Is(err, hottytest.ErrNoReport) {
		r.t.Fatalf("surftest: context menu on %s: %v", sel, err)
	}
	r.settle()
}

// AuxClick presses and releases button on the one element matching sel.
func (r *Rig) AuxClick(sel string, button int) {
	r.t.Helper()
	id := attr(r.One(sel), "id")
	if err := r.host.AuxClick(r.s.Name(), id, button, 0, 0); err != nil && !errors.Is(err, hottytest.ErrNoReport) {
		r.t.Fatalf("surftest: auxiliary click on %s: %v", sel, err)
	}
	r.settle()
}

// The pointed events below say where in an element with data-steps the
// pointer was (SPEC §9, Steps; §9.4).

// pointed sends the one element matching sel the event kind, with the
// step x, y and the detail's other fields, as a host would: the test host
// moves the pointer with no button held only onto a cell, with no step.
func (r *Rig) pointed(sel, kind string, x, y int, detail map[string]any) {
	r.t.Helper()
	detail["x"], detail["y"] = x, y
	if err := r.host.Emit(r.s.Name(), kind, attr(r.One(sel), "id"), detail); err != nil {
		r.t.Fatalf("surftest: %s on %s: %v", kind, sel, err)
	}
	r.settle()
}

// Move moves the mouse over the one element matching sel, at its step x,
// y, no button held: its surf.Move hears where.
func (r *Rig) Move(sel string, x, y int) {
	r.t.Helper()
	r.pointed(sel, hotty.EventMove, x, y, map[string]any{"c": 0, "r": 0, "pointer": hotty.PointerMouse})
}

// MoveOut moves the pointer off the one element matching sel: its
// surf.Move hears the out.
func (r *Rig) MoveOut(sel string) {
	r.t.Helper()
	if err := r.host.Emit(r.s.Name(), hotty.EventMove, attr(r.One(sel), "id"), map[string]any{"out": true}); err != nil {
		r.t.Fatalf("surftest: move off %s: %v", sel, err)
	}
	r.settle()
}

// ClickAt clicks the mouse on the one element matching sel at its step x,
// y: its surf.ClickAt hears where.
func (r *Rig) ClickAt(sel string, x, y int) {
	r.t.Helper()
	if err := r.host.ClickStep(r.s.Name(), attr(r.One(sel), "id"), x, y); err != nil && !errors.Is(err, hottytest.ErrNoReport) {
		r.t.Fatalf("surftest: click %s at %d,%d: %v", sel, x, y, err)
	}
	r.settle()
}

// Tap taps a finger on the one element matching sel at its step x, y: a
// touch that lifts before it drags, a click with its step, as a canvas
// with Taps hears it. The user points with the mouse again after it.
func (r *Rig) Tap(sel string, x, y int) {
	r.t.Helper()
	r.host.UsePointer(hotty.PointerTouch)
	defer r.host.UsePointer(hotty.PointerMouse)
	r.ClickAt(sel, x, y)
}

// ContextMenuAt right clicks the one element matching sel at its step x,
// y: its surf.ContextMenu hears where.
func (r *Rig) ContextMenuAt(sel string, x, y int) {
	r.t.Helper()
	if err := r.host.ContextMenuStep(r.s.Name(), attr(r.One(sel), "id"), 0, 0, x, y); err != nil && !errors.Is(err, hottytest.ErrNoReport) {
		r.t.Fatalf("surftest: context menu on %s at %d,%d: %v", sel, x, y, err)
	}
	r.settle()
}

// Wheel turns a wheel's notches by dx, dy CSS pixels over the one element
// matching sel (SPEC §9.9), at the centre of the element that takes it:
// its surf.Wheel hears it. It fails the test if sel matches no element or
// more than one, or if nothing there takes the wheel.
func (r *Rig) Wheel(sel string, dx, dy float64) {
	r.t.Helper()
	n := r.One(sel)
	x, y := centre(n, "wheel")
	if err := r.host.Wheel(r.s.Name(), attr(n, "id"), hotty.Wheel{DX: dx, DY: dy, X: x, Y: y}); err != nil {
		r.t.Fatalf("surftest: wheel over %s: %v", sel, err)
	}
	r.settle()
}

// Pinch pinches two fingers on the touchscreen over the one element
// matching sel to scale times their spread (SPEC §9.8), at the centre of
// the element that takes it: its surf.Gesture hears the start, one change
// to scale, and the end. The user points with the mouse again after it.
// It fails the test if sel matches no element or more than one, or if
// nothing there takes a gesture.
func (r *Rig) Pinch(sel string, scale float64) {
	r.t.Helper()
	n := r.One(sel)
	x, y := centre(n, "gesture")
	g := hotty.Gesture{X: x, Y: y, Fingers: 2}
	r.host.UsePointer(hotty.PointerTouch)
	defer r.host.UsePointer(hotty.PointerMouse)
	if err := r.host.GestureStart(r.s.Name(), attr(n, "id"), g); err != nil {
		r.t.Fatalf("surftest: pinch on %s: %v", sel, err)
	}
	r.settle()
	g.Scale = scale
	if err := r.host.GestureChange(g); err != nil {
		r.t.Fatalf("surftest: pinch on %s: %v", sel, err)
	}
	r.settle()
	if err := r.host.GestureEnd(g); err != nil {
		r.t.Fatalf("surftest: pinch on %s: %v", sel, err)
	}
	r.settle()
}

// centre is the middle step of the nearest element from n outward with
// event in its data-on, along each axis its data-steps counts.
func centre(n *html.Node, event string) (x, y int) {
	for ; n != nil; n = n.Parent {
		if n.Type == html.ElementNode && slices.Contains(strings.Fields(attr(n, "data-on")), event) {
			f := strings.Fields(attr(n, "data-steps"))
			if len(f) > 0 {
				x, _ = strconv.Atoi(f[0])
			}
			if len(f) > 1 {
				y, _ = strconv.Atoi(f[1])
			}
			return x / 2, y / 2
		}
	}
	return 0, 0
}

// Type gives the keyboard to the one field matching sel and types text into
// it, a key at a time.
func (r *Rig) Type(sel, text string) {
	r.t.Helper()
	id := attr(r.One(sel), "id")
	// A click on a field only focuses it: no click is reported.
	if err := r.host.Click(r.s.Name(), id); err != nil && !errors.Is(err, hottytest.ErrNoReport) {
		r.t.Fatalf("surftest: type into %s: %v", sel, err)
	}
	r.settle()
	for _, c := range text {
		k := string(c)
		switch lo := unicode.ToLower(c); {
		case c == ' ':
			k = "space"
		case lo != c:
			// hotty names a capital by its key and shift (SPEC §10.4):
			// "A" alone is the key a.
			k = "shift+" + string(lo)
		}
		r.Key(k)
	}
}

// Value is the value of the one field matching sel as the user sees it:
// what they typed, or what the app set. The host's document doesn't show
// it, as a field's value attribute is only where it starts. It fails the
// test if sel matches no element, more than one, or one that isn't a
// field. A select's is its picked option's value.
func (r *Rig) Value(sel string) string {
	r.t.Helper()
	n := r.One(sel)
	if t := strings.ToLower(attr(n, "type")); n.Data == "input" && (t == "checkbox" || t == "radio") {
		r.t.Fatalf("surftest: %s is a check box or a radio button: Checked reads it", sel)
	}
	v, ok := r.host.Surface(r.s.Name()).Value(attr(n, "id"))
	if !ok || n.Data != "input" && n.Data != "textarea" && n.Data != "select" {
		r.t.Fatalf("surftest: %s is no field", sel)
	}
	return v
}

// Checked says whether the one check box or radio button matching sel is
// checked, as the user sees it. The host's document doesn't show it, as
// its checked attribute is only where it starts. It fails the test if sel
// matches no element, more than one, or one that isn't a check box or a
// radio button.
func (r *Rig) Checked(sel string) bool {
	r.t.Helper()
	n := r.One(sel)
	if t := strings.ToLower(attr(n, "type")); n.Data != "input" || t != "checkbox" && t != "radio" {
		r.t.Fatalf("surftest: %s is no check box or radio button", sel)
	}
	v, _ := r.host.Surface(r.s.Name()).Value(attr(n, "id"))
	return v == "true"
}

// Update runs what the surface's Do has queued (a load, a toast's timer),
// renders, and checks the host's document, as after any act.
func (r *Rig) Update() {
	r.t.Helper()
	if err := r.s.Update(); err != nil {
		r.t.Fatal(err)
	}
	r.settle()
}

// Key presses a key where the keyboard is, named as hotty names keys
// ("enter", "arrow_down", "ctrl+s"), and says whether the surface took it:
// the host's element used it (a text field keeps the keys it edits with,
// Enter among them, which commits the field and submits its form) or a
// surf.Key handler did. A key the surface took never reaches the program;
// true doesn't say a handler ran, which the test reads in the document.
// The test host's mod is ctrl: Key("ctrl+s") reaches a surf.Key handler as
// "mod+s".
func (r *Rig) Key(key string) (taken bool) {
	r.t.Helper()
	r.taken = false
	used := r.host.Key(key)
	r.settle()
	return used || r.taken
}

// Find is the elements of the host's document that match sel, in order.
func (r *Rig) Find(sel string) []*html.Node {
	r.t.Helper()
	out, err := find(r.HTML(), sel)
	if err != nil {
		r.t.Fatal(err)
	}
	return out
}

func find(doc, sel string) ([]*html.Node, error) {
	m, err := parseSelector(sel)
	if err != nil {
		return nil, err
	}
	root, err := html.Parse(strings.NewReader(doc))
	if err != nil {
		return nil, err
	}
	var out []*html.Node
	walk(root, func(n *html.Node) {
		if m.match(n) {
			out = append(out, n)
		}
	})
	return out, nil
}

// One is the one element matching sel. It fails the test if no element or
// more than one matches.
func (r *Rig) One(sel string) *html.Node {
	r.t.Helper()
	ns := r.Find(sel)
	if len(ns) != 1 {
		hint := ""
		if len(ns) == 0 && (strings.Contains(sel, "[checked") || strings.Contains(sel, "[value")) {
			hint = " (a field's value and a check box's state are the host's, not attributes: Rig.Value and Rig.Checked read them)"
		}
		for _, n := range ns {
			hint += "\n  " + opening(n)
		}
		r.t.Fatalf("surftest: %q matches %d elements, not 1%s", sel, len(ns), hint)
	}
	return ns[0]
}

// HTML is the host's document, without its stylesheet.
func (r *Rig) HTML() string {
	doc := r.host.Surface(r.s.Name()).HTML()
	if i := strings.Index(doc, "</style>"); i >= 0 {
		return doc[i+len("</style>"):]
	}
	return doc
}

// Lint fails the test for each rule of the kit's lint that the app's sources
// under dir break (colours outside the theme, px sizes, the root font,
// hiding the page below a breakpoint), as `hotty-surf lint` and
// `hotty-surf run` report them.
func Lint(t testing.TB, dir string) {
	t.Helper()
	fs, err := lint.Dir(dir)
	if err != nil {
		t.Fatal(err)
	}
	for _, f := range fs {
		t.Errorf("%s:%d:%d: %s: %s", f.File, f.Line, f.Col, f.Rule, f.Text)
	}
}

// opening is n's start tag, as a failure names a match.
func opening(n *html.Node) string {
	var b strings.Builder
	b.WriteString("<" + n.Data)
	for _, a := range n.Attr {
		fmt.Fprintf(&b, " %s=%q", a.Key, a.Val)
	}
	b.WriteString(">")
	return b.String()
}
