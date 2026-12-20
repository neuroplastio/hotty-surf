//go:build js

package surfapp

import (
	"context"
	"errors"
	"io"
	"sync"
	"syscall/js"
	"time"

	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-surf"

	"neuroplast.io/hotty-surf/internal/core/input"
	"neuroplast.io/hotty-surf/internal/core/rt"
	"neuroplast.io/hotty-surf/surfstage"
)

// The page's side, which `hotty-surf build -wasm` writes: xterm.js with
// xterm-addon-hotty, which is always a host. Before the app starts, the
// page sets globalThis.hottySurf to an object with:
//
//	write(bytes)   what the app sends the terminal (a Uint8Array)
//	cols, rows     the terminal's size
//	caps           the addon's capabilities, as a query's reply has them (optional)
//
// and the app sets on it:
//
//	input(bytes)       what the terminal sends the app
//	resize(cols, rows) the terminal's new size
//	quit()             ends the app, as ctrl+q does
//	visit(place)       takes a stage to a place, as the browser's Back does
//
// For a stage (RunStage), the page may also set navigated(to, from, action),
// which hears each action that led to another place.
//
// The bytes are the terminal stream's, both ways.

// app runs s in the page's terminal, or st, whose surface s then is, where
// the page's host moves stages.
func app(ctx context.Context, s *surf.Surface, st *surfstage.Stage) error {
	page := js.Global().Get("hottySurf")
	if page.Type() != js.TypeObject {
		return errors.New("run: no globalThis.hottySurf (the page's glue) to run in")
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	var (
		mu     sync.Mutex
		queued [][]byte
	)
	wake := make(chan struct{}, 1)
	ping := func() {
		select {
		case wake <- struct{}{}:
		default:
		}
	}
	size := make(chan [2]int, 1)
	in := js.FuncOf(func(_ js.Value, a []js.Value) any {
		p := make([]byte, a[0].Get("length").Int())
		js.CopyBytesToGo(p, a[0])
		mu.Lock()
		queued = append(queued, p)
		mu.Unlock()
		ping()
		return nil
	})
	defer in.Release()
	resize := js.FuncOf(func(_ js.Value, a []js.Value) any {
		select {
		case <-size:
		default:
		}
		size <- [2]int{a[0].Int(), a[1].Int()}
		return nil
	})
	defer resize.Release()
	quit := js.FuncOf(func(js.Value, []js.Value) any { cancel(); return nil })
	defer quit.Release()
	page.Set("input", in)
	page.Set("resize", resize)
	page.Set("quit", quit)

	out := writer{page.Get("write")}
	var caps hotty.Caps
	if c := page.Get("caps"); c.Type() == js.TypeObject {
		caps = capsOf(c)
	}
	if st != nil {
		st.OnNavigate(func(n surfstage.Navigation) {
			if fn := page.Get("navigated"); fn.Type() == js.TypeFunction {
				fn.Invoke(n.To, n.From, n.Action)
			}
		})
		visit := js.FuncOf(func(_ js.Value, a []js.Value) any {
			if len(a) == 1 && a[0].Type() == js.TypeString {
				place := a[0].String()
				st.Do(func() { st.Visit(place) })
			}
			return nil
		})
		defer visit.Release()
		page.Set("visit", visit)
		read := func() [][]byte {
			mu.Lock()
			defer mu.Unlock()
			q := queued
			queued = nil
			return q
		}
		found, err := detect(ctx, out, read, wake)
		if err != nil {
			return err
		}
		if st.Attach(out, found) {
			quit, err := stage(ctx, page, st, size, read, wake)
			if quit || err != nil {
				return err
			}
		}
	}
	name := s.Name()
	s.Attach(out, caps)
	place := func(cols, rows int) error {
		_, err := out.Write([]byte(hotty.PlaceAt(name, 0, 0, hotty.Placement{Cols: cols, Rows: rows, Press: hotty.On, Hover: hotty.On})))
		if err == nil {
			didPlace(s, cols, rows)
		}
		return err
	}
	show := func() error {
		doc, err := s.Document()
		if err != nil {
			return err
		}
		_, err = out.Write([]byte(hotty.Doc(name, doc, hotty.Scroll(hotty.ScrollVertical|hotty.ScrollHorizontal))))
		return err
	}
	if rt.Peek.Tree(s) != nil {
		// It took over a build before's surface (hotty-surf serve): the
		// terminal still has it, so the first frame is a delta.
		if err := s.Update(); err != nil {
			return err
		}
	} else if err := show(); err != nil {
		return err
	}
	if err := place(page.Get("cols").Int(), page.Get("rows").Int()); err != nil {
		return err
	}
	var r input.Reader
	quitting := false
	h := input.Handlers{
		Event: s.Event,
		Reply: func(r hotty.Reply) error {
			// The page refused a delta: what it has is no longer what the
			// surface thinks, so it gets the document, as in a terminal.
			if !r.OK && r.Surface == name && r.Re == "delta" {
				return show()
			}
			return nil
		},
		Key: func(k string) error {
			taken, err := s.Key(k)
			if err == nil && !taken && quits(k) {
				quitting = true
			}
			return err
		},
	}
	for {
		select {
		case <-ctx.Done():
			return nil
		case <-s.Pending():
			if err := s.Update(); err != nil {
				return err
			}
		case z := <-size:
			if err := place(z[0], z[1]); err != nil {
				return err
			}
		case <-wake:
			mu.Lock()
			q := queued
			queued = nil
			mu.Unlock()
			for _, p := range q {
				if err := r.Feed(p, h); err != nil {
					return err
				}
			}
			if quitting {
				return nil
			}
		}
	}
}

// detect asks the page's host what it is: a session has stages only once
// the program asked for the version that has them (SPEC §4). It is the zero
// Caps for a host that doesn't answer.
func detect(ctx context.Context, out io.Writer, read func() [][]byte, wake <-chan struct{}) (hotty.Caps, error) {
	var d hotty.Detector
	if _, err := io.WriteString(out, d.Start(time.Now())); err != nil {
		return hotty.Caps{}, err
	}
	var r input.Reader
	for !d.Decided {
		timer := time.NewTimer(time.Until(d.Deadline))
		select {
		case <-ctx.Done():
			d.End(time.Now())
		case <-timer.C:
			d.Tick(time.Now())
		case <-wake:
			for _, p := range read() {
				if err := r.Feed(p, input.Handlers{Reply: func(rep hotty.Reply) error {
					d.Reply(rep, time.Now())
					return nil
				}}); err != nil {
					return hotty.Caps{}, err
				}
			}
		}
		timer.Stop()
	}
	return d.Caps, nil
}

// stage shows st, which the page's host moves. quit is false when the host
// stopped moving stages, and the app goes on as an ordinary surface.
func stage(ctx context.Context, page js.Value, st *surfstage.Stage, size <-chan [2]int, read func() [][]byte, wake <-chan struct{}) (quit bool, err error) {
	if err := st.Resize(page.Get("cols").Int(), page.Get("rows").Int()); err != nil {
		return true, err
	}
	var r input.Reader
	h := input.Handlers{Event: st.Event, Reply: st.Reply, Key: func(k string) error {
		taken, err := st.Key(k)
		quit = quit || err == nil && !taken && quits(k)
		return err
	}}
	for !quit && st.Moves() {
		var err error
		select {
		case <-ctx.Done():
			return true, nil
		case <-st.Pending():
			err = st.Update()
		case z := <-size:
			err = st.Resize(z[0], z[1])
		case <-wake:
			for _, p := range read() {
				if err = r.Feed(p, h); err != nil {
					break
				}
			}
		}
		if err != nil {
			return true, err
		}
	}
	return quit, nil
}

// writer hands each command to the page's write, as a Uint8Array.
type writer struct{ write js.Value }

func (w writer) Write(p []byte) (int, error) {
	u := js.Global().Get("Uint8Array").New(len(p))
	js.CopyBytesToJS(u, p)
	w.write.Invoke(u)
	return len(p), nil
}

// capsOf reads the negotiated protocol version, the mod key and the
// features (feedback among them) from the page.
func capsOf(c js.Value) hotty.Caps {
	var caps hotty.Caps
	if v := c.Get("v"); v.Type() == js.TypeString {
		caps.V = v.String()
	}
	if m := c.Get("mod"); m.Type() == js.TypeString {
		caps.Mod = m.String()
	}
	if fs := c.Get("features"); fs.Type() == js.TypeObject {
		for i := range fs.Length() {
			if f := fs.Index(i); f.Type() == js.TypeString {
				caps.Features = append(caps.Features, f.String())
			}
		}
	}
	return caps
}
