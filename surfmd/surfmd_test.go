package surfmd_test

import (
	"context"
	"strings"
	"testing"
	"unicode/utf8"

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
	var b strings.Builder
	if err := surfmd.View(src, surfmd.Props{}).Render(ctx, &b); err != nil {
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
		"alt text and an image.",
	} {
		if !strings.Contains(out, want) {
			t.Errorf("no %q in\n%s", want, out)
		}
	}
	for _, bad := range []string{"javascript:", "<b>", "<div onclick", "<img"} {
		if strings.Contains(out, bad) {
			t.Errorf("%q in\n%s", bad, out)
		}
	}
}

// cellsClasses are the classes the cells' markup adds, which surftui reads
// by name and no stylesheet need define.
var cellsClasses = map[string]bool{"pl-4": true, "list-disc": true, "list-decimal": true}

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
