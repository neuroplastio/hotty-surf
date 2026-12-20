package rt

// Stage is what a test rig reads of a surfstage.Stage that no exported
// method gives, filled by package surfstage in its init.
var Stage struct {
	// Sources are the surfaces the stage shows, by the names the host
	// knows them by.
	Sources func(st any) map[string]any
	// Moving says the user moves the stage's camera, and a changed plan
	// waits for the rest.
	Moving func(st any) bool
}
