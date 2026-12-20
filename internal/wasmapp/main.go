// Command wasmapp is an app built as a release ships it: the gate builds
// it for js/wasm under TinyGo, and fails when it links the reload.
package main

import (
	"context"
	"fmt"
	"io"
	"os"

	"github.com/a-h/templ"
	"neuroplast.io/hotty-go"
	"neuroplast.io/hotty-surf"
	"neuroplast.io/hotty-surf/surfapp"
	"neuroplast.io/hotty-surf/surfstage"
	"neuroplast.io/hotty-surf/surfui"
	"neuroplast.io/hotty-surf/surfui/button"
	"neuroplast.io/hotty-surf/surfui/input"
	"neuroplast.io/hotty-surf/surfui/textarea"
)

func main() {
	n, name, note := 0, "", ""
	view := templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		io.WriteString(w, `<main class="flex flex-col gap-2 p-3">`)
		if err := input.View(input.Props{ID: "name", Value: name, OnInput: func(v string) { name = v }}).Render(ctx, w); err != nil {
			return err
		}
		if err := textarea.View(textarea.Props{ID: "note", Value: note, OnInput: func(v string) { note = v }}).Render(ctx, w); err != nil {
			return err
		}
		if err := button.View(button.Props{ID: "add", OnClick: func() { n++ }}).Render(templ.WithChildren(ctx, templ.Raw(fmt.Sprintf("Clicked %d", n))), w); err != nil {
			return err
		}
		_, err := io.WriteString(w, `</main>`)
		surf.Autofocus(ctx, "name")
		return err
	})
	st := surfstage.New("wasmapp", surfui.Stylesheet(), func(f surfstage.Frame) surfstage.Scene {
		return surfstage.Scene{Pose: surfstage.Pose{Views: []surfstage.View{{
			ID: "form", Source: surfstage.Source{Name: "form", View: view}, At: hotty.Rect{W: f.W, H: f.H},
		}}}}
	})
	run := func() error { return surfapp.Run(context.Background(), surf.New("wasmapp", view, surfui.Stylesheet())) }
	if len(os.Args) > 1 && os.Args[1] == "stage" {
		run = func() error { return surfapp.RunStage(context.Background(), st) }
	}
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
