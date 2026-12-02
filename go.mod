// hotty-surf: a framework for hotty apps (gov NEIO-15).
module neuroplast.io/hotty-surf

go 1.26.0

require (
	github.com/a-h/templ v0.3.1118
	github.com/alecthomas/chroma/v2 v2.27.0
	github.com/charmbracelet/ultraviolet v0.0.0-20260811164956-006e29f97886
	github.com/charmbracelet/x/ansi v0.11.8
	github.com/clipperhouse/displaywidth v0.11.0
	github.com/clipperhouse/uax29/v2 v2.7.0
	github.com/fsnotify/fsnotify v1.10.1
	github.com/tinylib/msgp v1.6.5
	golang.org/x/net v0.62.0
	neuroplast.io/hotty-go v0.10.0
	neuroplast.io/hotty-go/hottyedit v0.10.0
	neuroplast.io/hotty-go/hottyterm v0.10.0
	neuroplast.io/hotty-go/hottytest v0.10.0
	neuroplast.io/myelin/myelinkey v0.2.0
)

require (
	github.com/a-h/parse v0.0.42 // indirect
	github.com/charmbracelet/colorprofile v0.4.3 // indirect
	github.com/charmbracelet/x/term v0.2.2 // indirect
	github.com/charmbracelet/x/termios v0.1.1 // indirect
	github.com/charmbracelet/x/windows v0.2.2 // indirect
	github.com/dlclark/regexp2/v2 v2.2.1 // indirect
	github.com/lucasb-eyer/go-colorful v1.4.1 // indirect
	github.com/mattn/go-runewidth v0.0.24 // indirect
	github.com/muesli/cancelreader v0.2.2 // indirect
	github.com/philhofer/fwd v1.2.0 // indirect
	github.com/rivo/uniseg v0.4.7 // indirect
	github.com/xo/terminfo v0.0.0-20220910002029-abceb7e1c41e // indirect
	golang.org/x/mod v0.43.0 // indirect
	golang.org/x/sync v0.25.0 // indirect
	golang.org/x/sys v0.50.0 // indirect
	golang.org/x/tools v0.52.0 // indirect
)

// hotty 0.11 (wave 4): built against hotty-go's local hotty-0.11 until it
// is tagged; the replaces go when hotty-go v0.11.0 is required instead.
replace (
	neuroplast.io/hotty-go => ../../hotty-go/hotty-0.11
	neuroplast.io/hotty-go/hottyedit => ../../hotty-go/hotty-0.11/hottyedit
	neuroplast.io/hotty-go/hottyterm => ../../hotty-go/hotty-0.11/hottyterm
	neuroplast.io/hotty-go/hottytest => ../../hotty-go/hotty-0.11/hottytest
)
