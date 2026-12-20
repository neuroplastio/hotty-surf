package surfstage_test

import (
	"fmt"
	"testing"

	"github.com/a-h/templ"
	"neuroplast.io/hotty-go"

	"neuroplast.io/hotty-surf/surfstage"
	"neuroplast.io/hotty-surf/surftest"
)

// book is an app of three pages, one at a time.
type book struct{ at int }

// pose is the page n, filling the stage: the scene at rest, and where a
// swipe to it leads.
func (a *book) pose(f surfstage.Frame, n int) surfstage.Pose {
	name := fmt.Sprintf("page%d", n)
	return surfstage.Pose{Views: []surfstage.View{{
		ID:     name,
		Source: surfstage.Source{Name: name, View: templ.Raw("<p>Page " + fmt.Sprint(n) + "</p>")},
		At:     hotty.Rect{W: f.W, H: f.H},
	}}}
}

// turn is the action that leads to the page n, nil where there is none.
func (a *book) turn(f surfstage.Frame, n int, travel float64, key string) *surfstage.Action {
	if n < 1 || n > 3 {
		return nil
	}
	to := a.pose(f, n)
	to.Shift = hotty.Vec2{X: travel}
	return &surfstage.Action{Name: fmt.Sprintf("turn.%d", n), To: &to, Keys: []string{key},
		Do: func(surfstage.Taken) { a.at = n }}
}

func (a *book) scene(f surfstage.Frame) surfstage.Scene {
	sc := surfstage.Scene{Place: fmt.Sprint(a.at), Pose: a.pose(f, a.at)}
	sc.Views[0].Hit = &surfstage.Hit{
		Left:  a.turn(f, a.at+1, -f.W, "arrow_right"),
		Right: a.turn(f, a.at-1, f.W, "arrow_left"),
	}
	return sc
}

// An app of pages turned by a swipe, which surfapp.RunStage runs in a
// terminal and surftest.StartStage in a test.
func TestExamplePages(t *testing.T) {
	a := &book{at: 1}
	st := surfstage.New("pages", "", a.scene)
	var went []string
	st.OnNavigate(func(n surfstage.Navigation) { went = append(went, n.From+">"+n.To) })
	r := surftest.StartStage(t, st)
	r.Drag("page1", hotty.Vec2{X: -300}, "")
	r.Key("arrow_right")
	if got := fmt.Sprint(went); a.at != 3 || got != "[1>2 2>3]" {
		t.Errorf("at %d, went %s", a.at, got)
	}
}
