// Package surfmd shows Markdown in the kit's look: GitHub Flavored
// Markdown, parsed by goldmark, written as plain HTML elements that its
// stylesheet styles, with fenced code through surfui/code and tables
// through surfui/table. It is a module of its own so that an app that
// shows no Markdown doesn't take the parser.
package surfmd

import (
	"context"
	_ "embed"
	"io"
	"sync"

	"github.com/a-h/templ"

	"neuroplast.io/hotty-surf/surfui"
	"neuroplast.io/hotty-surf/surfui/util"
)

//go:embed surfmd.css
var css string

// Register registers surfmd's stylesheet with r.
func Register(r *surfui.Registry) { r.CSS("surfmd", css) }

// Props configures a View.
type Props struct {
	Attrs templ.Attributes
	Class string
	// Image says where each image of the Markdown loads from: it is given
	// the image's destination as written, and gives the Image to show, or
	// false for its alt text. Nil takes the destination as it is. Either
	// way an Image whose Src isn't cid:, https:, http: or data:image/ is
	// its alt text. An app maps a scheme of its own here: a destination
	// app:<hash> to cid:<hash>, whose bytes Surface.Resources loads.
	Image func(dest string) (Image, bool)
}

// An Image is where an image of the Markdown loads from (Props.Image).
type Image struct {
	// Src is a cid: resource (SPEC §7.1), an https: or http: URL, which
	// the host loads as its network policy allows (§7.2), or a data:image/
	// URL.
	Src string
	// Width and Height are its size in CSS pixels, written on the <img>
	// so that the layout holds while its bytes arrive; 0 for unknown, and
	// either 0 writes neither.
	Width, Height int
}

// View renders src, GitHub Flavored Markdown, in a div: headings,
// paragraphs, emphasis, strikethrough, links, inline code, lists and task
// lists, block quotes, rules, fenced and indented code (surfui/code's
// Block, highlighted by the fence's language) and tables (surfui/table).
//
// It never faults on its input, so an app may render a message on every
// chunk that streams in: an open fence is code to the end, and a table
// whose delimiter row hasn't come is a paragraph until it does.
//
// Raw HTML in src is shown as text. A link keeps its href only for http,
// https and mailto, and is otherwise its text. An image is an <img> where
// Props.Image allows it, and its alt text in the cells.
// In the cells (surfui.ModeOf not ModeHotty) it adds the utility classes
// surftui reads for lists, quotes and the gaps between blocks, and the
// colours that stand in for sizes and faces there: headings by level, a
// rule under the title, code spans and links in colours of their own,
// and code blocks on the muted ground.
//
// Register its stylesheet (Register) on the Registry the surface's sheet
// comes from.
func View(src string, p Props) templ.Component {
	return templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		cells := surfui.ModeOf(ctx) != surfui.ModeHotty
		e, err := rendered(ctx, src, cells)
		if err != nil {
			return err
		}
		body := resolve(e, p.Image)
		class := "surfmd"
		if cells {
			class = "surfmd flex flex-col gap-4"
		}
		return markdown(p, util.JoinClass(class, p.Class), body).Render(ctx, w)
	})
}

// rendered is src's blocks as markup, from a cache of the last few
// hundred: a view renders every message on every frame, and a message
// that has stopped streaming renders the same each time.
func rendered(ctx context.Context, src string, cells bool) (entry, error) {
	key := "h" + src
	if cells {
		key = "c" + src
	}
	mu.Lock()
	s, ok := cache[key]
	mu.Unlock()
	if ok {
		return s, nil
	}
	s, err := convert(ctx, []byte(src), cells)
	if err != nil {
		return entry{}, err
	}
	mu.Lock()
	if len(cache) >= 512 {
		clear(cache)
	}
	cache[key] = s
	mu.Unlock()
	return s, nil
}

var (
	mu    sync.Mutex
	cache = map[string]entry{}
)
