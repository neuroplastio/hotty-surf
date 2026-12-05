package toast

import (
	"strings"
	"testing"

	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/surftest"
)

func drag(start, end bool, x, col int) surf.DragEvent {
	return surf.DragEvent{Start: start, End: end, Drag: hotty.Drag{X: x, HasX: true, Col: col}}
}

func TestSwipeClosesPastTheMark(t *testing.T) {
	st := &State{}
	closed, clicked := 0, 0
	st.Show(Toast{ID: "a", Duration: -1, OnClose: func() { closed++ }, OnClick: func() { clicked++ }})
	tt := st.toasts[0]
	f := st.swipeDrag(tt)

	f(drag(true, false, 5, 10))
	f(drag(false, false, 9, 14))
	if tt.swipe != 4 {
		t.Fatalf("swipe = %d, want 4 cells", tt.swipe)
	}
	f(drag(false, true, 10, 15))
	if closed != 0 || tt.swipe != 0 {
		t.Fatalf("short swipe: closed %d, swipe %d; want it back", closed, tt.swipe)
	}
	st.click(tt)
	if clicked != 0 {
		t.Fatal("a swipe's release clicked the body")
	}
	st.click(tt)
	if clicked != 1 {
		t.Fatal("a click after a swipe did nothing")
	}

	f(drag(true, false, 12, 30))
	f(drag(false, true, 3, 21))
	if closed != 1 {
		t.Fatalf("swipe past the mark: closed %d, want 1", closed)
	}
}

func TestSwipeCutGoesBack(t *testing.T) {
	st := &State{}
	closed := 0
	st.Show(Toast{ID: "a", Duration: -1, OnClose: func() { closed++ }})
	tt := st.toasts[0]
	f := st.swipeDrag(tt)
	f(drag(true, false, 0, 0))
	e := drag(false, true, 19, 30)
	e.Cut = true
	f(e)
	if closed != 0 || tt.swipe != 0 {
		t.Fatalf("cut swipe: closed %d, swipe %d", closed, tt.swipe)
	}
}

func TestSwipeWithoutOnCloseHides(t *testing.T) {
	st := &State{}
	st.Show(Toast{ID: "a", Duration: -1})
	tt := st.toasts[0]
	f := st.swipeDrag(tt)
	f(drag(true, false, 19, 40))
	f(drag(false, true, 2, 20))
	if len(st.toasts) != 0 && !tt.hidden {
		t.Fatal("a swiped toast with no OnClose stayed")
	}
}

// Under a host that moves the swipe, the toast writes dismiss and the
// wheel's moves, and its close hears where the host threw it.
func TestSwipeOnTheHost(t *testing.T) {
	st := &State{}
	closed := 0
	st.Show(Toast{ID: "a", Title: "Saved", Duration: -1, OnClose: func() { closed++ }})
	r := surftest.Start(t, surf.New("toast", View(st, Props{}), ""), surftest.Feedback())
	h := r.HTML()
	if !strings.Contains(h, `data-release="dismiss(x 40%)"`) || !strings.Contains(h, `data-wheel="move"`) || strings.Contains(h, "data-steps") {
		t.Fatalf("markup %s", h)
	}
	r.Release("#toast-1", hotty.Vec2{X: 30}, hotty.Vec2{}, "back")
	r.WheelEnd("#toast-1", hotty.Vec2{X: 20}, "back")
	if closed != 0 {
		t.Fatal("a swipe that went back closed the toast")
	}
	r.Release("#toast-1", hotty.Vec2{X: -200}, hotty.Vec2{X: -1}, "left")
	r.WheelEnd("#toast-1", hotty.Vec2{X: 180}, "right")
	if closed != 2 {
		t.Fatalf("closed %d, want 2: a throw and a touchpad's swipe", closed)
	}
}

func TestSwipeByTheProgramWithoutFeedback(t *testing.T) {
	st := &State{}
	st.Show(Toast{ID: "a", Title: "Saved", Duration: -1})
	r := surftest.Start(t, surf.New("toast", View(st, Props{}), ""))
	if h := r.HTML(); strings.Contains(h, "data-release") || !strings.Contains(h, `data-steps="20"`) {
		t.Fatalf("markup %s", h)
	}
}

// A toast the host threw off a side, with no OnClose, stays off it in the
// answer that hides it, while it fades.
func TestThrownStaysOff(t *testing.T) {
	st := &State{}
	st.Show(Toast{ID: "a", Title: "Saved", Duration: -1})
	r := surftest.Start(t, surf.New("toast", View(st, Props{}), ""), surftest.Feedback())
	r.Release("#toast-1", hotty.Vec2{X: 200}, hotty.Vec2{X: 1}, "right")
	if h := r.HTML(); !strings.Contains(h, `data-gone="right"`) || !strings.Contains(h, `aria-hidden="true"`) {
		t.Fatalf("markup %s", h)
	}
}
