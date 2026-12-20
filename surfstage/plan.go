package surfstage

import (
	"fmt"
	"math"
	"slices"
	"time"

	"github.com/a-h/templ"
	"neuroplast.io/hotty-go"
)

// placed is a source as a scene uses it.
type placed struct {
	name string
	view templ.Component
	w, h float64
}

// built is a scene as the host is sent it.
type built struct {
	plan    hotty.MotionPlan
	sources []placed
	grid    *Grid
	do      map[string]func(Taken)
	// at is where each of the scene's views that shows something is.
	at map[string]hotty.Rect
}

// builder makes a plan of a scene.
type builder struct {
	built
	st    *Stage
	frame Frame
	known map[string]int // a source's index in sources, by its Name
	err   error
}

func (b *builder) fail(format string, args ...any) {
	if b.err == nil {
		b.err = fmt.Errorf("surfstage: "+format, args...)
	}
}

func (st *Stage) build(f Frame, sc Scene) (built, error) {
	b := &builder{st: st, frame: f, known: map[string]int{}}
	b.do, b.at = map[string]func(Taken){}, map[string]hotty.Rect{}
	b.plan.Routes = map[string]hotty.MotionRoute{}
	b.plan.Camera = cameraOf(sc.Camera)
	b.plan.Shift = sc.Shift
	if sc.Ease != 0 {
		ms := int(min(max(sc.Ease, 0), hotty.MotionMSMax*time.Millisecond) / time.Millisecond)
		b.plan.MS = &ms
	}
	// The scene's own views size their sources, before the poses they lead
	// to show them at others.
	for _, v := range sc.Views {
		b.source(v)
	}
	b.plan.Views = b.views(sc.Views, true)
	b.plan.Reveal = b.action(sc.Reveal)
	return b.built, b.err
}

// actions are a scene's, each name once.
func (sc Scene) actions() []*Action {
	var out []*Action
	seen := map[string]bool{}
	add := func(as ...*Action) {
		for _, a := range as {
			if a != nil && !seen[a.Name] {
				seen[a.Name] = true
				out = append(out, a)
			}
		}
	}
	for _, v := range sc.Views {
		if h := v.Hit; h != nil {
			add(h.Tap, h.Left, h.Right, h.Up, h.Down, h.Reorder)
		}
	}
	add(sc.Reveal)
	add(sc.Keys...)
	return out
}

// keyed is the scene's action that key takes, nil for none.
func (sc Scene) keyed(key string) *Action {
	for _, a := range sc.actions() {
		if slices.Contains(a.Keys, key) {
			return a
		}
	}
	return nil
}

// views are a pose's; live is whether it is the scene's own, which has
// hits and may have a grid.
func (b *builder) views(views []View, live bool) []hotty.MotionView {
	out := make([]hotty.MotionView, 0, len(views))
	for _, v := range views {
		m := hotty.MotionView{ID: v.ID, Src: b.source(v), World: v.World, Scroll: v.Scroll, Clip: v.Clip}
		at := v.At
		if v.Fade != 0 {
			alpha := min(max(1-v.Fade, 0), 1)
			m.Alpha = &alpha
		}
		if live && v.Grid != nil && b.frame.Live {
			if b.grid != nil {
				b.fail("the views %q and another both show a grid", v.ID)
			}
			g := *v.Grid
			b.grid, at = &g, b.frame.Rect(g.Col, g.Row, g.Cols, g.Rows)
			m.Cells = b.st.wire(g.Name)
			m.World, m.Scroll, m.Clip, m.Alpha = false, "", nil, nil
		} else {
			if v.Grid != nil && at == (hotty.Rect{}) {
				at = b.frame.Rect(v.Grid.Col, v.Grid.Row, v.Grid.Cols, v.Grid.Rows)
			}
			m.R = &at
		}
		if live {
			m.Hit = b.hit(v)
			if m.Src != "" || m.Cells != "" {
				b.at[v.ID] = at
			}
		}
		out = append(out, m)
	}
	return out
}

// source is the name of the view's source on the wire, "" for none.
func (b *builder) source(v View) string {
	s := v.Source
	if s.View == nil {
		return ""
	}
	w, h := s.W, s.H
	if w <= 0 || h <= 0 {
		w, h = v.At.W, v.At.H
		if g := v.Grid; g != nil && v.At == (hotty.Rect{}) {
			r := b.frame.Rect(g.Col, g.Row, g.Cols, g.Rows)
			w, h = r.W, r.H
		}
	}
	if _, ok := b.known[s.Name]; !ok {
		if !hotty.ValidName(b.st.wire(s.Name)) || s.Name == "" {
			b.fail("the view %q has a source with the name %q: it takes A–Z, a–z, 0–9, '_' and '-', at most %d of them", v.ID, s.Name, hotty.MaxName-len(b.st.name)-1)
		}
		if !(w > 0 && h > 0) {
			b.fail("the source %q has no size: give it W and H, or the view %q an At", s.Name, v.ID)
		}
		b.known[s.Name] = len(b.sources)
		b.sources = append(b.sources, placed{name: b.st.wire(s.Name), view: s.View, w: w, h: h})
	}
	return b.st.wire(s.Name)
}

func (b *builder) hit(v View) *hotty.MotionHit {
	h := v.Hit
	if h == nil {
		return nil
	}
	m := &hotty.MotionHit{Tap: b.action(h.Tap), Reorder: b.action(h.Reorder)}
	for _, d := range []struct {
		a    *Action
		name *string
	}{{h.Left, &m.Left}, {h.Right, &m.Right}, {h.Up, &m.Up}, {h.Down, &m.Down}} {
		if d.a != nil && d.a.To == nil {
			b.fail("the action %q of the view %q is a drag's and has no To for it to follow", d.a.Name, v.ID)
		}
		*d.name = b.action(d.a)
	}
	if r := h.Resize; r != nil {
		m.Resize = r.Name
		if b.do[r.Name] == nil {
			b.do[r.Name] = doOf(r.Do)
			b.route(r.Name+"L", r.Less)
			b.route(r.Name+"R", r.More)
		}
	}
	if len(h.Tip) > 0 {
		m.Tip = "tip." + v.ID
		b.route(m.Tip, &Pose{Views: h.Tip})
	}
	return m
}

// action takes a for the scene and returns its name.
func (b *builder) action(a *Action) string {
	if a == nil {
		return ""
	}
	if a.Name == "" {
		b.fail("an action with no Name")
	}
	if b.do[a.Name] == nil {
		b.do[a.Name] = doOf(a.Do)
		b.route(a.Name, a.To)
	}
	return a.Name
}

func (b *builder) route(name string, p *Pose) {
	if p == nil {
		return
	}
	r := hotty.MotionRoute{Views: b.views(p.Views, false), Camera: cameraOf(p.Camera), Shift: p.Shift}
	if d := p.Distance; d != 0 {
		r.Distance = &d
	}
	if d := p.Threshold; d != 0 {
		r.Threshold = &d
	}
	b.plan.Routes[name] = r
}

func doOf(do func(Taken)) func(Taken) {
	if do == nil {
		return func(Taken) {}
	}
	return do
}

func cameraOf(c *hotty.Camera) *hotty.Camera {
	if c == nil {
		return nil
	}
	out := *c
	if out.K == 0 {
		out.K = 1
	}
	return &out
}

// key is a plan's bytes but for what only says how to get to it: two plans
// of one key show and do the same.
func key(p hotty.MotionPlan) string {
	p.Rev, p.Ack, p.MS, p.Shift = 1, "", nil, hotty.Vec2{}
	return hotty.Motion("s", 1, 1, p)
}

// lands says the scene is where the route led: what each shows is where the
// route has it.
func (b built) lands(r hotty.MotionRoute) bool {
	shown := 0
	for _, v := range r.Views {
		if v.Src == "" {
			continue
		}
		shown++
		if at, ok := b.at[v.ID]; !ok || v.R == nil || !near(at.X, v.R.X) || !near(at.Y, v.R.Y) || !near(at.W, v.R.W) || !near(at.H, v.R.H) {
			return false
		}
	}
	a, c := b.plan.Camera, r.Camera
	return shown == len(b.at) && (a == nil) == (c == nil) &&
		(a == nil || near(a.X, c.X) && near(a.Y, c.Y) && math.Abs(a.K-c.K) < 1e-3)
}

func near(a, b float64) bool { return math.Abs(a-b) <= 0.5 }
