package surf_test

import (
	"context"
	"fmt"
	"io"
	"slices"
	"strings"
	"testing"

	"github.com/a-h/templ"
	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-go/hottytest"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/internal/core/input"
)

// paced is a surface on a paced placement of the test host, driven as
// surfapp drives one (SPEC §9.10): each read's events go to Events
// together, what the surface writes carries the count of events read
// (hotty.Acks), and a read it sent nothing for is answered with Ready.
type paced struct {
	t      *testing.T
	h      *hottytest.Host
	s      *surf.Surface
	acks   hotty.Acks
	in     input.Reader
	writes []string // what the surface wrote, stamped
}

func (p *paced) Write(b []byte) (int, error) {
	c := p.acks.Stamp(string(b))
	p.writes = append(p.writes, c)
	return p.h.Write([]byte(c))
}

func newPaced(t *testing.T, v templ.Component) *paced {
	t.Helper()
	p := &paced{t: t, h: hottytest.New(t, hottytest.Size(40, 10))}
	p.s = surf.New("t", v, "")
	p.s.OnFault(func(f string) { t.Error(f) })
	p.s.Attach(p, hottytest.DefaultCaps())
	p.cmd(hotty.Encode(hotty.Control{{K: "a", V: "q"}, {K: "n", V: "1"}, {K: "v", V: hotty.Version}}, nil))
	doc, err := p.s.Document()
	if err != nil {
		t.Fatal(err)
	}
	p.cmd(hotty.Doc("t", doc))
	p.cmd(hotty.Place("t", hotty.Placement{Cols: 40, Rows: 10, Press: hotty.On, Pace: hotty.On}))
	p.read()
	if !p.h.Paced("t") {
		t.Fatal("the surface isn't paced")
	}
	return p
}

func (p *paced) cmd(c string) {
	p.t.Helper()
	if _, err := p.Write([]byte(c)); err != nil {
		p.t.Fatal(err)
	}
}

// read is one read of what the host sent: its events go to the surface
// as one round, which is answered. It returns the events read.
func (p *paced) read() []hotty.Event {
	p.t.Helper()
	n := p.h.Buffered()
	if n == 0 {
		return nil
	}
	buf := make([]byte, n)
	n, _ = p.h.Read(buf)
	var batch []hotty.Event
	err := p.in.Feed(buf[:n], input.Handlers{
		Event: func(e hotty.Event) error {
			p.acks.Read(e)
			batch = append(batch, e)
			return nil
		},
		Reply: func(r hotty.Reply) error {
			if err := hotty.Err(r); err != nil {
				p.t.Errorf("the host replied: %v", err)
			}
			return nil
		},
	})
	if err != nil {
		p.t.Fatal(err)
	}
	if len(batch) > 0 {
		if err := p.s.Events(batch); err != nil {
			p.t.Fatal(err)
		}
	}
	if r := p.acks.Ready(); r != "" {
		p.writes = append(p.writes, r)
		if _, err := p.h.Write([]byte(r)); err != nil {
			p.t.Fatal(err)
		}
	}
	return batch
}

func kinds(es []hotty.Event) string {
	var k []string
	for _, e := range es {
		k = append(k, e.Kind)
	}
	return strings.Join(k, " ")
}

// TestPacedRound: the host holds a drag's moves while a round is out and
// merges them; the surface runs a read's handlers in order, renders once,
// and its delta answers the read; a read that changes nothing is answered
// with a ready, a dragstart's included, or the host would hold the whole
// stroke after it.
func TestPacedRound(t *testing.T) {
	x, calls := 0, 0
	v := view(func(ctx context.Context, w io.Writer, on func(string, ...surf.Handler) string) {
		fmt.Fprintf(w, `<div data-steps="100 100"%s>%d</div>`,
			on("box", surf.Drag(func(d surf.DragEvent) {
				calls++
				if !d.Start && d.HasX && d.X != 50 {
					x = d.X
				}
			})), x)
	})
	p := newPaced(t, v)
	if err := p.h.DragStartStep("t", "box", 1, 1, 1, 1); err != nil {
		t.Fatal(err)
	}
	if got := kinds(p.read()); !strings.HasSuffix(got, "press dragstart") {
		t.Fatalf("read %q, want the press and the dragstart", got)
	}
	if w := p.writes[len(p.writes)-1]; !strings.Contains(w, "a=ready") || !strings.Contains(w, "ack=2") {
		t.Fatalf("the dragstart that changed nothing was answered with %q, want a ready with ack=2", w)
	}
	// One round out: the first move goes, the next two are held, and
	// merged into one.
	calls = 0
	for _, step := range []int{2, 3, 4} {
		if err := p.h.DragMoveStep("box", 1, 1, step, 1); err != nil {
			t.Fatal(err)
		}
	}
	p.writes = nil
	if got := kinds(p.read()); got != "drag" || x != 2 {
		t.Fatalf("read %q (x %d), want the first drag alone at 2", got, x)
	}
	if len(p.writes) != 1 || !strings.Contains(p.writes[0], "a=delta") || !strings.Contains(p.writes[0], "ack=3") {
		t.Fatalf("the drag's round wrote %q, want one delta with ack=3", p.writes)
	}
	if got := kinds(p.read()); got != "drag" || x != 4 || calls != 2 {
		t.Fatalf("read %q (x %d, %d calls), want the held moves merged into one at 4", got, x, calls)
	}
	// A drag that changes nothing is answered with a ready.
	if err := p.h.DragMoveStep("box", 1, 1, 50, 1); err != nil {
		t.Fatal(err)
	}
	p.writes = nil
	p.read()
	if len(p.writes) != 1 || !strings.Contains(p.writes[0], "a=ready") {
		t.Fatalf("a drag that changes nothing wrote %q, want a ready", p.writes)
	}
}

// TestPacedRun: a read of several events renders once after them all,
// a discrete event among them included: what the surface writes answers
// every event read (hotty.Acks), so a delta sent before the click would
// answer the click with the drag's document.
func TestPacedRun(t *testing.T) {
	x := 0
	v := view(func(ctx context.Context, w io.Writer, on func(string, ...surf.Handler) string) {
		fmt.Fprintf(w, `<div data-steps="100 100"%s>%d</div><button%s>b</button>`,
			on("box", surf.Drag(func(d surf.DragEvent) {
				if d.HasX {
					x = d.X
				}
			})), x,
			on("btn", surf.Click(func() { x = -1 })))
	})
	p := newPaced(t, v)
	drag := func(x int) hotty.Event {
		return hotty.Event{Kind: hotty.EventDrag, Surface: "t", Target: "box", Drag: &hotty.Drag{X: x, Y: 1, HasX: true, HasY: true}}
	}
	if err := p.s.Event(hotty.Event{Kind: hotty.EventDragStart, Surface: "t", Target: "box", Drag: &hotty.Drag{X: 1, Y: 1, HasX: true, HasY: true}}); err != nil {
		t.Fatal(err)
	}
	p.writes = nil
	if err := p.s.Events([]hotty.Event{drag(2), drag(3), drag(4)}); err != nil {
		t.Fatal(err)
	}
	if x != 4 || len(p.writes) != 1 || !strings.Contains(p.writes[0], "a=delta") {
		t.Fatalf("x %d, wrote %q: want one delta, at 4", x, p.writes)
	}
	p.writes = nil
	if err := p.s.Events([]hotty.Event{drag(7), {Kind: hotty.EventClick, Surface: "t", Target: "btn"}}); err != nil {
		t.Fatal(err)
	}
	if len(p.writes) != 1 || !strings.Contains(p.writes[0], "a=delta") || x != -1 {
		t.Fatalf("drag then click wrote %q: want one delta, with the click's", p.writes)
	}
}

// TestPacedPath: on an element with Path, the moves the host held while a
// round was out reach the handler merged, with every point.
func TestPacedPath(t *testing.T) {
	var got [][]hotty.Point
	v := view(func(ctx context.Context, w io.Writer, on func(string, ...surf.Handler) string) {
		fmt.Fprintf(w, `<div data-steps="100 100"%s></div>`,
			on("pen", surf.Drag(func(d surf.DragEvent) {
				if !d.Start {
					got = append(got, slices.Clone(d.Points))
				}
			}), surf.Path()))
	})
	p := newPaced(t, v)
	if err := p.h.DragStartStep("t", "pen", 1, 1, 1, 1); err != nil {
		t.Fatal(err)
	}
	p.read()
	for _, path := range [][]hotty.Point{{{X: 2, Y: 1, MS: 1}}, {{X: 3, Y: 1, MS: 2}}, {{X: 4, Y: 1, MS: 3}, {X: 5, Y: 1, MS: 4}}} {
		last := path[len(path)-1]
		if err := p.h.DragPath(path, nil); err != nil {
			t.Fatal(err)
		}
		if err := p.h.DragMoveStep("pen", 1, 1, last.X, last.Y); err != nil {
			t.Fatal(err)
		}
	}
	p.read()
	p.read()
	want := [][]hotty.Point{{{X: 2, Y: 1, MS: 1}}, {{X: 3, Y: 1, MS: 2}, {X: 4, Y: 1, MS: 3}, {X: 5, Y: 1, MS: 4}}}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("the handler got %v, want %v: the held moves merged with every point", got, want)
	}
}
