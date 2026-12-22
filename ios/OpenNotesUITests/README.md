# Native notebook audit

These XCTest tests drive the Release app in an iPad simulator. They do not need
Device Hub or a browser. `NotebookInteractionUITests` checks tools, the page
panel, dense-page zoom at 2× and 5×, long scrolling, and navigation between large and small notes. Its performance cases
record app CPU, memory, and available hitch metrics. `PageSwipeUITests` switches
Settings to swipe paging, turns pages, writes and erases on page 2 across a
relaunch, and checks finger double-tap zoom in and back to fit. XCTest gesture synthesis
and idle waits are included; elapsed test time is not tap response latency.

`NativeCanvasAudit.useRunLoopQuiescence()` changes only the test runner's
animation-idle wait. It retains the app run-loop wait and production animations,
including paused blur animators that would otherwise cause false 60-second
waits. Unsupported XCTest selectors fail explicitly. Native stall and rendering
budgets remain unchanged.

Build and install the Release test app, then seed and run the simulator audit:

```sh
xcodebuild build-for-testing -workspace ios/OpenNotes.xcworkspace \
  -scheme OpenNotesIntegrity -configuration Release \
  -derivedDataPath /private/tmp/opennotes-audit-derived \
  -destination 'platform=iOS Simulator,id=SIMULATOR_UUID' \
  CODE_SIGNING_ALLOWED=NO ONLY_ACTIVE_ARCH=YES IPHONEOS_DEPLOYMENT_TARGET=15.1
xcrun simctl install SIMULATOR_UUID \
  /private/tmp/opennotes-audit-derived/Build/Products/Release-iphonesimulator/OpenNotes.app
python3 scripts/seed-native-audit.py SIMULATOR_UUID
xcodebuild test-without-building -workspace ios/OpenNotes.xcworkspace \
  -scheme OpenNotesIntegrity -configuration Release \
  -derivedDataPath /private/tmp/opennotes-audit-derived \
  -destination 'platform=iOS Simulator,id=SIMULATOR_UUID' \
  -parallel-testing-enabled NO -collect-test-diagnostics never \
  CODE_SIGNING_ALLOWED=NO
```

The seeder replaces only its two `audit-performance-*` notes and preserves the
other catalog entries and bodies. It stops OpenNotes before changing files and
backs up the original catalog once. Fixtures contain 200 multi-point strokes
per page at the editor's 820×1061 point size and 2× native pixel scale.

Keep fixture revisions identical for before/after comparisons. Simulator and
standalone engine measurements do not establish physical-iPad frame rates.

Ink visibility checks contrast against the dominant paper brightness in a page
interior, so dark paper cannot falsely satisfy an ink assertion. Cross-page
change checks accept newly visible ink in either light or dark appearance.

## Split view page fit

`EditorNavigationUITests/testPageRefitsToThePaneWidthWhenSplitViewCloses`
opens the seeded split notes in portrait, rotates to landscape and closes the
second note. That widens the first pane by width alone, and the page must
refit to fill it.

## GitHub star prompt

`GithubStarPromptUITests` checks that the library star card appears for an
eligible install, that its close button ends the request (it stays hidden
after a relaunch, and the MathNotes card does not take its place), and that
Settings has no GitHub star row. Seed eligible local state (AsyncStorage only; other keys are kept)
after installing and launching the app once, then run only that test:

```sh
python3 scripts/seed-github-star-prompt.py SIMULATOR_UUID
xcodebuild test-without-building ... -only-testing:OpenNotesUITests/GithubStarPromptUITests
```

## Paper, page trash and pen tools

`PaperAndTrashUITests` needs no seeded fixtures: each test creates its own
uniquely titled note. It checks that an A4 note draws A4-shaped pages, exports,
and switches to US Letter; that a deleted page and its ink come back from
Trash; that one eraser stroke returns to the highlighter with its chisel tip
when "Switch back after erasing" is on; that a locked zoom ignores pinch and
double tap but still scrolls, and survives a relaunch; that ink selected
with the lasso moves onto the next page and back with one undo; and that in
Horizontal paging, lasso-selected ink dragged past the shown page's bottom
edge stops at that edge and is saved there instead of sliding under the mask.
`ToolbarUITests/testChiselHighlighterPresetRestoresItsTip` covers the tip in
pen presets.

`PagePaperAndPenUITests` also creates its own notes. It checks the square size
of new A4 and US Letter grid notes and that a chosen size survives a relaunch;
adding a page on another paper, and that a plain tap repeats it; two-finger
double tap to undo and three-finger to redo, including with nothing to undo;
and the pen's Pressure switch. Simulated touches have no pressure, so even
width itself is checked by the engine's `even-pen-smoke` test.

The exporter leaves its PDF in the app's `tmp` directory. Right after the
suite, check that the newest export is a three-page A4 document:

```sh
data=$(xcrun simctl get_app_container SIMULATOR_UUID com.builderpro.opennotes data)
python3 scripts/ci/check-export-page-size.py "$data" 595.28 841.89 3
```
