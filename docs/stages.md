---
group: Guides
parent: hotty-surf
order: 64
nav: Stages
path: hotty-surf/stages
description: scenes the host moves between under the user's hand, with the terminal's own cells in them, and their fallback
---

# Stages

On a host with hotty 0.13's `motion` (SPEC §5.6, §9.12), a swipe, a pull on
a divider, a drag of a row, or a pinch out to an overview follows the hand at
the display's rate, and ends where the program said it may go. The program
says so ahead of time and hears only what the user chose.

`surfstage` is that as a Go value. An app describes the **scene** it shows
now, and each **action** with the pose it leads to; the stage sends what
changed, keeps the host told, and runs the action's handler.

```go
func (a *app) scene(f surfstage.Frame) surfstage.Scene {
	sc := surfstage.Scene{Place: a.at, Pose: a.open(f, a.at)}
	next := a.open(f, a.next())
	next.Shift = hotty.Vec2{X: -f.W} // how the views travel, under a swipe to the left
	sc.Views[0].Hit = &surfstage.Hit{Left: &surfstage.Action{
		Name: "next", To: &next, Keys: []string{"arrow_right"},
		Do: func(surfstage.Taken) { a.at = a.next() },
	}}
	return sc
}

st := surfstage.New("panes", surfui.Stylesheet(), a.scene)
err := surfapp.RunStage(ctx, st)
```

[`surfstage/examples/panes`](../surfstage/examples/panes) is a whole one:
panes to swipe between, an overview to pinch out to, a sidebar to resize and
sort, and a pane of terminal cells.

## Scenes

- A **`Scene`** is a `Pose` with the place it is (`Place`, for navigation),
  the actions of its keys (`Keys`) and the one a pinch out, or a zoom out at
  the camera's least, leads to (`Reveal`). `Ease` is how long a change no
  gesture made takes.
- A **`Pose`** is its `Views` in CSS pixels, back to front, under a `Camera`
  for those with `World`. A pose an action leads to says how far the gesture
  carries it: `Shift`, what its views travel by; `Distance`, how far the hand
  moves for all of it; `Threshold`, how far commits it.
- A **`View`** shows a `Source` at a rectangle. One ID in two poses is one
  view, which the host moves from the one to the other. A `Source` is a templ
  view laid out at its own size and stretched over the rectangle, kept current
  with deltas; two views may show one source. It is a picture: nothing in it
  takes the pointer or the keyboard, and the view's `Hit` is what the user
  can do.
- **`Hit`** is what the user can do on the view: `Tap`, the four swipes, `Resize` for a
  divider between its `Less` and `More` poses, `Reorder` for an item dropped
  on another, with `Tip` the views under the pointer meanwhile.
- **`Do`** changes the app's state. The scene is then made again, and where it
  is the pose the action led to, the host is left as it stands. An app may
  decline by changing nothing: the host eases back. `Taken` says how far the
  hand went, what the item was dropped on, or which key it was.

Build the scene and the poses from one function of the state, as `open` does
above: an action then ends exactly where it led.

## The terminal's cells

A view with a **`Grid`** shows a rectangle of the terminal's own cells, which
`Paint` draws as the app draws any cell: an editor, a shell, a log. They are
live while the pose rests and frozen in a move. `Stage.Print` writes more to
them between renders.

The cells are the app's. The stage never erases one, and it is transparent
where no view is, so an app clears what it drew when the grid goes or moves:
with `Print` from the scene that has no grid, and at the start of `Paint` in a
new place. The example does both. Views that cover the whole stage hide the
cells as well.

One view of a scene has a grid. Give it a `Source` too: the poses an action
leads to show that, and so does a host without the `cells` feature.

## Navigation

`Stage.OnNavigate` hears each action that led to another `Place`, with where
it came from. It is the hook of what embeds the app, such as a web page that
keeps a history: nothing of it is sent to the terminal, and the app's own
state is the only record. `Stage.Visit` takes the app to a place, through the
function `OnVisit` set, and is no navigation itself.

The standalone page from `hotty-surf build -wasm` keeps visits in browser
history. Give every scene a nonempty `Place` and register `OnVisit` so the
app can restore it. The page records the starting scene on the first move.
Back and Forward call `Visit` without adding another entry. The live reload
page uses the ordinary surface fallback.

For a custom js/wasm page, `RunStage` calls `hottySurf.navigated` after an
action and installs `hottySurf.visit` to restore the app. For example, a page
starting at Inbox can keep its own state alongside the visit.

```js
history.replaceState({ ...history.state, panes: "inbox" }, "");
hottySurf.navigated = (to, from, action) => {
  history.pushState({ ...history.state, panes: to }, "");
};
addEventListener("popstate", (e) => {
  if (typeof e.state?.panes === "string") hottySurf.visit(e.state.panes);
});
```

## Without motion

`Stage.Surface()` is the same app as an ordinary surface, and `RunStage` uses
it wherever the terminal moves no stages:

- On another hotty host the views are where the scene puts them. Taps are
  clicks, a swipe, a divider and an item take effect where the drag ends, the
  wheel scrolls and zooms, and nothing moves in between.
- In character cells it is the views' sources in reading order.

Keys work in all three, so give each action one. `Frame.Moves` says whether
the host moves the stage, for a hint that names a gesture.

## Testing

`surftest.StartStage` runs a stage on the SDK's test host, which takes
gestures where the plan has them and holds after each until it is answered:

```go
r := surftest.StartStage(t, st)
r.Drag("inbox", hotty.Vec2{X: -300}, "")
r.Reveal()
r.Tap("notes")
```

`surftest.NoCells()` is a host without the `cells` feature, and
`surftest.Start(t, st.Surface())` the fallback.
