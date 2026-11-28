package surftui_test

import (
	"slices"
	"strings"
	"testing"

	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-surf/surftui"
)

// The Screen reports what asks to be told it is in view, once a draw lays
// it out and again when a scroll changes it; a document where nothing
// asks gets no report.
func TestViewReports(t *testing.T) {
	var got []string
	s := surftui.New(20, 4, func(e hotty.Event) {
		if e.Kind != hotty.EventView {
			return
		}
		var ids []string
		for id := range e.View.Areas {
			ids = append(ids, id)
		}
		slices.Sort(ids)
		end := ""
		if e.View.AtEnd {
			end = " end"
		}
		got = append(got, strings.Join(ids, ",")+end)
	})
	s.Write([]byte(hotty.Doc("t", scrollDoc(6))))
	s.Lines()
	if len(got) != 0 {
		t.Fatalf("no element asks, yet: %q", got)
	}
	doc := strings.ReplaceAll(scrollDoc(6), `<div id="item-1">`, `<div id="item-1" data-on="view">`)
	doc = strings.ReplaceAll(doc, `<div id="item-6">`, `<div id="item-6" data-on="view">`)
	s.Write([]byte(hotty.Doc("t", doc)))
	s.Lines()
	s.Lines()
	s.Wheel(1, 1, 5)
	s.Lines()
	if want := []string{"item-1 end", "item-6 end"}; !slices.Equal(got, want) {
		t.Fatalf("reports %q, want %q", got, want)
	}
}
