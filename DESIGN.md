---
name: Music Deck
description: A DJ booth for one GM, in a dark corner of Foundry VTT's Playlists tab.
colors:
  night: "#0b0a13"
  parchment: "#dad8cd"
  panel: "#ffffff1a"
  panel-light: "#ffffff40"
  cover: "#23222b"
  cover-light: "#e3e2da"
  hover: "#23222b"
  hover-light: "#cfccbf"
  seam: "#efe6d82e"
  seam-light: "#2222222e"
  field: "#302831"
  field-light: "#0000001a"
  lamp-text: "#efe6d8"
  lamp-text-light: "#222222"
  readout-text: "#e7d1b1"
  readout-text-light: "#333333"
  chrome-text: "#a99985"
  chrome-text-light: "#555555"
  edge: "#9f8475"
  edge-light: "#555555"
  booth-amber: "#ee9b3a"
  amber-line: "#ee9b3a"
  amber-line-light: "#7d4500"
  deck-a-blue: "#6fb1e8"
  deck-a-blue-light: "#1b5a9a"
  deck-b-violet: "#c58be8"
  deck-b-violet-light: "#6f3ea8"
  ambient-green: "#7cc79a"
  ambient-green-light: "#1b6638"
  sfx-coral: "#e8846f"
  sfx-coral-light: "#963a24"
  table-rose: "#ec8db6"
  table-rose-light: "#992f63"
  online-teal: "#45c9cf"
  online-teal-light: "#0a626b"
  danger-red: "#f5625f"
  danger-red-light: "#a3222e"
  battle-red: "#f5625f"
  battle-red-light: "#9e2b1f"
  battle-on: "#f5625f"
  battle-on-light: "#eedfd4"
  calm-cyan: "#7fe7f0"
  calm-cyan-light: "#004d66"
  tense-gold: "#f0c75e"
  tense-gold-light: "#6b5600"
  panic-block: "#690008cc"
  panic-text: "#f7f3e8"
  ink-on-colour: "#0b0a13"
  ink-on-colour-light: "#f7f3e8"
  ink-dark: "#0b0a13"
typography:
  title:
    fontFamily: "var(--font-body), Signika, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.25
  body:
    fontFamily: "var(--font-body), Signika, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.3
  readout:
    fontFamily: "var(--font-body), Signika, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.2
    fontFeature: "tnum"
  meta:
    fontFamily: "var(--font-body), Signika, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.3
  label:
    fontFamily: "var(--font-body), Signika, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.02em"
  deck-letter:
    fontFamily: "var(--font-body), Signika, sans-serif"
    fontSize: "14px"
    fontWeight: 800
    lineHeight: 1
rounded:
  key: "5px"
  row: "6px"
  card: "8px"
  pill: "999px"
spacing:
  hair: "2px"
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "14px"
components:
  deck-card:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.lamp-text}"
    rounded: "{rounded.card}"
    padding: "8px"
  deck-letter-a:
    backgroundColor: "{colors.deck-a-blue}"
    textColor: "{colors.ink-on-colour}"
    typography: "{typography.deck-letter}"
    rounded: "{rounded.key}"
    size: "26px"
  deck-letter-b:
    backgroundColor: "{colors.deck-b-violet}"
    textColor: "{colors.ink-on-colour}"
    typography: "{typography.deck-letter}"
    rounded: "{rounded.key}"
    size: "26px"
  sfx-pad:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.lamp-text}"
    rounded: "{rounded.card}"
    padding: "6px"
  sfx-pad-playing:
    backgroundColor: "{colors.sfx-coral}"
    textColor: "{colors.ink-on-colour}"
    rounded: "{rounded.card}"
  button-fade:
    backgroundColor: "{colors.booth-amber}"
    textColor: "{colors.ink-dark}"
    typography: "{typography.label}"
    rounded: "{rounded.row}"
    padding: "4px 10px"
  button-panic:
    backgroundColor: "transparent"
    textColor: "{colors.danger-red}"
    typography: "{typography.label}"
    rounded: "{rounded.row}"
    padding: "3px 9px"
  button-panic-on:
    backgroundColor: "{colors.panic-block}"
    textColor: "{colors.panic-text}"
  chip:
    backgroundColor: "{colors.seam}"
    textColor: "{colors.lamp-text}"
    typography: "{typography.label}"
    rounded: "{rounded.key}"
    padding: "2px 7px"
  chip-on:
    backgroundColor: "{colors.booth-amber}"
    textColor: "{colors.ink-dark}"
  queue-row:
    backgroundColor: "transparent"
    textColor: "{colors.lamp-text}"
    typography: "{typography.body}"
    rounded: "{rounded.row}"
    padding: "5px 6px"
    height: "30px"
  input-search:
    backgroundColor: "{colors.field}"
    textColor: "{colors.readout-text}"
    rounded: "{rounded.row}"
    padding: "6px 9px"
    height: "30px"
  tab:
    backgroundColor: "transparent"
    textColor: "{colors.chrome-text}"
    typography: "{typography.body}"
    padding: "9px 0"
  tab-on:
    textColor: "{colors.lamp-text}"
---

# Design System: Music Deck

## Overview

**Creative North Star: "The Booth at Night"**

Music Deck is a DJ booth in a dim room. The GM sits in the dark with the table lit low, and the screen has to read like well-made hardware at arm's length: quiet surfaces, and a few things that glow because they matter. The deck colours, the live readouts and the loud states (pending, muted, Panic, "can't hear") are the light sources. Everything else is the booth itself, and stays out of the way.

The booth is Foundry's own room. Surfaces, text, controls and the accent come from Foundry's theme variables, so the tab sits in the sidebar like a native part of it and follows Foundry's dark and light themes. The name stays: in the light theme the booth has the lights on, and the lamps still mark the channels.

It lives inside Foundry VTT's Playlists sidebar, a column roughly 300px wide, and in a pop-out "big mixer" at 440px and up. That width sets the density: one column, short labels, controls that reveal on hover in lists, and no second column until the pop-out has room. The reference is professional DJ software: deck colours you read instantly, hot-cue pads, and state you understand at a glance. The Stream Deck+ uses the same hues, letters and names, so the two must stay twins.

Controls are tactile. Pads and deck keys look pressable, with a lit edge and a small press-down; the chrome around them (tabs, rows, footers) is flat and tonal. There is no parchment of our own, no medieval type and no fantasy ornament: the game world lives in the music, not in the chrome. Foundry's light theme brings its parchment, and the tab sits on it.

**Key Characteristics:**
- Foundry's surfaces and text, and no background of ours. Depth is tonal, in Foundry's row fill, with no shadows inside the tab.
- Four channel identities (Deck A, Deck B, Ambient, SFX), each a hue plus a letter or icon, never hue alone.
- One warm accent (Booth Amber, Foundry's own button orange) for focus, the active tab, Fade and anything pending.
- Live readouts in Lamp Text or Readout Text at 13px and up; Chrome Text only for labels and hints.
- Pressable pads and keys, flat everything else.

## Colors

Foundry's room, four channel lamps and one amber work light. Every colour here has a dark value and a light value. The tokens live on the module's own roots (the tab, the Builder, the scene editor, the track editor, the players' Table-play note), never on `:root`, because Foundry declares its theme variables on `body` and on themed elements. Contrast figures are WCAG ratios: dark on Night and on a Panel, then light on Parchment and on a Panel.

### Primary
- **Booth Amber** (`booth-amber`, `--md-accent`): Foundry's `--color-warm-1`, the fill of its bright buttons, in both themes. The Fade button, the selected chip, the filled "next" tag, "can't hear", "Pair deck" and the track editor's unsaved Save. Text on it is Ink Dark with a 1px Ink Dark rim, as on Foundry's bright button (8.8:1).
- **Amber Line** (`amber-line`, `--md-accent-line`): the accent as text or a line. Keyboard focus rings, the active tab underline, "Cued · ready", the cued row's number, pending and drop outlines, and the selected cue in the track editor. It is Booth Amber in the dark theme (8.8 / 7.0) and a deep brown in the light one (5.4 / 5.9), because the orange is 1.6:1 on parchment. The accent is never a channel colour, and slider caps don't use it.

### Channel colours
These four are a set. In the dark theme they match the Stream Deck plugin's key colours (`deck-plugin/src/feedback.ts`, `manifest.json`) and must change there too if they ever change here. In the light theme each takes a deep value that keeps AA contrast on parchment, and Ink on Colour flips from dark to cream with it.
- **Deck A Blue** (`deck-a-blue`): Deck A's letter tile, progress bar, playing row and "＋A" chips. 8.6 / 6.8 dark, 4.9 / 5.4 light.
- **Deck B Violet** (`deck-b-violet`): the same roles for Deck B. 7.7 / 6.1 dark, 5.0 / 5.5 light.
- **Ambient Green** (`ambient-green`): ambient layer toggles, the active sound scene, the Ambient volume fill. 9.8 / 7.8 dark, 4.9 / 5.4 light.
- **SFX Coral** (`sfx-coral`): SFX pads' lit edge, a pad that is playing, the SFX volume fill. 7.5 / 5.9 dark, 5.0 / 5.5 light.

### Play modes
- **Table Rose** (`table-rose`) and **Online Teal** (`online-teal`): Table play and Online play. Each colours its mode button (a 16% tint, a 1px border and the icon in the colour, the label in Lamp Text) and the hearing dot under it, so the mode reads from the colour as well as its icon and label. They are the two hues left clear of the channels and the accent; never use them for anything else. Calm Cyan (below) is Online Teal's neighbour and is told apart by treatment as well as value: Calm is a solid fill or a rule with a feather and the word "Calm", where Online play is a tint with a globe. The players' Table-play note takes Table Rose for its icon.

### Status
- **Danger Red** (`danger-red`, `--md-danger`): the Panic button at rest, a muted channel's name and icon, remove on hover, a field that won't take what was typed. 6.4 / 5.1 dark, 5.2 / 5.7 light. Always paired with an icon and a label, so it never relies on hue.
- **Panic block** (`panic-block`): Panic while it's on, and its strip, are Foundry's own error notice: `--color-level-error-bg`, its border, and cream text (13.4:1 dark, 8.2:1 light). It reads like Foundry saying something is wrong. It is the loudest thing on the tab: a full-width dark red strip with its words, in both themes.
- **Battle Red** (`battle-red`, `--md-battle`): the Battle deck's tile, bar, section box, queue and "＋⚔" chip, and the Library's battle mark. It is Danger Red in the dark theme and has its own token so it can move later. Battle and Panic share red on purpose and differ by treatment. Battle is a lamp like the decks, with the khanda icon. Panic is the error block, with the power icon. In the dark theme a Battle control that is on (the Tension switch's Battle, the scene editor's B, the live Battle deck's tile and "On air" tag) is filled with Battle Red; there the bright red lamp and the deep red block are far apart (4.6 to 4.8:1). In the light theme Battle Red and the error block are both deep brick (1.2:1 apart), so a Battle control that is on is **Battle On** (`battle-on`, `--md-battle-fill`) instead: a pale rose (Battle Red at 10% in Foundry's cream) with a Battle Red rim, text and icon, never a solid brick fill. Its text and icon are 5.7:1 on it, its rim 5.2 / 4.8 on parchment and 5.7 / 5.4 on a panel, and it stands 7.0 to 7.2:1 from the Panic block, so light rose against dark red tells them apart.

### Tension
- **Calm Cyan** (`calm-cyan`, `--md-calm`): Calm in the Tension switch and the scene editor's C, the Calm half of the queue switch, the Calm queue in the Music tab and the Builder's Calm lists. 13.7 / 10.9 dark, 6.5 / 7.2 light. It is paler than Online Teal and Deck A Blue in the dark theme and deeper than both in the light one, which keeps the three apart: its OKLab distance (times 100) is 10.2 from Online Teal and 15.0 from Deck A Blue in the dark theme, 6.8 and 9.3 in the light one. The deck card has no Calm tag (no tag means Calm), and the Ambient tab's waiting tags, the score counts and the "now" tag stay neutral.
- **Tense Gold** (`tense-gold`): Tense in the Tension switch and the scene editor's T, the deck card's Tense tag, and the Tense queue in the Music tab. 12.2 / 9.7 dark, 5.0 / 5.5 light. Battle uses Battle Red, as the Battle deck does, and Calm uses Calm Cyan. The current level is filled with Ink on Colour text (13.7:1 on Calm Cyan, 12.2:1 on Tense Gold and 6.4:1 on Battle Red in the dark theme; 8.4 and 6.4 on Calm Cyan and Tense Gold in the light one, where Battle takes Battle On instead, 5.7:1), and each part keeps its icon and word.
- **Tension keys.** On the Stream Deck each Tension key shows the same icon as its level's button in the Tension switch, in its level's colour (`tensionKeyImage` in `deck-plugin/src/feedback.ts`). Calm is a feather in Calm Cyan, Tense an eye in Tense Gold, and Battle the khanda in the plugin's red. The shapes are the free icon set's own, copied into the plugin and credited in the README and the built plugin. Nothing links the two, so if `TENSION_ICONS` changes, the key art must change with it. `module/test/tension.test.ts` pins the icon names to catch that. Lit adds a frame and a wash behind the icon. The dark-theme values of Calm Cyan and Tense Gold must match there.

### Time of day
- **No colour.** Day and Night take no hue. Eleven colours already mean something in the tab, and the scene colours sit in the gaps between them. So the switch, the sun and the moon use the neutral text colours, and the time rests on the icon, the word, and fill against outline.
- **The switch.** It sits under Tension and borrows the Tension buttons' shape. Its row label is "Time", short so that "Night" and "Follow map" fit the sidebar; the group's screen-reader name stays "Time of day". It has two buttons, a sun with "Day" and a moon with "Night". The current one takes the neutral pressed look, which is a Seam fill with Lamp Text at 700 and no border, 10.3:1 in the dark theme and 7.9:1 in the light one. The other is an Edge outline with Readout Text, 13.3 and 8.8. Hover firms the other one's outline to Readout Text and its text to Lamp Text and never fills it, as on the segmented control, so hover can't pass for pressed. A press on the current one still acts, and its tooltip says so.
- **Follow map.** A third button in the switch's row, a map icon with "Follow map". It is a toggle and Day and Night are a choice of one, so it sits 4px further off. Pressed, it takes the same neutral pressed look. While it is pressed the active map's darkness sets the time. With no active map it dims to 50% and does nothing, and its tooltip says why. The tooltip names the active map, which the GM typed, so it goes in `data-tooltip-text`.
- **On a scene.** A scene with a location shows it on a line of its own under its name, in Readout Text at Meta size. A 10px sun leads the line for a Day scene and a moon for a Night one. An Any time scene has no icon. The icon's word, "Day", "Night" or "Any time", is there for a screen reader. Over a scene colour's wash at its strongest the line is 8.6:1 or better in the dark theme and 6.4:1 or better in the light one. `module/test/scene-colors.test.ts` holds these figures, and checks that none of these rules names a hue.
- **Free text.** The GM types a location, so the tab escapes it everywhere. Its tooltip goes in `data-tooltip-text`, which Foundry shows as plain text. Foundry reads `data-tooltip` as markup.

### Scene colours
A sound scene can carry one of eight colours, picked in the scene editor. They are **Clay** `#a86c5e`, **Ochre** `#9e8a53`, **Sand** `#e4cfae`, **Moss** `#5c875d`, **Slate** `#bdcedf`, **Heather** `#9e7aa0`, **Quartz** `#dfafb8` and **Ash** `#9c99a0` (`module/src/scene-colors.ts`). They are saved data, like cue colours. A scene stores the hex value, and that value is the same in both themes.
- **Greyer on purpose.** Eleven colours already mean something in the tab. They are the four channels, the two play modes, Danger Red, Battle Red, Calm Cyan, Tense Gold and the accent. Scene colours are earth and stone tones, apart from those eleven by how grey they are as well as by hue. Each sits 8 or more from every one of them in both themes, on the OKLab distance (times 100) used for Calm Cyan, and 8 or more from the other seven scene colours. The tightest are Slate, 8.3 from Calm Cyan in the dark theme, and Ash's light-theme mark, 8.2 from Online Teal. `module/test/scene-colors.test.ts` holds every figure in this section.
- **Where it shows.** In the Ambient tab a wash crosses the left of the scene's header, and an 8px dot sits before its name. The wash starts at 20% and is gone by 45% of the header's width, before the count and the buttons. It is never a flat tint, which is the play mode buttons' look, and never a side rule, which means Calm or Tense on a queue. The layer rows stay plain, and the green border still means the scene is playing.
- **The light theme.** The colours sit close to parchment, so there the dot and the wash use the colour mixed 45% with Foundry's darkest grey, as a lit cue's ring does. The mix halves the gaps between the marks, to 4.3 at the closest, so the names tell the scenes apart.
- **Contrast.** Under the wash at its strongest, the dot is 3.8:1 or better against the header in the dark theme and 3.1:1 or better in the light one. The scene's name over the wash is 10.3:1 or better in the dark theme and 8.1:1 or better in the light one.
- **The name stays the identifier.** A scene colour never stands alone, which is the Letter Rule. The dot is decoration and hidden from screen readers. A scene with no colour looks as it always did.

### Neutral
All of these are Foundry's, or made from Foundry's.
- **Night** (`night`) and **Parchment** (`parchment`): the tab has no background of its own. Foundry's sidebar shows through, its near-black at 90% in the dark theme and its parchment in the light one.
- **Panel** (`panel`, `--md-panel`): Foundry's own row fill, `--sidebar-entry-hover-bg`, white at 10% dark and 25% light. Deck cards, pads, the segmented trough, the scene editor's rows, the track editor's waveform. It is translucent.
- **Cover** (`cover`, `--md-cover`): the panel flattened onto the usual background, so it is opaque. Playing rows (mixed with the deck's colour), the Builder's background and menus, and the ring that cuts a badge from a chip.
- **Hover** (`hover`, `--md-hover`): a hovered or focused row, the fade behind its floating actions, and the open score. Opaque, so the actions can cover a long name. It is Cover in the dark theme. In the light one Cover sits barely off parchment, so Hover is a darker step (`#cfccbf`): 1.13:1 from parchment, 1.24:1 from a panel and from the Builder's Cover. Lamp Text is 9.9:1 on it, Readout Text 7.9, Chrome Text 4.6, Amber Line 4.8 and remove-on-hover Danger Red 4.6.
- **Seam** (`seam`, `--md-line`): Lamp Text at 18%. Slider tracks, neutral chips, the selected segment, the toggle's off track, and hover on icon buttons and pads. The structural dividers (under the Now block, the tab bar, the footer, the Builder's parts) are Foundry's `--sidebar-separator`.
- **Edge** (`edge`, `--md-edge`): Foundry's subtle text, for outlines a control needs to be seen by: the dashed Add, the link chip, cue chips, the toggle's ring, the Tension buttons. 5.7 / 4.5 dark, 5.2 / 5.7 light.
- **Lamp Text** (`lamp-text`, `--md-text`): Foundry's primary text. Titles, names, values, slider caps. 15.9 / 12.7 dark, 11.1 / 12.2 light.
- **Readout Text** (`readout-text`, `--md-text-2`): Foundry's secondary text. Secondary live readouts such as elapsed time, percents and durations. 13.3 / 10.5 dark, 8.8 / 9.7 light.
- **Chrome Text** (`chrome-text`, `--md-muted`): labels, hints, empty states and resting tab text. In the dark theme it is Readout Text at 72% (7.1 / 6.2), because Foundry's subtle grey is only 4.5:1 on a panel. In the light theme it is Foundry's subtle text (5.2 / 5.7). Never for a value the GM reads mid-session.
- **Ink on Colour** (`ink-on-colour`, `--md-ink`): text and icons on a channel or Tension fill, and on Battle's fill in the dark theme. Foundry's darkest colour in the dark theme and its cream in the light one, 6.3:1 or better on each fill.
- **Ink Dark** (`ink-dark`, `--md-ink-dark`): text on Booth Amber and on cue colours, which are saved data and stay bright in both themes. 7.3:1 or better on all eight cue colours.

Controls are Foundry's too. The search field, the selects and the track editor's fields take Foundry's `--input-*` colours, and the track editor's buttons its `--button-*` colours. Placeholders use Foundry's own in the light theme and Chrome Text in the dark one, where Foundry's grey is faint on its field. Scrollbars and text selection are Foundry's.

### Named Rules
**The Lamp Rule.** A channel hue is a lamp: it marks *which* channel, never *how important*. Importance comes from the accent (pending), Danger Red and the Panic block (danger) and fill versus outline.

**The Letter Rule.** No colour stands alone. Deck A carries "A", Deck B carries "B", Ambient carries the rain-cloud icon, SFX the bell icon, the Battle deck the khanda. If you can't tell two channels apart in greyscale, it isn't done. In the light theme SFX Coral, Battle Red and Danger Red are all brick reds, so the letters and icons carry the difference.

**The Twin Rule.** In the dark theme the hues match the Stream Deck exactly. Letters, names and pad numbers match in both themes. Change one, change both.

**The Tonal Hover Rule.** Hover goes one step up the surface: Seam on a control, Hover on a row. Never Foundry's rust hover fill, which sits one degree of hue from SFX Coral. This is the one place we leave Foundry's controls on purpose.

## Typography

**Body Font:** Foundry's UI font (`--font-body`, Signika) at Foundry's sizes.
**Numerals:** the same face with tabular figures (`font-variant-numeric: tabular-nums`) for every time, percent and count.

**Character:** One humanist sans, used plainly. Hierarchy comes from weight, size steps of 1–2px and colour (Lamp Text, Readout Text, Chrome Text), not from extra families.

### Hierarchy
- **Deck letter** (800, 14px): the A and B tiles. The heaviest thing on screen, because it's the fastest thing to read.
- **Title** (600, 14px, 1.25): the track on each deck, pad names in the big mixer.
- **Body** (400, 13px, 1.3): queue rows, Library rows, layer names, tabs.
- **Readout** (500, 13px, tabular): elapsed / total time, level percents, durations, player counts. Readout Text or Lamp Text.
- **Meta** (400, 12px): a Library row's folder, a pad's sub-line, hints in dialogs.
- **Label** (600, 11px, +0.02em): chips, the Fade button, status chips. Short words only, never sentences, never a live value.

### Named Rules
**The Arm's-Length Rule.** Anything the GM reads mid-session (what's playing, how far in, levels, who can't hear) is 13px or larger in Lamp Text or Readout Text. 11px Chrome Text is for labels that never change.

## Layout

One column inside the sidebar: the **Now** block is pinned at the top (status line, who hears it, then a **Volumes** section with the level strips and ambient line, then a **Decks** section with Deck A, the crossfader and Deck B); four tabs (Music, Ambient, SFX, Library) switch the scrolling view below; a footer holds the undo strip (after a remove), the way back to the classic view and the pop-out.

Every part folds. Volumes and Decks each have a header (chevron and name) that folds the section and, while folded, shows a one-line summary on the right ("Music 81 · Ambient muted · SFX 88", "A on air · Tavern at Dusk"), so state stays readable at a glance. A chevron at the end of the tab bar folds the tab's list; choosing any tab opens it again. Folds are remembered per browser. The pop-out big mixer is the same view with more room: wider pads and, at its larger sizes, room for cue chips on each deck.

Spacing is a tight 2/4/6/8/10/14 step scale. Cards and rows pad 6–8px, sections separate with Foundry's sidebar separator or a 1px Seam line, and 8–10px of space. Grids are fixed-track where alignment matters: deck cards (letter, info, controls), level strips (name, slider, percent, mute), queue rows (grip, number, name, duration or hover actions).

Lists reveal per-row actions on hover and on keyboard focus (`:focus-within`), so a resting list stays calm. The reserved cue slots (see Components) add a row *below* existing content, never a new column.

## Elevation & Depth

Flat inside the tab. Depth is tonal and it is Foundry's: the sidebar's own background, then Panel (Foundry's row fill), then Seam, each a step away from the background. Cover is the opaque step, for anything that must hide what is under it. The Now block has no background of its own; Foundry's sidebar separator divides it from the scrolling view. The only drop shadows are on things that float over the Foundry canvas.

Pressable controls (pads, deck keys) get depth from a lit edge (a 3px top border in the channel colour) and a press-down (`scale(.96)` on `:active`), not from shadows.

### Shadow Vocabulary
- **Banner float** (`box-shadow: 0 4px 16px`, black at 45%): the players' "click to turn on sound" banner, and the GM's Builder drawer and its menus, which also float over the canvas. The drawer and its menus take Foundry's `--color-shadow-dark` at 45%.

### Named Rules
**The Flat Booth Rule.** No shadows inside the tab. If something needs to stand out, change its tone, its edge or its fill.

## Themes

Foundry has two theme settings, and they can differ. Each part follows one.
- **Interface theme:** the Playlists tab, the big mixer, the Builder drawer and the players' Table-play note. Foundry puts the theme class on the sidebar and on the pop-out.
- **Applications theme:** the track editor and the scene editor. They are Foundry windows, and Foundry themes windows from `body`.

The tokens follow the theme they sit in with CSS `light-dark()`, which reads Foundry's `color-scheme` on each themed element, so the stylesheet has almost no theme selectors. Each hue is declared with its dark value first and its `light-dark()` pair inside `@supports`, so a browser without `light-dark()` gets the dark theme's colours.

**Over the map, always dark.** Anything that floats over the canvas on a player's screen is dark in both themes, in Foundry's own colours: the sound banner is Foundry's near-black at 90% with cream text and an amber border and icon (12.7:1 and 7.0:1 over a white map). The sidebar stays translucent as Foundry made it. Over a bright map, coloured text on a hovered row in the dark theme drops below AA (SFX Coral 4.4:1, Danger Red and Battle Red 3.7:1), as Foundry's own subtle text does. We accept that rather than paint a background of our own.

**Images in Foundry's variables.** Foundry's light backgrounds are its parchment image, set as `url()` inside a variable. A `url()` resolves against the stylesheet that uses it, so `var(--sidebar-background)` or `var(--background)` from our stylesheet looks for the image beside our file. Where we must paint Foundry's parchment ourselves, as the Builder drawer does, name the image by its path from our stylesheet. Better still, paint nothing and let Foundry's own background show, as the tab and the track editor do.

**Cue colours.** A cue's colour is saved data and doesn't change with the theme. Text on one is Ink Dark in both themes. In the light theme, a lit cue's ring and a cue's lines in the track editor mix the colour 45% with Foundry's darkest grey, because the raw colours are 1.0:1 to 1.9:1 on parchment and the mix is 3.5:1 or better.

**Scene colours.** A scene's colour is saved data too. In the light theme its dot and wash take the same 45% mix. See Scene colours under Colors.

## Shapes

Small, consistent radii that read as hardware keys rather than web cards: 5px for keys, chips and icon buttons; 6px for rows, inputs and the segmented control; 8px for deck cards and pads; full pills for status chips (Stream Deck link, can't hear). Square-ish deck letter tiles, square pads (`aspect-ratio: 1`). No circles except status dots and the toggle knob.

## Components

### Deck card
*The heart of the booth: what's on each deck, at a glance.*
- **Shape:** Panel, 8px radius, a three-track grid: letter tile (26px), info, controls.
- **Letter tile:** 28px. Filled in the deck colour with its letter in Ink on Colour while the players hear the deck; outlined (2px ring, letter in the deck colour) when the crossfader, mute or Panic has it off air. Fill versus outline is the colour-free cue.
- **On air:** a small filled tag after the title while the deck is audible *and* playing, the way DJ software marks the deck that is on air.
- **Tense tag:** while the deck plays from (or is cued on) its Tense queue, a small Tense Gold tag right after the title: an eye icon and the word "Tense" in Ink on Colour, 11px 700. Icon and word, never the colour alone.
- **Info:** title (14px 600, ellipsis), then a readout line (13px 500 tabular) led by a state glyph: playing (Lamp Text, play glyph in the deck colour), paused (Readout Text, pause glyph), cued (Amber Line, dot glyph, "Cued · ready"), empty (Chrome Text). Then a 4px progress bar in the deck colour on a Seam track.
- **Scrub bar:** the progress bar is also the scrubber. Its 4px track sits in a 16px hit area. Hover, focus or a drag thickens it to 6px and shows a Lamp Text cap at the playhead, like the fader's; arrow keys move it while it has focus.
- **Fading out:** the title, bar and buttons dim with the crossfader (`--md-presence`); the letter tile and the readout never dim, so a faded deck stays readable.
- **Controls:** 26px icon buttons (play/pause, next).
- **Reserved:** a cue-chip row under the progress bar for the track editor (small 5px-radius chips, each with a number or letter as well as a colour). Keep the card's grid able to take a fourth row without changing its columns.

### Crossfader
- A and B keys (18px outlined letter keys in the deck colours), a range slider with a tall Lamp Text fader cap, and the amber **Fade to B** / **Fade to A** button, which names where it's going.

### Level strip
- Fixed grid: icon + name (12px Readout Text), slider (Lamp Text cap), percent (13px Readout Text, tabular), mute button.
- **Fill:** the track fills in its channel's colour up to the cap: Music runs Deck A blue into Deck B violet, Ambient green, SFX coral. Ambient layer sliders fill green while the layer is on and grey while it's off. The crossfader isn't a volume and stays a plain Seam track.
- **Muted:** the button's glyph changes (speaker to crossed speaker) and turns Danger Red, the name and its icon turn Danger Red, the slider dims and the percent is struck through. Never colour alone.

### Buttons
- **Icon button:** transparent, 26px square, 5px radius, Seam background on hover, 35% opacity when disabled.
- **Fade (primary):** Booth Amber fill, Ink Dark text and a 1px Ink Dark rim, 6px radius.
- **Panic:** outlined in Danger Red at rest, the Panic block (Foundry's error notice, cream text) when on, always with the power icon and a label ("Fade all" / "Bring back"). While it's on, a full-width Panic block strip under the status line says "Everything is faded out. The table hears nothing." and the decks, fader, levels and ambient line step back to 40%.
- **Add (dashed):** full-width, 1px dashed Edge border, Readout Text; for "＋ Add tracks from Library" and friends.

### Chips
- **Style:** Seam fill, 5px radius, label type. Channel "add" chips (＋A, ＋B, ＋Amb, ＋SFX) take a translucent wash of their channel colour and always carry the letter or name.
- **State:** a selected chip fills solid: Booth Amber with Ink Dark (Library source), or Ambient Green with Ink on Colour (the active scene).
- **Scene chips:** click fades to the scene. On hover or keyboard focus a 22px round pencil badge floats on the chip's top-right corner (Seam on Cover, a 2px Cover ring to cut it from the chip, Lamp Text) and opens the scene editor. Right-click keeps the full menu (Edit, Update to what's playing, Delete). The scene row has 6px of top padding so the badge isn't clipped.

### Status chips
- **Play mode** (Table play / Online play): the icon in its mode colour (Table Rose, Online Teal) and the label in Lamp Text, on a 16% tint with a 1px border in the colour; hover fills it solid with Ink on Colour.
- **Hearing dot:** in the mode colour: solid in Table play and when every player hears in Online play, a hollow ring when no players are online. Amber Line (gently pulsing) when someone can't hear overrides it.
- **Can't hear:** Booth Amber pill with Ink Dark text, warning icon, a count ("2 can't hear"), and a line under it naming who ("Music Test needs to click once in Foundry."). Loud on purpose.
- **Stream Deck link:** pill, icon only when connected (Ambient Green outline), dashed when offline, "Pair deck" filled in Booth Amber while pairing.

### Lists (queue, Library)
- **Row:** 32px min height, 6px radius, Hover on hover or keyboard focus. The playing row takes its deck's colour mixed into Cover, its name in Lamp Text 600 and a speaker icon in the deck colour in place of its number; the deck shows in the wash and the icon, not in the name. The cued row gets an Amber Line number and a filled Booth Amber "next" tag with Ink Dark text. The tag shows only while the deck is cued, never on a playing or paused track, and the live sync keeps it and the playing row current. No coloured side borders.
- **Row actions** float over the end of the row on hover or `:focus-within` (they stay focusable at rest), so resting names keep their full width.
- **Library row:** headphone preview button (Amber Line ring while previewing), name and meta, floating add chips.
- **Reserved:** Library cue sub-rows for the track editor sit indented under their track (the name column's left edge), one line each, with the cue's number or letter and its colour mark, and the same hover-revealed add chips. Don't put anything in that indent.

### SFX pad
*A hot-cue pad.*
- Square, Panel, 8px radius, a 3px SFX Coral lit top edge. Name in 13px 600, a sub-line in 11px Readout Text (a dice icon and "3 sounds, at random" for a random pad). Hover lifts to Seam; `:active` presses to `scale(.96)`. Playing fills the pad in SFX Coral with Ink on Colour text.

### Sound scene (Ambient tab)
- A group with a 1px Seam border and an 8px radius, Ambient Green while the scene plays. Its header has a fold button (chevron, name, count), the round play button, and a pencil and a grip that show on hover or `:focus-within`. A scene with a colour adds the wash and the dot. See Scene colours.
- **Location.** A scene that has one shows it under its name, after a sun or a moon. See Time of day under Colors. The header grows by that one line, and a scene with no location looks as it always did.
- **Reordering.** The grip is the drag handle, so the header's buttons and the level slider stay free. While a scene is dragged it dims to 40%, and a 3px Amber Line insertion line shows the gap it will land in. Alt+Up and Alt+Down move the scene whose header has focus, and its menu has Move up and Move down. Focus follows the scene, and a polite live region reads its new place, such as "Forest Day, 2 of 5". General stays last. Undo does not cover a reorder. Only My groups has the grip and the keys. See Scene groups and the view switch.

### Scene groups and the view switch (Ambient tab)
- **View switch.** The segmented control, at the top of the tab, with two halves. **My groups** has a folder and **By location** a map pin, each icon 10px before its label at Meta size. It shows once there is a scene. The choice is kept on the browser, and the sidebar tab and the big mixer share it.
- **Group.** A box round its scenes with a 1px Seam border and an 8px radius, as a scene has. Its header is a Section header with two more parts. A 10px folder in Chrome Text sits before the name, and a grip at the right end shows on hover or `:focus-within`, as a scene's does. The count stays on the header open or folded, because it also says how many scenes play, such as "3 scenes · 1 playing".
- **Location section.** By location draws the same box for each location, with a map pin for the folder and no grip. The scenes with no location come last under "No location".
- **No colour.** A group and a location take no hue. The header uses Readout Text and Chrome Text, and the box Seam. A scene keeps its own colour inside a group. `module/test/scene-group-view.test.ts` checks that none of these rules names a colour.
- **Playing while folded.** A folded group or location with a scene playing takes the Ambient Green border, the same edge a playing scene has. Open, its scenes show their own green borders, so the box stays Seam. A box never opens by itself, because that would move the list under the pointer.
- **Drops.** My groups has three targets. The 3px Amber Line insertion line means the scene or group lands in that gap. A dashed Amber Line outline round a scene's header means the two scenes become a group. A dashed Amber Line outline round a group means the scene joins it, with the insertion line inside an open group to show where. The middle half of a scene's header is the group target, and its top and bottom quarters are the gaps above and below. A group's box keeps a 12px strip under its last scene, so last in the group and below the group are two places to drop.
- **Keys and menus.** Everything a drag does has another way. The scene editor's Group field joins, leaves and starts a group. A scene's menu has Remove from group. A group's menu has Rename, Ungroup, Move up and Move down, and Alt+Up and Alt+Down move the group whose header has focus. Focus follows what moved, and the live region reads its place, such as "Forest Day, 2 of 3 in Forest" or "Forest, a group of 3 scenes, 2 of 5".
- **By location is read only for order.** It has no grips, no Alt+Up or Alt+Down and no drop targets, and a scene's menu drops its move items. The locations decide the order. Play, level, layers, fold and edit work as in My groups.
- **Free text.** The GM types a group's name, so the tab escapes it everywhere, as it does a location. Its tooltips go in `data-tooltip-text`, a menu's labels are fixed words, and the name dialog writes its note as plain text.

### Toggle (ambient layer)
- 38×22 track, round knob. Off: Seam track with an Edge ring, Chrome Text knob at left. On: Ambient Green knob at right on a green wash with a green ring. The layer's name goes from Readout Text to Lamp Text 600 when on.

### Section header (fold)
- Full-width button: a 10px chevron (pointing down when open, right when folded), the section name in 12px 600 Readout Text, and, only when folded, the summary right-aligned in 12px 500 tabular Readout Text. No background; Lamp Text on hover; `aria-expanded` carries the state.

### Undo strip
- After a queue track, ambient layer or SFX pad is removed, the footer grows one row above its links: what was done in 12px Readout Text ("Removed “Tavern” from Deck A", ellipsised, full text in the tooltip), an **Undo** chip with a rotate-left icon, and a Redo icon button. A Seam line separates it from the links. It stays while there's anything to undo or redo, and is gone before the first remove.
- ⌘Z / Ctrl+Z and ⇧⌘Z work while focus is in the tab; after a remove, focus moves to Undo so the shortcut reaches it. A removed sound comes back with the same id, in the same place, and silent: undo never starts sound for the table.

### Tabs and segmented control
- **Tabs:** four equal columns, each with its channel's icon (music note, rain cloud, bell, folder) and label; Chrome Text at rest, Lamp Text 600 plus a 2px Amber Line underline when on.
- **Segmented control** (Deck A / Deck B queue, Playlists / Files, My groups / By location): Panel trough, the selected half a Seam fill. Deck halves carry their letter key.
- **Queue switch** (Calm queue / Tense queue, under the deck tabs): the same segmented control. Each half has its level's icon (feather in Calm Cyan, eye in Tense Gold), its name and its track count in Chrome Text tabular. The queue the deck plays from now carries a small outlined "now" tag with a speaker icon. The half that is shown takes a 2px top rule in its level's colour, and the queue's list a 2px rule in the same colour down its left side, so you can tell which queue you're editing.

### Scores list
- A folding section under the queue (Section header, summary "3 scores"). Each row (one template for the tab and the Builder, `templates/parts/score-row.hbs`): the name (13px 600, ellipsis) over its counts in Meta ("4 calm · 2 tense"), then, while it's loaded, an Amber Line check and "on A" in 11px 700. Then a Builder icon chip (**Edit in Builder**), and **→ A** / **→ B** chips in the decks' washes with full labels for assistive tech ("Load Forest score onto Deck A"). Hover on hover or focus. Right-click for Edit in Builder, Rename, Duplicate, Update from Deck A or B, and Delete (which confirms).
- Under the rows, two equal chips: "Save Deck A as score…" and "Save Deck B as score…". The empty list explains what a score is in one line.

### Builder drawer
- A drawer docked on the canvas side of the sidebar. It belongs to the sidebar, so it follows the interface theme and takes the sidebar's own background and separators: Foundry's near-black in the dark theme, its parchment in the light one (named from our stylesheet; see Themes). It floats, so it takes the Banner float shadow; inside it's flat like the tab and uses the tab's tokens. Its menus sit on Cover with a Seam border.
- **Opening:** a Builder button (table columns icon) at the foot of the sidebar's column of tab icons, after the collapse button and set apart only by the strip's own gap, as Foundry's buttons are; there is no line. It is Foundry's own tab button, with no colours of ours, lit (pressed) while the drawer shows. Closed, nothing of the drawer shows over the canvas. Open, a header row names it and has a **Close** chip (Esc); a thin resize grip runs down its canvas-side edge.
- **Left column:** the Library, then the Scores, which take at most a third of the height and scroll. **Right:** the list groups, in three columns for Deck A, Deck B and Battle. With a score open they go two by two, A and B over the score and Battle. The layout follows the width of the lists pane, not the window, and keeps every list about 170px wide or more: under 550px the groups make one scrolling column; at 1080px and up each group's two lists sit side by side. At the default drawer width (860px) the pane is about 560px, so the lists are in their group columns; the drawer goes to one column below about 845px and puts the lists side by side from about 1650px.
- **Shared parts:** the list row, the Score row and the undo strip are the tab's own templates (`templates/parts/`), so the two surfaces can't drift. Icons agree: feather for a Calm list, eye for a Tense one, khanda for the Battle deck, book for scores, table columns for the Builder. A Calm list's icon and its 2px side rule are Calm Cyan, a Tense list's Tense Gold. The Battle deck's list has no side rule.
- **Organising the Library:** on the Playlists source each row's floating actions end in a ⋯ icon button (Rename, Move to…, Delete), after the Add chip, and they stay up while its menu is open. A row being renamed is a plain row, not draggable, with its icon and a name field: Panel fill, Amber Line border, Body text. **New folder** and **New playlist** are link buttons at the end of the source line, shown where one can be made. On Files the same ⋯ holds only "Make a playlist from this folder", and one line of Chrome Text under the source line says files are read-only. Deletes ask in Foundry's own confirm dialog, in plain sentences. The tab's Library has none of this.
- **The open score:** an Amber Line left rule and Hover on its row in Scores. In the lists, its name is a borderless field (Edge border on hover, Amber Line on focus), with one line of Readout Text under it saying edits don't reach a deck, and Load onto A / B chips.
- **Drops:** the Amber Line insertion line between rows, a dashed Amber Line outline on the target list, and for a score dragged over Deck A or B, a dashed Amber Line outline round the whole deck group, since both its queues change. The foot's hint says the same in words, so nothing relies on colour.

### Sound banner (players)
- Fixed at the top centre of the player's screen until their first click. It floats over the map, so it is dark in both themes (see Themes): Foundry's near-black at 90%, cream text, a 1px Booth Amber border, Banner float shadow, a muted-speaker icon in amber, 14px text.

### Table-play note (players)
- In a player's Playlists tab during Table play, a short note says the music plays from the GM's speakers. An Edge border, the icon in Table Rose, the text in Foundry's own colour. It follows the interface theme.

### Scene editor (dialog)
- Foundry's DialogV2 chrome, so it follows the applications theme; inside it follows this system: name field, a hint in Meta (Readout Text), rows on Panel of icon + name / level slider / percent (tabular) / remove, and a search field with a magnifier for adding sounds.
- **Location and time.** Under the colour, a Location field with the locations already in use as chips under it, then a row of three radio buttons for Any time, Day and Night. A chip is a Panel pill with an Edge rim and Readout Text. A press fills the field, and the chips narrow to the ones that contain what is typed. The three buttons are outlined as the None swatch is, with a sun on Day and a moon on Night. The checked one is filled as a layer's pressed C, T or B is, in Readout Text with Ink on Colour. They stay off, at 50%, until a location is typed. The editor uses no select and no browser suggestion list here. Those open the browser's own pop-ups, which Foundry can't style or place. When the location already has a scene at that time, one line of Readout Text with a warning icon says so under the row, and the save still goes through. The line has no colour, because the accent means pending and Danger Red means a field that won't take what was typed.
- **Group.** Under Location and time, a Group field with the groups already in use as chips under it. The chips look and work as the location chips do. A press fills the field, a new name starts a group, and an empty field takes the scene out of its group. No select and no browser suggestion list here either.
- **Colour.** Under the name, a radio group of None and a 24px swatch for each scene colour. A swatch is filled with the saved colour in both themes and numbered in Ink Dark (4.7:1 or better), with its name in its tooltip and label, such as "1, Clay". The checked swatch wears a Lamp Text ring, and the arrow keys move between them. In the light theme each swatch also gets a 1px rim in the colour's light-theme mix.

### Track editor (window)
- A Foundry window, so it follows the applications theme and shows Foundry's window background. Its fields and buttons take Foundry's input and button colours; hover stays tonal. The waveform sits on Panel, drawn in Readout Text (the overview in Chrome Text) with a Seam centre line. The canvas reads those three as resolved colours from a hidden probe, and repaints when the theme changes.
- Cues keep their saved colours. Pads, flags and swatches are filled with the cue colour and numbered in Ink Dark. The selected cue, its row and the drag selection are outlined in Amber Line; Play's pressed state and the unsaved Save are Booth Amber with Ink Dark.

## Do's and Don'ts

### Do:
- **Do** back every channel colour with its letter (A, B) or icon (rain cloud, bell). Check in greyscale.
- **Do** set live readouts at 13px or more in Lamp Text or Readout Text, with tabular figures.
- **Do** use the accent (Booth Amber as a fill, Amber Line as text or a line) for focus, the active tab, Fade and anything pending, and nowhere else.
- **Do** reveal row actions on hover *and* `:focus-within`.
- **Do** make removes undoable rather than confirmed; keep a confirm only where undo can't reach (deleting a sound scene).
- **Do** wrap pulses, slides and press-downs in `@media (prefers-reduced-motion: no-preference)`, or remove them under `reduce`. The only loop is the can't-hear pulse.
- **Do** use Font Awesome icons (Foundry ships Pro) for meaning, never emoji or Unicode stand-ins.
- **Do** scope every rule under `.md-deck-view` (or `.md-scene-editor`, `.mdte`, `#music-deck-builder`, `.md-table-note`, `#md-sound-banner`) so Foundry's classic view keeps its own look.
- **Do** take surfaces, text and controls from Foundry's variables, and give every colour of ours a light-theme value that meets AA on parchment.

### Don't:
- **Don't** use Chrome Text (`chrome-text`) at 11px for anything that changes during play.
- **Don't** tell two channels apart by hue alone.
- **Don't** add shadows inside the tab, gradients beyond the fade behind row actions, or fantasy ornament (a parchment of our own, scrolls, seals, medieval fonts).
- **Don't** paint a background of our own over Foundry's sidebar or windows, put tokens on `:root`, or use a Foundry variable that carries an image from our stylesheet.
- **Don't** add a second accent colour or reuse a channel colour for importance.
- **Don't** crowd the live view with prep controls (times, fine levels, ordering live in the Library, editors and dialogs). Sound scenes are the exception for ordering. They are listed nowhere but the Ambient tab, so you reorder and group them there, by a grip that stays hidden until you hover or focus the scene's or the group's header.
- **Don't** change a dark-theme hue, letter or name here without changing the Stream Deck plugin to match.
