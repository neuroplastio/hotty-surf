package surftui

import (
	"context"
	"io"
	"strconv"
	"strings"
	"testing"

	"github.com/a-h/templ"

	"neuroplast.io/hotty-surf/surfui"
	"neuroplast.io/hotty-surf/surfui/slider"
)

// TestSliderPressAfterReplay: a press on a slider's track is measured on
// the track, also when the slider was not laid out again but replayed (a
// render that changed something else): the track is part of what is
// replayed. It was not, and the press was measured across the row the
// slider grows to, landing left of where it was aimed until a press
// changed the slider and it was laid out anew.
func TestSliderPressAfterReplay(t *testing.T) {
	value, tick := 0.0, 0
	view := templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		if _, err := io.WriteString(w, `<main class="flex flex-col"><p>tick `+strconv.Itoa(tick)+`</p><div class="flex"><span>Speed</span><div class="flex-1">`); err != nil {
			return err
		}
		if err := slider.View(slider.Props{ID: "speed", Min: 0, Max: 40, Step: 1, Value: value, OnChange: func(v float64) { value = v }}).Render(ctx, w); err != nil {
			return err
		}
		_, err := io.WriteString(w, `</div></div></main>`)
		return err
	})
	o := newOnScreen(t, "v", surfui.InMode(surfui.ModeTUI, view), "", 100, 6, false)
	o.document(t)
	update := func() {
		for {
			select {
			case <-o.s.Pending():
				if err := o.s.Update(); err != nil {
					t.Fatal(err)
				}
			default:
				return
			}
		}
	}
	track := func() (row, from, to int) {
		for y, l := range o.c.Lines() {
			l = sgrRE.ReplaceAllString(l, "")
			from, to = -1, -1
			for x, r := range []rune(l) {
				if r == '━' || r == '⎯' || r == '■' {
					if from < 0 {
						from = x
					}
					to = x
				}
			}
			if from >= 0 {
				return y, from, to
			}
		}
		t.Fatalf("no track:\n%s", strings.Join(o.c.Lines(), "\n"))
		return
	}
	track()
	// A render that changes something else: the slider is replayed.
	o.s.Do(func() { tick++ })
	update()
	row, from, to := track()
	x := from + (to-from)*3/4
	o.c.Press(x, row, 0, 0)
	update()
	o.c.Release(x, row, 0)
	update()
	if want := float64(30); value != want {
		t.Errorf("a press at 3/4 of the track (cell %d of %d–%d) set %v, want %v", x, from, to, value, want)
	}
}
