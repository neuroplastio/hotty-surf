package surf

import (
	"context"
	"errors"
	"fmt"
	"io"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/a-h/templ"
	"neuroplast.io/hotty-go"
)

// resWriter keeps the ids of the resources written to it, in order.
type resWriter struct {
	mu  sync.Mutex
	ids []string
}

func (w *resWriter) Write(p []byte) (int, error) {
	var d hotty.Decoder
	for _, seq := range strings.SplitAfter(string(p), "\x1b\\") {
		if m, r := d.Feed(seq); r == hotty.Complete && hotty.Get(m.Control, "a") == "res" {
			w.mu.Lock()
			w.ids = append(w.ids, hotty.Get(m.Control, "id"))
			w.mu.Unlock()
		}
	}
	return len(p), nil
}

func (w *resWriter) sent() string {
	w.mu.Lock()
	defer w.mu.Unlock()
	return strings.Join(w.ids, " ")
}

// imgs is a view of an <img> for each id, and a style that names one more.
func imgs(ids *[]string, style string) templ.Component {
	return templ.ComponentFunc(func(ctx context.Context, w io.Writer) error {
		io.WriteString(w, "<div>")
		for _, id := range *ids {
			fmt.Fprintf(w, `<img src="cid:%s" alt="">`, id)
		}
		if style != "" {
			fmt.Fprintf(w, `<p style="background: url('cid:%s')">x</p>`, style)
		}
		fmt.Fprint(w, `<p>cid:text is no reference</p></div>`)
		return nil
	})
}

// settle runs Updates until no load runs and nothing is pending.
func settle(t *testing.T, s *Surface) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for {
		select {
		case <-s.Pending():
			if err := s.Update(); err != nil {
				t.Fatal(err)
			}
			continue
		default:
		}
		if s.res.running.Load() == 0 {
			return
		}
		if time.Now().After(deadline) {
			t.Fatal("a load still runs")
		}
		time.Sleep(time.Millisecond)
	}
}

func TestResourcesSentOnceEach(t *testing.T) {
	ids := []string{"a", "b"}
	var loads atomic.Int32
	s := New("t", imgs(&ids, "c"), "")
	s.Resources(func(ctx context.Context, id string) (Resource, error) {
		loads.Add(1)
		return Resource{ID: id, Type: "image/webp", Bytes: []byte("img-" + id)}, nil
	})
	w := &resWriter{}
	s.Attach(w, hotty.Caps{})
	if _, err := s.Document(); err != nil {
		t.Fatal(err)
	}
	settle(t, s)
	got := w.sent()
	for _, id := range []string{"a", "b", "c"} {
		if !strings.Contains(" "+got+" ", " "+id+" ") {
			t.Errorf("sent %q, no %s", got, id)
		}
	}
	if strings.Contains(got, "text") {
		t.Errorf("sent %q: text is no reference", got)
	}
	// More frames, one more image: only that one is loaded.
	ids = append(ids, "d")
	s.Update()
	settle(t, s)
	s.Update()
	settle(t, s)
	if n := loads.Load(); n != 4 || strings.Count(w.sent(), " ")+1 != 4 {
		t.Fatalf("loads %d, sent %q", n, w.sent())
	}
	// A new Attach: the next Document sends them again.
	s.Attach(w, hotty.Caps{})
	s.Document()
	settle(t, s)
	if n := strings.Count(w.sent(), " ") + 1; n != 8 {
		t.Fatalf("after Attach sent %q", w.sent())
	}
	if len(s.faults) > 0 {
		t.Fatalf("faults %q", s.faults)
	}
}

// Sends that name an id while its load runs start no other load.
func TestResourceLoadedOnceInFlight(t *testing.T) {
	ids := []string{"a"}
	release := make(chan struct{})
	var loads atomic.Int32
	s := New("t", imgs(&ids, ""), "")
	s.Resources(func(ctx context.Context, id string) (Resource, error) {
		loads.Add(1)
		<-release
		return Resource{ID: id, Type: "image/png", Bytes: []byte{1}}, nil
	})
	w := &resWriter{}
	s.Attach(w, hotty.Caps{})
	s.Document()
	ids = append(ids, "b")
	s.Update()
	ids = ids[1:]
	s.Update()
	ids = []string{"a", "b"}
	s.Update()
	close(release)
	settle(t, s)
	if n := loads.Load(); n != 2 || w.sent() != "a b" && w.sent() != "b a" {
		t.Fatalf("loads %d, sent %q", n, w.sent())
	}
}

// A failed load is loaded again once retryAfter passes, while the document
// still names it; one past the host's limits is not.
func TestResourceRetriesAndLimits(t *testing.T) {
	old := retryAfter
	retryAfter = 20 * time.Millisecond
	defer func() { retryAfter = old }()
	ids := []string{"flaky", "big"}
	var tries atomic.Int32
	s := New("t", imgs(&ids, ""), "")
	s.Resources(func(ctx context.Context, id string) (Resource, error) {
		if id == "big" {
			return Resource{ID: id, Type: "image/png", Bytes: make([]byte, 8000)}, nil
		}
		if tries.Add(1) < 3 {
			return Resource{}, errors.New("database busy")
		}
		return Resource{ID: id, Type: "image/png", Bytes: []byte{1}}, nil
	})
	w := &resWriter{}
	s.Attach(w, hotty.Caps{Limits: map[string]int{"message": 4096}})
	s.Document()
	deadline := time.Now().Add(5 * time.Second)
	for w.sent() != "flaky" && time.Now().Before(deadline) {
		settle(t, s)
		time.Sleep(5 * time.Millisecond)
	}
	if w.sent() != "flaky" || tries.Load() != 3 {
		t.Fatalf("sent %q after %d tries", w.sent(), tries.Load())
	}
	var busy, over int
	for _, f := range s.faults {
		busy += strings.Count(f, "database busy")
		over += strings.Count(f, `"big" (8000 bytes) is past the host's limits.message`)
	}
	if busy != 2 || over != 1 {
		t.Fatalf("faults %q", s.faults)
	}
}

// An Attach cancels the loads under way, drops what they return, and
// loads again what the document still names.
func TestAttachCancelsLoads(t *testing.T) {
	ids := []string{"a"}
	var cancelled atomic.Int32
	ready := make(chan struct{})
	s := New("t", imgs(&ids, ""), "")
	s.Resources(func(ctx context.Context, id string) (Resource, error) {
		select {
		case <-ctx.Done():
		case <-ready:
		}
		if err := ctx.Err(); err != nil {
			cancelled.Add(1)
			return Resource{}, err
		}
		return Resource{ID: id, Type: "image/png", Bytes: []byte{1}}, nil
	})
	w := &resWriter{}
	s.Attach(w, hotty.Caps{})
	s.Document()
	s.Attach(w, hotty.Caps{})
	s.Update()
	close(ready)
	settle(t, s)
	if cancelled.Load() != 1 || w.sent() != "a" {
		t.Fatalf("cancelled %d, sent %q", cancelled.Load(), w.sent())
	}
	if len(s.faults) > 0 {
		t.Fatalf("faults %q", s.faults)
	}
}

func TestRefs(t *testing.T) {
	for _, c := range []struct{ in, want string }{
		{`<img src="cid:a" alt="cid:no">`, "a"},
		{`<img srcset="cid:a 1x, cid:b 2x">`, "a b"},
		{`<p style="background:url(&#39;cid:c&#39;)">cid:no</p>`, "c"},
		{`<style>@import "cid:d"; p{background:url( cid:e )}</style>`, "d e"},
		{`<a href="cid:f">cid:no</a><video poster="cid:g"></video>`, "f g"},
		{`<p title="see cid:no">src="cid:no"</p>`, ""},
	} {
		var got []string
		refs(c.in, func(id string) { got = append(got, id) })
		if strings.Join(got, " ") != c.want {
			t.Errorf("%s: %q, want %q", c.in, got, c.want)
		}
	}
}

// A document rendered with no host loads nothing: there is nowhere to send
// it, and no Attach's ctx.
func TestNoLoadsBeforeAttach(t *testing.T) {
	ids := []string{"a"}
	var loads atomic.Int32
	s := New("t", imgs(&ids, ""), "")
	s.Resources(func(ctx context.Context, id string) (Resource, error) {
		loads.Add(1)
		return Resource{ID: id, Type: "image/png", Bytes: []byte{1}}, nil
	})
	if _, err := s.Document(); err != nil {
		t.Fatal(err)
	}
	settle(t, s)
	if n := loads.Load(); n != 0 {
		t.Fatalf("%d loads before Attach", n)
	}
	w := &resWriter{}
	s.Attach(w, hotty.Caps{})
	s.Document()
	settle(t, s)
	if w.sent() != "a" {
		t.Fatalf("after Attach sent %q", w.sent())
	}
}
