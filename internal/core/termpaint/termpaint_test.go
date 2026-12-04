package termpaint

import (
	"image/color"
	"strings"
	"testing"

	"neuroplast.io/hotty-surf/surftui"
)

// Muted text is lifted on a raised ground, and only there.
func TestMutedOnRaised(t *testing.T) {
	p := Palette{Fg: color.RGBA{0xd7, 0xd7, 0xe0, 0xff}, Bg: color.RGBA{0x12, 0x12, 0x1a, 0xff}}
	page := p.style(surftui.Cell{Text: "x", Fg: "muted-foreground"})
	code := p.style(surftui.Cell{Text: "x", Fg: "muted-foreground", Bg: "muted"})
	if !strings.Contains(page, "38;2;136;136;145") {
		t.Errorf("on the page: %q", page)
	}
	if !strings.Contains(code, "38;2;160;160;169") {
		t.Errorf("on the muted ground: %q", code)
	}
}
