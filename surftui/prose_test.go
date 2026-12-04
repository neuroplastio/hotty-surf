package surftui_test

import (
	"strings"
	"testing"

	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-surf/surftui"
)

// plain is the Screen's rows, its SGR left out and trailing spaces cut.
func plain(t *testing.T, cols int, doc string) []string {
	t.Helper()
	c := surftui.New(cols, 40, nil)
	if _, err := c.Write([]byte(hotty.Doc("t", doc))); err != nil {
		t.Fatal(err)
	}
	var out []string
	for _, l := range c.Lines() {
		out = append(out, strings.TrimRight(sgr.ReplaceAllString(l, ""), " "))
	}
	for len(out) > 0 && out[len(out)-1] == "" {
		out = out[:len(out)-1]
	}
	return out
}

func same(t *testing.T, got, want []string) {
	t.Helper()
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Fatalf("got\n%s\nwant\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}
}

// Words with no space between them, across elements, break together.
func TestGluedWords(t *testing.T) {
	same(t, plain(t, 16, `<p>a key exchange (<code>X25519</code>).</p>`),
		[]string{"a key exchange", "(X25519)."})
}

// A space a line breaks at shows nothing: a link's underline doesn't run
// on into it.
func TestBreakSpaceNotDrawn(t *testing.T) {
	c := surftui.New(10, 4, nil)
	if _, err := c.Write([]byte(hotty.Doc("t", `<p><a href="https://e.example">aaaa bbbb cccc</a></p>`))); err != nil {
		t.Fatal(err)
	}
	if row := c.Cells()[0]; row[9].Attr&surftui.Underline != 0 {
		t.Fatalf("the break's space is underlined: %+v", row[9])
	}
}

// A line of kept white space too long for its box goes on after a ↪,
// the spaces it broke at first, so that the text is all there.
func TestPreWrapMarked(t *testing.T) {
	join := func(rows []string) string {
		j := rows[0]
		for _, l := range rows[1:] {
			j += strings.TrimPrefix(l, "↪ ")
		}
		return j
	}
	// A word that fits a line of its own goes on to the next; one too
	// wide for any fills the line it starts in.
	for src, want := range map[string][]string{
		"export KEY=val":        {"export", "↪  KEY=val"},
		"export KEY=value-long": {"export KEY=v", "↪ alue-long"},
	} {
		got := plain(t, 12, "<pre>"+src+"</pre>")
		same(t, got, want)
		if j := join(got); j != src {
			t.Fatalf("joined %q, want %q", j, src)
		}
	}
}

// A table whose words don't fit its room is records, each cell after its
// column's heading; a short column is as wide as its content.
func TestTableRecords(t *testing.T) {
	table := `<table><thead><tr><th>Name</th><th>Time</th><th>What</th></tr></thead><tbody>` +
		`<tr><td>first-one</td><td>2.0 µs</td><td>does the first thing</td></tr>` +
		`<tr><td>second</td><td>10.6 µs</td><td>the second</td></tr></tbody></table>`
	same(t, plain(t, 34, table), []string{
		"Name       Time     What",
		"──────────────────────────────────",
		"first-one  2.0 µs   does the first",
		"                    thing",
		"second     10.6 µs  the second",
	})
	same(t, plain(t, 18, table), []string{
		"Name  first-one",
		"Time  2.0 µs",
		"What  does the",
		"      first thing",
		"──────────────────",
		"Name  second",
		"Time  10.6 µs",
		"What  the second",
	})
}

// A quote has a bar down its left, beside each of its rows.
func TestBlockquoteBar(t *testing.T) {
	got := plain(t, 20, `<blockquote class="pl-4">one two three four five six</blockquote>`)
	same(t, got, []string{"│ one two three four", "│ five six"})
}
