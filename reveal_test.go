package surf_test

import (
	"context"
	"fmt"
	"io"
	"strings"
	"testing"

	"github.com/a-h/templ"
	"neuroplast.io/hotty-go"

	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/surftui"
)

// A log that follows its newest line: Reveal while it follows, View on the
// newest line to hear the reader scroll back, and following again once
// the reader comes back to the end. The cells host lays it out, scrolls
// it and reports what is in view.
func TestRevealFollowsUntilTheReaderScrollsBack(t *testing.T) {
	lines, follow := []string{"l1", "l2", "l3", "l4", "l5"}, true
	var heard []bool
	v := templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		io.WriteString(w, `<div><div id="log" style="overflow-y:auto;max-height:3rem">`)
		for i, l := range lines {
			id := fmt.Sprintf("line-%d", i)
			var a templ.Attributes
			if i == len(lines)-1 {
				a = surf.On(ctx, id, surf.View(func(in bool) { heard, follow = append(heard, in), in }))
				if follow {
					surf.Reveal(ctx, id, surf.AlignEnd)
				}
			} else {
				a = surf.On(ctx, id)
			}
			io.WriteString(w, "<p")
			attrs(w, a)
			fmt.Fprintf(w, ">%s</p>", l)
		}
		_, err := io.WriteString(w, `</div></div>`)
		return err
	})
	s := surf.New("t", v, "")
	var faults []string
	s.OnFault(func(f string) { faults = append(faults, f) })
	screen := surftui.New(10, 4, func(e hotty.Event) { s.Event(e) })
	s.Attach(screen, hotty.Caps{})
	doc, err := s.Document()
	if err != nil {
		t.Fatal(err)
	}
	screen.Write([]byte(hotty.Doc(s.Name(), doc)))
	shown := func() string {
		var out []string
		for _, l := range screen.Lines() {
			if l = strings.TrimSpace(l); l != "" {
				out = append(out, l)
			}
		}
		return strings.Join(out, " ")
	}
	if got := shown(); got != "l1 l2 l3" {
		t.Fatalf("the document: %q", got)
	}
	// A document carries no reveal: the next Update's delta does.
	select {
	case <-s.Pending():
	default:
		t.Fatal("a document that asks for a reveal asks for an Update")
	}
	s.Update()
	if got := shown(); got != "l3 l4 l5" {
		t.Fatalf("revealed at the end: %q", got)
	}
	lines = append(lines, "l6")
	s.Update()
	if got := shown(); got != "l4 l5 l6" {
		t.Fatalf("following: %q", got)
	}
	if !follow || len(heard) == 0 || !heard[len(heard)-1] {
		t.Fatalf("the newest line in view: follow %v, heard %v", follow, heard)
	}
	// The reader scrolls back: the newest line leaves view, and the log
	// stops following.
	screen.Wheel(1, 1, -2)
	if got := shown(); got != "l2 l3 l4" {
		t.Fatalf("scrolled back: %q", got)
	}
	if follow {
		t.Fatalf("scrolled back, still following: heard %v", heard)
	}
	lines = append(lines, "l7")
	s.Update()
	if got := shown(); got != "l2 l3 l4" {
		t.Fatalf("not following, the log moved: %q", got)
	}
	// Back at the end, it follows again.
	screen.Wheel(1, 1, 10)
	if got := shown(); got != "l5 l6 l7" || !follow {
		t.Fatalf("back at the end: %q, follow %v", got, follow)
	}
	lines = append(lines, "l8")
	s.Update()
	if got := shown(); got != "l6 l7 l8" {
		t.Fatalf("following again: %q", got)
	}
	if len(faults) > 0 {
		t.Fatalf("faults: %q", faults)
	}
}

// Start puts the element's top at the top of the box that scrolls.
func TestRevealStart(t *testing.T) {
	at := ""
	v := templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		io.WriteString(w, `<div><div style="overflow-y:auto;max-height:2rem">`)
		for i := range 6 {
			fmt.Fprintf(w, `<p id="p%d">p%d</p>`, i, i)
		}
		if at != "" {
			surf.Reveal(ctx, at, surf.AlignStart)
		}
		_, err := io.WriteString(w, `</div></div>`)
		return err
	})
	s := surf.New("t", v, "")
	screen := surftui.New(10, 3, func(e hotty.Event) { s.Event(e) })
	s.Attach(screen, hotty.Caps{})
	doc, err := s.Document()
	if err != nil {
		t.Fatal(err)
	}
	screen.Write([]byte(hotty.Doc(s.Name(), doc)))
	at = "p2"
	s.Update()
	if got := strings.TrimSpace(screen.Lines()[0]); got != "p2" {
		t.Fatalf("top row %q, want p2", got)
	}
}
