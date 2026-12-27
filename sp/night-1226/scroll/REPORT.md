# Auto-scroll: pause on scroll-up + "New answer below" (effee3e8, feat/simple-pipeline, not pushed)

**Covered (jsdom, faked geometry).** Autoscroll file 19/19; all three NativelyInterface files 41/41; root tsc 0.
- On: follows growth; any upward scroll pauses (also before its scroll event arrives); 40px resumes, 41px does not; growth, late events and shrink clamps are not the user.
- Toggle on jumps and follows; collapse/reopen and a new meeting do not stay paused.
- Off or paused: view does not move on tokens or in the code-width transition.
- Button: shows when a new answer starts below view; none if it starts in view, nothing overflows, or the same answer grows; click or scroll-to-bottom clears it; new meeting clears it; no layout height.
- Deciding conditions broken one at a time; each turned a test red.

**Changes beyond the toggle effect.** The resize bottom-pin respects off/paused. The five scroll-on-send calls are unchanged from bc9b0dfa (ruling: your own message jumps into view, toggle off too).

**Not exercised.** Real app/layout: wheel and touchpad feel, scroll keyboard shortcuts during streaming, smooth-scroll interplay, button position and look (light theme too), click with mouse passthrough on (whole window ignores the mouse, as for other buttons), the fade-in transform on the row measurement. Only one of the five send paths is tested (same code).

**Known limits.** The button is judged once, when the answer appears: an answer that starts in view and grows past the bottom shows no button. A final-only Live/system message counts as a new answer, errors included.

**After review (705f64d0).** Resume needs a downward scroll (within 40px) or being at the bottom, so gentle and touchpad scroll-ups stay paused. 45/45 across the three files, tsc 0. Lines above saying 19/19, 41/41, or that sending does not move the view, are superseded.
