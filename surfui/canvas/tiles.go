package canvas

import (
	"cmp"
	"fmt"
	"math"
	"slices"
	"strconv"

	"github.com/a-h/templ"
)

// maxTiles is as many tiles as one view sends, and as many tiles and as
// many sentinels as a render draws; past it the rest wait, and the render
// says so (a fault).
const maxTiles = 400

// Tile is a square of the world: level 0's are Props.TileSize wide, each
// level up's twice as wide, and I and J count them from the world's
// origin across and down.
type Tile struct{ Level, I, J int }

// Rect is a part of the world, in its units.
type Rect struct{ X, Y, W, H float64 }

// tiles are a canvas's tiles sent: the parts of the world the camera
// shows and its overscan cover, which Region says and Draw draws, and
// the level of the last camera.
type tiles struct {
	sent  map[Tile]bool
	level int
	last  Camera
}

// tiling is what the tiles are cut by: the box, the tile size and the
// overscan, underlay and ahead, as the render's Props have them.
type tiling struct {
	w, h, size, over float64
	under, ahead     int
}

func finite(fs ...float64) bool {
	for _, f := range fs {
		if math.IsNaN(f) || math.IsInf(f, 0) {
			return false
		}
	}
	return true
}

func level(z float64) int {
	if !finite(z) || z >= 1 || z <= 0 {
		return 0
	}
	return min(60, int(math.Floor(math.Log2(1/z))))
}

func (g tiling) side(l int) float64 { return g.size * math.Exp2(float64(l)) }

// around adds c's tiles to into, and its underlay's.
func (g tiling) around(c Camera, into map[Tile]bool) {
	g.at(c, level(c.Zoom), g.over, func(t Tile) { into[t] = true })
	if g.under > 0 {
		g.at(c, level(c.Zoom)+g.under, g.over+2, func(t Tile) { into[t] = true })
	}
}

// at calls fn for the tiles of level l within an overscan of over of c,
// the nearest to its centre first, at most maxTiles; none for a camera
// or a box that isn't finite and positive.
func (g tiling) at(c Camera, l int, over float64, fn func(Tile)) {
	if !finite(c.X, c.Y, c.Zoom, g.size, g.w, g.h, over) || c.Zoom <= 0 || g.size <= 0 || g.w <= 0 || g.h <= 0 || over < 0 || l > 60 {
		return
	}
	t, mx, my := g.side(l), over*g.w, over*g.h
	if !finite(t) || t <= 0 {
		return
	}
	x0, y0 := (-c.X-mx)/c.Zoom, (-c.Y-my)/c.Zoom
	x1, y1 := (g.w-c.X+mx)/c.Zoom, (g.h-c.Y+my)/c.Zoom
	i0, i1 := math.Floor(x0/t), math.Ceil(x1/t)-1
	j0, j1 := math.Floor(y0/t), math.Ceil(y1/t)-1
	ci, cj := math.Floor((g.w/2-c.X)/c.Zoom/t), math.Floor((g.h/2-c.Y)/c.Zoom/t)
	if !finite(i0, i1, j0, j1, ci, cj) || math.Abs(i0) > 1e15 || math.Abs(j0) > 1e15 || math.Abs(i1) > 1e15 || math.Abs(j1) > 1e15 {
		return
	}
	// Rings about the centre's tile, each clipped to the range: what is in
	// view comes before the overscan's edge, which the cap cuts.
	n := 0
	emit := func(i, j float64) bool {
		if i < i0 || i > i1 || j < j0 || j > j1 {
			return true
		}
		if n++; n > maxTiles {
			return false
		}
		fn(Tile{l, int(i), int(j)})
		return true
	}
	far := math.Max(math.Max(ci-i0, i1-ci), math.Max(cj-j0, j1-cj))
	for r := 0.0; r <= far; r++ {
		if r == 0 {
			if !emit(ci, cj) {
				return
			}
			continue
		}
		// The ring's top and bottom rows, then its sides between them.
		for _, j := range [2]float64{cj - r, cj + r} {
			if j < j0 || j > j1 {
				continue
			}
			for i := math.Max(ci-r, i0); i <= math.Min(ci+r, i1); i++ {
				if !emit(i, j) {
					return
				}
			}
		}
		for _, i := range [2]float64{ci - r, ci + r} {
			if i < i0 || i > i1 {
				continue
			}
			for j := math.Max(cj-r+1, j0); j <= math.Min(cj+r-1, j1); j++ {
				if !emit(i, j) {
					return
				}
			}
		}
	}
}

// move sends the tiles within the overscan of each camera, and trims none
// of its level's: the cameras a coast passes through while its hold
// lasts. A level neither the camera's nor the one before it, nor their
// underlays, is dropped: the level before stays until the camera's tiles
// have been sent once.
func (ts *tiles) move(g tiling, cs ...Camera) {
	if ts.sent == nil {
		ts.sent = map[Tile]bool{}
	}
	for _, c := range cs {
		before := ts.level
		g.around(c, ts.sent)
		ts.level, ts.last = level(c.Zoom), c
		for t := range ts.sent {
			if !keeps(g, t.Level, ts.level, before) {
				delete(ts.sent, t)
			}
		}
	}
}

// keeps says whether tiles of level l stay with a camera at level now
// that was at before.
func keeps(g tiling, l, now, before int) bool {
	if l == now || l == before {
		return true
	}
	return g.under > 0 && (l == now+g.under || l == before+g.under)
}

// rest sends the tiles within the overscan of c and trims the rest: the
// camera where it rests, its hold over.
func (ts *tiles) rest(g tiling, c Camera) {
	keep := map[Tile]bool{}
	g.around(c, keep)
	ts.sent, ts.level, ts.last = keep, level(c.Zoom), c
}

// list is the tiles sent, the coarsest first.
func (ts *tiles) list() []Tile {
	out := make([]Tile, 0, len(ts.sent))
	for t := range ts.sent {
		out = append(out, t)
	}
	slices.SortFunc(out, func(a, b Tile) int {
		if a.Level != b.Level {
			return b.Level - a.Level
		}
		if a.J != b.J {
			return a.J - b.J
		}
		return a.I - b.I
	})
	return out
}

// region is the part of the world the last camera's level's tiles cover.
func (ts *tiles) region(g tiling) Rect {
	first := true
	var x0, y0, x1, y1 float64
	for t := range ts.sent {
		if t.Level != ts.level {
			continue
		}
		s := g.side(t.Level)
		a, b := float64(t.I)*s, float64(t.J)*s
		if first {
			x0, y0, x1, y1, first = a, b, a+s, b+s, false
			continue
		}
		x0, y0, x1, y1 = math.Min(x0, a), math.Min(y0, b), math.Max(x1, a+s), math.Max(y1, b+s)
	}
	return Rect{X: x0, Y: y0, W: x1 - x0, H: y1 - y0}
}

// sentinels are the tiles at the last camera's level next to one sent and
// not sent themselves.
func (ts *tiles) sentinels() []Tile {
	var out []Tile
	seen := map[Tile]bool{}
	for t := range ts.sent {
		if t.Level != ts.level {
			continue
		}
		for dj := -1; dj <= 1; dj++ {
			for di := -1; di <= 1; di++ {
				n := Tile{t.Level, t.I + di, t.J + dj}
				if !ts.sent[n] && !seen[n] {
					seen[n] = true
					out = append(out, n)
				}
			}
		}
	}
	slices.SortFunc(out, func(a, b Tile) int {
		if a.J != b.J {
			return a.J - b.J
		}
		return a.I - b.I
	})
	return out
}

// reached sends a sentinel's tile the host says came into view, and with
// Ahead the tiles past it along the way from the last camera's centre.
func (ts *tiles) reached(g tiling, t Tile) func(bool) {
	return func(in bool) {
		if !in || ts.sent == nil {
			return
		}
		ts.sent[t] = true
		c := ts.last
		if g.ahead <= 0 || !finite(c.X, c.Y, c.Zoom) || c.Zoom <= 0 {
			return
		}
		s := g.side(t.Level)
		cx, cy := (g.w/2-c.X)/c.Zoom/s, (g.h/2-c.Y)/c.Zoom/s
		dx, dy := float64(t.I)+0.5-cx, float64(t.J)+0.5-cy
		if !finite(dx, dy) {
			return
		}
		m := math.Max(math.Abs(dx), math.Abs(dy))
		if m == 0 {
			return
		}
		for n := 1; n <= g.ahead; n++ {
			i, j := t.I+int(math.Round(dx/m*float64(n))), t.J+int(math.Round(dy/m*float64(n)))
			ts.sent[Tile{t.Level, i, j}] = true
		}
	}
}

// drawn is at most maxTiles of ts, the coarsest first as they are drawn:
// past the cap, the camera's level's nearest its centre are kept, then
// the underlay's, then the rest's.
func (s *tiles) drawn(g tiling, ts []Tile) []Tile {
	if len(ts) <= maxTiles {
		return ts
	}
	rank := func(t Tile) int {
		switch {
		case t.Level == s.level:
			return 0
		case g.under > 0 && t.Level == s.level+g.under:
			return 1
		}
		return 2
	}
	c := s.last
	far := func(t Tile) float64 {
		if !finite(c.X, c.Y, c.Zoom) || c.Zoom <= 0 {
			return 0
		}
		side := g.side(t.Level)
		cx, cy := (g.w/2-c.X)/c.Zoom/side, (g.h/2-c.Y)/c.Zoom/side
		return math.Max(math.Abs(float64(t.I)+0.5-cx), math.Abs(float64(t.J)+0.5-cy))
	}
	by := slices.Clone(ts)
	slices.SortStableFunc(by, func(a, b Tile) int {
		if ra, rb := rank(a), rank(b); ra != rb {
			return ra - rb
		}
		return cmp.Compare(far(a), far(b))
	})
	keep := map[Tile]bool{}
	for _, t := range by[:maxTiles] {
		keep[t] = true
	}
	return slices.DeleteFunc(slices.Clone(ts), func(t Tile) bool { return !keep[t] })
}

func (g tiling) box(t Tile) templ.SafeCSS {
	s := g.side(t.Level)
	return templ.SafeCSS(fmt.Sprintf("left:%gpx;top:%gpx;width:%gpx;height:%gpx", float64(t.I)*s, float64(t.J)*s, s, s))
}

func (g tiling) margin() string { return strconv.FormatFloat(g.over*100, 'f', -1, 64) + "%" }

func sentinelID(id string, t Tile) string { return fmt.Sprintf("%s-s%d_%d_%d", id, t.Level, t.I, t.J) }

// tileID is a tile's id, from its key: a tile sent between others keeps
// theirs.
func tileID(id string, t Tile) string { return fmt.Sprintf("%s-t%d_%d_%d", id, t.Level, t.I, t.J) }
