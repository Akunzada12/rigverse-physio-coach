# RigVerse design system

The rules behind the interface. The values live in `frontend/src/design/tokens.js`; Tailwind, the 3D scene and the charts all read them from
there. Change a value in that file, never in a page.

## Idea

Two rooms. **The clinic** is white and quiet: lists, forms, results. **The stage** is deep navy: anything that shows a moving body (3D
character, camera, live session). Moving from one to the other tells people they went from reading to moving.

RigVerse is a supervised practice and research tool, not a medical device. The design must never suggest a diagnosis or a score.

## Colour

| Role | Token | Use |
|---|---|---|
| Page, panels | `canvas`, `surface` | clinic background, panels |
| Lines | `line`, `line-strong` | dividers; borders of controls |
| Text | `ink`, `body`, `muted` | headings; text; help text |
| Stage | `navy-900`, `navy-950` | viewport; control bars |
| Action | `teal-600`, `teal-300` on the stage | the one main action of a view, selection, focus |
| Matches reference | `match` | green, with a tick |
| Needs correction | `adjust` | amber, with a triangle |
| Could not assess | `unseen` | blue-violet, with a crossed eye |
| Pain, delete, errors | `danger` | red. Never used for a repetition that needs correction |

A result is always **colour + icon + words**. Teal is not used for results.

## Type

Manrope (variable, bundled, no web request); Noto Naskh Arabic for Urdu. Page titles 30 px extra bold, section titles 18 px bold, text 16 px,
help 14 px. Nothing smaller. Numbers that change or line up use `.num` (equal-width digits). No uppercase labels, no text above headings.
Text size can be scaled from Settings, so sizes are in `rem`.

## Shape and space

Radius: 8 px controls, 10 px panels. Panels have a 1 px line and no shadow; shadows are only for things that float (menu). Spacing in steps of
4 px; 24 px between panels. A panel groups things that belong together: do not put a panel in a panel, and prefer rows in one panel to a grid of cards.

## Components

| Need | Use |
|---|---|
| Page title with actions | `PageTitle` |
| Group with a title | `Section` (`flush` for lists and tables) |
| A few numbers | `Facts`, one strip, not separate cards |
| Repetition results | `Outcome`, `OutcomeBar` |
| Choice of 2 to 4 | `Segmented`; radio rows with `.choice` in forms |
| Nothing to show, failed, waiting | `Empty` (says what to do next), `LoadError` (with retry), `Spinner` |
| Moving character | `MovementPlayer`; only one 3D canvas per page |
| Angle over time, allowed range | `AngleCurve`, `RangeGauge` |
| Camera | `CameraPreview`, `TrackingStatus`, `CameraAdvice` |
| Character choice | `CharacterPicker` |

Buttons: `.btn` plus one of `btn-primary`, `btn-secondary`, `btn-ghost`, `btn-danger`; on the stage `btn-stage`, `btn-stage-primary`. One primary per view.

## The characters

Original, built in code: **standard**, **long-limbed**, **short with a large head**. All get the same joint angles, so the body changes the look and
never the comparison. The pictures in `frontend/public/art` are rendered from the same rig (`frontend/tools/render-art.html`).

## Motion

The exercise is the only thing that moves for long. Otherwise: 150 ms colour change on controls, a short fade for new feedback, a tick on the
repetition counter. "Reduce motion" (Settings or the system) removes these and camera glides; the demonstration still plays because it is the lesson,
and can be paused.

**Sign-in and registration** are the only pages where the character answers the interface: it practises while nobody is typing, looks at the field in use, covers its eyes for
the password, shakes its head when the form is refused and raises its arms on success (`three-animation/greeter.js`). The arc beside each arm is the character's real
shoulder angle. The coach can be paused, and with "Reduce motion" it changes posture without moving in between and nobody waits for the welcome.

## Words

Plain, short, second person. **One correction at a time.** Results are "Matches reference", "Needs correction", "Could not assess". No overall percentage or
clinical score. Buttons say what happens. Every string has an Urdu entry (`src/i18n/strings.js`, checked by a test).

Never show invented numbers, quotes or claims. Simulated data is labelled wherever it appears. If something was not measured, say "No data collected".

## Accessibility

Text contrast at least 4.5:1. Visible focus on everything (teal in the clinic, amber on the stage). Controls at least 36 px high, 44 px for main ones.
Real `button`, `a`, `label`, `table`. Feedback is announced with `aria-live`; the pain panel takes focus. High contrast mode uses black, white and thick
borders. Layout works right-to-left: use `ps-`, `me-`, `start-`, not left and right. Only timelines stay left-to-right.

## Do not

Gradients, glass effects, glow, floating decorations, stock photos, emoji as icons, card grids, uppercase labels, or new colours outside the tokens.
