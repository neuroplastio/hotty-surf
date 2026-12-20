package main

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/charmbracelet/x/ansi"
	"neuroplast.io/hotty-go"

	"neuroplast.io/hotty-surf/surfstage"
	"neuroplast.io/hotty-surf/surftest"
)

func start(t *testing.T) (*app, *surftest.StageRig) {
	a := newApp()
	a.now = time.Date(2026, 1, 2, 12, 0, 0, 0, time.UTC)
	st := surfstage.New("panes", "", a.scene)
	a.print = st.Print
	return a, surftest.StartStage(t, st, surftest.Size(100, 30))
}

// Each way to a pane ends where the host took it, so the host is told it is
// there.
func TestPanes(t *testing.T) {
	a, r := start(t)
	ack := func(what, action, at string) {
		t.Helper()
		if a.at != at || r.Plan().Ack != action {
			t.Errorf("%s: at %s, ack %q", what, a.at, r.Plan().Ack)
		}
	}
	r.Drag("inbox", hotty.Vec2{X: -200}, "")
	ack("a swipe onto the cells", "open.shell", "shell")
	if !strings.Contains(r.Text(), "cells: [panes-shell]") {
		t.Errorf("at %s, showing %s", a.at, r.Text())
	}
	r.Drag("shell", hotty.Vec2{X: -200}, "")
	ack("a swipe", "open.notes", "notes")
	r.Tap("row-inbox")
	ack("a tap on a row", "open.inbox", "inbox")
	r.Reveal()
	ack("a pinch", "all", "inbox")
	r.Camera(hotty.Camera{X: -40, Y: 5, K: 0.6})
	r.Tap("plans")
	ack("a tap on a card", "open.plans", "plans")
	if a.overview || a.camera.K != 0.6 {
		t.Errorf("overview %v, camera %+v", a.overview, a.camera)
	}
	if !r.Key("o") || !r.Key("escape") || a.overview || a.at != "plans" {
		t.Error("o and Escape don't open and close the overview")
	}
}

func TestSorts(t *testing.T) {
	a, r := start(t)
	r.Drag("row-inbox", hotty.Vec2{Y: 70}, "row-notes")
	var order []string
	for _, p := range a.panes {
		order = append(order, p.ID)
	}
	if got := fmt.Sprint(order); got != "[shell notes inbox plans]" {
		t.Errorf("order %s", got)
	}
	r.Drag("divider", hotty.Vec2{X: 40}, "")
	if a.side != 220 {
		t.Errorf("side %g", a.side)
	}
}

// The same scene on a host without motion and in no stage.
func TestPlain(t *testing.T) {
	a := newApp()
	r := surftest.Start(t, surfstage.New("panes", "", a.scene).Surface())
	r.Key("arrow_right")
	if a.at != "shell" || len(r.Find("pre")) != 1 {
		t.Errorf("at %s: %s", a.at, r.HTML())
	}
	r.Key("o")
	r.Click("#panes-notes")
	if a.at != "notes" || a.overview {
		t.Errorf("at %s, overview %v", a.at, a.overview)
	}
}

// cells is a terminal's cells, as text written to it leaves them.
type cells struct {
	grid     [30][100]rune
	row, col int
}

func (c *cells) Write(p []byte) (int, error) {
	var state byte
	parser := ansi.NewParser()
	for rest := p; len(rest) > 0; {
		seq, width, n, next := ansi.DecodeSequence(rest, state, parser)
		rest, state = rest[n:], next
		param := func(i int) int { v, _ := parser.Param(i, 1); return v }
		switch cmd := ansi.Cmd(parser.Command()); {
		case width > 0:
			for _, r := range string(seq) {
				c.grid[c.row][c.col] = r
				c.col = min(c.col+1, len(c.grid[0])-1)
			}
		case !ansi.HasCsiPrefix(seq):
		case cmd.Final() == 'H':
			c.row, c.col = min(param(0), len(c.grid))-1, min(param(1), len(c.grid[0]))-1
		case cmd.Final() == 'X':
			for i := range param(0) {
				c.grid[c.row][c.col+i] = 0
			}
		}
	}
	return len(p), nil
}

// text is the lines that hold anything, each with its row and column.
func (c *cells) text() string {
	var out []string
	for i, l := range c.grid {
		s := strings.Map(func(r rune) rune { return max(r, ' ') }, string(l[:]))
		if t := strings.TrimSpace(s); t != "" {
			out = append(out, fmt.Sprintf("%d,%d %s", i, strings.Index(s, t), t))
		}
	}
	return strings.Join(out, "\n")
}

// The stage is transparent, so cells the pane left must not stay painted.
func TestClearsItsCells(t *testing.T) {
	a := newApp()
	a.now = time.Date(2026, 1, 2, 12, 0, 0, 0, time.UTC)
	st := surfstage.New("panes", "", a.scene)
	a.print = st.Print
	term := &cells{}
	st.Attach(term, hotty.Caps{V: "0.13", CellCSS: hotty.Size{W: 9, H: 18}, Features: []string{hotty.FeatureMotion, hotty.FeatureCells}})
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	key := func(k string) {
		t.Helper()
		if ok, err := st.Key(k); err != nil || !ok {
			t.Fatalf("key %s: %v %v", k, ok, err)
		}
	}
	must(st.Resize(100, 30))
	want := func(when, text string) {
		t.Helper()
		if got := term.text(); got != text {
			t.Errorf("%s the cells are\n%s\nwant\n%s", when, got, text)
		}
	}
	want("at first", "")
	key("arrow_right")
	want("in Shell", "4,22 $ date +%T\n5,22 12:00:00\n7,22 $ stty size  # 23 74")
	st.Do(func() { a.side = 270 })
	must(st.Update())
	want("with the sidebar wider", "4,32 $ date +%T\n5,32 12:00:00\n7,32 $ stty size  # 23 64")
	key("o")
	want("in the overview", "")
	key("1")
	want("back in Inbox", "")
	key("arrow_right")
	key("arrow_left")
	want("swiped past Shell", "")
}
