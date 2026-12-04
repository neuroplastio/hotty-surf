package surftui

import (
	"image/color"
	"strings"
	"testing"

)

// Muted text is lifted on a raised ground, and only there.
func TestPaletteMutedOnRaised(t *testing.T) {
	p := Palette{Fg: color.RGBA{0xd7, 0xd7, 0xe0, 0xff}, Bg: color.RGBA{0x12, 0x12, 0x1a, 0xff}}
	page := p.style(Cell{Text: "x", Fg: "muted-foreground"})
	code := p.style(Cell{Text: "x", Fg: "muted-foreground", Bg: "muted"})
	if !strings.Contains(page, "38;2;136;136;145") {
		t.Errorf("on the page: %q", page)
	}
	if !strings.Contains(code, "38;2;160;160;169") {
		t.Errorf("on the muted ground: %q", code)
	}
}

// Before the terminal's colours are known, muted text on a raised ground
// is never the ground's colour.
func TestPaletteMutedOnRaisedUnknown(t *testing.T) {
	var p Palette
	code := p.style(Cell{Text: "x", Fg: "muted-foreground", Bg: "muted"})
	if code != "2;100" {
		t.Errorf("on the muted ground, colours unknown: %q", code)
	}
	if page := p.style(Cell{Text: "x", Fg: "muted-foreground"}); page != "90" {
		t.Errorf("on the page, colours unknown: %q", page)
	}
}
