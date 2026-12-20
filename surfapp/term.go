//go:build !js

package surfapp

import (
	"context"
	"os"
	"os/signal"
	"syscall"

	uv "github.com/charmbracelet/ultraviolet"
	"github.com/charmbracelet/x/ansi"
	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-go/hottyterm"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/internal/core/input"
	"neuroplast.io/hotty-surf/internal/core/rt"
	"neuroplast.io/hotty-surf/surfstage"
	"neuroplast.io/hotty-surf/surfui"
)

// app runs s in the process's terminal: on the alternate screen, as a
// surface over all of it when the terminal is a hotty host, in cells when
// it isn't. With st, whose surface s then is, a host that moves stages shows
// the stage.
func app(ctx context.Context, s *surf.Surface, st *surfstage.Stage) error {
	driverDone := driverStarted(s)
	defer driverDone()
	t, err := hottyterm.Open(s.Name())
	if err != nil {
		return err
	}
	defer t.Close()
	restore, err := t.Raw()
	if err != nil {
		return err
	}
	defer restore()
	native := t.Detect(ctx)
	// The terminal's own modes are x/ansi's sequences, not hotty's.
	if err := t.Send(ansi.SetModeAltScreenSaveCursor, ansi.HideCursor, ansi.EraseEntireScreen, "\x1b[>1u"); err != nil {
		return err
	}
	defer t.Send("\x1b[<u", ansi.ShowCursor, ansi.ResetModeAltScreenSaveCursor)
	winch := make(chan os.Signal, 1)
	signal.Notify(winch, syscall.SIGWINCH)
	defer signal.Stop(winch)
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	if native {
		if st != nil && st.Attach(commands{t}, t.Caps()) {
			quit, err := stage(ctx, t, st, winch)
			if quit || err != nil {
				return err
			}
		}
		return host(ctx, t, s, winch)
	}
	surfui.SetKittyDefault(t.KittyGraphics(ctx))
	return inCells(ctx, t, s, winch)
}

// commands writes each command a surface writes to the terminal in a
// write of its own (Term.Send), so nothing lands between its parts.
type commands struct{ t *hottyterm.Term }

func (c commands) Write(p []byte) (int, error) {
	if err := c.t.Send(string(p)); err != nil {
		return 0, err
	}
	return len(p), nil
}

// host shows s on a hotty host, over the whole screen.
func host(ctx context.Context, t *hottyterm.Term, s *surf.Surface, winch <-chan os.Signal) error {
	name := s.Name()
	s.Attach(commands{t}, t.Caps())
	// The surface is paced (SPEC §9.10); SURF_PACE=0 places it as 0.10
	// did, for the measurements' control (surf's trace.go).
	pace := hotty.On
	if os.Getenv("SURF_PACE") == "0" {
		pace = hotty.Off
		rt.Peek.Unpaced(s, true)
	}
	place := func() error {
		z := t.Size()
		// At the top-left, not the cursor: Place leaves the cursor below the
		// surface, on the last row, so placing again at a resize would put the
		// surface's top there and show one row of it.
		if err := t.Send(hotty.PlaceAt(name, 0, 0, hotty.Placement{Cols: z.Cols, Rows: z.Rows, Press: hotty.On, Hover: hotty.On, Pace: pace})); err != nil {
			return err
		}
		didPlace(s, z.Cols, z.Rows)
		return nil
	}
	show := func() error {
		doc, err := s.Document()
		if err != nil {
			return err
		}
		if err := t.Send(hotty.Doc(name, doc, hotty.Scroll(hotty.ScrollVertical|hotty.ScrollHorizontal))); err != nil {
			return err
		}
		return place()
	}
	if err := show(); err != nil {
		return err
	}
	defer func() {
		t.Send(hotty.Del(name))
		t.Fence(context.Background())
	}()
	events := t.Events(ctx)
	// a read's events, kept from one read to the next
	var batch []hotty.Event
	for {
		select {
		case <-ctx.Done():
			return nil
		case <-s.Pending():
			if err := s.Update(); err != nil {
				return err
			}
		case <-winch:
			if err := place(); err != nil {
				return err
			}
		case ev, ok := <-events:
			if !ok {
				return nil
			}
			// The surface is paced (SPEC §9.10): every event that has come
			// in is read together, rendered once and answered once. Each is
			// counted as it is taken here (Took), so what the surface sends
			// answers them, and nothing Update sent before did; if it sends
			// nothing, Ready does.
			t.Took(ev)
			batch = batch[:0]
			for ev != nil {
				m, isMsg := ev.(hottyterm.Message)
				if !isMsg {
					break
				}
				e, isEv := hotty.EventOf(m.Message)
				if !isEv {
					break
				}
				batch = append(batch, e)
				ev = nil
				if pace != hotty.On {
					break // an event a round, as 0.10 had them
				}
				select {
				case next, more := <-events:
					if more {
						t.Took(next)
						ev = next
					}
				default:
				}
			}
			if len(batch) > 0 {
				if err := s.Events(batch); err != nil {
					return err
				}
				if err := t.Ready(); err != nil {
					return err
				}
			}
			switch ev := ev.(type) {
			case nil:
			case hottyterm.Message:
				if r, ok := hotty.ReplyOf(ev.Message); ok && !r.OK && r.Surface == name && r.Re == "delta" {
					// The host refused a delta: what it has is no longer
					// what the surface thinks, so it gets the document.
					if err := show(); err != nil {
						return err
					}
				}
			case uv.KeyPressEvent:
				k := hottyterm.KeyName(uv.Key(ev))
				if k == "" {
					continue
				}
				quit, err := key(s, k)
				if err != nil {
					return err
				}
				if quit {
					return nil
				}
			}
		}
	}
}

// stage shows st on a hotty host that moves stages. quit is false when the
// host stopped moving them, and the app goes on as an ordinary surface.
func stage(ctx context.Context, t *hottyterm.Term, st *surfstage.Stage, winch <-chan os.Signal) (quit bool, err error) {
	resize := func() error { z := t.Size(); return st.Resize(z.Cols, z.Rows) }
	if err := resize(); err != nil {
		return true, err
	}
	defer func() {
		st.Close()
		t.Fence(context.Background())
	}()
	events := t.Events(ctx)
	for st.Moves() {
		var err error
		select {
		case <-ctx.Done():
			return true, nil
		case <-st.Pending():
			err = st.Update()
		case <-winch:
			err = resize()
		case ev, ok := <-events:
			if !ok {
				return true, nil
			}
			t.Took(ev)
			switch ev := ev.(type) {
			case hottyterm.Message:
				if e, ok := hotty.EventOf(ev.Message); ok {
					err = st.Event(e)
				} else if r, ok := hotty.ReplyOf(ev.Message); ok {
					err = st.Reply(r)
				}
			case uv.KeyPressEvent:
				if k := hottyterm.KeyName(uv.Key(ev)); k != "" {
					var taken bool
					if taken, err = st.Key(k); err == nil && !taken && quits(k) {
						return true, nil
					}
				}
			}
		}
		if err != nil {
			return true, err
		}
	}
	return false, nil
}

// inCells draws s in character cells (package cells), on a terminal that
// is no hotty host.
func inCells(ctx context.Context, t *hottyterm.Term, s *surf.Surface, winch <-chan os.Signal) error {
	c := newCellsHost(s, t.Size().Cols, t.Size().Rows)
	c.pal.NoColor = os.Getenv("NO_COLOR") != ""
	didPlace(s, t.Size().Cols, t.Size().Rows)
	if err := t.Send(ansi.SetModeMouseButtonEvent, ansi.SetModeMouseExtSgr, ansi.SetModeBracketedPaste); err != nil {
		return err
	}
	defer t.Send(ansi.ResetModeBracketedPaste, ansi.ResetModeMouseExtSgr, ansi.ResetModeMouseButtonEvent)
	// The terminal's colours, to paint the cells in (surftui.Palette): asked
	// now, and again whenever its scheme turns dark or light (mode 2031).
	askColours := func() error { return t.Send(ansi.RequestForegroundColor, ansi.RequestBackgroundColor) }
	if err := t.Send("\x1b[?2031h"); err != nil {
		return err
	}
	defer t.Send("\x1b[?2031l")
	if err := askColours(); err != nil {
		return err
	}
	if err := c.start(); err != nil {
		return err
	}
	draw := func() error { return t.Send(c.frame()) }
	if err := draw(); err != nil {
		return err
	}
	events := t.Events(ctx)
	for {
		select {
		case <-ctx.Done():
			return nil
		case <-s.Pending():
			if err := s.Update(); err != nil {
				return err
			}
		case <-winch:
			z := t.Size()
			c.scr.Resize(z.Cols, z.Rows)
			didPlace(s, z.Cols, z.Rows)
		case ev, ok := <-events:
			if !ok {
				return nil
			}
			t.Took(ev)
			switch ev := ev.(type) {
			case uv.ForegroundColorEvent:
				c.pal.Fg = ev.Color
			case uv.BackgroundColorEvent:
				c.pal.Bg = ev.Color
			case uv.DarkColorSchemeEvent, uv.LightColorSchemeEvent:
				if err := askColours(); err != nil {
					return err
				}
			case uv.KeyPressEvent:
				k := hottyterm.KeyName(uv.Key(ev))
				if k == "" {
					continue
				}
				quit, err := c.key(k)
				if err != nil || quit {
					return err
				}
			case uv.PasteEvent:
				c.scr.Paste(ev.Content)
			case uv.MouseClickEvent:
				if button, ok := input.MouseButton(ev.Button); ok {
					c.scr.Press(ev.X, ev.Y, input.MouseMods(ev.Mod), button)
				}
			case uv.MouseReleaseEvent:
				if button, ok := input.MouseButton(ev.Button); ok {
					c.scr.ReleaseButton(ev.X, ev.Y, input.MouseMods(ev.Mod), button)
				}
			case uv.MouseMotionEvent:
				c.scr.Move(ev.X, ev.Y, input.MouseMods(ev.Mod))
			case uv.MouseWheelEvent:
				shift := ev.Mod&uv.ModShift != 0
				switch {
				case ev.Button == uv.MouseWheelRight, shift && ev.Button == uv.MouseWheelDown:
					c.scr.WheelX(ev.X, ev.Y, 6)
				case ev.Button == uv.MouseWheelLeft, shift && ev.Button == uv.MouseWheelUp:
					c.scr.WheelX(ev.X, ev.Y, -6)
				case ev.Button == uv.MouseWheelDown:
					c.scr.Wheel(ev.X, ev.Y, 3)
				case ev.Button == uv.MouseWheelUp:
					c.scr.Wheel(ev.X, ev.Y, -3)
				}
			}
		}
		if err := c.err; err != nil {
			return err
		}
		if c.stale {
			if err := c.start(); err != nil {
				return err
			}
		}
		if err := draw(); err != nil {
			return err
		}
	}
}
