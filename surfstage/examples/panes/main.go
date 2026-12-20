// Command panes is a stage (surfstage): four panes one swipes between, each
// with its neighbours ready on both sides, an overview that a pinch out
// opens and the wheel zooms, a sidebar whose divider is dragged and whose
// rows are sorted by dragging them, and a pane that shows the terminal's
// own cells. On a host without motion it is the same app, whose gestures
// take effect as they end; in character cells its keys remain.
//
//	go run ./surfstage/examples/panes [inbox|shell|notes|plans|all]
package main

import (
	"context"
	"fmt"
	"os"
	"time"

	"neuroplast.io/hotty-surf/surfapp"
	"neuroplast.io/hotty-surf/surfstage"
	"neuroplast.io/hotty-surf/surfui"
)

func main() {
	a := newApp()
	if len(os.Args) > 1 && !a.visit(os.Args[1]) {
		fmt.Fprintf(os.Stderr, "panes: no pane %q\n", os.Args[1])
		os.Exit(2)
	}
	st := surfstage.New("panes", surfui.Stylesheet(), a.scene)
	st.OnVisit(a.visit)
	a.print = st.Print
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go func() {
		for t := time.NewTicker(time.Second); ; {
			select {
			case <-ctx.Done():
				t.Stop()
				return
			case now := <-t.C:
				st.Do(func() {
					a.now = now
					if a.grid != nil {
						st.Print(a.paint())
					}
				})
			}
		}
	}()
	if err := surfapp.RunStage(ctx, st); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
