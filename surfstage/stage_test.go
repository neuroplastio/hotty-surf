package surfstage_test

import (
	"fmt"
	"strings"
	"testing"

	"github.com/a-h/templ"
	"neuroplast.io/hotty-go"

	"neuroplast.io/hotty-surf/surfstage"
	"neuroplast.io/hotty-surf/surftest"
)

// pages is an app of pages one swipes between, with an overview of them
// all, a sidebar whose divider is dragged, and a terminal in the first.
type pages struct {
	at       int
	overview bool
	camera   hotty.Camera
	side     float64
	order    []string
	term     bool
	clock    string
	paints   int
	refuse   bool
	heard    []surfstage.Taken
}

func newPages() *pages {
	return &pages{side: 80, order: []string{"a", "b"}, clock: "12:00", camera: hotty.Camera{K: 0.5}}
}

func text(format string, args ...any) templ.Component {
	return templ.Raw("<p>" + fmt.Sprintf(format, args...) + "</p>")
}

func (a *pages) page(i int) surfstage.Source {
	return surfstage.Source{Name: fmt.Sprintf("page%d", i), View: text("Page %d, %s", i, a.clock), W: 640, H: 384}
}

func (a *pages) one(f surfstage.Frame, i int, side float64) surfstage.Pose {
	return surfstage.Pose{Views: []surfstage.View{
		{ID: fmt.Sprintf("page%d", i), Source: a.page(i), At: hotty.Rect{X: side, W: f.W - side, H: f.H}},
	}}
}

func (a *pages) all(f surfstage.Frame) surfstage.Pose {
	p := surfstage.Pose{Camera: &a.camera}
	for i := range 3 {
		p.Views = append(p.Views, surfstage.View{ID: fmt.Sprintf("page%d", i), Source: a.page(i), World: true,
			At: hotty.Rect{X: float64(i) * 700, W: 640, H: 384}})
	}
	return p
}

func (a *pages) do(fn func()) func(surfstage.Taken) {
	return func(t surfstage.Taken) {
		a.heard = append(a.heard, t)
		if !a.refuse {
			fn()
		}
	}
}

func (a *pages) scene(f surfstage.Frame) surfstage.Scene {
	if a.overview {
		sc := surfstage.Scene{Pose: a.all(f), Place: "all"}
		for i := range sc.Views {
			to := a.one(f, i, a.side)
			sc.Views[i].Hit = &surfstage.Hit{Tap: &surfstage.Action{Name: fmt.Sprintf("open%d", i), To: &to, Label: "Open",
				Do: a.do(func() { a.at, a.overview = i, false })}}
		}
		return sc
	}
	sc := surfstage.Scene{Pose: a.one(f, a.at, a.side), Place: fmt.Sprintf("page/%d", a.at)}
	hit := &surfstage.Hit{}
	if a.at < 2 {
		to := a.one(f, a.at+1, a.side)
		to.Shift, to.Threshold = hotty.Vec2{X: -f.W}, 60
		hit.Left = &surfstage.Action{Name: "next", To: &to, Keys: []string{"arrow_right"}, Do: a.do(func() { a.at++ })}
	}
	sc.Views[0].Hit = hit
	if a.term && a.at == 0 {
		sc.Views[0].Grid = &surfstage.Grid{Name: "term", Col: 10, Row: 2, Cols: 40, Rows: 10, Paint: func() string { a.paints++; return "$ ls" }}
	}
	less, more := a.one(f, a.at, 40), a.one(f, a.at, 200)
	less.Distance, more.Distance = a.side-40, 200-a.side
	sc.Views = append(sc.Views, surfstage.View{ID: "divider", At: hotty.Rect{X: a.side - 4, W: 8, H: f.H},
		Hit: &surfstage.Hit{Resize: &surfstage.Resize{Name: "side", Less: &less, More: &more,
			Do: func(t surfstage.Taken) { a.side = min(max(a.side+t.Travel.X, 40), 200) }}}})
	for i, name := range a.order {
		sc.Views = append(sc.Views, surfstage.View{ID: "row-" + name, At: hotty.Rect{Y: float64(i) * 20, W: 70, H: 20},
			Source: surfstage.Source{Name: "row-" + name, View: text("Row %s", name)},
			Hit: &surfstage.Hit{
				Reorder: &surfstage.Action{Name: "row-" + name, Do: func(t surfstage.Taken) { a.order[0], a.order[1] = a.order[1], a.order[0] }},
				Tip:     []surfstage.View{{ID: "tip", Source: surfstage.Source{Name: "tip", View: text("Tip")}, At: hotty.Rect{X: 80, W: 50, H: 20}}},
			}})
	}
	all := a.all(f)
	sc.Reveal = &surfstage.Action{Name: "overview", To: &all, Keys: []string{"o"}, Do: a.do(func() { a.overview = true })}
	sc.Keys = []*surfstage.Action{{Name: "home", Keys: []string{"home"}, Do: func(surfstage.Taken) { a.at = 0 }}}
	return sc
}

func start(t *testing.T, a *pages, opts ...surftest.Option) (*surfstage.Stage, *surftest.StageRig) {
	t.Helper()
	st := surfstage.New("app", "p{color:red}", a.scene)
	return st, surftest.StartStage(t, st, opts...)
}

func want(t *testing.T, r *surftest.StageRig, text string) {
	t.Helper()
	if got := r.Text(); got != text {
		t.Fatalf("the stage shows\n%swant\n%s", got, text)
	}
}

const rows = "row-a: Row a\nrow-b: Row b\n"

// A swipe past the threshold takes its action, whose scene confirms the
// pose the host went to; a short one takes nothing.
func TestSwipe(t *testing.T) {
	a := newPages()
	_, r := start(t, a)
	want(t, r, "page0: Page 0, 12:00\n"+rows)
	if got := r.Drag("page0", hotty.Vec2{X: -59}, ""); got != "" || a.at != 0 {
		t.Fatalf("a short drag took %q", got)
	}
	if got := r.Drag("page0", hotty.Vec2{X: -60, Y: 3}, ""); got != "next" || a.at != 1 {
		t.Fatalf("the swipe took %q, at page %d", got, a.at)
	}
	want(t, r, "page1: Page 1, 12:00\n"+rows)
	if a.heard[0].Travel != (hotty.Vec2{X: -60, Y: 3}) || a.heard[0].Key != "" {
		t.Errorf("heard %+v", a.heard[0])
	}
	// The scene has rows the route did not show, so the host is not told
	// that it is where the route led.
	if p := r.Plan(); p.Ack != "" || p.Rev != 2 {
		t.Errorf("ack %q rev %d", p.Ack, p.Rev)
	}
}

// The scene an action's pose showed whole is confirmed, and one that is
// elsewhere is moved to.
func TestConfirms(t *testing.T) {
	a := newPages()
	_, r := start(t, a)
	r.Reveal()
	if p := r.Plan(); !a.overview || p.Ack != "overview" || p.Camera == nil || p.Camera.K != 0.5 {
		t.Fatalf("overview %v, plan %+v", a.overview, p)
	}
	// An app that declines still answers, and the host goes back.
	a = newPages()
	a.refuse = true
	_, r = start(t, a)
	for range 2 {
		r.Reveal()
		if p := r.Plan(); a.overview || p.Ack != "" {
			t.Fatalf("declined: overview %v, ack %q", a.overview, p.Ack)
		}
	}
	if p := r.Plan(); p.Rev != 3 {
		t.Errorf("rev %d after two answers", p.Rev)
	}
}

// A key takes an action as the gesture does, travelling as its pose says.
func TestKeys(t *testing.T) {
	a := newPages()
	_, r := start(t, a)
	if r.Key("x") {
		t.Error("the stage took a key no action has")
	}
	if !r.Key("arrow_right") || a.at != 1 || a.heard[0].Key != "arrow_right" {
		t.Fatalf("at page %d, heard %+v", a.at, a.heard)
	}
	if p := r.Plan(); p.Ack != "" || p.Shift != (hotty.Vec2{X: -720}) {
		t.Errorf("ack %q shift %v", p.Ack, p.Shift)
	}
	if !r.Key("home") || a.at != 0 {
		t.Errorf("home: at page %d", a.at)
	}
}

// What a source shows changes by a delta, with no new plan, and only plans
// take sources away, one after the last that showed them.
func TestSources(t *testing.T) {
	a := newPages()
	_, r := start(t, a)
	rev := r.Plan().Rev
	a.clock = "12:01"
	r.Update()
	want(t, r, "page0: Page 0, 12:01\n"+rows)
	if got := r.Plan().Rev; got != rev {
		t.Errorf("a source's change sent the plan %d", got)
	}
	if len(r.Find("page1", "p:text(Page 1, 12:01)")) != 1 {
		t.Error("the prepared page is out of date")
	}
	a.at = 2
	r.Update()
	if len(r.Find("page0", "p")) != 1 {
		t.Error("the page on its way out is gone")
	}
	a.side = 100
	r.Update()
	if len(r.Find("row-a", "p")) != 1 || len(r.Find("tip", "p")) != 1 {
		t.Error("a source in use is gone")
	}
}

// Sources no scene shows are dropped.
func TestDropsSources(t *testing.T) {
	n := 0
	at := hotty.Rect{W: 80, H: 40}
	st := surfstage.New("s", "", func(surfstage.Frame) surfstage.Scene {
		return surfstage.Scene{Pose: surfstage.Pose{Views: []surfstage.View{
			{ID: "v", At: at, Source: surfstage.Source{Name: fmt.Sprintf("n%d", n), View: text("%d", n)}}}}}
	})
	r := surftest.StartStage(t, st)
	for n = 1; n < 4; n++ {
		r.Update()
	}
	for i, there := range []int{0, 0, 1, 1} {
		if got := len(r.Find(fmt.Sprintf("n%d", i), "p")); got != there {
			t.Errorf("source %d: %d, want %d", i, got, there)
		}
	}
}

// A divider's drag is heard whole, and its two ends are its routes.
func TestResize(t *testing.T) {
	a := newPages()
	_, r := start(t, a)
	p := r.Plan()
	if l, m := p.Routes["sideL"], p.Routes["sideR"]; l.Distance == nil || *l.Distance != 40 || m.Distance == nil || *m.Distance != 120 {
		t.Errorf("routes %+v %+v", l, m)
	}
	if got := r.Drag("divider", hotty.Vec2{X: 30}, ""); got != "side" || a.side != 110 {
		t.Fatalf("took %q, side %g", got, a.side)
	}
	if v := r.Plan().Views[0]; v.R.X != 110 {
		t.Errorf("the page is at %g", v.R.X)
	}
}

func TestReorder(t *testing.T) {
	a := newPages()
	_, r := start(t, a)
	if got := r.Drag("row-a", hotty.Vec2{Y: 20}, "row-b"); got != "row-a" || a.order[0] != "b" {
		t.Fatalf("took %q, order %v", got, a.order)
	}
	want(t, r, "page0: Page 0, 12:00\nrow-b: Row b\nrow-a: Row a\n")
	if _, ok := r.Plan().Routes["tip.row-a"]; !ok {
		t.Error("the tip has no route")
	}
}

// The user's camera is the app's, and no plan is sent while it moves.
func TestCamera(t *testing.T) {
	a := newPages()
	a.overview = true
	_, r := start(t, a)
	r.Camera(hotty.Camera{X: 10, Y: 20, K: 0.25})
	if a.camera != (hotty.Camera{X: 10, Y: 20, K: 0.25}) {
		t.Fatalf("camera %+v", a.camera)
	}
	if got := r.Plan(); got.Rev != 1 {
		t.Errorf("a pan sent the plan %d", got.Rev)
	}
	r.Tap("page2")
	if a.overview || a.at != 2 {
		t.Errorf("overview %v at %d", a.overview, a.at)
	}
}

// A scene that follows the camera is sent once the camera rests, and what
// its sources show at once.
func TestCameraCulls(t *testing.T) {
	cam := hotty.Camera{K: 1}
	st := surfstage.New("s", "", func(surfstage.Frame) surfstage.Scene {
		p := surfstage.Pose{Camera: &cam, Views: []surfstage.View{
			{ID: "v", World: true, At: hotty.Rect{W: 80, H: 40}, Source: surfstage.Source{Name: "v", View: text("at %g", cam.X)}}}}
		if cam.X < 0 {
			p.Views = append(p.Views, surfstage.View{ID: "w", World: true, At: hotty.Rect{X: 100, W: 80, H: 40}, Source: surfstage.Source{Name: "w", View: text("far")}})
		}
		return surfstage.Scene{Pose: p}
	})
	r := surftest.StartStage(t, st)
	if err := st.Event(hotty.Event{Kind: hotty.EventCamera, Surface: "s", Rev: 1, Camera: &hotty.Camera{X: -5, K: 1}}); err != nil {
		t.Fatal(err)
	}
	if got := r.Text(); got != "v: at -5\n" {
		t.Errorf("while it moves: %q", got)
	}
	r.Update()
	want(t, r, "v: at -5\nw: far\n")
	if p := r.Plan(); p.Rev != 2 || p.Camera.X != -5 {
		t.Errorf("plan %d at %g", p.Rev, p.Camera.X)
	}
}

// A grid shows the terminal's cells where its scene has it, painted when it
// is placed, and gives its place to the source where it isn't live.
func TestGrid(t *testing.T) {
	a := newPages()
	a.term = true
	st, r := start(t, a)
	want(t, r, "page0: [app-term]\n"+rows)
	if a.paints != 1 {
		t.Errorf("painted %d times", a.paints)
	}
	if v := r.Plan().Views[0]; v.Src != "app-page0" || *v.R != (hotty.Rect{X: 90, Y: 36, W: 360, H: 180}) {
		t.Errorf("view %+v at %+v", v, v.R)
	}
	if v := r.Plan().Routes["overview"].Views[0]; v.Cells != "" {
		t.Errorf("a route shows cells: %+v", v)
	}
	st.Print("\x1b[3;11Hmore")
	r.Update()
	if a.paints != 1 || r.Plan().Rev != 1 {
		t.Errorf("a print painted %d times, plan %d", a.paints, r.Plan().Rev)
	}
	r.Drag("page0", hotty.Vec2{X: -90}, "")
	want(t, r, "page1: Page 1, 12:00\n"+rows)
	a.at = 0
	r.Update()
	if a.paints != 2 {
		t.Errorf("painted %d times once back", a.paints)
	}

	a = newPages()
	a.term = true
	_, r = start(t, a, surftest.NoCells())
	want(t, r, "page0: Page 0, 12:00\n"+rows)
	if a.paints != 0 {
		t.Error("a grid with no cells was painted")
	}
}

// The embedder hears where actions lead, and not where it went itself; the
// host hears no place.
func TestNavigation(t *testing.T) {
	a := newPages()
	st, r := start(t, a)
	var went []surfstage.Navigation
	st.OnNavigate(func(n surfstage.Navigation) { went = append(went, n) })
	if r.Visit("page/2") {
		t.Error("a stage with no OnVisit went somewhere")
	}
	st.OnVisit(func(place string) bool {
		_, err := fmt.Sscanf(place, "page/%d", &a.at)
		a.overview = a.overview && err != nil
		return err == nil
	})
	r.Key("arrow_right")
	r.Reveal()
	if !r.Visit("page/0") || a.at != 0 || a.overview || r.Visit("nowhere") {
		t.Fatalf("visit: at %d, overview %v", a.at, a.overview)
	}
	r.Drag("divider", hotty.Vec2{X: 5}, "")
	if got := fmt.Sprint(went); got != "[{page/0 page/1 next} {page/1 all overview}]" {
		t.Errorf("heard %s", got)
	}
	if s := fmt.Sprintf("%+v", r.Plan()); strings.Contains(s, "page/") {
		t.Errorf("a place is in the plan: %s", s)
	}
}

// An event of a plan that was replaced is about a scene that is gone.
func TestStaleEvents(t *testing.T) {
	a := newPages()
	st, r := start(t, a)
	a.side = 90
	r.Update()
	for _, e := range []hotty.Event{
		{Kind: hotty.EventMotion, Surface: "app", Target: "next", Rev: 1},
		{Kind: hotty.EventCamera, Surface: "app", Rev: 1, Camera: &hotty.Camera{X: 9, K: 1}},
		{Kind: hotty.EventMotion, Surface: "other", Target: "next", Rev: 2},
	} {
		if err := st.Event(e); err != nil || a.at != 0 || a.camera.X != 0 {
			t.Errorf("%s: at %d, camera %+v, %v", e.Kind, a.at, a.camera, err)
		}
	}
}

// What a scene gets wrong is an error that names it.
func TestSceneErrors(t *testing.T) {
	at := hotty.Rect{W: 10, H: 10}
	src := surfstage.Source{Name: "x", View: text("x")}
	for name, c := range map[string]struct {
		view surfstage.View
		want string
	}{
		"a bad source name":   {surfstage.View{ID: "v", At: at, Source: surfstage.Source{Name: "a b", View: text("")}}, `"a b"`},
		"a source of no size": {surfstage.View{ID: "v", Source: src}, `"x" has no size`},
		"a drag to nowhere":   {surfstage.View{ID: "v", At: at, Hit: &surfstage.Hit{Left: &surfstage.Action{Name: "go"}}}, `"go"`},
		"no action name":      {surfstage.View{ID: "v", At: at, Hit: &surfstage.Hit{Tap: &surfstage.Action{}}}, "no Name"},
	} {
		st := surfstage.New("s", "", func(surfstage.Frame) surfstage.Scene {
			return surfstage.Scene{Pose: surfstage.Pose{Views: []surfstage.View{c.view}}}
		})
		st.Attach(&strings.Builder{}, hotty.Caps{Features: []string{hotty.FeatureMotion}})
		if err := st.Resize(80, 24); err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

// A refused delta sends the source again, and a refused plan is an error.
func TestReply(t *testing.T) {
	a := newPages()
	st, _ := start(t, a)
	if err := st.Reply(hotty.Reply{Re: "delta", Surface: "app-page0", Code: hotty.ENOTARGET}); err != nil {
		t.Error(err)
	}
	if err := st.Reply(hotty.Reply{Re: "place", Surface: "app", Code: hotty.EINVAL}); err == nil {
		t.Error("a refused plan is no error")
	}
	if err := st.Reply(hotty.Reply{Re: "place", Surface: "other", Code: hotty.EINVAL}); err != nil {
		t.Errorf("another surface's refusal: %v", err)
	}
}

// Close takes everything off the host, and Attach starts anew.
func TestClose(t *testing.T) {
	a := newPages()
	a.term = true
	st, r := start(t, a)
	if err := st.Close(); err != nil {
		t.Fatal(err)
	}
	if got := r.Text(); got != "" || len(r.Find("page0", "p")) != 0 {
		t.Errorf("after Close the host shows %q", got)
	}
	r.Resize(100, 30)
	want(t, r, "page0: [app-term]\n"+rows)
}

// A host that stops moving stages is left with nothing of this one, and the
// driver goes on with its Surface.
func TestHostStopsMoving(t *testing.T) {
	a := newPages()
	a.term = true
	st, r := start(t, a)
	if err := st.Event(hotty.Event{Kind: hotty.EventCaps, Changed: &hotty.Caps{
		Features: []string{hotty.FeatureFeedback}, Raw: []byte("\x81\xa8features\x91\xa8feedback"),
	}}); err != nil {
		t.Fatal(err)
	}
	if got := r.Text(); st.Moves() || got != "" {
		t.Errorf("moves %v, the host shows %q", st.Moves(), got)
	}
}

// On a host that moves nothing the scene is an ordinary surface: a drag
// takes its action at its end, and a key and a tap theirs.
func TestPlain(t *testing.T) {
	a := newPages()
	a.term = true
	st := surfstage.New("app", "", a.scene)
	if st.Attach(nil, hotty.Caps{V: "0.12", Features: []string{hotty.FeatureFeedback}}) || st.Moves() {
		t.Fatal("a stage on a host without motion")
	}
	var went []surfstage.Navigation
	st.OnNavigate(func(n surfstage.Navigation) { went = append(went, n) })
	r := surftest.Start(t, st.Surface(), surftest.Feedback())
	if len(r.Find("p:text(Page 0, 12:00)")) != 1 || len(r.Find("p:text(Page 1, 12:00)")) != 0 {
		t.Fatalf("shows %s", r.HTML())
	}
	r.Release("#app-page0", hotty.Vec2{X: -20}, hotty.Vec2{}, "")
	if a.at != 0 {
		t.Error("a short drag took its action")
	}
	r.Release("#app-page0", hotty.Vec2{X: -80}, hotty.Vec2{}, "")
	if a.at != 1 || len(r.Find("p:text(Page 1, 12:00)")) != 1 {
		t.Fatalf("at %d: %s", a.at, r.HTML())
	}
	r.Release("#app-divider", hotty.Vec2{X: 20}, hotty.Vec2{}, "")
	if a.side != 100 {
		t.Errorf("side %g", a.side)
	}
	r.Drag("#app-row-a", "#app-row-b")
	if a.order[0] != "b" {
		t.Errorf("order %v", a.order)
	}
	if !r.Key("o") || !a.overview {
		t.Fatal("the overview's key did nothing")
	}
	r.Click("#app-page2")
	if a.overview || a.at != 2 {
		t.Errorf("overview %v at %d", a.overview, a.at)
	}
	if got := fmt.Sprint(went); got != "[{page/0 page/1 next} {page/1 all overview} {all page/2 open2}]" {
		t.Errorf("heard %s", got)
	}
}

// The ordinary surface's camera follows a drag and the wheel.
func TestPlainCamera(t *testing.T) {
	a := newPages()
	a.overview = true
	st := surfstage.New("app", "", a.scene)
	r := surftest.Start(t, st.Surface())
	r.Release("#app-scene", hotty.Vec2{X: 30, Y: 10}, hotty.Vec2{}, "")
	r.Wheel("#app-scene", 5, 10)
	if a.camera != (hotty.Camera{X: 25, Y: 0, K: 0.5}) {
		t.Errorf("camera %+v", a.camera)
	}
	if h := r.HTML(); !strings.Contains(h, "left:25px;top:0px;width:320px;height:192px") || !strings.Contains(h, "transform:scale(0.5,0.5)") {
		t.Errorf("the first page is not where the camera has it: %s", h)
	}
}
