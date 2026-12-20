package surftest

import (
	"bytes"
	"slices"
	"testing"
	"time"

	"golang.org/x/net/html"
	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-go/hottytest"

	"neuroplast.io/hotty-surf/internal/core/input"
	"neuroplast.io/hotty-surf/internal/core/rt"
	"neuroplast.io/hotty-surf/surfstage"
)

// StartStage starts a stage on a test host that moves stages and shows
// their cells, and checks that the host takes its first scene. An error
// from the stage, a command or a plan the host refuses, and a fault in a
// source fail the test. The test host moves nothing in between: an action
// is over once it is taken. A stage on a host without motion is
// surftest.Start(t, st.Surface()).
func StartStage(t testing.TB, st *surfstage.Stage, opts ...Option) *StageRig {
	t.Helper()
	c := config{cols: 80, rows: 24}
	for _, o := range opts {
		if o.set != nil {
			o.set(&c)
		}
	}
	caps := hottytest.DefaultCaps()
	if c.noCells {
		caps.Features = slices.DeleteFunc(slices.Clone(caps.Features), func(f string) bool { return f == hotty.FeatureCells })
	}
	h := hottytest.New(t, hottytest.Size(c.cols, c.rows), hottytest.Caps(hotty.Caps{Features: caps.Features}))
	r := &StageRig{t: t, host: h, st: st}
	// The stage is on the alternate screen of a session that asked for
	// hotty.
	r.must(write(h, "\x1b[?1049h"+hotty.Query(0)))
	h.Read(make([]byte, 1<<16))
	if !st.Attach(h, caps) {
		t.Fatal("surftest: the stage takes the host for one without motion")
	}
	r.must(st.Resize(c.cols, c.rows))
	r.settle()
	return r
}

// NoCells has a StartStage's host show no cells of the terminal's: each
// view of a Grid shows its Source.
func NoCells() Option { return Option{set: func(c *config) { c.noCells = true }} }

// A StageRig is a stage on a test host.
type StageRig struct {
	t    testing.TB
	host *hottytest.Host
	st   *surfstage.Stage
	in   input.Reader
}

func write(h *hottytest.Host, s string) error {
	_, err := h.Write([]byte(s))
	return err
}

func (r *StageRig) must(err error) {
	r.t.Helper()
	if err != nil {
		r.t.Fatalf("surftest: %v", err)
	}
}

// settle hands the stage what the host sent, and runs what is pending, until
// neither has more.
func (r *StageRig) settle() {
	r.t.Helper()
	for range 100 {
		select {
		case <-r.st.Pending():
			r.must(r.st.Update())
			continue
		default:
		}
		if n := r.host.Buffered(); n > 0 {
			buf := make([]byte, n)
			n, _ = r.host.Read(buf)
			r.must(r.in.Feed(bytes.Clone(buf[:n]), input.Handlers{Event: r.st.Event, Reply: r.st.Reply}))
			continue
		}
		busy := rt.Stage.Moving(r.st)
		for _, s := range rt.Stage.Sources(r.st) {
			busy = busy || rt.Peek.Loading(s) > 0
		}
		if !busy {
			return
		}
		select {
		case <-r.st.Pending():
			r.must(r.st.Update())
		case <-time.After(10 * time.Second):
			r.t.Fatal("surftest: the stage is still busy after 10s")
		}
	}
	r.t.Fatal("surftest: the stage and the host are still talking after 100 rounds")
}

// Tap clicks the view with the ID view. It fails the test if the scene has
// no such view, or it takes no tap.
func (r *StageRig) Tap(view string) {
	r.t.Helper()
	r.must(r.host.StageTap(r.st.Name(), view))
	r.settle()
}

// Drag drags the view with the ID view by travel, in CSS pixels, and lets it
// go over the view onto ("" for none), as a Reorder has it. It returns the
// name of the action that takes, "" for a drag let go short of its
// Threshold, which the host takes back.
func (r *StageRig) Drag(view string, travel hotty.Vec2, onto string) (action string) {
	r.t.Helper()
	action, err := r.host.StageDrag(r.st.Name(), view, travel, onto)
	r.must(err)
	r.settle()
	return action
}

// Reveal pinches out, as far as takes the scene's Reveal.
func (r *StageRig) Reveal() {
	r.t.Helper()
	r.must(r.host.StageReveal(r.st.Name()))
	r.settle()
}

// Camera pans and zooms the scene to c, and waits for the stage to take it
// that the user is done.
func (r *StageRig) Camera(c hotty.Camera) {
	r.t.Helper()
	r.must(r.host.StageCamera(r.st.Name(), c))
	r.settle()
}

// Key gives the stage a key, and returns whether it took it.
func (r *StageRig) Key(key string) (taken bool) {
	r.t.Helper()
	taken, err := r.st.Key(key)
	r.must(err)
	r.settle()
	return taken
}

// Visit takes the stage to a place (surfstage.Stage.Visit), and returns
// whether the app has it.
func (r *StageRig) Visit(place string) (ok bool) {
	r.t.Helper()
	ok, err := r.st.Visit(place)
	r.must(err)
	r.settle()
	return ok
}

// Update has the stage show what the test changed in the app's state.
func (r *StageRig) Update() {
	r.t.Helper()
	r.must(r.st.Update())
	r.settle()
}

// Resize gives the stage another size, in cells.
func (r *StageRig) Resize(cols, rows int) {
	r.t.Helper()
	r.must(r.st.Resize(cols, rows))
	r.settle()
}

// Text is what the stage shows at rest: a line for each view that shows
// something, from back to front, its ID, then its Source's text, or the
// name of its Grid in brackets.
func (r *StageRig) Text() string { return r.host.Composed(r.st.Name()) }

// Plan is the arrangement the host has, with the routes it can take.
func (r *StageRig) Plan() hotty.MotionPlan {
	r.t.Helper()
	p := r.host.Surface(r.st.Name()).Plan()
	if p == nil {
		r.t.Fatal("surftest: the host has no plan")
	}
	return *p
}

// Find is the elements matching sel (a selector as Rig's) in the stage's
// source with the name source, as the host has it: none where it has no
// such source.
func (r *StageRig) Find(source, sel string) []*html.Node {
	r.t.Helper()
	s := r.host.Surface(r.st.Name() + "-" + source)
	if s == nil {
		return nil
	}
	found, err := find(s.HTML(), sel)
	r.must(err)
	return found
}
