package viewport

import (
	"bytes"
	"context"
	"math"
	"neuroplast.io/hotty-surf/surfui"
	"strings"
	"testing"

	"github.com/a-h/templ"
)

func props() Props {
	return Props{ID: "w", Width: 400, Height: 400, Tile: 200, Overscan: 0.5, Draw: func(Key) templ.Component { return templ.NopComponent }}
}

func TestMoveRestAndLevels(t *testing.T) {
	p := props()
	st := &State{}
	st.Rest(p, View{X: 0, Y: 0, Scale: 1})
	// The box is 0..400, the overscan 200 more each side: tiles -1..2.
	if n := len(st.Sent()); n != 16 {
		t.Fatalf("sent %d at rest, want 16", n)
	}
	st.Move(p, View{X: -1000, Y: 0, Scale: 1})
	if n := len(st.Sent()); n != 32 {
		t.Fatalf("sent %d after a move, want 32", n)
	}
	st.Rest(p, View{X: -1000, Y: 0, Scale: 1})
	if n := len(st.Sent()); n != 16 || st.Sent()[0].I != 4 {
		t.Fatalf("after rest %v", st.Sent())
	}
	st.Rest(p, View{X: 0, Y: 0, Scale: 0.3})
	if k := st.Sent()[0]; k.Level != 1 {
		t.Fatalf("level %d at scale 0.3, want 1", k.Level)
	}
}

func TestSentinels(t *testing.T) {
	p := props()
	st := &State{}
	st.Rest(p, View{Scale: 1})
	s := st.sentinels()
	if len(s) != 20 {
		t.Fatalf("%d sentinels around a 4x4 block, want 20", len(s))
	}
	st.reached(p, s[0])(true)
	if !st.sent[s[0]] {
		t.Fatal("a sentinel in view was not sent")
	}
	var b bytes.Buffer
	if err := Tiles(st, p).Render(context.Background(), &b); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(b.String(), `data-view-margin="50%"`) || !strings.Contains(b.String(), `data-on="view"`) {
		t.Fatal(b.String()[:300])
	}
}

func TestRefusesWhatIsNotAView(t *testing.T) {
	p := props()
	nan, inf := math.NaN(), math.Inf(1)
	for _, v := range []View{{Scale: nan}, {X: nan, Scale: 1}, {Y: inf, Scale: 1}, {Scale: 0}, {Scale: -1}, {Scale: inf}} {
		st := &State{}
		st.Rest(p, v)
		st.Move(p, v)
		if n := len(st.Sent()); n != 0 {
			t.Fatalf("%+v sent %d", v, n)
		}
	}
	for _, q := range []Props{{Tile: 0, Width: 400, Height: 400}, {Tile: nan, Width: 400, Height: 400}, {Tile: 200, Width: 400, Height: 400, Overscan: inf}} {
		st := &State{}
		st.Rest(q, View{Scale: 1})
		if n := len(st.Sent()); n != 0 {
			t.Fatalf("%+v sent %d", q, n)
		}
	}
}

func TestCapsTiles(t *testing.T) {
	p := props()
	p.Overscan = 100 // 201 boxes each way
	st := &State{}
	st.Rest(p, View{Scale: 1})
	if n := len(st.Sent()); n != maxTiles {
		t.Fatalf("sent %d, want the cap %d", n, maxTiles)
	}
	for _, s := range []float64{1e-9, 1e-300, 5e-324} {
		st := &State{}
		st.Rest(props(), View{Scale: s})
		if n := len(st.Sent()); n > maxTiles {
			t.Fatalf("scale %g sent %d", s, n)
		}
	}
	st.Move(p, View{X: -1e6, Scale: 1}, View{X: 1e6, Scale: 1})
	var b bytes.Buffer
	if err := Tiles(st, p).Render(context.Background(), &b); err != nil {
		t.Fatal(err)
	}
	if n := strings.Count(b.String(), `class="viewport-tile"`); n > maxTiles {
		t.Fatalf("drew %d tiles", n)
	}
}

func TestUnderlay(t *testing.T) {
	p := props()
	p.Underlay = 2
	st := &State{}
	st.Rest(p, View{Scale: 1})
	coarse := 0
	for _, k := range st.Sent() {
		if k.Level == 2 {
			coarse++
		}
	}
	// Level 2's tiles are 800 wide; the box and 2.5 boxes each way is
	// -1000..1400: tiles -2..1 each way.
	if coarse != 16 || st.Sent()[0].Level != 2 {
		t.Fatalf("%d coarse tiles, first %v", coarse, st.Sent()[0])
	}
	if s := st.sentinels(); len(s) == 0 || s[0].Level != 0 {
		t.Fatalf("sentinels %v: they are the view's level's", s)
	}
}

func TestAhead(t *testing.T) {
	p := props()
	p.Ahead = 2
	st := &State{}
	st.Rest(p, View{Scale: 1}) // tiles -1..2, the view's centre in tile 1
	st.reached(p, Key{0, 3, 0})(true)
	for _, k := range []Key{{0, 3, 0}, {0, 4, 0}, {0, 5, 0}} {
		if !st.sent[k] {
			t.Fatalf("%v not sent: %v", k, st.Sent())
		}
	}
	if st.sent[Key{0, 6, 0}] {
		t.Fatal("sent past Ahead")
	}
}

// inView is the keys of level l whose boxes meet v's stage.
func inView(p Props, v View, l int) []Key {
	var ks []Key
	t := size(p, l)
	for j := math.Floor(-v.Y / v.Scale / t); j*t*v.Scale+v.Y < p.Height; j++ {
		for i := math.Floor(-v.X / v.Scale / t); i*t*v.Scale+v.X < p.Width; i++ {
			ks = append(ks, Key{l, int(i), int(j)})
		}
	}
	return ks
}

func TestCapKeepsWhatIsInView(t *testing.T) {
	p := props()
	p.Overscan = 100
	p.Underlay = 1
	v := View{X: 37, Y: -91, Scale: 1}
	st := &State{}
	st.Rest(p, v)
	drawn := map[Key]bool{}
	for _, k := range st.drawn(p, st.Sent()) {
		drawn[k] = true
	}
	if len(drawn) != maxTiles {
		t.Fatalf("drew %d", len(drawn))
	}
	for _, k := range inView(p, v, 0) {
		if !drawn[k] {
			t.Fatalf("%v is in view and not drawn", k)
		}
	}
}

func TestMoveDropsOldLevels(t *testing.T) {
	p := props()
	st := &State{}
	st.Rest(p, View{Scale: 1})
	st.Move(p, View{Scale: 0.4}) // level 1: level 0 stays a round
	levels := func() map[int]bool {
		m := map[int]bool{}
		for _, k := range st.Sent() {
			m[k.Level] = true
		}
		return m
	}
	if l := levels(); !l[0] || !l[1] {
		t.Fatalf("levels %v after the first move to level 1", l)
	}
	st.Move(p, View{Scale: 0.2}) // level 2
	if l := levels(); l[0] || !l[1] || !l[2] {
		t.Fatalf("levels %v after a move to level 2", l)
	}
	for _, k := range inView(p, View{Scale: 0.2}, 2) {
		if !st.sent[k] {
			t.Fatalf("%v in view not sent", k)
		}
	}
}

func TestTileIDsFollowKeys(t *testing.T) {
	p := props()
	st := &State{}
	st.Rest(p, View{Scale: 1})
	render := func() string {
		var b bytes.Buffer
		if err := Tiles(st, p).Render(context.Background(), &b); err != nil {
			t.Fatal(err)
		}
		return b.String()
	}
	before := render()
	st.Move(p, View{X: 150, Scale: 1})
	after := render()
	for _, k := range []Key{{0, 0, 0}, {0, 1, 1}} {
		id := `id="` + tileID(p, k) + `" class="viewport-tile" style="` + string(box(p, k)) + `;"`
		if !strings.Contains(before, id) || !strings.Contains(after, id) {
			t.Fatalf("%v's tile isn't %s in both", k, id)
		}
	}
}

func TestWorldStyle(t *testing.T) {
	p := props()
	p.MinScale, p.MaxScale, p.Feedback = 1.0/32, 4, surfui.FeedbackRelease
	if got := string(WorldStyle(p, View{X: -12.5, Y: 3, Scale: 0.25})); got != "--viewport-x:-12.5;--viewport-y:3;--viewport-s:0.25" {
		t.Fatal(got)
	}
	// Deltas: the program moves the world; the host's drag on its parent
	// doesn't move it again.
	if got := string(WorldStyle(props(), View{X: math.NaN(), Scale: 1})); got != "--viewport-x:0;--viewport-y:0;--viewport-s:1;"+still {
		t.Fatal(got)
	}
}

func TestPad(t *testing.T) {
	p := props()
	if a := Pad(p, View{Scale: 0.5}); a != nil {
		t.Fatalf("deltas: %v", a)
	}
	p.Feedback = surfui.FeedbackRelease
	p.MinScale, p.MaxScale = 1.0/32, 4
	a := Pad(p, View{Scale: 0.5})
	if a["style"] != "--viewport-zoom:0.5" || a["data-zoom"] != "--viewport-zoom minimum-scale=0.03125 maximum-scale=4" ||
		a["data-release"] != "stay" || a["data-coast"] != "normal" || a["data-wheel"] != "move" {
		t.Fatal(a)
	}
	p.Bounce = true
	p.Notches = []float64{0.25, 1, math.NaN(), 4}
	a = Pad(p, View{Scale: 2})
	if a["data-zoom"] != "--viewport-zoom minimum-scale=0.03125 maximum-scale=4 bounce" || a["data-release"] != "stay notches(scale --viewport-zoom: 0.25, 1, 4)" {
		t.Fatal(a)
	}
	q := props()
	q.Feedback = surfui.FeedbackRelease
	if a := Pad(q, View{Scale: math.Inf(1)}); a["style"] != "--viewport-zoom:1" || a["data-zoom"] != nil {
		t.Fatal(a)
	}
}
