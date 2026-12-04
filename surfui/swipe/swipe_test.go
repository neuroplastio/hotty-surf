package swipe

import (
	"strings"
	"testing"

	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/surftest"
	"neuroplast.io/hotty-surf/surfui"
)

func props(f surfui.Feedback, swiped *[]string, keep bool) Props {
	return Props{ID: "s", Feedback: f, Items: []Item{{ID: "a", Title: "A"}, {ID: "b", Title: "B"}},
		OnSwipe: func(id, to string) bool { *swiped = append(*swiped, id+" "+to); return keep }}
}

func TestDeltasFollowAndThrow(t *testing.T) {
	var swiped []string
	st := &State{}
	p := props(surfui.FeedbackDeltas, &swiped, true)
	View(st, p)
	f := st.drag(p, "a")
	f(surf.DragEvent{Start: true, Drag: hotty.Drag{X: 500, HasX: true}})
	f(surf.DragEvent{Drag: hotty.Drag{X: 700, HasX: true}})
	if got := string(st.style("a")); got != "--swipe-at:0.200" {
		t.Fatalf("style %q", got)
	}
	f(surf.DragEvent{End: true, Drag: hotty.Drag{X: 750, HasX: true}})
	if len(swiped) != 0 || st.style("a") != "" {
		t.Fatalf("short of the mark: swiped %v, style %q", swiped, st.style("a"))
	}
	f(surf.DragEvent{Start: true, Drag: hotty.Drag{X: 500, HasX: true}})
	f(surf.DragEvent{End: true, Drag: hotty.Drag{X: 50, HasX: true}})
	if strings.Join(swiped, ",") != "a left" {
		t.Fatalf("swiped %v", swiped)
	}
}

func TestReleaseHearsTo(t *testing.T) {
	var swiped []string
	st := &State{}
	p := props(surfui.FeedbackRelease, &swiped, false)
	f := st.release(p, "b")
	f(surf.DragEvent{End: true, Drag: hotty.Drag{To: "start"}})
	f(surf.DragEvent{End: true, Drag: hotty.Drag{To: "right"}})
	if strings.Join(swiped, ",") != "b right" {
		t.Fatalf("swiped %v", swiped)
	}
}

func TestWheelEndHearsTo(t *testing.T) {
	var swiped []string
	st := &State{}
	p := props(surfui.FeedbackRelease, &swiped, true)
	f := st.wheeled(p, "a")
	f(surf.WheelEvent{Wheel: hotty.Wheel{DX: -40, Precise: true}})
	f(surf.WheelEvent{End: true, To: "start"})
	f(surf.WheelEvent{End: true, To: "left"})
	if strings.Join(swiped, ",") != "a left" {
		t.Fatalf("swiped %v", swiped)
	}
}

func TestMarkup(t *testing.T) {
	for _, c := range []struct {
		f    surfui.Feedback
		want string
	}{
		{surfui.FeedbackDeltas, `data-steps="1000"`},
		{surfui.FeedbackRelease, `data-on="drag wheel" id="a" data-release="dismiss(x 40%)" data-wheel="move"`},
	} {
		var swiped []string
		r := surftest.Start(t, surf.New("swipe", View(&State{}, props(c.f, &swiped, true)), CSS()))
		if h := r.HTML(); !strings.Contains(h, c.want) {
			t.Errorf("%v: no %s in %s", c.f, c.want, h)
		}
	}
}

func TestClose(t *testing.T) {
	var swiped []string
	st := &State{}
	p := props(surfui.FeedbackRelease, &swiped, false)
	p.Close = true
	View(st, p)
	st.swiped(p, "a", "close")
	if strings.Join(swiped, ",") != "a close" {
		t.Fatalf("swiped %v", swiped)
	}
}
