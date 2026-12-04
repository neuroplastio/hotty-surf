package host_test

import (
	"context"
	"fmt"
	"io"
	"testing"

	"github.com/a-h/templ"
	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-go/hottytest"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/internal/core/input"
	"neuroplast.io/hotty-surf/surfui/internal/host"
)

// A compiled instance that asked whether the host moves what is dragged
// renders again when a caps change turns the feature on: the kit's
// components choose their markup by it.
func TestCompiledFollowsTheFeature(t *testing.T) {
	h := hottytest.New(t, hottytest.Size(20, 4))
	var in input.Reader
	c := surf.Compile(func(struct{}) templ.Component {
		return templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
			_, err := fmt.Fprintf(w, "<p id=\"p\" data-feedback=\"%v\">x</p>", host.Feedback(ctx))
			return err
		})
	})
	s := surf.New("t", c.With("p", struct{}{}), "")
	s.OnFault(func(f string) { t.Error(f) })
	settle := func() {
		t.Helper()
		for h.Buffered() > 0 {
			buf := make([]byte, h.Buffered())
			n, _ := h.Read(buf)
			if err := in.Feed(buf[:n], input.Handlers{Event: s.Event, Reply: func(hotty.Reply) error { return nil }}); err != nil {
				t.Fatal(err)
			}
		}
	}
	send := func(cmd string) {
		t.Helper()
		if _, err := h.Write([]byte(cmd)); err != nil {
			t.Fatal(err)
		}
		settle()
	}
	caps := hottytest.DefaultCaps()
	s.Attach(h, caps)
	send(hotty.Encode(hotty.Control{{K: "a", V: "q"}, {K: "n", V: "1"}, {K: "v", V: caps.V}}, nil))
	doc, err := s.Document()
	if err != nil {
		t.Fatal(err)
	}
	send(hotty.Doc("t", doc))
	send(hotty.Place("t", hotty.Placement{Cols: 20, Rows: 4}))
	got := func() string { v, _ := h.Surface("t").Attr("p", "data-feedback"); return v }
	if v := got(); v != "false" {
		t.Fatalf("data-feedback %q before the feature: %s", v, h.Surface("t").HTML())
	}
	h.Change(func(c *hotty.Caps) { c.Features = append(c.Features, hotty.FeatureFeedback) })
	settle()
	if v := got(); v != "true" {
		t.Fatalf("data-feedback %q after the caps change", v)
	}
}
