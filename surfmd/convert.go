package surfmd

import (
	"bufio"
	"bytes"
	"context"
	"io"
	"strconv"
	"strings"
	"sync"

	"github.com/a-h/templ"
	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/extension"
	east "github.com/yuin/goldmark/extension/ast"
	"github.com/yuin/goldmark/renderer/html"
	"github.com/yuin/goldmark/text"
	"github.com/yuin/goldmark/util"

	"neuroplast.io/hotty-surf/surfui/code"
	"neuroplast.io/hotty-surf/surfui/table"
)

// md parses GitHub Flavored Markdown: tables, strikethrough, task lists
// and bare links.
var md = sync.OnceValue(func() goldmark.Markdown {
	return goldmark.New(goldmark.WithExtensions(extension.GFM))
})

// convert is src's blocks as markup. cells adds the classes surftui lays
// lists, quotes and gaps out by.
// Outside the cells each image is a NUL in the markup, which goldmark
// never writes (it makes one U+FFFD), and an entry of imgs: a View
// resolves them on every render, by its Props.Image.
func convert(ctx context.Context, src []byte, cells bool) (entry, error) {
	// CommonMark makes NUL U+FFFD; done first, it never reaches code
	// blocks either, so the NULs in the markup are the images'.
	src = bytes.ReplaceAll(src, []byte{0}, []byte("\uFFFD"))
	doc := md().Parser().Parse(text.NewReader(src))
	var b strings.Builder
	c := &converter{ctx: ctx, src: src, cells: cells}
	w := bufio.NewWriter(&b)
	if err := c.blocks(w, doc); err != nil {
		return entry{}, err
	}
	if err := w.Flush(); err != nil {
		return entry{}, err
	}
	return entry{html: b.String(), imgs: c.imgs}, nil
}

type converter struct {
	ctx   context.Context
	src   []byte
	cells bool
	imgs  []mdImage
	// heading is set while a heading's inlines are written, cell while a
	// table cell's are.
	heading, cell bool
}

// entry is a source's markup, its images still to resolve.
type entry struct {
	html string
	imgs []mdImage
}

// mdImage is an image of the source: its destination, alt text and
// title as written.
type mdImage struct{ dest, alt, title string }

// esc writes text through goldmark's writer: backslash escapes and
// entities resolved, then escaped for HTML.
var esc = html.DefaultWriter

func (c *converter) blocks(w util.BufWriter, parent ast.Node) error {
	for n := parent.FirstChild(); n != nil; n = n.NextSibling() {
		if err := c.block(w, n); err != nil {
			return err
		}
	}
	return nil
}

func (c *converter) block(w util.BufWriter, n ast.Node) error {
	switch n := n.(type) {
	case *ast.Heading:
		level := min(max(n.Level, 1), 6)
		h := "h" + strconv.Itoa(level)
		if c.cells && level == 1 {
			// The title over its rule, with no gap between them.
			w.WriteString(`<div>`)
		}
		w.WriteString("<" + h)
		if c.cells {
			w.WriteString(` class="` + headingClass[level] + `"`)
		}
		w.WriteString(">")
		c.heading = true
		c.inlines(w, n)
		c.heading = false
		w.WriteString("</" + h + ">")
		if c.cells && level == 1 {
			w.WriteString("<hr></div>")
		}
	case *ast.Paragraph:
		w.WriteString("<p>")
		c.inlines(w, n)
		w.WriteString("</p>")
	case *ast.TextBlock:
		c.inlines(w, n)
	case *ast.ThematicBreak:
		w.WriteString("<hr>")
	case *ast.FencedCodeBlock:
		return c.code(w, n, string(n.Language(c.src)))
	case *ast.CodeBlock:
		return c.code(w, n, "")
	case *ast.Blockquote:
		if a, ok := alertOf(c.src, n); ok {
			return c.alert(w, n, a)
		}
		if c.cells {
			w.WriteString(`<blockquote class="flex flex-col gap-4 pl-4">`)
		} else {
			w.WriteString("<blockquote>")
		}
		if err := c.blocks(w, n); err != nil {
			return err
		}
		w.WriteString("</blockquote>")
	case *ast.List:
		return c.list(w, n)
	case *ast.ListItem:
		w.WriteString("<li>")
		if err := c.blocks(w, n); err != nil {
			return err
		}
		w.WriteString("</li>")
	case *ast.HTMLBlock:
		c.html(w, n)
	case *east.Table:
		return c.table(w, n)
	default:
		return c.blocks(w, n)
	}
	return nil
}

// code is a code block, as surfui/code's Block shows one: highlighted as
// the fence's language, plain where there is none or Chroma doesn't know
// it.
func (c *converter) code(w util.BufWriter, n ast.Node, lang string) error {
	var src bytes.Buffer
	lines := n.Lines()
	for i := range lines.Len() {
		seg := lines.At(i)
		src.Write(seg.Value(c.src))
	}
	if !c.cells {
		return code.Block(src.String(), lang, 0).Render(c.ctx, w)
	}
	// In the cells a block is a band of the muted ground, a column in
	// from each side, so it stands apart from the prose around it, and
	// its lines run on to its right, scrolled across (overflow-x).
	w.WriteString(`<div class="bg-muted px-2 overflow-x-auto">`)
	if err := code.Block(src.String(), lang, 0).Render(c.ctx, w); err != nil {
		return err
	}
	w.WriteString(`</div>`)
	return nil
}

// headingClass is a heading's colour in the cells, where every level is
// as large as the text: the title and a section in the accent, a
// subsection in a colour of its own, the levels below in the text's and
// then muted.
var headingClass = [7]string{1: "text-primary", 2: "text-primary", 3: "text-chart-5", 4: "text-foreground", 5: "text-muted-foreground", 6: "text-muted-foreground"}

// codeClass is an inline code span's look in the cells, where its face
// is the text's: a colour of its own on the muted ground, which shows
// where it starts and ends, and the spaces it holds. In a heading it
// keeps the heading's colour; in a table cell it has no ground, the
// cell's edges showing where it ends, as grounds stacked down a column
// would merge into one block.
const codeClass, headingCodeClass, cellCodeClass = "text-chart-2 bg-muted", "bg-muted", "text-chart-2"

// linkClass is a link's colour in the cells, besides its underline.
const linkClass = "text-primary"

func (c *converter) list(w util.BufWriter, n *ast.List) error {
	tag, class := "ul", "list-disc pl-4"
	if n.IsOrdered() {
		tag, class = "ol", "list-decimal pl-4"
	}
	w.WriteString("<" + tag)
	if n.IsOrdered() && n.Start != 1 {
		w.WriteString(` start="` + strconv.Itoa(n.Start) + `"`)
	}
	if c.cells {
		w.WriteString(` class="` + class + `"`)
	}
	w.WriteString(">")
	if err := c.blocks(w, n); err != nil {
		return err
	}
	w.WriteString("</" + tag + ">")
	return nil
}

// html is a block of raw HTML, shown as the text it is, a line each.
func (c *converter) html(w util.BufWriter, n *ast.HTMLBlock) {
	w.WriteString("<p>")
	lines := n.Lines()
	for i := range lines.Len() {
		if i > 0 {
			w.WriteString("<br>")
		}
		seg := lines.At(i)
		esc.RawWrite(w, bytes.TrimRight(seg.Value(c.src), "\r\n"))
	}
	if n.HasClosure() {
		if lines.Len() > 0 {
			w.WriteString("<br>")
		}
		esc.RawWrite(w, bytes.TrimRight(n.ClosureLine.Value(c.src), "\r\n"))
	}
	w.WriteString("</p>")
}

// alertKind is one of GitHub's alerts: a quote whose first line is
// [!NOTE], [!TIP], [!IMPORTANT], [!WARNING] or [!CAUTION]. In the cells
// its bar and title are in the terminal's colour for the kind, as
// GitHub colours them, beside a mark every monospace font has.
type alertKind struct{ title, mark, colour string }

var alertKinds = map[string]alertKind{
	"NOTE":      {"Note", "●", "text-[var(--hotty-ansi-12)]"},
	"TIP":       {"Tip", "✓", "text-[var(--hotty-ansi-10)]"},
	"IMPORTANT": {"Important", "‼", "text-[var(--hotty-ansi-13)]"},
	"WARNING":   {"Warning", "▲", "text-[var(--hotty-ansi-11)]"},
	"CAUTION":   {"Caution", "◆", "text-[var(--hotty-ansi-9)]"},
}

// alertOf reads q as an alert: its first paragraph's first line is the
// kind's marker and nothing else.
func alertOf(src []byte, q *ast.Blockquote) (alertKind, bool) {
	p, ok := q.FirstChild().(*ast.Paragraph)
	if !ok || p.Lines().Len() == 0 {
		return alertKind{}, false
	}
	seg := p.Lines().At(0)
	line := strings.TrimSpace(string(seg.Value(src)))
	if len(line) < 4 || !strings.HasPrefix(line, "[!") || !strings.HasSuffix(line, "]") {
		return alertKind{}, false
	}
	a, ok := alertKinds[strings.ToUpper(line[2:len(line)-1])]
	return a, ok
}

// alert writes q as its kind's title over its text: the first
// paragraph's inlines after the marker's line, then its other blocks.
func (c *converter) alert(w util.BufWriter, q *ast.Blockquote, a alertKind) error {
	if c.cells {
		w.WriteString(`<blockquote class="flex flex-col pl-4 ` + a.colour + `"><p class="font-bold">` + a.mark + " " + a.title + `</p><div class="flex flex-col gap-4 text-foreground">`)
	} else {
		w.WriteString(`<blockquote><p><strong>` + a.title + `</strong></p><div>`)
	}
	p := q.FirstChild()
	k := p.FirstChild()
	for k != nil {
		next := k.NextSibling()
		if t, ok := k.(*ast.Text); ok && (t.SoftLineBreak() || t.HardLineBreak()) {
			k = next
			break
		}
		k = next
	}
	if k != nil {
		w.WriteString("<p>")
		for ; k != nil; k = k.NextSibling() {
			c.inline(w, k)
		}
		w.WriteString("</p>")
	}
	for b := p.NextSibling(); b != nil; b = b.NextSibling() {
		if err := c.block(w, b); err != nil {
			return err
		}
	}
	w.WriteString("</div></blockquote>")
	return nil
}

// table is a GFM table in surfui/table's markup: its head row, then its
// body's rows. In the cells, where a row has no rule under it and a
// wrapped cell runs into the next row, every second body row is on a
// faint ground, and a body row's first cell, what the row is about, is
// bold.
func (c *converter) table(w util.BufWriter, n *east.Table) error {
	rows := templ.ComponentFunc(func(_ context.Context, out io.Writer) error {
		bw := bufio.NewWriter(out)
		body := false
		nbody := 0
		for r := n.FirstChild(); r != nil; r = r.NextSibling() {
			head := false
			switch r.(type) {
			case *east.TableHeader:
				head = true
				bw.WriteString("<thead>")
			case *east.TableRow:
				if !body {
					body = true
					bw.WriteString("<tbody>")
				}
			default:
				continue
			}
			if c.cells && !head {
				nbody++
			}
			if c.cells && !head && nbody%2 == 0 {
				bw.WriteString(`<tr class="bg-muted/40">`)
			} else {
				bw.WriteString("<tr>")
			}
			first := true
			for cell := r.FirstChild(); cell != nil; cell = cell.NextSibling() {
				tc, ok := cell.(*east.TableCell)
				if !ok {
					continue
				}
				tag := "td"
				if head {
					tag = "th"
				}
				bw.WriteString("<" + tag)
				if c.cells && !head && first {
					bw.WriteString(` class="font-bold"`)
				}
				first = false
				switch tc.Alignment {
				case east.AlignCenter:
					bw.WriteString(` style="text-align: center"`)
				case east.AlignRight:
					bw.WriteString(` style="text-align: right"`)
				}
				bw.WriteString(">")
				c.cell = true
				c.inlines(bw, tc)
				c.cell = false
				bw.WriteString("</" + tag + ">")
			}
			bw.WriteString("</tr>")
			if head {
				bw.WriteString("</thead>")
			}
		}
		if body {
			bw.WriteString("</tbody>")
		}
		return bw.Flush()
	})
	return table.View(table.Props{}).Render(templ.WithChildren(c.ctx, rows), w)
}

func (c *converter) inlines(w util.BufWriter, parent ast.Node) {
	for n := parent.FirstChild(); n != nil; n = n.NextSibling() {
		c.inline(w, n)
	}
}

func (c *converter) inline(w util.BufWriter, n ast.Node) {
	switch n := n.(type) {
	case *ast.Text:
		v := n.Segment.Value(c.src)
		if n.IsRaw() {
			esc.RawWrite(w, v)
		} else {
			esc.Write(w, v)
		}
		switch {
		case n.HardLineBreak():
			w.WriteString("<br>")
		case n.SoftLineBreak():
			w.WriteByte('\n')
		}
	case *ast.String:
		if n.IsRaw() || n.IsCode() {
			esc.RawWrite(w, n.Value)
		} else {
			esc.Write(w, n.Value)
		}
	case *ast.CodeSpan:
		if c.cells {
			class := codeClass
			switch {
			case c.heading:
				class = headingCodeClass
			case c.cell:
				class = cellCodeClass
			}
			w.WriteString(`<code class="` + class + `">`)
		} else {
			w.WriteString("<code>")
		}
		for t := n.FirstChild(); t != nil; t = t.NextSibling() {
			var v []byte
			switch t := t.(type) {
			case *ast.Text:
				v = t.Segment.Value(c.src)
			case *ast.String:
				v = t.Value
			}
			if bytes.HasSuffix(v, []byte("\n")) {
				v = append(v[:len(v)-1:len(v)-1], ' ')
			}
			esc.RawWrite(w, v)
		}
		w.WriteString("</code>")
	case *ast.Emphasis:
		tag := "em"
		if n.Level >= 2 {
			tag = "strong"
		}
		w.WriteString("<" + tag + ">")
		c.inlines(w, n)
		w.WriteString("</" + tag + ">")
	case *east.Strikethrough:
		w.WriteString("<del>")
		c.inlines(w, n)
		w.WriteString("</del>")
	case *ast.Link:
		href, ok := safe(n.Destination)
		if !ok {
			c.inlines(w, n)
			return
		}
		c.openLink(w, href)
		c.inlines(w, n)
		w.WriteString("</a>")
	case *ast.AutoLink:
		url := n.URL(c.src)
		if n.AutoLinkType == ast.AutoLinkEmail && !bytes.HasPrefix(bytes.ToLower(url), []byte("mailto:")) {
			url = append([]byte("mailto:"), url...)
		}
		href, ok := safe(url)
		if ok {
			c.openLink(w, href)
		}
		esc.RawWrite(w, n.Label(c.src))
		if ok {
			w.WriteString("</a>")
		}
	case *ast.Image:
		if c.cells {
			w.WriteString(`<span class="text-muted-foreground">[`)
			c.inlines(w, n)
			w.WriteString(`]</span>`)
			break
		}
		var alt bytes.Buffer
		aw := bufio.NewWriter(&alt)
		c.altText(aw, n)
		aw.Flush()
		c.imgs = append(c.imgs, mdImage{dest: string(n.Destination), alt: alt.String(), title: string(n.Title)})
		w.WriteByte(0)
	case *ast.RawHTML:
		for i := range n.Segments.Len() {
			seg := n.Segments.At(i)
			esc.RawWrite(w, seg.Value(c.src))
		}
	case *east.TaskCheckBox:
		if n.IsChecked {
			w.WriteString("☑ ")
		} else {
			w.WriteString("☐ ")
		}
	default:
		c.inlines(w, n)
	}
}

// openLink writes a link's start tag, coloured in the cells.
func (c *converter) openLink(w util.BufWriter, href string) {
	w.WriteString(`<a href="` + href + `"`)
	if c.cells {
		w.WriteString(` class="` + linkClass + `"`)
	}
	w.WriteString(">")
}

// safe is url as an href, escaped for an attribute, when its scheme is
// http, https or mailto: a link elsewhere, or relative to a document the
// surface isn't, is shown as its text.
func safe(url []byte) (string, bool) {
	u := bytes.TrimSpace(url)
	i := bytes.IndexByte(u, ':')
	if i <= 0 {
		return "", false
	}
	switch strings.ToLower(string(u[:i])) {
	case "http", "https", "mailto":
	default:
		return "", false
	}
	return templ.EscapeString(string(util.URLEscape(u, true))), true
}

// altText writes n's text, without markup: an image's alt.
func (c *converter) altText(w util.BufWriter, n ast.Node) {
	for k := n.FirstChild(); k != nil; k = k.NextSibling() {
		switch k := k.(type) {
		case *ast.Text:
			w.Write(k.Segment.Value(c.src))
			if k.SoftLineBreak() || k.HardLineBreak() {
				w.WriteByte(' ')
			}
		case *ast.String:
			w.Write(k.Value)
		case *ast.CodeSpan:
			c.altText(w, k)
		default:
			c.altText(w, k)
		}
	}
}

// resolve is e's markup with each image in place: an <img> where image
// gives one, its alt text otherwise.
func resolve(e entry, image func(dest string) (Image, bool)) string {
	if len(e.imgs) == 0 {
		return e.html
	}
	var b strings.Builder
	parts := strings.Split(e.html, "\x00")
	for i, part := range parts {
		b.WriteString(part)
		if i < len(e.imgs) {
			writeImage(&b, e.imgs[i], image)
		}
	}
	return b.String()
}

func writeImage(b *strings.Builder, m mdImage, image func(dest string) (Image, bool)) {
	img, ok := Image{Src: m.dest}, true
	if image != nil {
		img, ok = image(m.dest)
	}
	src, safe := imageSrc(img.Src)
	if !ok || !safe {
		b.WriteString(templ.EscapeString(m.alt))
		return
	}
	b.WriteString(`<img src="` + src + `" alt="` + templ.EscapeString(m.alt) + `"`)
	if m.title != "" {
		b.WriteString(` title="` + templ.EscapeString(m.title) + `"`)
	}
	if img.Width > 0 && img.Height > 0 {
		b.WriteString(` width="` + strconv.Itoa(img.Width) + `" height="` + strconv.Itoa(img.Height) + `"`)
	}
	b.WriteString(">")
}

// imageSrc is src as an image's src, escaped for an attribute, when its
// scheme is cid (a resource, SPEC §7.1), https or http (the host's
// network policy decides, §7.2), or data with an image type.
func imageSrc(src string) (string, bool) {
	u := strings.TrimSpace(src)
	i := strings.IndexByte(u, ':')
	if i <= 0 {
		return "", false
	}
	switch strings.ToLower(u[:i]) {
	case "cid", "https", "http":
	case "data":
		if !strings.HasPrefix(strings.ToLower(u[i+1:]), "image/") {
			return "", false
		}
	default:
		return "", false
	}
	return templ.EscapeString(string(util.URLEscape([]byte(u), true))), true
}
