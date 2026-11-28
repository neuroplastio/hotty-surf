package surftui

import (
	"maps"

	"golang.org/x/net/html"

	"neuroplast.io/hotty-go"
)

// viewing is what the Screen reports of the elements that ask to hear
// whether they are in view (SPEC §9.5).
type viewing struct {
	// nodes are the elements with view in their data-on and an id, found
	// again after a write (stale).
	nodes []*html.Node
	stale bool
	// sent says a view went for this document, last is what it carried,
	// and spare the map before it, reused.
	sent        bool
	last, spare map[string]hotty.Area
	atEnd       bool
}

// viewDocument starts the view reports anew for a new document: it sends
// one once laid out, if an element in it asks.
func (c *Screen) viewDocument() {
	c.view.sent, c.view.stale = false, true
	maps.DeleteFunc(c.view.last, func(string, hotty.Area) bool { return true })
}

// report sends a view when what is in view in l, as drawn at the
// Screen's scroll, differs from what the last one carried.
func (c *Screen) report(l *layout) {
	v := &c.view
	if v.stale {
		v.nodes, v.stale = v.nodes[:0], false
		if c.body != nil {
			walk(c.body, func(n *html.Node) {
				if n.Type == html.ElementNode && tokens(n, "data-on", "view") && attr(n, "id") != "" {
					v.nodes = append(v.nodes, n)
				}
			})
		}
	}
	if len(v.nodes) == 0 {
		return
	}
	in := v.spare
	if in == nil {
		in = map[string]hotty.Area{}
	}
	maps.DeleteFunc(in, func(string, hotty.Area) bool { return true })
	for _, n := range v.nodes {
		if r, ok := l.boxes[n]; ok && c.shownIn(l, n, r) {
			in[attr(n, "id")] = hotty.Area{Col: r.x, Row: r.y - c.scroll, W: r.w, H: r.h}
		}
	}
	atEnd := c.scroll >= l.height-c.rows
	if v.sent && atEnd == v.atEnd && maps.Equal(in, v.last) {
		v.spare = in
		return
	}
	v.sent, v.atEnd = true, atEnd
	v.last, v.spare = in, v.last
	areas := make(map[string]hotty.Area, len(in))
	maps.Copy(areas, in)
	c.emit(hotty.Event{Kind: hotty.EventView, View: &hotty.View{Areas: areas, AtEnd: atEnd}})
	c.flush()
}

// shownIn says whether some of r, n's box, is on the screen and inside
// every box that holds n and scrolls.
func (c *Screen) shownIn(l *layout, n *html.Node, r rect) bool {
	if !overlaps(r, rect{x: 0, y: c.scroll, w: c.cols, h: c.rows}) {
		return false
	}
	for p := n.Parent; p != nil; p = p.Parent {
		if box, ok := l.scrolls[p]; ok && !overlaps(r, box.view) {
			return false
		}
	}
	return true
}

// overlaps says whether r and v share a cell; an empty r overlaps where
// it sits inside v, as a browser counts an empty box at an edge.
func overlaps(r, v rect) bool {
	w, h := max(r.w, 1), max(r.h, 1)
	return r.x < v.x+v.w && r.x+w > v.x && r.y < v.y+v.h && r.y+h > v.y
}
