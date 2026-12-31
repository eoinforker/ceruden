# Census checklist

Read this before delivering a mockup, as a compact pre-flight check against the reference. It restates the census fields and the state-fidelity rules from `SKILL.md` in checklist form so you can walk through them fast, or use it to audit a mockup someone else produced.

## Census fields

- [ ] **PALETTE** - every distinct color in the reference is listed with an exact hex value, not a nearest-named color. Backgrounds, text, accent, and secondary colors are all present.
- [ ] **TEMPERATURE** - the reference is classified warm, cool, or neutral, and every neutral color in the render matches that temperature, read off the channels rather than by eye: red above blue is warm, blue above red is cool, the two equal is neither. It is the same read `SKILL.md` Step 3 rule 1 runs on each near-grey as it is extracted, so a palette that was read correctly arrives here already agreeing. The neutrals are the backgrounds, surfaces, text, borders and the page ground, never the tokens that read as a color (accent, brand fill, success green, notification red, a gradient's stops) - a warm red inside a cool screen is the reference's own. A neutral leaning against the census is a render bug; one sitting dead even is a look-again, since a flat grey is both a color a reference can contain and the shape of a skipped extraction.
- [ ] **PHOTOS** - every photographic region is counted with its approximate dimensions and content ("hero portrait 390x500", "food circle 60x60 x3").
- [ ] **ITEMS PER SECTION** - every repeating group (list rows, cards, tabs, buttons) has an exact count, not an approximation, and the count is of the fully visible items only. An item the frame clips is counted on `CUT OFF AT EDGE` and nowhere else, so three whole rows and a half row is `3 list rows` here, not four.
- [ ] **CUT OFF AT EDGE** - every item the frame clips is listed with the edge that cuts it and how much of it shows ("list row 4, bottom edge, top half visible"), counted separately from the fully visible ones, or the line reads `none`. The edge is what the frame rule reads, so a cut with no edge named cannot be checked.
- [ ] **SCROLL CUE** - a scrollbar or scroll indicator the reference shows with nothing clipped is recorded here, naming what scrolls and where the bar sits, or the line reads `none`. It never goes on `CUT OFF AT EDGE`: a bar is not an item, so the clipped-item checks have nothing to check on one.
- [ ] **ACTIVE STATES** - the selected/active element in each group is named, with the specific visual signal that marks it as active, and any signal that is a color names its `PALETTE` role in parentheses rather than describing the color in words. A role word like "accent-color" points at no entry, and a signal left colorless leaves the render to choose.
- [ ] **BUTTON FILLS** - every button is classified filled-dark, filled-color, outlined, or ghost, and names in parentheses the `PALETTE` role its fill or border uses rather than repeating that role's hex.
- [ ] **One home per hex** - every hex in the census is on the `PALETTE` line, and every other line that mentions a color names a role instead. A fill carrying its own hex is a second copy to keep true, and the reverse pass below cannot catch it drifting: it sits on a census line, which is all that pass asks of a literal. A color that matches no `PALETTE` entry is a palette omission, since that line is every distinct color.

## State-fidelity rules

- [ ] Filled buttons use `background-color`, not a border-only style, when the reference shows a solid fill.
- [ ] Outlined buttons use `border` with a transparent background when the reference shows no fill.
- [ ] The active navigation tab differs from inactive tabs by at least two simultaneous signals (icon style, color, indicator dot/line, weight) - a single color change is not enough.
- [ ] Floating action buttons have visible elevation (`box-shadow`), correct size (56-64px), and correct overlap with whatever they sit above.
- [ ] Notification dots are sized 8-10px, colored to match the reference, and have a ring in the surrounding background color.
- [ ] Photo regions use real `<img>` tags (picsum.photos, i.pravatar.cc), never a gradient, a solid block or a flat SVG shape, and no two general photos share a `random` seed.
- [ ] The delivery note says the file pulls its photos from those two hosts and needs a connection to show them. Self-contained is a claim about files, not about the network: offline, every photo slot renders a broken-image icon. Where the user has said it will be opened offline, the real photographs are embedded as data URIs instead.
- [ ] No raw hex values exist outside the `:root` custom-property block - gradient stops included, which means each UI gradient is one role-named token holding the whole expression, never one token per stop and never written inline.
- [ ] Item counts in the render match item counts in the census exactly - no added "filler" items, nothing dropped to save space. Count a clipped group against both of its lines: the render holds the `ITEMS PER SECTION` count plus every item on `CUT OFF AT EDGE`, so a markup total equal to the count line alone means the clipped item was dropped or completed.
- [ ] Every clipped item is still clipped in the render, cut by the edge the census names and inside the item rather than in the gap between two - never completed into a full row, never dropped, never replaced by empty space.
- [ ] When `CUT OFF AT EDGE` or `SCROLL CUE` is not `none`, the mockup sits in a frame container at the census width with `overflow: hidden`, and its height is `height: 844px` only if the census names a cut at the bottom or top edge or a vertical scroll cue - `min-height: 844px` otherwise. Check this first, in both directions: a frame free to grow under a vertical cut renders that item in full, and a frame fixed in height under a horizontal-only cut hides the items past its bottom edge. Every count matches in both cases.
- [ ] A horizontally clipped row runs past the frame instead of fitting inside it: no wrapping, each item at its census width. A row that shrinks or wraps its items renders the peeking one whole.
- [ ] A scroll cue is rendered as the bar the reference shows: a styled element where the reference's thumb sits at a position, the platform's own track where it does not. Not left to `overflow-y: auto`, which renders nothing when the counted content stops at the frame's edge - and not to `overflow-y: scroll` either where the thumb has a position, since with nothing overflowing that track comes back full-length, and on an overlay-scrollbar platform it paints nothing at rest. No rows were added to make a bar appear.
- [ ] Both overflow axes are written out whenever either one is not `hidden`. `overflow-y: scroll` alone leaves `overflow-x` computing to `auto`, and the horizontal bar that can appear there is an element the reference never showed.
- [ ] A modal, sheet or menu over a dimmed screen renders as three layers: the screen behind at its true colors with its counted items, then a scrim, then the overlay. The scrim is one `PALETTE` entry with its opacity (`scrim=#000000 @ 40%`, marked `[estimated]` when read off pixels), never a darkened copy of each color sampled through it. A palette read through the dim bakes the scrim into every token, and the screen is wrong everywhere the moment the overlay closes.
- [ ] Icons are inline SVG with a metaphor that matches the label, never emoji.
- [ ] Any UI gradient (not a photo) has at least 3 color stops, and the census PALETTE line carries those stops under the gradient's role rather than as separate roles.
- [ ] Every literal color in the file traces back to something: a census PALETTE entry, a stop inside a gradient token that line names, or a `:root` token marked as not from the reference (the page ground behind a fixed frame is the only one the method creates).

## Final pass

Walk the census top to bottom one more time. For each line, point to the exact place in the rendered HTML that satisfies it. A census line with nothing to point to is a bug - fix the render, not the checklist.

Then walk it in reverse: search the file for `#` and `rgb`, and point every literal you find back at a census `PALETTE` entry, a named gradient's stop set, or a marked not-from-the-reference token. This pass catches what the first one structurally cannot - a color the render invented satisfies every census line, because it is not on any of them.

While the literals are in front of you, read the neutrals among them against the TEMPERATURE line. That pass is not the same as the one above: a cool grey in a warm palette traces back to the census PALETTE line perfectly and is still the mismatch rule 4 calls visible at thumbnail size.
