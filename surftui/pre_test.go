package surftui

import "testing"

// Kept spaces that end a run of text are the text's own, though no word
// follows them: they are drawn in its colours and are its cells to point at.
func TestKeptSpacesEndingARunAreDrawn(t *testing.T) {
	t.Parallel()
	c := load(t, `<div><span id="x" class="whitespace-pre bg-accent">x </span></div>`, 4, 1)
	row := c.Cells()[0]
	if row[1].Text != " " || row[1].Bg == "" || row[1].Bg != row[0].Bg {
		t.Errorf("the space after x is %+v, x is %+v", row[1], row[0])
	}
	if id, _ := c.At(1, 0); id != "x" {
		t.Errorf("the space after x is of %q, want x", id)
	}
}
