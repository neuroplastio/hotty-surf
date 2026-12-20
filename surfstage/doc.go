// Package surfstage shows an app as a scene the host moves by itself: panes
// that follow a swipe, an overview that opens from a pinch, a divider, a map
// of cards. The app gives the stage the scene at rest and, for each action,
// the pose it leads to; a host with hotty 0.13's motion (SPEC §5.6, §9.12)
// follows the hand between the two with no round trip, and the app hears
// the action once it is taken.
//
//	st := surfstage.New("app", surfui.Stylesheet(), a.scene)
//	err := surfapp.RunStage(ctx, st)
//
//	func (a *App) scene(f surfstage.Frame) surfstage.Scene {
//		full := hotty.Rect{W: f.W, H: f.H}
//		next := &surfstage.Pose{Views: []surfstage.View{{ID: "page", Source: a.page(a.at + 1), At: full}}, Shift: hotty.Vec2{X: -f.W}}
//		return surfstage.Scene{Pose: surfstage.Pose{Views: []surfstage.View{{
//			ID: "page", Source: a.page(a.at), At: full,
//			Hit: &surfstage.Hit{Left: &surfstage.Action{
//				Name: "next", To: next, Keys: []string{"arrow_right"},
//				Do: func(surfstage.Taken) { a.at++ },
//			}},
//		}}}}
//	}
//
// On a host without motion the same scene is an ordinary surface
// (Stage.Surface): a tap is a click, a drag takes its action when it is let
// go, and nothing follows the hand. In character cells it is the views one
// after another.
package surfstage
