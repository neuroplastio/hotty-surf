package main

import (
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/charmbracelet/x/ansi"
	"neuroplast.io/hotty-go"

	"neuroplast.io/hotty-surf/surfstage"
)

// gap is the space around a pane, in CSS pixels, and rowH a row's height in
// the sidebar.
const (
	gap  = 8
	rowH = 32
)

// pane is one of the app's panes.
type pane struct {
	ID, Title, Text string
	// Live is the pane that shows the terminal's cells.
	Live bool
}

// app is the state the scene is made of.
type app struct {
	panes    []pane
	at       string // the pane shown, by its ID
	overview bool
	camera   hotty.Camera
	side     float64
	now      time.Time
	// grid is where the live pane's cells are, nil while none shows.
	grid *surfstage.Grid
	// drawn is the cells the app last painted, which are its own to clear
	// when the pane moves or goes: the stage is transparent elsewhere.
	drawn cellRect
	// print sends text to the terminal (surfstage.Stage.Print).
	print func(string)
}

// cellRect is a rectangle of the terminal's cells.
type cellRect struct{ col, row, cols, rows int }

// clear blanks the rectangle's cells.
func (r cellRect) clear() string {
	var b strings.Builder
	for i := range r.rows {
		b.WriteString(ansi.CursorPosition(r.col+1, r.row+i+1) + ansi.EraseCharacter(r.cols))
	}
	return b.String()
}

func newApp() *app {
	return &app{
		panes: []pane{
			{ID: "inbox", Title: "Inbox", Text: "Swipe left for the next pane, or pull it halfway and change your mind."},
			{ID: "shell", Title: "Shell", Text: "The terminal's own cells, under the stage.", Live: true},
			{ID: "notes", Title: "Notes", Text: "Pinch out, or press o, for all the panes at once."},
			{ID: "plans", Title: "Plans", Text: "Drag a row of the sidebar onto another to sort the panes."},
		},
		at: "inbox", side: 180, now: time.Now(),
		print: func(string) {},
	}
}

func (a *app) index(id string) int {
	return slices.IndexFunc(a.panes, func(p pane) bool { return p.ID == id })
}

// source is a pane's content, laid out at one size however large it shows:
// the pane's own, so that it is sharp at rest.
func (a *app) source(f surfstage.Frame, p pane) surfstage.Source {
	return surfstage.Source{Name: "pane-" + p.ID, View: content(p, a.now), W: f.W - a.side - 2*gap, H: f.H - 2*gap}
}

// open is the pose that shows one pane beside the sidebar.
func (a *app) open(f surfstage.Frame, p pane, side float64) surfstage.Pose {
	out := surfstage.Pose{Views: []surfstage.View{{
		ID: p.ID, Source: a.source(f, p),
		At: hotty.Rect{X: side + gap, Y: gap, W: max(f.W-side-2*gap, 1), H: f.H - 2*gap},
	}}}
	if g := a.cells(f, out.Views[0].At); p.Live && g != nil {
		out.Views = append(out.Views, surfstage.View{ID: "cells", Grid: g,
			Source: surfstage.Source{Name: "cells", View: screen(a.lines(g.Cols, g.Rows))}})
	}
	for i, q := range a.panes {
		out.Views = append(out.Views, surfstage.View{ID: "row-" + q.ID,
			Source: surfstage.Source{Name: "row-" + q.ID + state(q.ID == p.ID), View: row(q, q.ID == p.ID), W: a.side, H: rowH},
			At:     hotty.Rect{Y: gap + float64(i)*rowH, W: side, H: rowH},
		})
	}
	return out
}

// cells is where the live pane's cells lie in it, under its title; nil where
// it has no room for them.
func (a *app) cells(f surfstage.Frame, r hotty.Rect) *surfstage.Grid {
	g := &surfstage.Grid{Name: "shell", Col: int(r.X/f.Cell.W) + 2, Row: int(r.Y/f.Cell.H) + 4,
		Cols: int(r.W/f.Cell.W) - 4, Rows: int(r.H/f.Cell.H) - 6, Paint: a.paint}
	if g.Cols < 1 || g.Rows < 1 {
		return nil
	}
	return g
}

func state(on bool) string {
	if on {
		return "-on"
	}
	return ""
}

// all is the pose that shows every pane, two by two.
func (a *app) all(f surfstage.Frame) surfstage.Pose {
	if a.camera.K == 0 {
		a.camera = hotty.Camera{X: gap, Y: gap, K: 0.45}
	}
	w, h := f.W-a.side-2*gap, f.H-2*gap
	out := surfstage.Pose{Camera: &a.camera}
	for i, p := range a.panes {
		out.Views = append(out.Views, surfstage.View{ID: p.ID, Source: a.source(f, p), World: true,
			At: hotty.Rect{X: float64(i%2) * (w + 40), Y: float64(i/2) * (h + 40), W: w, H: h}})
	}
	return out
}

func (a *app) scene(f surfstage.Frame) surfstage.Scene {
	// A terminal made smaller has only a part of what was painted.
	a.drawn.cols, a.drawn.rows = max(min(a.drawn.cols, f.Cols-a.drawn.col), 0), max(min(a.drawn.rows, f.Rows-a.drawn.row), 0)
	sc := a.arrange(f)
	if a.grid == nil && a.drawn != (cellRect{}) {
		a.print(ansi.SaveCursor + a.drawn.clear() + ansi.RestoreCursor)
		a.drawn = cellRect{}
	}
	return sc
}

func (a *app) arrange(f surfstage.Frame) surfstage.Scene {
	a.grid = nil
	if a.overview {
		return a.overviewScene(f)
	}
	at := a.index(a.at)
	sc := surfstage.Scene{Place: a.at, Pose: a.open(f, a.panes[at], a.side)}
	openAt := func(i int, travel float64, keys ...string) *surfstage.Action {
		if i < 0 || i >= len(a.panes) {
			return nil
		}
		p := a.panes[i]
		to := a.open(f, p, a.side)
		to.Shift = hotty.Vec2{X: travel}
		return &surfstage.Action{Name: "open." + p.ID, To: &to, Keys: keys, Do: func(surfstage.Taken) { a.at = p.ID }}
	}
	width := f.W - a.side
	next, prev := openAt(at+1, -width, "arrow_right"), openAt(at-1, width, "arrow_left")
	sc.Views[0].Hit = &surfstage.Hit{Left: next, Right: prev}
	rows := sc.Views[len(sc.Views)-len(a.panes):]
	if a.panes[at].Live {
		a.grid = sc.Views[1].Grid // the rows' is nil
	}
	for i, p := range a.panes {
		v := &rows[i]
		v.Hit = &surfstage.Hit{Reorder: &surfstage.Action{Name: "row." + p.ID, Do: func(t surfstage.Taken) { a.move(p.ID, strings.TrimPrefix(t.Drop, "row.")) }}}
		if i != at && i != at+1 && i != at-1 {
			v.Hit.Tap = openAt(i, 0)
		} else if i == at+1 {
			v.Hit.Tap = next
		} else if i == at-1 {
			v.Hit.Tap = prev
		}
	}
	less, more := a.open(f, a.panes[at], 60), a.open(f, a.panes[at], f.W/2)
	less.Distance, more.Distance = max(a.side-60, 1), max(f.W/2-a.side, 1)
	sc.Views = append(sc.Views, surfstage.View{ID: "divider", At: hotty.Rect{X: a.side - 4, W: gap + 8, H: f.H},
		Hit: &surfstage.Hit{Resize: &surfstage.Resize{Name: "side", Less: &less, More: &more,
			Do: func(t surfstage.Taken) { a.side = min(max(a.side+t.Travel.X, 60), f.W/2) }}}})
	all := a.all(f)
	sc.Reveal = &surfstage.Action{Name: "all", To: &all, Keys: []string{"o"}, Do: func(surfstage.Taken) { a.overview = true }}
	return sc
}

// overviewScene is every pane under a camera, each opened by a tap or its number.
func (a *app) overviewScene(f surfstage.Frame) surfstage.Scene {
	sc := surfstage.Scene{Place: "all", Pose: a.all(f)}
	for i, p := range a.panes {
		to := a.open(f, p, a.side)
		keys := []string{strconv.Itoa(i + 1)}
		if p.ID == a.at {
			keys = append(keys, "escape", "o")
		}
		sc.Views[i].Hit = &surfstage.Hit{Tap: &surfstage.Action{Name: "open." + p.ID, To: &to, Keys: keys, Label: "Open " + p.Title,
			Do: func(surfstage.Taken) { a.at, a.overview = p.ID, false }}}
	}
	return sc
}

// move puts the pane id where onto is.
func (a *app) move(id, onto string) {
	from, to := a.index(id), a.index(onto)
	if from < 0 || to < 0 {
		return
	}
	p := a.panes[from]
	a.panes = slices.Insert(slices.Delete(slices.Clone(a.panes), from, from+1), to, p)
}

// visit goes to a place, for a page's Back (surfstage.Stage.Visit).
func (a *app) visit(place string) bool {
	if place == "all" {
		a.overview = true
		return true
	}
	if a.index(place) < 0 {
		return false
	}
	a.at, a.overview = place, false
	return true
}

// lines are what the live pane's cells say.
func (a *app) lines(cols, rows int) []string {
	out := make([]string, rows)
	for i := range out {
		switch i {
		case 0:
			out[i] = "$ date +%T"
		case 1:
			out[i] = a.now.Format(time.TimeOnly)
		case 3:
			out[i] = fmt.Sprintf("$ stty size  # %d %d", rows, cols)
		}
		out[i] = ansi.Truncate(out[i], cols, "")
	}
	return out
}

// paint draws them where the grid is, clears where it was, and leaves the
// cursor alone.
func (a *app) paint() string {
	g := a.grid
	var b strings.Builder
	b.WriteString(ansi.SaveCursor)
	if at := (cellRect{g.Col, g.Row, g.Cols, g.Rows}); at != a.drawn {
		b.WriteString(a.drawn.clear())
		a.drawn = at
	}
	for i, l := range a.lines(g.Cols, g.Rows) {
		b.WriteString(ansi.CursorPosition(g.Col+1, g.Row+i+1) + l + strings.Repeat(" ", max(g.Cols-ansi.StringWidth(l), 0)))
	}
	b.WriteString(ansi.RestoreCursor)
	return b.String()
}
