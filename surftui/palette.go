// A Palette paints a Screen's cells on a terminal that is no hotty host,
// in that terminal's own colours: what a hotty host does for a document
// with --hotty-fg, --hotty-bg and --hotty-ansi-* (SPEC, styling), done in
// cells.
//
// The kit's roles become the terminal's colours. The accents (primary,
// destructive, the charts, --hotty-ansi-N) are its palette's entries, sent
// as indexes, so its theme picks the exact colour. The tones between its
// foreground and background (muted text, borders, the fills of buttons,
// fields and the selected band) are mixed from the two, once the terminal
// has said what they are (OSC 10 and 11), as the kit's CSS mixes them with
// color-mix; until it has, or where it never says, they fall back to the
// palette's bright black. The terminal's background itself is never
// painted, so a translucent terminal stays translucent.

package surftui

import (
	"fmt"
	"image/color"
	"strconv"
	"strings"
)

// Palette is what the painter knows of the terminal's colours.
type Palette struct {
	Fg, Bg color.Color // nil until the terminal says
	// NoColor draws attributes only (NO_COLOR, no-color.org).
	NoColor bool
}

// Known reports whether both the foreground and background are known, so
// tones can be mixed from them.
func (p Palette) Known() bool { return p.Fg != nil && p.Bg != nil }

// Dark reports whether the background is dark: true while it is unknown,
// as most terminals are.
func (p Palette) Dark() bool {
	if p.Bg == nil {
		return true
	}
	r, g, b := rgb(p.Bg)
	return 0.2126*float64(r)+0.7152*float64(g)+0.0722*float64(b) < 128
}

func rgb(c color.Color) (r, g, b uint8) {
	cr, cg, cb, _ := c.RGBA()
	return uint8(cr >> 8), uint8(cg >> 8), uint8(cb >> 8)
}

// mix is fg over bg at t (0 bg, 1 fg), in sRGB, as color-mix(in srgb, …).
func mix(fg, bg color.Color, t float64) [3]uint8 {
	fr, fgc, fb := rgb(fg)
	br, bgc, bb := rgb(bg)
	m := func(a, b uint8) uint8 { return uint8(float64(b) + (float64(a)-float64(b))*t + 0.5) }
	return [3]uint8{m(fr, br), m(fgc, bgc), m(fb, bb)}
}

// A colour as SGR parameters: an index into the palette (0–15), a
// truecolour, or none (the terminal's default).
type sgrColour struct {
	kind  uint8 // 0 none, 1 index, 2 rgb
	index uint8
	rgb   [3]uint8
}

func (c sgrColour) sgr(bg bool) string {
	switch c.kind {
	case 1:
		base := 30
		if c.index >= 8 {
			base = 90
		}
		if bg {
			base += 10
		}
		return strconv.Itoa(base + int(c.index%8))
	case 2:
		lead := "38;2;"
		if bg {
			lead = "48;2;"
		}
		return fmt.Sprintf("%s%d;%d;%d", lead, c.rgb[0], c.rgb[1], c.rgb[2])
	}
	return ""
}

func idx(i uint8) sgrColour     { return sgrColour{kind: 1, index: i} }
func tone(c [3]uint8) sgrColour { return sgrColour{kind: 2, rgb: c} }
func (p Palette) accent() uint8 {
	if p.Dark() {
		return 12 // bright blue, as --hotty-accent under a dark scheme
	}
	return 4
}

// The xterm palette, for tinting an index colour that the terminal hasn't
// told: only the tints use it, never a colour drawn as itself.
var xterm = [16][3]uint8{
	{0, 0, 0}, {205, 49, 49}, {13, 188, 121}, {229, 229, 16},
	{36, 114, 200}, {188, 63, 188}, {17, 168, 205}, {229, 229, 229},
	{102, 102, 102}, {241, 76, 76}, {35, 209, 139}, {245, 245, 67},
	{59, 142, 234}, {214, 112, 214}, {41, 184, 219}, {255, 255, 255},
}

// base is a role's colour drawn as itself, and whether it has one: an
// index, a tone, or none for the terminal's own.
func (p Palette) base(name string, bg bool) (sgrColour, bool) {
	switch name {
	case "", "foreground", "card-foreground", "popover-foreground", "secondary-foreground",
		"accent-foreground", "sidebar-foreground", "sidebar-accent-foreground":
		return sgrColour{}, false
	case "background", "card", "sidebar":
		return sgrColour{}, false // the terminal's own: never painted
	case "popover":
		return p.toneOr(0.06, sgrColour{}), true
	case "primary", "ring", "sidebar-primary", "sidebar-ring", "chart-1":
		return idx(p.accent()), true
	case "primary-foreground", "sidebar-primary-foreground":
		if p.Bg != nil {
			r, g, b := rgb(p.Bg)
			return tone([3]uint8{r, g, b}), true
		}
		return idx(0), true
	case "destructive":
		return idx(9), true
	case "muted-foreground":
		return p.toneOr(0.6, idx(8)), true
	case "border", "input", "sidebar-border":
		if bg {
			return p.toneOr(0.18, idx(8)), true
		}
		return p.toneOr(0.35, idx(8)), true
	case "muted", "secondary", "accent", "sidebar-accent":
		return p.toneOr(0.19, idx(8)), true
	case "selected":
		return p.toneOr(0.16, idx(8)), true
	case "chart-2":
		return idx(14), true
	case "chart-3":
		return idx(10), true
	case "chart-4":
		return idx(13), true
	case "chart-5":
		return idx(11), true
	}
	if n, ok := strings.CutPrefix(name, "hotty-ansi-"); ok {
		if i, err := strconv.Atoi(n); err == nil && i >= 0 && i < 16 {
			return idx(uint8(i)), true
		}
	}
	switch name {
	case "hotty-fg":
		return sgrColour{}, false
	case "hotty-bg":
		return sgrColour{}, false
	case "hotty-accent":
		return idx(p.accent()), true
	}
	return sgrColour{}, false // a role of the app's own: the terminal's colour
}

// toneOr is fg over bg at t, or fallback where they aren't known.
func (p Palette) toneOr(t float64, fallback sgrColour) sgrColour {
	if !p.Known() {
		return fallback
	}
	return tone(mix(p.Fg, p.Bg, t))
}

// colour is a role as a colour: its base, or for "name/NN" its base at
// NN% over the background (Tailwind's opacity).
func (p Palette) colour(r Role, bg bool) sgrColour {
	name, pct, tinted := strings.Cut(string(r), "/")
	c, ok := p.base(name, bg)
	if !ok || !tinted {
		return c
	}
	n, err := strconv.Atoi(pct)
	if err != nil || n >= 100 {
		return c
	}
	if !p.Known() {
		if bg && n < 50 {
			return sgrColour{} // a faint tint the palette can't show: none
		}
		return c
	}
	var from color.Color
	switch c.kind {
	case 1:
		x := xterm[c.index]
		from = color.RGBA{x[0], x[1], x[2], 255}
	case 2:
		from = color.RGBA{c.rgb[0], c.rgb[1], c.rgb[2], 255}
	default:
		from = p.Fg
	}
	return tone(mix(from, p.Bg, float64(n)/100))
}

// raised are the grounds a tone lifts off the background, on which muted
// text needs more of the text's colour.
var raised = map[string]bool{"muted": true, "secondary": true, "accent": true, "sidebar-accent": true}

// Rows is each of rows as the SGR runs that draw it from its first
// column, every row ending in a reset: for a program that places the rows
// itself (a pager, a page prerendered at a width).
func (p Palette) Rows(rows [][]Cell) []string {
	out := make([]string, len(rows))
	var b strings.Builder
	for y, row := range rows {
		b.Reset()
		p.row(&b, row)
		out[y] = b.String()
	}
	return out
}

// Frame is the screen's cells as one write: each row from its first
// column, its runs in their SGR.
func (p Palette) Frame(rows [][]Cell) string {
	var b strings.Builder
	for y, row := range rows {
		fmt.Fprintf(&b, "\x1b[%d;1H\x1b[0m\x1b[K", y+1)
		p.row(&b, row)
	}
	return b.String()
}

// row writes row's runs, each in its SGR, and a reset.
func (p Palette) row(b *strings.Builder, row []Cell) {
	prev := ""
	for _, c := range row {
		if c.Text == "" {
			continue // the second half of a wide cluster
		}
		s := p.style(c)
		if s != prev {
			b.WriteString("\x1b[0")
			if s != "" {
				b.WriteByte(';')
				b.WriteString(s)
			}
			b.WriteByte('m')
			prev = s
		}
		b.WriteString(c.Text)
	}
	b.WriteString("\x1b[0m")
}

// style is a cell's SGR parameters, without the leading reset.
func (p Palette) style(c Cell) string {
	var parts []string
	a := c.Attr
	if a&Bold != 0 {
		parts = append(parts, "1")
	}
	if a&Dim != 0 || (p.NoColor && strings.HasPrefix(string(c.Fg), "muted-foreground")) {
		parts = append(parts, "2")
	}
	if a&Italic != 0 {
		parts = append(parts, "3")
	}
	if a&Underline != 0 {
		parts = append(parts, "4")
	}
	if a&Strike != 0 {
		parts = append(parts, "9")
	}
	if p.NoColor {
		if a&Reverse != 0 {
			parts = append(parts, "7")
		}
		return strings.Join(parts, ";")
	}
	fg, bg := p.colour(c.Fg, false), p.colour(c.Bg, true)
	if c.Fg == "muted-foreground" && raised[string(c.Bg)] {
		if p.Known() {
			// Muted text on a raised ground (a code block's comment) is
			// lifted, to keep 4.5:1 there as it has on the page.
			fg = tone(mix(p.Fg, p.Bg, 0.72))
		} else {
			// Until the terminal says its colours, the ground and muted
			// text would both be its bright black: the text is its own
			// colour, faint, instead.
			fg = sgrColour{}
			if a&Dim == 0 {
				parts = append(parts, "2")
			}
		}
	}
	if a&Reverse != 0 {
		// The keyboard's element: the accent behind its text, as a hotty
		// host's focus ring stands out, rather than a bare inversion.
		bg = idx(p.accent())
		fg = p.colour("primary-foreground", false)
	}
	if s := fg.sgr(false); s != "" {
		parts = append(parts, s)
	}
	if s := bg.sgr(true); s != "" {
		parts = append(parts, s)
	}
	return strings.Join(parts, ";")
}
