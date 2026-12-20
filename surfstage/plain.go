package surfstage

import (
	"context"
	"math"
	"strconv"

	"github.com/a-h/templ"
	"neuroplast.io/hotty-go"

	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/internal/core/rt"
)

// flat is what the scene keeps as an ordinary surface, which the host
// doesn't move.
type flat struct {
	cols, rows int
	from       hotty.Cell         // where the drag under way began
	offsets    map[string]float64 // how far each scroll group is scrolled
	place      string
	action     string // the action whose scene the next render is
}

// plain is one render of it.
type plain struct {
	st *Stage
	f  Frame
	sc Scene
	// drops are the views a Reorder lets go on, by their elements' ids.
	drops map[string]string
}

func (st *Stage) plainScene(ctx context.Context) *plain {
	f := Frame{Cols: st.flat.cols, Rows: st.flat.rows, Cell: cellOf(hotty.Size{})}
	if r := rt.From(ctx); r != nil {
		f.Cell = cellOf(r.CellCSS)
	}
	if f.Cols <= 0 || f.Rows <= 0 {
		f.Cols, f.Rows = 80, 24
	}
	f.W, f.H = float64(f.Cols)*f.Cell.W, float64(f.Rows)*f.Cell.H
	p := &plain{st: st, f: f, sc: st.scene(f), drops: map[string]string{}}
	for _, v := range p.sc.Views {
		if v.Hit != nil && v.Hit.Reorder != nil {
			p.drops[p.id(v)] = v.Hit.Reorder.Name
		}
	}
	from, action := st.flat.place, st.flat.action
	st.flat.place, st.flat.action = p.sc.Place, ""
	st.went(from, p.sc.Place, action)
	return p
}

func (p *plain) id(v View) string { return p.st.name + "-" + v.ID }

// root has the scene's keys and size, and the camera's moves.
func (p *plain) root(ctx context.Context) templ.Attributes {
	var keys []string
	for _, a := range p.sc.actions() {
		keys = append(keys, a.Keys...)
	}
	hs := []surf.Handler{surf.View(func(bool) {})}
	if len(keys) > 0 {
		hs = append(hs, surf.Key(func(k string) bool {
			a := p.sc.keyed(k)
			if a != nil {
				p.take(a.Name, a.Do, Taken{Key: k})
			}
			return a != nil
		}, keys...))
	}
	if p.sc.Camera != nil {
		hs = append(hs, surf.Wheel(p.wheel), surf.Drag(func(d surf.DragEvent) {
			if t, done := p.travel(d); done {
				c := cameraOf(p.sc.Camera)
				p.sc.Camera.X, p.sc.Camera.Y, p.sc.Camera.K = c.X+t.X, c.Y+t.Y, c.K
			}
		}))
	}
	id := p.st.name + "-scene"
	a := surf.On(ctx, id, hs...)
	if f := rt.From(ctx); f != nil {
		if h := f.Get(id); h != nil {
			h.Area = func(z hotty.Area) bool {
				if z.W <= 0 || z.H <= 0 || z.W == p.st.flat.cols && z.H == p.st.flat.rows {
					return false
				}
				p.st.flat.cols, p.st.flat.rows = z.W, z.H
				return true
			}
		}
	}
	return a
}

// attrs are a view's: its actions as a click and a drag's end.
func (p *plain) attrs(ctx context.Context, v View) templ.Attributes {
	h := v.Hit
	var hs []surf.Handler
	if h != nil && h.Tap != nil {
		hs = append(hs, surf.Click(func() { p.take(h.Tap.Name, h.Tap.Do, Taken{}) }))
	}
	if h != nil && (h.Left != nil || h.Right != nil || h.Up != nil || h.Down != nil || h.Reorder != nil || h.Resize != nil) {
		hs = append(hs, surf.Drag(func(d surf.DragEvent) {
			if t, done := p.travel(d); done {
				p.dragged(v, t, p.drops[d.Over])
			}
		}))
	}
	if v.Scroll != "" && v.Clip != nil {
		hs = append(hs, surf.Wheel(func(w surf.WheelEvent) { p.scroll(v.Scroll, w.DY) }))
	}
	if len(hs) == 0 {
		a := templ.Attributes{"id": p.id(v)}
		if h == nil {
			a["class"] = "pointer-events-none"
		}
		return a
	}
	a := surf.On(ctx, p.id(v), hs...)
	if h != nil && h.Tap != nil {
		a["role"], a["tabindex"] = "button", "0"
	}
	if l := v.label(); l != "" {
		a["aria-label"] = l
	}
	return a
}

// label is what the view's action says it does.
func (v View) label() string {
	if v.Hit == nil || v.Hit.Tap == nil {
		return ""
	}
	return v.Hit.Tap.Label
}

// take runs an action's Do, after which the surface renders.
func (p *plain) take(name string, do func(Taken), t Taken) {
	p.st.flat.action = name
	doOf(do)(t)
}

// travel is how far a drag went, once it is let go.
func (p *plain) travel(d surf.DragEvent) (hotty.Vec2, bool) {
	at := hotty.Cell{Col: d.Col, Row: d.Row}
	switch {
	case d.Start:
		p.st.flat.from = at
		return hotty.Vec2{}, false
	case !d.End || d.Cut:
		return hotty.Vec2{}, false
	case d.Translation != nil:
		return *d.Translation, true
	}
	from := p.st.flat.from
	return hotty.Vec2{X: float64(at.Col-from.Col) * p.f.Cell.W, Y: float64(at.Row-from.Row) * p.f.Cell.H}, true
}

// dragged takes the action of a drag let go: the one the longer way goes,
// past its threshold.
func (p *plain) dragged(v View, t hotty.Vec2, drop string) {
	h := v.Hit
	if r := h.Resize; r != nil {
		if t != (hotty.Vec2{}) {
			p.take(r.Name, r.Do, Taken{Travel: t})
		}
		return
	}
	if h.Reorder != nil && drop != "" && drop != h.Reorder.Name {
		p.take(h.Reorder.Name, h.Reorder.Do, Taken{Travel: t, Drop: drop})
		return
	}
	along, less, more := t.X, h.Left, h.Right
	if math.Abs(t.Y) > math.Abs(t.X) {
		along, less, more = t.Y, h.Up, h.Down
	}
	a := more
	if along < 0 {
		a = less
	}
	if a == nil || a.To == nil {
		return
	}
	threshold := a.To.Threshold
	if threshold == 0 {
		threshold = hotty.MotionThreshold
	}
	if along != 0 && math.Abs(along) >= threshold {
		p.take(a.Name, a.Do, Taken{Travel: t})
	}
}

// wheel pans the camera, and zooms it about the pointer with Ctrl.
func (p *plain) wheel(w surf.WheelEvent) {
	c := p.sc.Camera
	if w.End {
		return
	}
	*c = *cameraOf(c)
	if w.Mods&hotty.ModCtrl == 0 {
		c.X, c.Y = c.X-w.DX, c.Y-w.DY
		return
	}
	o := hotty.Vec2{X: (float64(w.Col) + 0.5) * p.f.Cell.W, Y: (float64(w.Row) + 0.5) * p.f.Cell.H}
	k := min(max(c.K*math.Exp(-w.DY/500), hotty.CameraMin), hotty.CameraMax)
	c.X, c.Y, c.K = o.X+(c.X-o.X)*k/c.K, o.Y+(c.Y-o.Y)*k/c.K, k
}

// scroll scrolls a group, no further than its views reach past their clips.
func (p *plain) scroll(group string, dy float64) {
	end := 0.0
	for _, v := range p.sc.Views {
		if v.Scroll == group && v.Clip != nil {
			end = max(end, v.At.Y+v.At.H-v.Clip.Y-v.Clip.H)
		}
	}
	if p.st.flat.offsets == nil {
		p.st.flat.offsets = map[string]float64{}
	}
	p.st.flat.offsets[group] = min(max(p.st.flat.offsets[group]+dy, 0), end)
}

// rect is where a view is on the surface, and what it is cut to.
func (p *plain) rect(v View) (at, clip hotty.Rect) {
	at = v.At
	if g := v.Grid; g != nil && at == (hotty.Rect{}) {
		at = p.f.Rect(g.Col, g.Row, g.Cols, g.Rows)
	}
	if c := cameraOf(p.sc.Camera); v.World && c != nil {
		at = hotty.Rect{X: c.X + at.X*c.K, Y: c.Y + at.Y*c.K, W: at.W * c.K, H: at.H * c.K}
	} else if v.Scroll != "" {
		at.Y -= p.st.flat.offsets[v.Scroll]
	}
	if v.Clip != nil {
		return at, *v.Clip
	}
	return at, at
}

func (p *plain) fade(v View) string {
	if v.Fade == 0 {
		return ""
	}
	return ";opacity:" + num(min(max(1-v.Fade, 0), 1))
}

// scaled is the style of the box the view's source is laid out in, drawn at
// the size of the view. Nothing in it takes the pointer, as on a stage.
func (p *plain) scaled(v View, at hotty.Rect) string {
	w, h := v.Source.W, v.Source.H
	if w <= 0 || h <= 0 {
		w, h = v.At.W, v.At.H
		if w <= 0 || h <= 0 {
			w, h = at.W, at.H
		}
	}
	s := "position:relative;overflow:hidden;pointer-events:none;width:" + px(w) + ";height:" + px(h)
	if x, y := at.W/w, at.H/h; x != 1 || y != 1 {
		s += ";transform-origin:0 0;transform:scale(" + num(x) + "," + num(y) + ")"
	}
	return s
}

// in is r as seen from the top left of box.
func in(r, box hotty.Rect) hotty.Rect {
	r.X, r.Y = r.X-box.X, r.Y-box.Y
	return r
}

func box(r hotty.Rect) string {
	return "position:absolute;left:" + px(r.X) + ";top:" + px(r.Y) + ";width:" + px(r.W) + ";height:" + px(r.H)
}

func px(f float64) string { return strconv.FormatFloat(math.Round(f*100)/100, 'f', -1, 64) + "px" }
