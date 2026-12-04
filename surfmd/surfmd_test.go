package surfmd_test

import (
	"context"
	"fmt"
	"io"
	"regexp"
	"strings"
	"testing"
	"unicode/utf8"

	"github.com/a-h/templ"
	"golang.org/x/net/html"
	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/internal/core/cssclass"
	"neuroplast.io/hotty-surf/surftest"
	"neuroplast.io/hotty-surf/surftui"
	"neuroplast.io/hotty-surf/surfui"

	"neuroplast.io/hotty-surf/surfmd"
)

const sample = "# Plan\n\n" +
	"Some *emphasis*, **strong**, ~~gone~~, `code` and a [link](https://example.com/a?b=1&c=2).\n" +
	"A bare https://neuroplast.io link, <b>raw</b> HTML and a [bad](javascript:alert(1)) link.\n\n" +
	"> quoted\n> text\n\n" +
	"- one\n- two\n  - nested\n- [x] done\n- [ ] todo\n\n" +
	"3. three\n4. four\n\n" +
	"| Name | Size |\n|:-----|-----:|\n| a.go | 12 |\n| b.go | 345 |\n\n" +
	"```go\nfunc main() {\n\tprintln(\"hi\")\n}\n```\n\n" +
	"---\n\n" +
	"<div onclick=\"x()\">\nblock html\n</div>\n\n" +
	"![alt text](https://example.com/i.png) and an image.\n"

func render(t *testing.T, ctx context.Context, src string) string {
	t.Helper()
	return renderProps(t, ctx, src, surfmd.Props{})
}

func renderProps(t *testing.T, ctx context.Context, src string, p surfmd.Props) string {
	t.Helper()
	var b strings.Builder
	if err := surfmd.View(src, p).Render(ctx, &b); err != nil {
		t.Fatal(err)
	}
	return b.String()
}

func TestElements(t *testing.T) {
	out := render(t, context.Background(), sample)
	for _, want := range []string{
		`<div data-slot="markdown" class="surfmd">`,
		"<h1>Plan</h1>",
		"<em>emphasis</em>", "<strong>strong</strong>", "<del>gone</del>", "<code>code</code>",
		`<a href="https://example.com/a?b=1&amp;c=2">link</a>`,
		`<a href="https://neuroplast.io">https://neuroplast.io</a>`,
		"&lt;b&gt;raw&lt;/b&gt;",
		"a bad link",
		"<blockquote><p>quoted\ntext</p></blockquote>",
		"<li>two<ul><li>nested</li></ul></li>",
		"<li>☑ done</li>", "<li>☐ todo</li>",
		`<ol start="3">`,
		`data-slot="table"`, "<th>Name</th>", `<th style="text-align: right">Size</th>`, `<td style="text-align: right">345</td>`,
		`<pre data-slot="code" data-lang="go">`,
		"<hr>",
		"&lt;div onclick=&quot;x()&quot;&gt;<br>block html<br>&lt;/div&gt;",
		`<img src="https://example.com/i.png" alt="alt text"> and an image.`,
	} {
		if !strings.Contains(out, want) {
			t.Errorf("no %q in\n%s", want, out)
		}
	}
	for _, bad := range []string{"javascript:", "<b>", "<div onclick"} {
		if strings.Contains(out, bad) {
			t.Errorf("%q in\n%s", bad, out)
		}
	}
}

// cellsClasses are the classes the cells' markup adds, which surftui reads
// by name and no stylesheet need define.
var cellsClasses = map[string]bool{
	"pl-4": true, "list-disc": true, "list-decimal": true, "px-2": true, "overflow-x-auto": true, "bg-muted": true, "bg-muted/40": true, "font-bold": true, "text-[var(--hotty-ansi-12)]": true, "text-[var(--hotty-ansi-10)]": true, "text-[var(--hotty-ansi-13)]": true, "text-[var(--hotty-ansi-11)]": true, "text-[var(--hotty-ansi-9)]": true,
	"text-primary": true, "text-foreground": true, "text-muted-foreground": true, "text-chart-2": true, "text-chart-3": true, "text-chart-4": true, "text-chart-5": true,
}

// Every prefix of a document, as a stream delivers it, renders without
// fault: markup that parses, valid UTF-8 when the prefix is, and only
// classes a stylesheet defines.
func TestPrefixes(t *testing.T) {
	defined := map[string]bool{}
	r := surfui.NewRegistry().Register(surfmd.Register)
	cssclass.Add(r.Stylesheet(), defined)
	for _, cells := range []bool{false, true} {
		ctx := context.Background()
		if cells {
			ctx = surfui.WithMode(ctx, surfui.ModeTUI)
		}
		for i := range len(sample) + 1 {
			src := sample[:i]
			out := render(t, ctx, src)
			if utf8.ValidString(src) && !utf8.ValidString(out) {
				t.Fatalf("prefix %d: output is not UTF-8", i)
			}
			doc, err := html.Parse(strings.NewReader(out))
			if err != nil {
				t.Fatalf("prefix %d: %v", i, err)
			}
			for n := range doc.Descendants() {
				for _, a := range n.Attr {
					if a.Key != "class" {
						continue
					}
					for c := range strings.FieldsSeq(a.Val) {
						if !defined[c] && !(cells && cellsClasses[c]) {
							t.Fatalf("prefix %d: class %q has no rule", i, c)
						}
					}
				}
			}
		}
	}
}

// Text a stream has cut short shows as text until the rest arrives.
func TestOpen(t *testing.T) {
	for src, want := range map[string]string{
		"```go\nfunc main() {":     `<pre data-slot="code" data-lang="go">`,
		"| a | b |\n|---":          "<p>| a | b |\n|---</p>",
		"some **bold":              "some **bold",
		"see [the docs](https://e": "see [the docs](https://e",
	} {
		if out := render(t, context.Background(), src); !strings.Contains(out, want) {
			t.Errorf("%q: no %q in\n%s", src, want, out)
		}
	}
}

// A surface showing Markdown starts on a host with no fault.
func TestSurface(t *testing.T) {
	r := surftest.Start(t, surf.New("md", surfmd.View(sample, surfmd.Props{Class: "p-3"}), surfui.Stylesheet()))
	if got := len(r.Find("li")); got != 7 {
		t.Errorf("%d list items, want 7", got)
	}
}

// In the cells, lists have their markers and the code its lines.
func TestCells(t *testing.T) {
	s := surf.New("md", surfmd.View(sample, surfmd.Props{}), surfui.Stylesheet())
	c := surftui.New(60, 60, func(e hotty.Event) { s.Event(e) })
	s.Attach(c, hotty.Caps{})
	doc, err := s.Document()
	if err != nil {
		t.Fatal(err)
	}
	c.Write([]byte(hotty.Doc(s.Name(), doc)))
	lines := strings.Join(c.Lines(), "\n")
	for _, want := range []string{"• one", "• ☑ done", "(\"hi\")", "a.go", "quoted text"} {
		if !strings.Contains(lines, want) {
			t.Errorf("no %q in\n%s", want, lines)
		}
	}
}

// Props.Image maps each image's destination; what it gives is still
// checked, so a hook can't put a script or a page's own URL on an <img>.
func TestImages(t *testing.T) {
	src := "![a *shot*](app:abc \"the title\") ![b](app:none) ![c](javascript:x) ![d](app:js) " +
		"![e](data:image/png;base64,iVBO) ![f](data:text/html,x) ![g](cid:raw) ![h](/rel.png)"
	hook := func(dest string) (surfmd.Image, bool) {
		switch dest {
		case "app:abc":
			return surfmd.Image{Src: "cid:abc", Width: 640, Height: 480}, true
		case "app:js":
			return surfmd.Image{Src: "javascript:alert(1)"}, true
		case "app:none":
			return surfmd.Image{}, false
		}
		return surfmd.Image{Src: dest}, true
	}
	out := renderProps(t, context.Background(), src, surfmd.Props{Image: hook})
	for _, want := range []string{
		`<img src="cid:abc" alt="a shot" title="the title" width="640" height="480">`,
		" b ", " c ", " d ",
		`<img src="data:image/png;base64,iVBO" alt="e">`,
		" f ",
		`<img src="cid:raw" alt="g">`,
		" h",
	} {
		if !strings.Contains(out, want) {
			t.Errorf("no %q in\n%s", want, out)
		}
	}
	if n := strings.Count(out, "<img"); n != 3 {
		t.Errorf("%d images, want 3:\n%s", n, out)
	}
	// The same source with no hook: the destinations as written.
	out = render(t, context.Background(), src)
	if strings.Contains(out, "app:") || !strings.Contains(out, `<img src="cid:raw"`) {
		t.Errorf("no hook:\n%s", out)
	}
}

// An app's own scheme, mapped to a resource the surface loads: sent once
// however often the message renders, and referred to as cid:.
func TestImageResource(t *testing.T) {
	src := "Before ![the shot](app:abc) after."
	hook := func(dest string) (surfmd.Image, bool) {
		id, ok := strings.CutPrefix(dest, "app:")
		return surfmd.Image{Src: "cid:" + id, Width: 4, Height: 3}, ok
	}
	n := 0
	view := templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		fmt.Fprintf(w, "<div><p>%d</p>", n)
		if err := surfmd.View(src, surfmd.Props{Image: hook}).Render(ctx, w); err != nil {
			return err
		}
		_, err := io.WriteString(w, "</div>")
		return err
	})
	s := surf.New("md", view, surfui.Stylesheet())
	s.Resources(func(ctx context.Context, id string) (surf.Resource, error) {
		return surf.Resource{ID: id, Type: "image/webp", Bytes: []byte("RIFF....WEBP")}, nil
	})
	r := surftest.Start(t, s)
	for range 3 {
		n++
		s.Do(func() {})
		r.Update()
	}
	if img := r.One("img"); img == nil || attrOf(img, "src") != "cid:abc" || attrOf(img, "width") != "4" {
		t.Fatalf("img: %s", r.HTML())
	}
	var got []surftest.Resource
	for _, x := range r.Resources() {
		if x.Type == "image/webp" {
			got = append(got, x)
		}
	}
	if len(got) != 1 || got[0].ID != "abc" || got[0].Sent != 1 || got[0].Size != 12 {
		t.Fatalf("resources %+v", r.Resources())
	}
}

func attrOf(n *html.Node, k string) string {
	for _, a := range n.Attr {
		if a.Key == k {
			return a.Val
		}
	}
	return ""
}

// In the cells a quote has its bar, an image says it is one, and code in
// a table's cell has no ground of its own.
func TestCellsQuoteImageTable(t *testing.T) {
	src := "> quoted\n\n![a diagram](x.png)\n\n| k | v |\n|---|---|\n| `ab` | c |\n"
	s := surf.New("md", surfmd.View(src, surfmd.Props{}), surfui.Stylesheet())
	c := surftui.New(40, 20, func(e hotty.Event) { s.Event(e) })
	s.Attach(c, hotty.Caps{})
	doc, err := s.Document()
	if err != nil {
		t.Fatal(err)
	}
	c.Write([]byte(hotty.Doc(s.Name(), doc)))
	lines := regexp.MustCompile("\x1b\\[[0-9;]*m").ReplaceAllString(strings.Join(c.Lines(), "\n"), "")
	for _, want := range []string{"│ quoted", "[a diagram]"} {
		if !strings.Contains(lines, want) {
			t.Errorf("no %q in\n%s", want, lines)
		}
	}
	for _, row := range c.Cells() {
		for _, cell := range row {
			if cell.Text == "a" && cell.Bg != "" {
				t.Errorf("code in a cell on a ground: %+v", cell)
			}
		}
	}
}

func TestCellsTableRows(t *testing.T) {
	src := "| k | v |\n|---|---|\n| one | a |\n| two | b |\n| three | c |\n"
	s := surf.New("md", surfmd.View(src, surfmd.Props{}), surfui.Stylesheet())
	c := surftui.New(40, 10, func(e hotty.Event) { s.Event(e) })
	s.Attach(c, hotty.Caps{})
	doc, err := s.Document()
	if err != nil {
		t.Fatal(err)
	}
	c.Write([]byte(hotty.Doc(s.Name(), doc)))
	look := map[string]surftui.Cell{}
	for _, row := range c.Cells() {
		for _, cell := range row {
			switch cell.Text {
			case "k", "o", "w", "h", "a", "b", "c":
				if _, ok := look[cell.Text]; !ok {
					look[cell.Text] = cell
				}
			}
		}
	}
	for _, tc := range []struct {
		text   string
		ground bool
		bold   bool
	}{
		{"o", false, true}, {"a", false, false},
		{"w", true, true}, {"b", true, false},
		{"h", false, true}, {"c", false, false},
	} {
		got := look[tc.text]
		if (got.Bg != "") != tc.ground || (got.Attr&surftui.Bold != 0) != tc.bold {
			t.Errorf("%q: %+v, want ground %v, bold %v", tc.text, got, tc.ground, tc.bold)
		}
	}
	// The gap between the columns is on the row's ground too.
	for _, row := range c.Cells() {
		if len(row) > 1 && row[0].Text+row[1].Text == "tw" {
			for x := 0; x < 7; x++ {
				if row[x].Bg == "" {
					t.Errorf("x%d of the second row has no ground: %+v", x, row[x])
				}
			}
		}
	}
}

func TestCellsAlerts(t *testing.T) {
	for _, tc := range []struct{ marker, title, colour string }{
		{"NOTE", "● Note", "hotty-ansi-12"},
		{"WARNING", "▲ Warning", "hotty-ansi-11"},
		{"caution", "◆ Caution", "hotty-ansi-9"},
	} {
		src := "> [!" + tc.marker + "]\n> New in 0.10,\n> twice.\n>\n> More.\n\n> plain quote\n"
		s := surf.New("md", surfmd.View(src, surfmd.Props{}), surfui.Stylesheet())
		c := surftui.New(40, 12, func(e hotty.Event) { s.Event(e) })
		s.Attach(c, hotty.Caps{})
		doc, err := s.Document()
		if err != nil {
			t.Fatal(err)
		}
		c.Write([]byte(hotty.Doc(s.Name(), doc)))
		var trimmed []string
		for _, l := range c.Lines() {
			trimmed = append(trimmed, strings.TrimRight(l, " "))
		}
		lines := regexp.MustCompile("\x1b\\[[0-9;]*m").ReplaceAllString(strings.Join(trimmed, "\n"), "")
		want := "│ " + tc.title + "\n│ New in 0.10, twice.\n│\n│ More.\n\n│ plain quote"
		if !strings.Contains(lines, want) {
			t.Errorf("%s: want\n%s\nin\n%s", tc.marker, want, lines)
		}
		cells := c.Cells()
		if got := cells[0][0]; string(got.Fg) != tc.colour {
			t.Errorf("%s: bar %+v, want %s", tc.marker, got, tc.colour)
		}
		if got := cells[0][2]; string(got.Fg) != tc.colour || got.Attr&surftui.Bold == 0 {
			t.Errorf("%s: title %+v, want bold %s", tc.marker, got, tc.colour)
		}
		if got := cells[1][2]; got.Fg != "" && got.Fg != "foreground" {
			t.Errorf("%s: text %+v, want the text's own colour", tc.marker, got)
		}
		if got := cells[5][0]; got.Fg != "border" {
			t.Errorf("%s: a plain quote's bar %+v, want a rule", tc.marker, got)
		}
	}
}
