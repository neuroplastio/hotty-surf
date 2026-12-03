package toast

import (
	"testing"

	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-surf"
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
