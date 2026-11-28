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
// https and mailto, and is otherwise its text; an image is its alt text.
// In the cells (surfui.ModeOf not ModeHotty) it adds the utility classes
// surftui reads for lists, quotes and the gaps between blocks.
//
// Register its stylesheet (Register) on the Registry the surface's sheet
// comes from.
func View(src string, p Props) templ.Component {
	return templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		cells := surfui.ModeOf(ctx) != surfui.ModeHotty
		body, err := rendered(ctx, src, cells)
		if err != nil {
			return err
		}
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
func rendered(ctx context.Context, src string, cells bool) (string, error) {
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
		return "", err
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
	cache = map[string]string{}
)
