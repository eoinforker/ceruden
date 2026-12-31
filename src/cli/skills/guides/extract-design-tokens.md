---
name: extract-design-tokens
description: 'Extracts a design-token set - palette, type, spacing, radii, shadows, motion - from a live URL, screenshots, or a CSS file, into CSS custom properties plus a JSON file in Design Tokens Format Module 2025.10. Trigger on "extract design tokens from this site", "pull the tokens from this screenshot", "turn this CSS into tokens", "build a token file from this URL". Do not use to find token drift in an existing codebase - use audit-design-tokens for that.'
license: MIT
---

# Extract design tokens

Pull a named, source-linked design-token set out of a URL, a set of screenshots, or a CSS dump. Output both a `:root` CSS block and a JSON file in the shape [Design Tokens Format Module 2025.10](https://www.designtokens.org/TR/2025.10/format/) gives it, where each `$value` follows the rules for its `$type` rather than carrying the CSS value as authored.

## When to run this

Run when the user gives you one or more of:

- A live URL - fetch it, read linked stylesheets, inline styles, and computed values.
- One or more screenshots - read colors, proportions, and type visually.
- A CSS or SCSS file, pasted or attached.

If none of the three are present, ask for one. Do not guess a palette or scale from a text description alone.

## Step 1 - capture, in this order

Work through these six groups. A group that is hard to read is not a reason to skip it - mark it not extracted instead (Step 4).

1. **Palette** - the hex colors that carry a structural role, each with a role label (naming rule in Step 2). Typically 5 to 8. That is the range to expect, not a count to hit: a source outside it in either direction is Step 3.
2. **Typography** - 1 to 2 font families plus the type scale (the distinct font sizes in use, largest to smallest).
3. **Spacing** - the base unit (commonly 4px or 8px) and the ramp built from it.
4. **Radii** - up to 3 border-radius values, smallest to largest.
5. **Shadows** - up to 3 box-shadow values, smallest to largest.
6. **Motion** - transition/animation durations and easing curves, only if the source shows motion (a CSS transition or animation, on a hover state or anywhere else, or a GIF or video the user provides). A hover color with no transition behind it is a state, not motion (Edge cases). If the source gives no signal that motion exists at all, mark it not extracted instead (Step 4).

Source-specific reading:

- **URL**: fetch the page, read linked CSS and inline styles, prefer computed values over declared ones when a variable gets overridden downstream. Computed values settle which declaration wins - they do not settle what the token says. For lengths, record the unit the winning declaration was authored in (Step 8). A computed value also resolves under one color scheme, so a page with a dark theme returns only the theme you fetched under: check for a `prefers-color-scheme` block or a theme selector before treating one palette as the palette (Step 9).
- **Screenshot**: read colors and proportions visually. State in the source footer that these are visual estimates, not exact hex/px reads. A picture cannot show a unit either: every length read off a screenshot is a pixel estimate, and a `rem` or fluid scale looks identical to a fixed one - say that rather than presenting px as the authored value.
- **CSS file**: read custom properties and literal values directly. This is the highest-confidence source - prefer it over a screenshot of the same page when both are available.

## Step 2 - name every token by role, not by value

Never name a token after its value. `--blue-500` breaks the day the brand color changes; `--accent` does not.

Use this naming pattern, adapted to what the source actually contains:

- Color: `--bg-primary`, `--bg-secondary`, `--surface`, `--text-primary`, `--text-secondary`, `--accent`, `--accent-hover`, `--success`, `--danger`, `--warning`, `--border`
- Typography: `--font-heading`, `--font-body`, `--text-xs` through `--text-xl` (only the steps actually present)
- Spacing: `--space-1` through `--space-n`, built off the base unit
- Radii: `--radius-sm`, `--radius-md`, `--radius-lg`
- Shadow: `--shadow-sm`, `--shadow-md`, `--shadow-lg`
- Motion: `--duration-fast`, `--duration-slow`, `--ease-standard`

A source with only 2 shadow levels gets 2 tokens, not 3 padded ones. If the source's own class or variable names already suggest a role - a class called `.btn-primary` using a specific blue - use that signal for the role label.

## Step 3 - a palette outside 5 to 8

### More than 8 colors

If the source has more than 8 genuinely distinct colors:

1. Keep the 5-8 that carry a clear structural role: background, text, one or two accents, one or two status colors, border.
2. List every other color under a `## Long tail` note, with its hex and where it appeared, flagged for cleanup.
3. Tell the user this points at token-set consolidation, and that the `audit-design-tokens` skill is built for finding and merging near-duplicate colors across a whole codebase.

### Fewer than 5 colors

Some designs are built on three colors and a lot of whitespace. Emit the three. The 5 to 8 in Step 1 is the range a typical source falls in, not a quota the output has to reach, and a palette padded up to it invents every color past the source's own - which Step 4 and the Do-not list forbid in the same words.

Padding is tempting at this end because it does not look like invention. Deriving `--text-secondary` as the text color at 60% opacity, or a `--border` as some light grey mixed between background and text, produces plausible values by a plausible method, and the values still go in the set without the source ever showing them. A derived color is harder to catch than a guessed one for exactly that reason. If the source displays no secondary text color, it does not have one.

Two things keep a small palette honest:

- **One distinct value, one token.** Where the source uses the same hex for two structural roles - a page background and a card surface both `#FFFFFF` - name it for the role it plainly serves and alias the second to it, rather than declaring the same color twice. Two independent tokens claim a distinction the source does not make, and the day one of them moves the design changes in a way the source never showed.

```css
--bg-primary: #ffffff;
--surface: var(--bg-primary);
```

```json
"surface": { "$value": "{color.bg-primary}", "$type": "color" }
```

- **Say the size in the footer.** `palette: 3 colors, the full set the source uses`. Without it a three-token palette reads as an extraction that stopped early, and the next person re-runs the job hunting for what you missed. This is not the Step 4 marker and must never be written as one: not extracted means the source could not be read, and a source with three colors was read completely.

## Step 4 - never invent a missing value

If a group has no usable source data, do not estimate. Mark the group not extracted, per group rather than for the whole output. A source with a clear palette but no visible motion still yields five clean groups and one honest gap.

The marker has one shape per output, and neither is free-form prose. A sentence dropped into a CSS block or a JSON `$value` does not survive the file it is written into.

**In CSS it is a comment.** Bare text inside `:root { }` is not a declaration, so the parser discards it along with everything up to the next semicolon - and that is the next token in the block. A not-extracted palette written as bare text deletes the first real token after it, silently. The marker only looks harmless when it lands on the last group in the block, where nothing follows it to lose.

```css
/* Motion: not extracted - provide a screenshot/URL and re-run */
```

**In JSON it is an empty group carrying `$description`.** The group keeps its key and states the reason:

```json
"motion": { "$description": "not extracted - provide a screenshot/URL and re-run" }
```

Never hang the sentence on a leaf token. 2025.10 requires `$value` on every token and requires that value to follow the rules for its `$type`, so `{ "$value": "(not extracted...)", "$type": "duration" }` fails validation and takes the rest of the file down with it. A group with no source data has no token names to put it under in the first place. An empty group is explicitly allowed by 2025.10 as placeholder structure, which is exactly what this is.

**Never drop the group from either output.** A missing `motion` key does not read as "not measured", it reads as "this design has no motion" - a claim the source never made. That is the same failure this step exists to prevent, arriving by omission rather than by estimate.

## Step 5 - gradients

If a background or fill is a gradient, do not collapse it to one flat hex. Store the whole expression under one role name, stops in order:

```css
--accent-gradient: linear-gradient(135deg, #6366f1 0%, #8b5cf6 50%, #ec4899 100%);
```

A gradient is one role, not one role per stop. Its stops are not palette entries: they do not count toward the 5 to 8 colors of Step 1, and they never appear on the Step 3 long tail. Three stops of one gradient are one thing the source shows in one place, not three colors competing for a role, and listing them for cleanup asks the user to merge a gradient into itself. The one token sits with the palette in both outputs: under the `/* Palette */` header in CSS, in the `color` group in JSON.

In JSON, use `"$type": "gradient"` with `"$value"` as an ordered array of stops, each `{ "color": ..., "position": ... }` with the position as a number from 0 at the start of the gradient's axis to 1 at the end. Convert the CSS percentages: `50%` is `0.5`. A stop's `color` is a color value, so it is the object Step 6 describes rather than the hex string - the type's rules reach inside the stop list.

That array carries the stops and nothing else, so everything outside the stop list has nowhere to go - the direction (`135deg`), the gradient function itself, any repeat or size argument. Dropped, a `linear-gradient(135deg, ...)` and a `radial-gradient(...)` over the same stops emit the same token, and nobody reading the JSON can rebuild either one. Put the full CSS expression in the token's `$description`, the same remedy Step 8 uses for a `clamp()` the `dimension` type cannot hold: tooling gets a valid gradient, a human still sees the real rule.

```json
"accent-gradient": {
  "$type": "gradient",
  "$value": [
    { "color": { "colorSpace": "srgb", "components": [0.3882, 0.4, 0.9451], "hex": "#6366F1" }, "position": 0 },
    { "color": { "colorSpace": "srgb", "components": [0.5451, 0.3608, 0.9647], "hex": "#8B5CF6" }, "position": 0.5 },
    { "color": { "colorSpace": "srgb", "components": [0.9255, 0.2824, 0.6], "hex": "#EC4899" }, "position": 1 }
  ],
  "$description": "linear-gradient(135deg, #6366F1 0%, #8B5CF6 50%, #EC4899 100%)"
}
```

The CSS token and the JSON token describe the same gradient, so read them against each other before delivering: same stop colors in the same order, the same positions, and an expression in `$description` that matches the custom property byte for byte.

## Step 6 - output format

Always output all three parts, in this order: CSS block, JSON block, source footer. Never output only one or two.

### CSS block

A single `:root { }` block, grouped by section with a comment header per group, in the Step 1 capture order:

```css
:root {
  /* Palette */
  --bg-primary: #0f172a;
  --bg-secondary: #1e293b;
  --accent: #6366f1;
  --text-primary: #f8fafc;
  --text-secondary: #94a3b8;

  /* Typography (authored in rem, root 16px) */
  --font-heading: 'Inter', system-ui, sans-serif;
  --font-body: 'Inter', system-ui, sans-serif;
  --text-sm: 0.875rem;
  --text-base: 1rem;
  --text-lg: 1.25rem;
  --text-xl: 2rem;

  /* Spacing (base 4px) */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 16px;
  --space-4: 24px;

  /* Radii */
  --radius-sm: 4px;
  --radius-md: 8px;
  --radius-lg: 16px;

  /* Shadows */
  --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.06);
  --shadow-md: 0 4px 12px rgba(0, 0, 0, 0.1);

  /* Motion */
  --duration-fast: 150ms;
  --ease-standard: cubic-bezier(0.4, 0, 0.2, 1);
  --transition-standard: var(--duration-fast) var(--ease-standard);
}
```

### JSON block

Follows the W3C Design Tokens Community Group format, [version 2025.10](https://www.designtokens.org/TR/2025.10/format/): every leaf token is an object with `$value` and `$type`, grouped by the same sections as the CSS, and each `$value` in the shape that version gives its type.

```json
{
  "color": {
    "bg-primary": {
      "$value": { "colorSpace": "srgb", "components": [0.0588, 0.0902, 0.1647], "hex": "#0F172A" },
      "$type": "color"
    },
    "accent": {
      "$value": { "colorSpace": "srgb", "components": [0.3882, 0.4, 0.9451], "hex": "#6366F1" },
      "$type": "color"
    }
  },
  "typography": {
    "font-heading": { "$value": ["Inter", "system-ui", "sans-serif"], "$type": "fontFamily" },
    "text-base": { "$value": { "value": 1, "unit": "rem" }, "$type": "dimension" }
  },
  "spacing": {
    "space-2": { "$value": { "value": 8, "unit": "px" }, "$type": "dimension" }
  },
  "radii": {
    "radius-md": { "$value": { "value": 8, "unit": "px" }, "$type": "dimension" }
  },
  "shadow": {
    "shadow-sm": {
      "$type": "shadow",
      "$value": {
        "color": { "colorSpace": "srgb", "components": [0, 0, 0], "alpha": 0.06 },
        "offsetX": { "value": 0, "unit": "px" },
        "offsetY": { "value": 1, "unit": "px" },
        "blur": { "value": 2, "unit": "px" },
        "spread": { "value": 0, "unit": "px" }
      },
      "$description": "0 1px 2px rgba(0, 0, 0, 0.06)"
    }
  },
  "motion": {
    "duration-fast": { "$value": { "value": 150, "unit": "ms" }, "$type": "duration" },
    "ease-standard": { "$value": [0.4, 0, 0.2, 1], "$type": "cubicBezier" },
    "transition-standard": {
      "$value": {
        "duration": "{motion.duration-fast}",
        "delay": { "value": 0, "unit": "ms" },
        "timingFunction": "{motion.ease-standard}"
      },
      "$type": "transition",
      "$description": "150ms cubic-bezier(0.4, 0, 0.2, 1)"
    }
  }
}
```

### A color is an object, not a hex string

A `color` `$value` is an object for the same reason a dimension is: the value has to follow the rules for its `$type`. In 2025.10 the `color` type defers to the [Color module](https://www.designtokens.org/TR/2025.10/color/), which requires two properties - a `colorSpace` naming the space, and a `components` array whose entries are each a number or the `none` keyword - and allows two more: an `alpha` between 0 and 1, assumed to be 1 wherever it is left out, and a `hex` fallback that has to be written in six-digit CSS hex notation. So `"$value": "#0F172A"` is the same invalid-by-type error as `"8px"` under a `dimension`.

```json
"bg-primary": {
  "$type": "color",
  "$value": { "colorSpace": "srgb", "components": [0.0588, 0.0902, 0.1647], "hex": "#0F172A" }
}
```

- **The components are the channels, not the hex.** Under `srgb` each of the three is a number from 0 to 1, so an 8-bit channel is its value over 255. Write four decimal places: adjacent 8-bit values sit 1/255 apart, about 0.0039, so a rounding error of 0.00005 cannot reach the neighbouring value and the hex is recoverable from the components exactly. `0.058823529411764705` claims a precision the source never had, and two decimals lose the channel.
- **Keep the `hex` on an opaque color and drop it on a translucent one.** It is optional either way, and on an opaque color it earns its place: it is the value the CSS block carries, which makes it the cross-check for the components sitting next to it. On a color with an `alpha` below 1 it is a fallback that renders wrong - six digits have nowhere to put the alpha, so a consumer falling back on it paints a 6% black shadow solid black. The authored expression goes in `$description` instead, the remedy Steps 5 and 8 already use.
- **An authored color space stays that color space.** `oklch`, `lab` and `display-p3` are all on the module's list, and converting a wide-gamut color into `srgb` components clips it to what sRGB can show - Step 8's principle arriving on color instead of on length. Take the space from the winning declaration and give its components in the order and ranges the module defines for that space; `srgb` is the right answer only where `srgb` is what the source authored.
- **A color read off a screenshot is still an estimate.** Four decimals convert a hex, they do not measure one, so a visually read palette does not become exact by being written in components. The footer still says it was a visual read (Step 1).

Every color value in the output follows this, not only the ones in the `color` group: a gradient stop's `color` (Step 5) and a `shadow`'s `color` sub-value are both a color value or a reference to a color token, which means this object or a `{color.accent}` alias. None of it moves the count - a color object is one leaf token with one `$value`, the same way a composite is.

### Composite types carry an object, not the CSS string

A `$value` has to follow the rules for its `$type`, and in [Design Tokens Format Module 2025.10](https://www.designtokens.org/TR/2025.10/format/), the Final Community Group Report of 28 October 2025, most of the types this skill emits want an object rather than the CSS value as authored - `color` among them, per the subsection above. `fontFamily` takes a string only where the value is one font name, and an array where it is a stack, per the subsection below. `dimension` is a numeric `value` with a `unit` of `"px"` or `"rem"`, `duration` is a numeric `value` with a `unit` of `"ms"` or `"s"`, and `shadow` is a composite of `color`, `offsetX`, `offsetY`, `blur` and `spread` whose four offsets are each a dimension - so `"$value": "8px"` under `dimension`, `"$value": "150ms"` under `duration` and `"$value": "0 1px 2px rgba(0, 0, 0, 0.06)"` under `shadow` are all one error: a CSS value sitting in a slot that does not accept one. It is the same error as a `clamp()` stored as a `dimension` (Step 8) and a gradient flattened to its stops (Step 5), and naming the version is the point - an unversioned claim about a moving document is what let three of these stand in this skill's own worked example.

Three things the split gets wrong on the way out:

- **Every sub-value is a dimension, so it is a dimension object.** A shadow with no spread writes `"spread": { "value": 0, "unit": "px" }` - never a bare `0`, never `"0px"`, never the key left out. The spec wants all five, and the string form is the outer error arriving one level down: a unit has to be there, and in its own key rather than glued to the number.
- **A layered `box-shadow` is one token, not one per layer.** Two comma-separated shadows under one role become an array of two shadow objects under a single `$value`. One role, one token: the rule Step 5 states for a gradient's stops, arriving on the other composite. Splitting them invents a `--shadow-sm-1` and a `--shadow-sm-2` the source never had, and Step 2 forbids the names on top of that.
- **`$description` still carries the CSS expression, byte for byte.** It is the remedy Step 5 and Step 8 already use, and it is what keeps whatever the five sub-values do not hold - an `inset` keyword among them - readable after the split. Read the two forms against each other the way Step 5 asks of a gradient: same color, same offsets, same blur, and an expression in `$description` that matches the custom property exactly.

The token count is untouched by any of this. A composite is one leaf token with one `$value`, whatever that value contains, so five sub-values are not five tokens and two layers are not two.

### A font stack is an array, not one string

`fontFamily` was the one type this skill named as taking the value as authored, and the worked block
read `"$value": "Inter, system-ui, sans-serif"`. Section 8.3 of 2025.10, read off the document rather
than from memory, represents the type as "a font name or an array of font names (ordered from most to
least preferred)" and requires the value to be "either a string value containing a single font name or
an array of strings, each being a single font name". Three names joined by commas is neither: it is the
CSS value as authored sitting in a slot that takes one name, the same invalid-by-type error as `"8px"`
under a `dimension`, and it was the last primitive in this skill still carrying it.

```json
"font-heading": { "$value": ["Inter", "system-ui", "sans-serif"], "$type": "fontFamily" }
```

- **One name is the string, a stack is the array.** A source whose heading font is a single family
  emits the string. The array arrives with the second name, and the CSS fallback chain is exactly that
  case, so most sets land on the array.
- **The order is part of the value.** The spec reads the array most to least preferred, which is the
  order the declaration was written in, so the array follows the declaration and nothing in it gets
  sorted or deduplicated.
- **A generic family is one of the names.** `system-ui`, `sans-serif` and `monospace` are the last
  entries of the stacks this skill reads, and the spec's own example carries `sans-serif` as an array
  entry, so they stay in rather than being dropped as CSS keywords.
- **CSS quotes are syntax, not part of the name.** `--font-heading: 'Inter', system-ui, sans-serif`
  quotes the first family because CSS needs it for names with spaces or names that collide with a
  keyword. The token carries the name, so the entry is `"Inter"` and the quoting does not travel.
- **The count is untouched.** An array `$value` is one leaf token with one value, the way a gradient's
  stop list and a layered shadow already are, so a three-name stack is one token against one custom
  property and not three.

### An easing curve is four numbers, not a function call

`--ease-standard` is named in Step 2 and the motion group showed only its `duration` sibling, so `cubicBezier` was the one type this skill asks for and never rendered. In 2025.10 its `$value` must be an array of four numbers, read as two control points in the order `[P1x, P1y, P2x, P2y]`, so `cubic-bezier(0.4, 0, 0.2, 1)` keeps its four arguments in order and loses the keyword and the parentheses. `"$value": "cubic-bezier(0.4, 0, 0.2, 1)"` is the CSS-string error arriving on another primitive that had escaped it.

The bounds are not symmetric: the x coordinates are restricted to `[0, 1]` and the y coordinates can be any real number. Three things follow.

- **An overshoot keeps its number.** `cubic-bezier(0.34, 1.56, 0.64, 1)` is `[0.34, 1.56, 0.64, 1]`, and `1.56` is legal where it sits, because it is a y. Clamping it to 1 to fit a range it was never in deletes the overshoot, which is the behavior the curve was authored for - Step 8's rule against the tidier value, arriving on motion.
- **An x outside the range is not a near-miss to correct.** `[1.2, 0, 0.2, 1]` is not a legal value, and `cubic-bezier(1.2, 0, 0.2, 1)` is not a legal declaration either, so the browser dropped it and it was never what the element used. Read the next winning declaration instead of pulling the number back to 1.
- **A keyword converts, and two other timing functions do not.** [CSS Easing Functions Level 1](https://www.w3.org/TR/css-easing-1/) gives `ease` as `cubic-bezier(0.25, 0.1, 0.25, 1)`, `ease-in` as `(0.42, 0, 1, 1)`, `ease-out` as `(0, 0, 0.58, 1)` and `ease-in-out` as `(0.42, 0, 0.58, 1)`, so an authored keyword is a `cubicBezier` token carrying the converted array, with the keyword itself in `$description`. `steps()` is a step easing function and the `linear` keyword is the identity function, and neither is a cubic Bézier, so neither is a `cubicBezier` token: do not fit four numbers to a curve that has none. Say in the footer which timing function the source authored, and leave the shape of that token to the user rather than inventing one.

### A transition is the pairing, not two loose primitives

Step 2 names `--duration-fast`, `--duration-slow` and `--ease-standard`, and the motion group has emitted them loose: two durations, one curve, and nothing saying which belongs to which. The pairing is in the source. A declaration reading `transition: opacity 150ms cubic-bezier(0.4, 0, 0.2, 1)` binds that duration to that curve, and splitting it into two tokens drops the one thing the declaration said beyond the two numbers. A consumer holding a fast duration, a slow duration and one curve has to guess which pairs with which, and a guess standing in for something the source stated plainly is what Step 4 refuses everywhere else in this skill.

2025.10 has the type for it. Section 9.5 defines `transition` as a composite whose `$value` is an object of exactly three sub-values: a `duration`, a `delay` which is also a duration, and a `timingFunction` which is a cubic Bézier. Each one is either the value written out or a reference to a token of that type, which section 9 allows for every composite. So the pairing gets a token of its own and the numbers stay where they already live.

- **The sub-values are references, not copies.** `"duration": "{motion.duration-fast}"` and `"timingFunction": "{motion.ease-standard}"`, never the duration object or the four-number array written a second time. The primitives are the named roles and the composite's job is the pairing, so a composite carrying its own `150` is a second home for a value that has one, and nothing in either block reads the two against each other.
- **`delay` is required, and a declaration that names none has a delay of zero.** All three sub-values are mandatory in 9.5. [CSS Transitions Level 1](https://www.w3.org/TR/css-transitions-1/) gives `transition-delay` an initial value of `0s`, so a source that writes one time is not silent about the delay - it ran without one, and `{ "value": 0, "unit": "ms" }` is that reading rather than an estimate. It is written out rather than referenced, because no role in the set is named for it, and adding `--duration-none` to carry a zero would be naming a token after its value against Step 2.
- **No pairing in the source, no composite.** A CSS file listing durations and curves in a variables block and never putting them in one `transition` shows the primitives and not the pairing. Emit the primitives alone and leave the pairing out: inventing one is Step 4 arriving on motion, and it is the easier mistake to make here because the two halves are sitting right there.

In the CSS block the composite is one custom property built from the two it pairs, `--transition-standard: var(--duration-fast) var(--ease-standard);`, which is the same single home for each number on that side and is usable as written, since a `transition` shorthand carrying one time reads it as the duration and leaves the delay at its initial `0s`. The count rule below is untouched: one custom property against one leaf token, the way a shadow is.

### The typography group is a group, not a composite

Step 1 captures two things under typography: 1 to 2 font families and the type scale. Step 2 names them `--font-heading`, `--font-body` and `--text-xs` through `--text-xl`, and the JSON files them under a `typography` key as `fontFamily` tokens and the type scale's `dimension` tokens. That key is a group name and nothing more. Section 9.2 of 2025.10 keeps groups and composites apart and says a tool must not infer a token's type from the group it happens to sit in, so a group called `typography` does not put a `typography` token anywhere in the set, and none of these is one.

It stays that way until the capture order grows. Section 9.8 defines the composite as an object of exactly five sub-values - `fontFamily`, `fontSize`, `fontWeight`, `letterSpacing` and `lineHeight` - each one the value written out or a reference to a token of that type. This skill reads the first two. Emitting the composite today would mean inventing the other three, which is Step 4 arriving on type, and it is not the `transition` case above: there, all three sub-values are types this skill already captures and only the pairing had to be read off the source. Here three of the five were never read at all.

Three things to get right when the capture does grow:

- **Each missing sub-value is a primitive first, with its own type and role name.** A weight is a `fontWeight`, a letter spacing is a `dimension`, a line height is a `number`. Each needs a line in Step 1's typography group and a name in Step 2's pattern before a composite can reference it, the way the composite above references a duration and a curve that already had names. A screenshot supplies none of the three: a weight read off stroke thickness is a guess, and a line height measured in pixels is the estimate Step 4 refuses.
- **`lineHeight` is a `number`, the one sub-value that breaks the pattern.** 8.7 wants a plain JSON number, and 9.8 reads it as a multiplier of the `fontSize`, so `line-height: 1.5` is the value as authored. `line-height: 24px` is not: a unit makes it a dimension rather than a number, and turning it into a multiplier means dividing by the font size, which is the computed read Step 8 refuses. A line height authored in px stays a dimension primitive, and the composite cannot take it.
- **`fontWeight` has a closed set of legal values.** 8.4 takes a number from 1 to 1000, or one of the spec's own keywords, each an alias for an exact number - `normal`, `regular` and `book` are all 400, `bold` is 700. Everything else is invalid and tools must reject it, which catches a capitalised `Bold`, a quoted `"600"`, and the CSS keywords `bolder` and `lighter`, which compute against the inherited weight and so name no weight on their own.

### The two blocks carry the same set

Read them against each other before delivering, the way Step 5 already asks of a gradient's two forms. Every custom property in the CSS block has its token in the JSON, every group in one is a group in the other, and the not-extracted markers stand in both. There is exactly one legal divergence in the whole set: a `clamp()` is one custom property in CSS and a floor plus a ceiling in JSON, because the `dimension` type in 2025.10 cannot hold the expression (Step 8). Anything else on one side and not the other is a token that block deletes - the failure Step 7 describes, arriving inside a single answer instead of across two.

The count is the fast version of the check. Custom properties in the CSS block, leaf tokens in the JSON, and the two numbers differ by one for each `clamp()` in the set and by nothing else. A composite changes the shape of one side and not the set: `--shadow-sm` is one custom property and one leaf token whether its `$value` is an object, an array of two, or the string it should never have been. A color object does the same - `--bg-primary` is one property against one token whether the JSON holds a hex string or the `colorSpace` and `components` that replaced it.

### Source footer

Close every output with a plain-text line naming where each group came from. Every group the blocks carry is on it, the not-extracted ones included: a group emitted and never traced is the same silence Step 4 refuses, arriving in the footer instead of in the JSON.

```
Source: palette + typography from https://example.com (computed styles; type scale authored in rem, root font size 16px); spacing + radii from screenshot (dashboard-2026-07.png, visual estimate, units assumed px); motion not extracted.
```

## Step 7 - updating an existing token set

If the user already has a token set from a previous run and asks to add, change, or re-check one group, re-emit the **complete** CSS block and complete JSON block, not just the changed group. A partial answer silently deletes every token left out. Carry forward every token you are not explicitly changing, byte-for-byte.

## Step 8 - keep the authored unit, not the computed pixel

A computed value is a measurement taken under one condition: one root font size, one viewport width, one zoom level. Storing that number as the token throws away the behavior the source actually had.

- **Relative lengths stay relative.** When the winning declaration is authored in `rem`, `em`, `ch`, `%`, `vw` or `vh`, the token carries that unit. A type scale authored in `rem` and recorded as `--text-base: 16px` hard-codes the browser default and drops the reader's own font-size setting - the thing the original respected (WCAG 2.2, SC 1.4.4 Resize text).
- **Fluid values stay whole.** `clamp(1rem, 2.5vw, 2rem)` is a rule, not a number. Store the expression: `--text-xl: clamp(1rem, 2.5vw, 2rem)`. Reading it at whatever viewport you fetched at produces a value no other viewport agrees with, and a second run at a different width silently "corrects" the token.
- **Give fluid values a valid JSON form.** A `dimension` is one numeric `value` with one `unit`, so a `clamp()` expression is not a valid dimension token however it is written. Emit the floor and ceiling as two dimension tokens (`text-xl-min`, `text-xl-max`), each carrying its own `{ "value": ..., "unit": ... }`, and put the full expression in the token's `$description` - tooling gets something valid, a human still sees the real rule.
- **Name the root font size** in the source footer whenever the set contains `rem` values. A source using the `font-size: 62.5%` trick makes `1rem` equal 10px, and rem tokens read against the wrong root are wrong everywhere at once.
- **Pixels are right when the source authored pixels.** Hairline borders, radii and shadow offsets are often fixed on purpose. The rule is to keep what the source said, not to convert everything to `rem`.

## Step 9 - a source with more than one theme

Some sources declare the same design twice: light and dark, a high-contrast mode, a switchable skin.
Every rule above assumes one value per role, and these sources have two, so they need their own shape:
which values to read, where the second set goes in each output, and why a themed pair is not a
conflict. That is [references/multi-theme.md](references/multi-theme.md).

The one rule to carry without opening the file: a theme is a condition the source declares, and both
of its values are correct. Never collapse a themed pair to the one you happened to fetch under, and
never invent a second theme the source does not declare.

## Edge cases

- **Source authored in `rem`, `em`, or `clamp()`**: see Step 8. Never store the computed pixel in place of the authored value.
- **Root font size is not 16px** (an `html { font-size: 62.5% }` or similar): record the root value in the source footer - every `rem` token in the set depends on it.
- **Conflicting values across multiple screenshots** (two screenshots show a different shade of the "same" primary button): do not average or silently pick one. List both values against their source and ask which is canonical. A conflict is two sources claiming the _same_ condition and disagreeing - if the two shots are the light and dark version of one screen, that is two declared conditions and both values are right, so it is Step 9, not this. Asking which of a themed pair is canonical deletes half the design.
- **Source declares light and dark, a high-contrast mode, or a switchable skin**: see Step 9 and `references/multi-theme.md`. The second set goes in a block keyed to the source's own mechanism, with the same token names, carrying only the tokens that differ.
- **More than 8 palette colors**: see Step 3.
- **Fewer than 5 palette colors**: see Step 3. Emit what the source has. The 5 to 8 range is what a typical source yields, not a floor the output has to reach, and a color derived from another one - a secondary text at 60% opacity, a border grey mixed between background and text - is invented by a method that makes it look measured. Where one hex serves two roles, alias the second to the first instead of declaring the color twice, and say the palette's size in the footer so a small set does not read as an incomplete one.
- **Gradients**: see Step 5. One role, one token, in both outputs. Stops never count toward the Step 1 palette or land on the Step 3 long tail, and the JSON token carries the full CSS expression in `$description`, since its stop array cannot hold the gradient's direction. Each stop's `color` is a color value, so it carries the object form, not the hex.
- **Colors in the JSON block**: a `color` `$value` is an object with a `colorSpace` and a `components` array, an `alpha` only where the source color has one, and the authored hex kept as the six-digit `hex` fallback on an opaque color and left off a translucent one. The same shape applies wherever a color value appears - a gradient's stops, a shadow's `color`. See Step 6.
- **Font families in the JSON block**: a `fontFamily` `$value` is a string only where the source names one family, and an array of single names where it names a stack. A comma-joined `"Inter, system-ui, sans-serif"` is the CSS value as authored, not one font name. The array keeps the declaration's order, keeps the generic family at the end, and drops the CSS quoting. See Step 6.
- **Shadows in the JSON block**: `shadow` is a composite type, so its `$value` is an object of `color`, `offsetX`, `offsetY`, `blur` and `spread`, every sub-value carrying a unit with `0px` written out, its `color` carrying the color object, and a layered `box-shadow` is one token holding an array of them. The CSS expression goes in `$description`, as it does for a gradient and a `clamp()`. See Step 6.
- **A whole group has no usable source data**: see Step 4. The marker is a CSS comment and an empty JSON group with `$description` - never bare text in the `:root` block, never a token `$value`, and never a group quietly left out.
- **A translucent color read off a screenshot** (a frosted header, a tinted overlay, a hover wash): the screenshot shows the blend of that color with whatever sits behind it, and one blended pixel cannot be split back into a color and an alpha. Emit the blended value as an opaque token, say in its `$description` that it was read through a translucent layer, and list the role in the source footer as needing the CSS to recover the real color and alpha. Do not guess an alpha to make the numbers look authored.
- **State colors - hover, pressed, focus** (`--accent-hover` and its kin): a state color is in the source only where the source shows that state - a `:hover`, `:active` or `:focus-visible` rule in the CSS, or a screenshot or video caught in that state. A screenshot of the resting screen shows none of them. Leave the token out and name the missing state in the source footer (`accent hover: not in source - resting-state screenshot`); never derive it by darkening or lightening the accent, which is Step 3's derived color with a state name on it. This is a token and not a group, so it gets the footer line and not the Step 4 marker. A hover color is also not motion: a `:hover` rule with no `transition` changes the color in one frame, so it is a palette token and gives the motion group nothing to read (Step 1).
- **No URL, screenshot, or CSS given**: ask for one of the three. Do not fabricate a plausible-looking palette.
- **URL fetch fails or the page is behind auth**: say so, and ask for a screenshot instead.
- **Screenshot too small or too compressed to read colors reliably**: say which groups you can still extract with confidence and which need a cleaner screenshot.

## Do not

- Do not name tokens after their value (`--blue-500`, `--16px`).
- Do not convert an authored `rem`, `em`, or `clamp()` value into a fixed pixel number.
- Do not invent a hex code, font name, or spacing value that is not visible in the source.
- Do not skip the JSON block or the CSS block - always output both.
- Do not write the not-extracted marker as bare text in the CSS block or as a token `$value` - it is a comment in one and an empty group's `$description` in the other (Step 4).
- Do not leave a not-extracted group out of the JSON. Silence reads as "this design has none", which is a claim about the source.
- Do not average or guess between conflicting sources.
- Do not flatten a source's second theme into one set, and do not file a themed pair as near-duplicate colors on the long-tail list - one role under two declared conditions is not two colors competing for one role.
- Do not write a `color` `$value` as a hex string, and do not keep a `hex` fallback on a color whose `alpha` is below 1. The six-digit form cannot carry the alpha, so the fallback renders a translucent color opaque - the CSS expression goes in `$description` instead (Step 6).
- Do not guess an alpha for a color read through a translucent layer on a screenshot, and do not present the blended pixel as the authored color. One pixel cannot be split into a color and an alpha: emit the blended value opaque, say so in its `$description`, and name the role in the source footer as needing the CSS (Edge cases).
- Do not convert a color the source authored in `oklch`, `lab` or `display-p3` into `srgb` components. That clips it to the sRGB gamut, which is the color version of storing a computed pixel in place of an authored `rem` (Step 8).
- Do not write a `dimension` or a `duration` `$value` as a CSS string. `"8px"` and `"150ms"` are values glued to their units; 2025.10 wants the number and the unit in their own keys, and that holds for a shadow's four offsets too, since each of them is a dimension.
- Do not write a `fontFamily` `$value` as one comma-joined CSS stack. The value is one font name as a string or an array of single names in the declaration's order, so `"Inter, system-ui, sans-serif"` is the CSS-value error on the type that looked exempt from it (Step 6).
- Do not write a `cubicBezier` `$value` as the `cubic-bezier()` call, and do not pull an overshooting control point back into `[0, 1]`. The value is the four numbers as an array, and the range binds the two x coordinates only, so a y above 1 is the authored overshoot and clamping it deletes the behavior (Step 6).
- Do not emit a duration and a curve the source paired as two loose tokens and leave the pairing out, and do not write a `transition` composite for a pairing the source never made. The type is three sub-values and all three are required, with the duration and the timing function as references to the tokens that already hold them rather than second copies (Step 6).
- Do not put a CSS `box-shadow` string in a `shadow` token's `$value`, and do not split a layered one into a token per layer. It is a composite type: the string is the same invalid-by-type error as a `clamp()` stored as a `dimension`, and the split is the gradient's stops failure on the other composite (Step 6).
- Do not emit a `typography` composite from a family and a size alone, and do not read a token's type off the group it sits in. All five sub-values are required, three of them are values this skill never captures, and a group named `typography` types nothing inside it (Step 6).
- Do not split a gradient into its stops - not as separate palette tokens, not as long-tail entries, and not as a JSON token whose direction was dropped on the way in.
- Do not pad a group to a round number - a third shadow that is not in the source, added just to reach 3, is a fabrication. The same goes for padding up to the bottom of a range: a palette lifted from three colors to five invents two, and derives them from the real ones so they read as measured (Step 3).

## Reference material

See [references/multi-theme.md](references/multi-theme.md) for sources that declare more than one
theme: how to read both without a second fetch overwriting the first, the CSS and JSON shapes for a
themed set, the footer line that names the condition each set was read under, and the line between a
declared condition and a genuine conflict.
