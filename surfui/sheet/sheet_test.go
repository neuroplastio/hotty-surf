package sheet

import (
	"strings"
	"testing"

	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/surftest"
	"neuroplast.io/hotty-surf/surfui"
)

func props(f surfui.Feedback, heard *[]string) Props {
	return Props{ID: "sh", Height: 480, Feedback: f,
		Detents:   []Detent{{"peek", 92}, {"half", 240}, {"full", 452}},
		OnHeading: func(n string) { *heard = append(*heard, "heading "+n) },
		OnRest:    func(n string) { *heard = append(*heard, "rest "+n) }}
}

func TestNotches(t *testing.T) {
	var heard []string
	if got := notches(props(0, &heard)); got != "notches(y --sheet-top: 388, 240, 28)" {
		t.Fatal(got)
	}
}

func TestDeltasHeadAndRest(t *testing.T) {
	var heard []string
	p := props(surfui.FeedbackDeltas, &heard)
	st := &State{}
	f := st.drag(p)
	f(surf.DragEvent{Start: true, Drag: hotty.Drag{Y: 400}})
	f(surf.DragEvent{Drag: hotty.Drag{Y: 240}})
	f(surf.DragEvent{Drag: hotty.Drag{Y: 40}})
	f(surf.DragEvent{End: true, Drag: hotty.Drag{Y: 40}})
	if strings.Join(heard, ",") != "heading half,heading full,rest full" || st.At(p) != "full" {
		t.Fatalf("heard %v, at %s", heard, st.At(p))
	}
}

func TestReleaseHeadsAndRests(t *testing.T) {
	var heard []string
	p := props(surfui.FeedbackRelease, &heard)
	st := &State{}
	st.heard(p)(surf.HeadingEvent{Heading: hotty.Heading{To: "28"}})
	st.release(p)(surf.DragEvent{End: true, Drag: hotty.Drag{To: "240"}})
	if strings.Join(heard, ",") != "heading full,rest half" || st.At(p) != "half" {
		t.Fatalf("heard %v, at %s", heard, st.At(p))
	}
}

func TestMarkup(t *testing.T) {
	for _, c := range []struct {
		f    surfui.Feedback
		want string
	}{
		{surfui.FeedbackDeltas, `data-steps="0 480"`},
		{surfui.FeedbackRelease, `data-on="drag heading" id="sh" data-release="notches(y --sheet-top: 388, 240, 28)"`},
	} {
		var heard []string
		r := surftest.Start(t, surf.New("sheet", View(&State{}, props(c.f, &heard)), CSS()))
		if h := r.HTML(); !strings.Contains(h, c.want) {
			t.Errorf("%v: no %s in %s", c.f, c.want, h)
		}
	}
}
