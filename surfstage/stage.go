package surfstage

import (
	"context"
	"fmt"
	"hash/fnv"
	"io"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/a-h/templ"
	"neuroplast.io/hotty-go"

	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/internal/core/rt"
)

// A Stage shows a scene over a whole terminal, and keeps it current.
// surfapp.RunStage runs an app that is one. A program that reads the
// terminal itself drives it as it would a surf.Surface: Attach once the
// host is known, Resize with the size the stage has, then Event, Key and
// Reply with what the host sends, and Update when Pending fires. Where
// Attach says the host has no stages, it shows Surface instead, as any
// surface. The calls come from one goroutine, but for Do and Pending.
type Stage struct {
	name, css string
	scene     func(Frame) Scene
	visit     func(place string) bool
	navigated func(Navigation)

	// plain is the scene as an ordinary surface; its queue is the stage's.
	plain *surf.Surface
	flat  flat

	out        io.Writer
	caps       hotty.Caps
	moves      bool
	cols, rows int

	// What the host has: whether it has the stage's document, the last plan
	// and its key, each source by its name on the wire, those no plan shows
	// since the last, and the grid.
	begun   bool
	rev     int
	shown   built
	key     string
	at      Scene
	sources map[string]*source
	retired []string
	grid    *Grid

	prints []string
	// rest is when the user's last move of the camera counts as over.
	rest time.Time
}

// source is one of the stage's sources: a surface that is never placed.
type source struct {
	s    *surf.Surface
	view templ.Component
	// w and h are the size it is laid out at, and cols and rows the host's.
	w, h       float64
	cols, rows int
	sent       bool
	// cmds are what it wrote since the last plan, and stale says one of
	// them needs a new document.
	cmds  []string
	stale bool
}

// New makes a stage named name (a surface's name, SPEC §5.1) whose scene is
// what scene returns, styled by css as surf.New's is. The stage asks for
// the scene after every action, key and Update, on the driver's goroutine,
// and sends what changed: the app keeps its state, and scene reads it.
func New(name, css string, scene func(Frame) Scene) *Stage {
	st := &Stage{name: name, css: css, scene: scene, sources: map[string]*source{}}
	st.plain = surf.New(name, plainView(st), css)
	return st
}

func init() {
	rt.Stage.Sources = func(st any) map[string]any {
		out := map[string]any{}
		for name, src := range st.(*Stage).sources {
			out[name] = src.s
		}
		return out
	}
	rt.Stage.Moving = func(st any) bool { return time.Now().Before(st.(*Stage).rest) }
}

// Name is the stage's name, as New was given it.
func (st *Stage) Name() string { return st.name }

// Surface is the scene as an ordinary surface, for a host without motion or
// a terminal that is no hotty host: its views where they are, each action
// taken as a click, at a drag's end or by its keys, and the state changed
// at once. A driver shows it as any surface where Attach returns false.
func (st *Stage) Surface() *surf.Surface { return st.plain }

// Attach says where the stage writes, w, and what the host is, as
// surf.Surface's Attach does. It returns whether the host has stages
// (hotty.FeatureMotion): then Resize shows the scene, and otherwise the
// driver shows Surface. Attach again starts anew, on a host that has
// nothing of the stage.
func (st *Stage) Attach(w io.Writer, caps hotty.Caps) bool {
	st.out, st.caps = w, caps
	st.moves = hotty.HasFeature(caps, hotty.FeatureMotion)
	st.forget()
	if st.moves {
		st.plain.Attach(nil, caps)
	}
	return st.moves
}

// forget has the next render send everything.
func (st *Stage) forget() {
	st.begun, st.key, st.grid, st.retired = false, "", nil, nil
	clear(st.sources)
}

// Moves says whether the host moves the stage, as Attach returned it and a
// caps event since changed it. A driver that finds it false after an Event
// shows Surface from then on; the stage has taken itself off the host.
func (st *Stage) Moves() bool { return st.moves }

// Resize shows the scene on cols by rows cells: the whole screen, which the
// terminal has on its alternate screen. The first after Attach sends the
// stage; one after the terminal was resized lays the scene out again.
func (st *Stage) Resize(cols, rows int) error {
	st.cols, st.rows = cols, rows
	st.flat.cols, st.flat.rows = cols, rows
	return st.render(answer{force: true, still: true})
}

// Close takes the stage and all it sent off the host.
func (st *Stage) Close() error {
	if !st.begun || st.out == nil {
		return nil
	}
	cmds := []string{hotty.Del(st.name)}
	for name := range st.sources {
		cmds = append(cmds, hotty.Del(name))
	}
	if st.grid != nil {
		cmds = append(cmds, hotty.Del(st.wire(st.grid.Name)))
	}
	slices.Sort(cmds[1:])
	st.forget()
	return st.write(cmds)
}

// Do queues fn to run on the driver's goroutine at its next Update, as
// surf.Surface's Do does. It may be called from any goroutine.
func (st *Stage) Do(fn func()) { st.plain.Do(fn) }

// Pending receives when an Update has something to do, as surf.Surface's
// Pending does.
func (st *Stage) Pending() <-chan struct{} { return st.plain.Pending() }

// Update runs the functions Do queued, asks for the scene and sends what
// changed. While the user moves the scene's camera, what the sources show
// is sent at once, and an arrangement that changed once the camera rests,
// since a new one ends the user's move.
func (st *Stage) Update() error {
	if err := st.plain.Update(); err != nil || !st.moves {
		return err
	}
	return st.render(answer{})
}

// Print sends text to the terminal as it is, with the scene the stage sends
// next: what a Grid's cells changed to since its Paint. An action's Do, a
// function given to Do and Paint's own app call it; it is the program's to
// put the cursor where the text goes. It does nothing on a host without
// stages, where no Grid shows.
func (st *Stage) Print(text string) {
	if st.moves {
		st.prints = append(st.prints, text)
	}
}

// Event gives the stage an event from the host: an action the user took,
// whose Do runs, or where the user moved the camera. It sends the scene
// that follows.
func (st *Stage) Event(e hotty.Event) error {
	if !st.moves {
		return st.plain.Event(e)
	}
	switch e.Kind {
	case hotty.EventCaps:
		if e.Changed == nil {
			return nil
		}
		was := st.caps
		st.caps = hotty.Merge(st.caps, *e.Changed)
		st.moves = hotty.HasFeature(st.caps, hotty.FeatureMotion)
		live := hotty.HasFeature(was, hotty.FeatureCells) != hotty.HasFeature(st.caps, hotty.FeatureCells)
		if !st.moves {
			return st.Close()
		}
		if live || was.CellCSS != st.caps.CellCSS {
			// A source's document has the cell's size in it.
			st.forget()
			return st.render(answer{force: true, still: true})
		}
	case hotty.EventMotion:
		// An event of a plan the stage has replaced is about a scene that is
		// gone, and the host waits for nothing.
		if e.Surface != st.name || e.Rev != st.rev || !st.begun {
			return nil
		}
		st.seen(e.Camera)
		taken := Taken{Drop: e.Drop}
		if e.Travel != nil {
			taken.Travel = *e.Travel
		}
		a := answer{action: e.Target, force: true}
		if r, ok := st.shown.plan.Routes[e.Target]; ok {
			a.route, a.ack = &r, true
		}
		if do := st.shown.do[e.Target]; do != nil {
			do(taken)
		}
		return st.render(a)
	case hotty.EventCamera:
		if e.Surface != st.name || e.Rev != st.rev || !st.begun {
			return nil
		}
		st.seen(e.Camera)
		st.rest = time.Now().Add(cameraRest)
		time.AfterFunc(cameraRest+time.Millisecond, func() { st.Do(func() {}) })
		return st.render(answer{})
	}
	return nil
}

// cameraRest is how long after a report of the camera the user counts as
// done with it: the host reports it every 120ms or so while it moves.
const cameraRest = 250 * time.Millisecond

// seen takes the camera the host has.
func (st *Stage) seen(c *hotty.Camera) {
	if c == nil || st.shown.plan.Camera == nil || st.at.Camera == nil {
		return
	}
	*st.at.Camera = *c
	seen := *c
	st.shown.plan.Camera = &seen
	st.key = key(st.shown.plan)
}

// Key offers the stage a key the program read (as hotty names keys) and
// says whether an action of the scene has it: the host then moves to what
// the action led to, as at the end of a drag.
func (st *Stage) Key(k string) (taken bool, err error) {
	if !st.moves {
		return st.plain.Key(k)
	}
	a := st.at.keyed(k)
	if a == nil || !st.begun {
		return false, nil
	}
	ans := answer{action: a.Name, force: true}
	if a.To != nil {
		ans.shift = &a.To.Shift
	}
	doOf(a.Do)(Taken{Key: k})
	return true, st.render(ans)
}

// Reply gives the stage a reply from the host. It sends a source again
// whose change the host refused, and returns any other refusal as an error:
// a plan the host doesn't take leaves the last one there.
func (st *Stage) Reply(r hotty.Reply) error {
	if r.OK || !st.moves {
		return nil
	}
	if src := st.sources[r.Surface]; src != nil && r.Re == "delta" {
		src.stale = true
		return st.render(answer{})
	}
	if r.Surface != st.name && st.sources[r.Surface] == nil && (st.grid == nil || r.Surface != st.wire(st.grid.Name)) {
		return nil
	}
	return hotty.Err(r)
}

// A Navigation is an action that took the user from one place to another.
type Navigation struct {
	// From and To are the Place of the scenes before and after it.
	From, To string
	// Action is its Name.
	Action string
}

// OnNavigate has fn hear each action that leads to another Place, for what
// the stage is embedded in: a page puts it in the browser's history, and an
// app in its own. fn runs on the driver's goroutine, once the scene it
// leads to is known, and changes the app's state through Do. It doesn't
// hear a Visit. It is the program's alone: the host is told no places.
func (st *Stage) OnNavigate(fn func(Navigation)) { st.navigated = fn }

// OnVisit is how the app goes to a place Visit names: fn changes its state
// and returns true, or returns false for a place it doesn't have.
func (st *Stage) OnVisit(fn func(place string) bool) { st.visit = fn }

// Visit takes the stage to a place, as the browser's Back does: OnVisit's fn
// runs, and the stage moves to the scene it leads to. ok is fn's answer, and
// false with no fn. It runs on the driver's goroutine, as Event does.
func (st *Stage) Visit(place string) (ok bool, err error) {
	if st.visit == nil || !st.visit(place) {
		return false, nil
	}
	if !st.moves {
		return true, st.plain.Update()
	}
	return true, st.render(answer{force: true})
}

// went tells OnNavigate's fn of an action that led from one place to another.
func (st *Stage) went(from, to, action string) {
	if action != "" && from != to && st.navigated != nil {
		st.navigated(Navigation{From: from, To: to, Action: action})
	}
}

// wire is the host's name for one of the stage's sources or grids.
func (st *Stage) wire(name string) string { return st.name + "-" + name }

func (st *Stage) frame() Frame {
	f := Frame{Cols: st.cols, Rows: st.rows, Cell: cellOf(st.caps.CellCSS), Moves: true, Live: hotty.HasFeature(st.caps, hotty.FeatureCells)}
	f.W, f.H = float64(f.Cols)*f.Cell.W, float64(f.Rows)*f.Cell.H
	return f
}

// cellOf is a cell's size, a common one where the host said none.
func cellOf(z hotty.Size) hotty.Size {
	if !(z.W > 0 && z.H > 0) {
		return hotty.Size{W: 8, H: 16}
	}
	return z
}

// An answer is what a render follows.
type answer struct {
	action string
	// route is where the host took the stage already, and ack that it waits
	// to hear so.
	route *hotty.MotionRoute
	ack   bool
	// shift is how the scene travels when the host didn't.
	shift *hotty.Vec2
	// force sends a plan though it shows what the last did, and has one
	// wait for no camera; still has it move at once.
	force, still bool
}

// render asks for the scene and sends what the host hasn't got of it.
func (st *Stage) render(a answer) error {
	if !st.moves || st.out == nil || st.cols <= 0 || st.rows <= 0 {
		return nil
	}
	f, from := st.frame(), st.at.Place
	sc := st.scene(f)
	b, err := st.build(f, sc)
	if err != nil {
		return err
	}
	var cmds []string
	if !st.begun {
		if id, css := st.sheet(); css != "" && id != "" {
			cmds = append(cmds, hotty.Res(id, "text/css", []byte(css)))
		}
		cmds = append(cmds, hotty.Doc(st.name, ""))
	}
	for _, p := range b.sources {
		more, err := st.show(p)
		if err != nil {
			return err
		}
		cmds = append(cmds, more...)
	}
	k := key(b.plan)
	if a.force || time.Now().After(st.rest) {
		grid, moved := st.ground(b.grid)
		if a.force || moved || k != st.key {
			cmds = append(cmds, grid...)
			switch {
			case a.route != nil && b.lands(*a.route):
				b.plan.Ack = a.action
			case a.shift != nil:
				b.plan.Shift = *a.shift
			}
			if a.still {
				b.plan.MS = new(int)
			}
			st.rev++
			b.plan.Rev = st.rev
			cmds = append(cmds, hotty.MotionHome(st.name, st.cols, st.rows, b.plan))
			cmds = append(cmds, st.drop(b)...)
			st.begun, st.shown, st.key, st.at = true, b, k, sc
		}
	}
	if k == st.key {
		// The same scene, whose actions are the app's as it is now.
		st.shown, st.at = b, sc
	}
	cmds, st.prints = append(cmds, st.prints...), nil
	if err := st.write(cmds); err != nil {
		return err
	}
	st.went(from, sc.Place, a.action)
	return nil
}

// write sends commands so that the host shows them together.
func (st *Stage) write(cmds []string) error {
	if len(cmds) == 0 {
		return nil
	}
	_, err := io.WriteString(st.out, hotty.Sync(cmds...))
	return err
}

// show brings a source up to date, and returns what that takes.
func (st *Stage) show(p placed) ([]string, error) {
	src := st.sources[p.name]
	if src == nil {
		src = &source{}
		id, css := st.sheet()
		if id != "" {
			css = ""
		}
		src.s = surf.New(p.name, src.boxed(st), css)
		if id != "" {
			src.s.Link(surf.Sheet{ID: id})
		}
		rt.Peek.Woken(src.s, st.wake)
		caps := st.caps
		// Nothing in a source moves by itself.
		caps.Features = nil
		src.s.Attach((*sourceOut)(src), caps)
		st.sources[p.name] = src
	}
	cell := cellOf(st.caps.CellCSS)
	cols, rows := cells(p.w, cell.W), cells(p.h, cell.H)
	if src.w != p.w || src.h != p.h {
		src.w, src.h = p.w, p.h
		src.sent = src.sent && cols == src.cols && rows == src.rows
		src.cols, src.rows = cols, rows
	}
	src.view = p.view
	if src.sent && !src.stale {
		if err := src.s.Update(); err != nil {
			return nil, err
		}
	}
	if !src.sent || src.stale {
		src.cmds = nil
		doc, err := src.s.Document()
		if err != nil {
			return nil, err
		}
		src.cmds = append(src.cmds, hotty.Source(p.name, st.name, cols, rows, doc))
		src.sent, src.stale = true, false
	}
	cmds := src.cmds
	src.cmds = nil
	return cmds, nil
}

// cells is how many cells hold n CSS pixels, as a surface may have.
func cells(n, cell float64) int {
	return int(min(max(n/cell+0.5, 1), hotty.MaxSize))
}

// wake has Pending fire for a source with something to update.
func (st *Stage) wake() { st.plain.Do(func() {}) }

// boxed is the source's view in a box of its size, which fills the cells the
// host gives it.
func (src *source) boxed(st *Stage) templ.Component {
	return templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		cell := cellOf(st.caps.CellCSS)
		style := "position:relative;overflow:hidden;width:" + num(src.w) + "px;height:" + num(src.h) + "px"
		if x, y := float64(src.cols)*cell.W/src.w, float64(src.rows)*cell.H/src.h; x != 1 || y != 1 {
			style += ";transform-origin:0 0;transform:scale(" + num(x) + "," + num(y) + ")"
		}
		if _, err := fmt.Fprintf(w, `<div style="%s">`, style); err != nil {
			return err
		}
		if err := src.view.Render(ctx, w); err != nil {
			return err
		}
		_, err := io.WriteString(w, "</div>")
		return err
	})
}

func num(f float64) string { return strconv.FormatFloat(f, 'f', -1, 64) }

// sourceOut takes what a source's surface writes. The host gives a source no
// keyboard and no field's value: a value the markup changed goes in a new
// document.
type sourceOut source

func (o *sourceOut) Write(p []byte) (int, error) {
	cmd := string(p)
	_, after, _ := strings.Cut(cmd, "a=")
	switch verb := after[:max(strings.IndexAny(after, ":;"), 0)]; verb {
	case "focus", "blur":
	case "field":
		o.stale = true
	default:
		o.cmds = append(o.cmds, cmd)
	}
	return len(p), nil
}

// sheet is the stylesheet the sources link, "" for the ID where each has to
// carry it: none, or one past the host's limits.
func (st *Stage) sheet() (id, css string) {
	const margin = 1024 // the command's own keys
	if st.css == "" {
		return "", ""
	}
	for _, limit := range []string{"message", "resources"} {
		if n := st.caps.Limits[limit]; n > 0 && len(st.css)+margin > n {
			return "", st.css
		}
	}
	h := fnv.New64a()
	io.WriteString(h, st.css)
	return st.name + "-" + strconv.FormatUint(h.Sum64(), 36), st.css
}

// ground places the scene's grid, and says whether that changed what a plan
// binds.
func (st *Stage) ground(g *Grid) (cmds []string, moved bool) {
	if g == nil {
		return nil, false
	}
	if st.grid == nil || st.grid.Name != g.Name {
		cmds = append(cmds, hotty.Cells(st.wire(g.Name)))
	} else if st.grid.Col == g.Col && st.grid.Row == g.Row && st.grid.Cols == g.Cols && st.grid.Rows == g.Rows {
		return nil, false
	}
	cmds = append(cmds, hotty.PlaceAt(st.wire(g.Name), g.Col, g.Row, hotty.Placement{Cols: g.Cols, Rows: g.Rows}))
	if g.Paint != nil {
		cmds = append(cmds, g.Paint())
	}
	return cmds, true
}

// drop takes away what the plan before last showed and neither does now: a
// source the last plan showed is still on its way out.
func (st *Stage) drop(b built) []string {
	var cmds []string
	used := map[string]bool{}
	for _, p := range b.sources {
		used[p.name] = true
	}
	for _, name := range st.retired {
		if !used[name] {
			delete(st.sources, name)
			cmds = append(cmds, hotty.Del(name))
		}
	}
	st.retired = st.retired[:0]
	for name := range st.sources {
		if !used[name] {
			st.retired = append(st.retired, name)
		}
	}
	slices.Sort(st.retired)
	if st.grid != nil && (b.grid == nil || b.grid.Name != st.grid.Name) {
		cmds = append(cmds, hotty.Del(st.wire(st.grid.Name)))
	}
	st.grid = b.grid
	return cmds
}
