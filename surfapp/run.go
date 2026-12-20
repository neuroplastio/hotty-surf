// Package run runs a whole app: one surface that is the program, in the
// terminal it was started in or, built for js/wasm, in a browser's terminal.
//
// In a terminal, App owns it: it puts it in raw mode on the alternate
// screen, finds out whether it is a hotty host, shows the surface over the
// whole screen and places it again when the terminal is resized, and puts
// the terminal back when it returns. A terminal that is no hotty host gets
// the surface drawn in character cells (package cells).
//
// Built with GOOS=js GOARCH=wasm, the same App speaks to the page that runs
// it: xterm.js with xterm-addon-hotty, as `hotty-surf build -wasm` and
// `hotty-surf serve` make it. The app's main is the same for both.
//
// Under `hotty-surf run`, App draws through `hotty-surf run` instead of the
// terminal: `hotty-surf run` owns the terminal, runs the reloader (package
// reloader) and starts each new build, and App serves it as the instance
// "app" (package reload).
package surfapp

import (
	"context"

	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/surfdev"
	"neuroplast.io/hotty-surf/surfstage"
)

// App runs s until ctx is done or the user quits, and returns nil then. The
// user quits with ctrl+c or ctrl+q when the surface doesn't take them: an
// app whose handler takes either keeps it, and quits by ending ctx (where
// ctrl is the host's mod they reach handlers as mod+c and mod+q, see
// surf.Key). Other keys the surface doesn't take do nothing.
//
// It places the surface with Press and Hover on. Started by `hotty-surf
// run`, it serves the reloader (package reload) as the instance its
// starter names: "app", the one instance `hotty-surf run` starts, unless a
// starter that runs one build as several instances names another.
func Run(ctx context.Context, s *surf.Surface) error {
	if dev != nil {
		if served, err := dev(ctx, s); served {
			return err
		}
	}
	return app(ctx, s, nil)
}

// RunStage runs st as Run does a surface: a hotty host that moves stages
// shows it over the whole screen, and any other terminal shows st.Surface(),
// as Run would. Keys no action of the scene has quit the app as Run's do.
// Under `hotty-surf run` it is st.Surface() too, which the reloader hands
// from build to build.
//
// Built for js/wasm, the page hears where the user goes and takes them back
// (surfstage.Stage.OnNavigate, OnVisit), for its history: it sets
// hottySurf.navigated(to, from, action), and calls hottySurf.visit(place).
func RunStage(ctx context.Context, st *surfstage.Stage) error {
	s := st.Surface()
	if dev != nil {
		if served, err := dev(ctx, s); served {
			return err
		}
	}
	return app(ctx, s, st)
}

// dev serves s under `hotty-surf run`, in a build with the surfdev tag
// (dev.go): served says whether this process is one `hotty-surf run`
// started. It is nil in any other build.
var dev func(ctx context.Context, s *surf.Surface) (served bool, err error)

// didPlace tells live reload the cells run placed s at, or draws it in
// (surfdev.Placed: nothing outside a dev build).
func didPlace(s *surf.Surface, cols, rows int) {
	surfdev.Placed(s, cols, rows)
}

// quits says whether k, a key the surface didn't take, quits the app.
func quits(k string) bool { return k == "ctrl+c" || k == "ctrl+q" }

// key gives s a key the program got (the terminal had the keyboard, or
// the surface passed it on, SPEC §10.2), and says whether it quits the
// app. The app owns the whole terminal, so Tab or Shift+Tab that nothing
// took gives the surface the keyboard (SPEC §10.1: a surface has it only
// by a click or the program's focus), at the element it had or its first,
// as Tab into a page does.
func key(s *surf.Surface, k string) (quit bool, err error) {
	taken, err := s.Key(k)
	if err != nil || taken {
		return false, err
	}
	if k == "tab" || k == "shift+tab" {
		_, err := s.Focus()
		return false, err
	}
	return quits(k), nil
}
