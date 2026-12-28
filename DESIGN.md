---
name: Music Deck
description: A DJ booth for one GM, behind frosted glass in Foundry VTT's Playlists tab.
colors:
  glass-tint: "#140f12b8"
  glass-solid: "#1b1618"
  menu-solid: "#211b1d"
  text: "#f3eadb"
  strong: "#fff6e6"
  soft: "#dccdb7"
  quiet: "#cdbea8"
  gold: "#f0c56b"
  line: "#ffe9c61f"
  edge: "#ffe9c645"
  raise: "#ffe9c612"
  sink: "#0000004d"
  amber: "#ee9b3a"
  on-amber: "#1a0f04"
  ink-on-colour: "#0f0a05"
  good: "#97dcb2"
  bad: "#f7ad9b"
  deck-a-blue: "#6fb1e8"
  deck-b-violet: "#c58be8"
  ambient-green: "#7cc79a"
  sfx-coral: "#e8846f"
  table-rose: "#ec8db6"
  online-teal: "#45c9cf"
  danger-red: "#f5625f"
  battle-red: "#f5625f"
  calm-cyan: "#7fe7f0"
  tense-gold: "#f0c75e"
  alarm: "#84201a"
typography:
  deck-letter: { fontFamily: "var(--font-sans), Signika, sans-serif", fontSize: "15px", fontWeight: 800, lineHeight: 1 }
  title: { fontFamily: "var(--font-sans), Signika, sans-serif", fontSize: "14px", fontWeight: 700, lineHeight: 1.25 }
  body: { fontFamily: "var(--font-sans), Signika, sans-serif", fontSize: "13px", fontWeight: 400, lineHeight: 1.3 }
  readout: { fontFamily: "var(--font-sans), Signika, sans-serif", fontSize: "13px", fontWeight: 500, lineHeight: 1.3, fontFeature: "tnum" }
  tag: { fontFamily: "var(--font-sans), Signika, sans-serif", fontSize: "12px", fontWeight: 700, lineHeight: 1.4 }
rounded:
  tag: "5px"
  field: "6px"
  button: "7px"
  row: "8px"
  card: "10px"
  window: "14px"
spacing:
  hair: "2px"
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "14px"
components:
  pane: { backgroundColor: "{colors.glass-tint}", textColor: "{colors.text}", rounded: "{rounded.window}" }
  button-main: { backgroundColor: "{colors.amber}", textColor: "{colors.on-amber}", rounded: "{rounded.button}", height: "34px" }
  button: { backgroundColor: "{colors.raise}", textColor: "{colors.text}", rounded: "{rounded.button}", height: "34px" }
  button-small: { backgroundColor: "{colors.raise}", textColor: "{colors.text}", rounded: "{rounded.button}", height: "28px" }
  field: { backgroundColor: "{colors.sink}", textColor: "{colors.strong}", rounded: "{rounded.field}", height: "34px" }
  deck-card: { backgroundColor: "{colors.raise}", textColor: "{colors.text}", rounded: "{rounded.card}", padding: "8px" }
  deck-letter-a: { backgroundColor: "{colors.deck-a-blue}", textColor: "{colors.ink-on-colour}", typography: "{typography.deck-letter}", rounded: "{rounded.row}", size: "30px" }
  deck-letter-b: { backgroundColor: "{colors.deck-b-violet}", textColor: "{colors.ink-on-colour}", typography: "{typography.deck-letter}", rounded: "{rounded.row}", size: "30px" }
  sfx-pad-playing: { backgroundColor: "{colors.sfx-coral}", textColor: "{colors.ink-on-colour}", rounded: "{rounded.card}" }
  panic-strip: { backgroundColor: "{colors.alarm}", textColor: "{colors.strong}", rounded: "{rounded.card}" }
---

# Design System: Music Deck

## Overview

Music Deck is a DJ booth for one GM in a dim room. It wears the Deck look, the frosted glass it shares with Puzzle Deck and Encounter Deck, and adds its own lamps: a colour for each channel, taken from the Stream Deck's keys.

It lives in Foundry's Playlists sidebar, a column about 300px wide, and in a pop-out "big mixer" at 440px and up. That width sets the density: one column, short labels, and row actions that show on hover or keyboard focus. The reference is professional DJ software, with deck colours you read at once and a state you understand at a glance.

**In short**
- Always dark, whatever Foundry's theme is. The classic playlists view keeps Foundry's own look.
- Glass on the outer pane only. Everything inside it is flat, one step up or one step down.
- One amber main button in a pane.
- Four channels, each a colour plus a letter or an icon.
- Live readouts at 13px or more, with figures that keep their width.

The three modules share a look and no files. `module/styles/deck-look.css` is Music Deck's own copy, under its own prefix. `music-deck.css` and `track-editor.css` add the channel colours and the layout.

## The shared look

### Glass
A pane is the tab, the big mixer, the Builder drawer, a window, a dialog or the players' sound banner. It has the class `md-pane` and is the only thing with `backdrop-filter`. Glass never sits on glass, so a menu that opens over a pane is solid (`menu-solid`).

- **Recipe.** The scene behind is blurred by 24px, saturated to 150% and multiplied by `--md-dim`. A warm black tint at 72% goes over it, then a faint warm light from the top left. The rim is one bright line along the top.
- **Follows the scene.** `glass.ts` measures the scene's thumbnail over its background colour and sets `--md-dim` between .3 and .7, darker for a brighter scene. A scene it can't measure counts as bright.
- **Off.** The client setting "Frosted glass", or the system's "reduce transparency", makes every pane a solid warm black.

### Surfaces
From the pane, one step up is `raise` (a row, a card), and one step down is `sink` (a field, a trough, a switch). `line` divides, `edge` outlines a control. There are no shadows inside a pane except the lit main button's.

### Text
- `strong` for what is on or being typed, `text` for names and values, `soft` for secondary readouts and labels, `quiet` for a resting count or a grip.
- `bad` for words that warn or delete. Danger Red is for icons and edges, because it is harder to read as text.
- `ink-on-colour` for text on a channel's fill or a cue's.

### Buttons
- **Main:** lit amber, 34px, one in a pane. In the tab it is **Fade to B**. While everything is faded out it is **Bring back**, and Fade goes plain.
- **Plain:** a faint fill with an edge and a top light. 34px in a dialog, 28px in the rows of the live tab.
- **Icon button:** 28px, no fill until hover.
- **Risky:** the plain button with `bad` text.
- **Words.** A button says what it does: "Delete score", "Keep it". No Yes and No, and no check mark or cross on a dialog's button. The safe answer is the amber one when the other deletes.

### Fields and choices
A field is sunk, 34px, with a 6px corner. One choice out of a few is a sunken strip with the picked part raised (`md-seg`). A chosen chip takes an amber wash and ring; the lit amber fill is kept for the main button.

### Focus, motion and Foundry's own marks
Keyboard focus is a 2px amber ring, 2px off, or a cream one on an amber button. Foundry's red ring on a click, its rust hover and its dark red scrollbar are replaced. Transitions stop under `prefers-reduced-motion`; the only loop is the pulse on "can't hear".

## Colors

### Amber
Amber (`--md-accent`) means the main button, the current tab, keyboard focus, and what is pending: the "next" tag, "can't hear", "Pair deck", a drop target. "Cued · ready" and the cued row's number take `gold`, its lighter text form. Amber is never a channel's colour, and slider caps don't use it.

### Channel colours
These match the Stream Deck plugin's key colours (`deck-plugin/src/feedback.ts`, `manifest.json`).
- **Deck A Blue** (`deck-a-blue`): Deck A's letter, progress bar, playing row and "+ A" chips.
- **Deck B Violet** (`deck-b-violet`): the same for Deck B.
- **Ambient Green** (`ambient-green`): layer switches, the playing sound scene, the Ambient volume.
- **SFX Coral** (`sfx-coral`): pads and the SFX volume.

As text or an icon a channel colour sits on the pane. As a tile it is 14% of the colour into near black with a 55% ring, and full strength with ink on it when the channel is live.

### Play modes
**Table Rose** and **Online Teal** each colour their mode button, as a tint with a ring and a coloured icon, and the dot under it. They are used for nothing else, apart from the icon in the players' Table-play note. Online Teal and Calm Cyan are neighbours, told apart by treatment: Calm is a solid fill with a feather, Online a tint with a globe.

### Status
- **Danger Red** (`--md-danger`): icons and edges that warn. Words that warn use `bad`.
- **Alarm** (`--md-alarm`): the strip that says "Everything is faded out. The table hears nothing." A deep red block with cream words, so it never looks like the Battle deck. The decks, fader, levels and ambient line under it lose most of their colour.
- **Battle Red** (`--md-battle`): the Battle deck's tile, bar, box and queue. The same red as Danger Red, in its own token so it can move later. Battle is a lamp with the khanda; Alarm is a block with a speaker icon.

### Tension
- **Calm Cyan** and **Tense Gold**: the Tension switch, the scene editor's C and T, the Calm and Tense queues. Battle takes Battle Red. The current level is filled, with ink on it, and each part keeps its icon and word. A deck card has a Tense tag and no Calm tag.
- **Tension keys.** On the Stream Deck each Tension key shows the same icon as its level's button in the Tension switch, in its level's colour (`tensionKeyImage` in `deck-plugin/src/feedback.ts`). Calm is a feather in Calm Cyan, Tense an eye in Tense Gold, and Battle the khanda in the plugin's red. The shapes are the free icon set's own, copied into the plugin and credited in the README and the built plugin. Nothing links the two, so if `TENSION_ICONS` changes, the key art must change with it. `module/test/tension.test.ts` pins the icon names to catch that. Lit adds a frame and a wash behind the icon. Calm Cyan and Tense Gold must match there.

### Time of day
- **No colour.** Eleven colours already mean something, so Day and Night rest on the icon, the word and the raised part of the strip. The pressed part is 9.1:1 or better and the others 10.6:1, over any scene.
- **The switch.** Under Tension, in the same kind of strip. Its label is "Time"; the group's screen-reader name stays "Time of day". A press on the current one still acts, and its tooltip says so.
- **Follow map.** A third button in the row, a toggle, so it sits 4px further off. While it is pressed the active map's darkness sets the time. With no active map it dims to 50% and does nothing, and its tooltip says why. The tooltip names the map, which the GM typed, so it goes in `data-tooltip-text`.
- **On a scene.** A scene with a location shows it under its name in `soft`, after a sun for a Day scene or a moon for a Night one. An Any time scene has no icon. The icon's word is there for a screen reader. Over a scene colour's wash the line is 6.5:1 or better.
- **Free text.** The GM types a location, so the tab escapes it everywhere. Its tooltip goes in `data-tooltip-text`, which Foundry shows as plain text. Foundry reads `data-tooltip` as markup.

### Scene colours
A sound scene can carry one of eight colours, picked in the scene editor. They are **Clay** `#a86c5e`, **Ochre** `#9e8a53`, **Sand** `#e4cfae`, **Moss** `#5c875d`, **Slate** `#bdcedf`, **Heather** `#9e7aa0`, **Quartz** `#dfafb8` and **Ash** `#9c99a0` (`module/src/scene-colors.ts`). They are saved data, like cue colours, and are shown as saved.
- **Greyer on purpose.** Scene colours are earth and stone tones, apart from the eleven reserved colours by how grey they are as well as by hue. Each sits 8 or more from every one of them, on the OKLab distance (times 100), and 8 or more from the other seven. The tightest are Slate, 8.3 from Calm Cyan, and Sand, 8.2 from Slate. `module/test/scene-colors.test.ts` holds every figure in this section, measured on the glass over a black scene and over a white one.
- **Where it shows.** A wash crosses the left of the scene's header, and an 8px dot sits before its name. The wash starts at 20% and is gone by 45% of the width. It is never a flat tint, which is the play mode buttons' look. The green border still means the scene is playing.
- **Contrast.** The dot is 3.1:1 or better against the header, and the scene's name 8.4:1 or better over the wash.
- **The name stays the identifier.** The dot is decoration and hidden from screen readers. A scene with no colour has neither.

### Named rules
**The Lamp Rule.** A channel's colour marks *which* channel, never *how important*. Importance comes from amber (pending or main), red (danger) and fill against outline.

**The Letter Rule.** No colour stands alone. Deck A carries "A", Deck B "B", Ambient the rain cloud, SFX the bell, the Battle deck the khanda. If you can't tell two channels apart in greyscale, it isn't done.

**The Twin Rule.** Channel colours, letters and names match the Stream Deck exactly. Change one, change both. Tune what is around a channel colour, never the colour alone.

## Typography

One sans, Foundry's (`--font-sans`, Signika). The other two modules use a medieval face for titles; Music Deck uses the sans there too, because its text is read at a glance in the dark. Times, percents and counts use tabular figures.

- **Deck letter** (800, 15px): the A and B tiles, the fastest thing to read.
- **Title** (700, 14px): the track on each deck, window titles, buttons in dialogs.
- **Body** (13px): rows, tabs, layer names. Names that are on are 600 or 700.
- **Readout** (500, 13px, tabular): times, percents, durations, player counts.
- **Tag** (700, 12px): "On air", "Tense", "next", "now", chips. Short words only.

**The Arm's-Length Rule.** Anything the GM reads mid-session is 13px or more in `strong`, `text` or `soft`. 12px is for bold tags. Nothing is smaller. Text is 4.5:1 or better against what is really behind it, over a dark scene and over a white one.

## Layout

One column inside the sidebar: the **Now** block is pinned at the top (status line, who hears it, then a **Volumes** section with the level strips and ambient line, then a **Decks** section with Deck A, the crossfader and Deck B); four tabs (Music, Ambient, SFX, Library) switch the scrolling view below; a footer holds the undo strip (after a remove), the way to the classic view and the pop-out.

Every part folds. Volumes and Decks each have a header (chevron and name) that folds the section and, while folded, shows a one-line summary on the right ("Music 81 · Ambient muted · SFX 88", "A on air · Tavern at Dusk"), so state stays readable at a glance. A chevron at the end of the tab bar folds the tab's list; choosing any tab opens it again. Folds are remembered per browser. The pop-out big mixer is the same view with more room: wider pads and, at its larger sizes, room for cue chips on each deck.

Spacing steps are 2, 4, 6, 8, 10 and 14px. Grids have fixed tracks where things line up: deck cards (letter, info, controls), level strips (name, slider, percent, mute), queue rows (grip, number, name, duration).

The tab is dense, so its rows use 28px buttons and icon buttons, and the main button, fields and dialogs keep 34px. The Now block scrolls on its own once it outgrows the tab, and the list below always keeps some room. A visible scrollbar takes about 11px, so every row has to fit in 268px.

Corners: window 14, card 10, row 8, button 7, field 6, tag 5. The docked tab is square on its right side, where it meets the sidebar's edge.

## Components

### Deck card
- **Letter tile:** 30px. Filled in the deck's colour while the players hear the deck; a dark tile with a ring when the crossfader, a mute or Fade all has it off air.
- **Title line:** the track, then a Tense Gold tag with an eye and "Tense" while the deck plays from its Tense queue.
- **Readout line:** a state icon, the elapsed and total time, and an **On air** tag in the deck's colour while it is audible and playing. The tag sits here so the track's name has the room, and it drops to a line of its own when the time is long.
- **Scrub bar:** the progress bar is also the scrubber. Its 4px track sits in a 16px hit area. Hover, focus or a drag thickens it to 6px and shows a `text` cap at the playhead, like the fader's; arrow keys move it while it has focus.
- **Fading out:** the title, bar and buttons dim with the crossfader, down to 72%, where the title is still 4.5:1 over a white scene. The letter and the readout never dim.
- **Cue chips:** a row under the bar, each with its number as well as its colour, and the scissors that open the track editor.

### Crossfader
A and B keys in the deck colours, a slider with a tall cream cap, and the amber **Fade to B** or **Fade to A**, which names where it is going.

### Level strip
- Icon and name, slider, percent, mute button.
- **Fill:** the track fills in its channel's colour up to the cap. Music runs from Deck A's blue into Deck B's violet. The crossfader isn't a volume and stays plain.
- **Muted:** the speaker becomes a crossed speaker, the name turns `bad`, the slider dims and the percent is struck through.

### Status line
- **Play mode** (Table play, Online play): see Play modes.
- **Fade all:** a plain button with `bad` text and the power icon. On, it becomes the amber **Bring back**, and the Alarm strip shows under it.
- **Hearing dot:** solid in the mode's colour, a hollow ring when nobody is online, amber when someone can't hear.
- **Can't hear:** an amber tag with a warning icon and a count, and a line under it naming who. Loud on purpose.
- **Stream Deck link:** green when connected, a dashed edge when offline, an amber wash for "Pair deck".

### Lists (queue, Library)
- **Row:** `raise`, 8px corners. The playing row takes a wash of its deck's colour, a bold name, and a speaker icon in place of its number. The cued row has a gold number and an amber "next" tag. No coloured side borders.
- **Row actions** sit in a small solid bar over the row's end, on hover or `:focus-within`, so a resting name keeps its width. They stay focusable at rest.
- **Library row:** a headphone button, the name over its details, and the add chips. Cue rows sit indented under their track.
- **Queue switch:** the Calm and Tense halves carry their icon, name and count. The half you are editing is tinted in its level's colour, and the queue the deck plays from has a "now" tag.

### SFX pad
A square pad in a dark coral tile with a lit top edge. The name is 13px bold over a 13px line that says its key, or a dice icon and "3 sounds, at random". `:active` presses it in. Playing fills it with SFX Coral. A second press while it plays fades it out.

### Sound scene (Ambient tab)
- A box with a `line` border and 10px corners, Ambient Green while the scene plays. Its header is slightly sunk. The name has the first line to itself; the location and the count of layers share the second. The round play button is at the end.
- The pencil and the grip show over the header's end on hover or `:focus-within`, so they take no room from the name.
- **Reordering.** The grip is the drag handle, so the header's buttons and the level slider stay free. While a scene is dragged it dims to 40%, and a 3px amber insertion line shows the gap it will land in. Alt+Up and Alt+Down move the scene whose header has focus, and its menu has Move up and Move down. Focus follows the scene, and a polite live region reads its new place, such as "Forest Day, 2 of 5". General stays last. Undo does not cover a reorder. Only My groups has the grip and the keys. See Scene groups and the view switch.

### Scene groups and the view switch (Ambient tab)
- **View switch.** The segmented control, at the top of the tab, with two halves. **My groups** has a folder and **By location** a map pin, each icon 10px before its label at Meta size. It shows once there is a scene. The choice is kept on the browser, and the sidebar tab and the big mixer share it.
- **Group.** A box round its scenes with a 1px `line` border and 10px corners, as a scene has. Its header is a section header with two more parts. A 10px folder in `soft` sits before the name, and a grip at the right end shows on hover or `:focus-within`, as a scene's does. The count stays on the header open or folded, because it also says how many scenes play, such as "3 scenes · 1 playing".
- **Location section.** By location draws the same box for each location, with a map pin for the folder and no grip. The scenes with no location come last under "No location".
- **No colour.** A group and a location take no hue. The header uses `soft` and the box `line`. A scene keeps its own colour inside a group. `module/test/scene-group-view.test.ts` checks that none of these rules names a colour.
- **Playing while folded.** A folded group or location with a scene playing takes the Ambient Green border, the same edge a playing scene has. Open, its scenes show their own green borders, so the box stays `line`. A box never opens by itself, because that would move the list under the pointer.
- **Drops.** My groups has three targets. The 3px amber insertion line means the scene or group lands in that gap. A dashed amber outline round a scene's header means the two scenes become a group. A dashed amber outline round a group means the scene joins it, with the insertion line inside an open group to show where. The middle half of a scene's header is the group target, and its top and bottom quarters are the gaps above and below. A group's box keeps a 12px strip under its last scene, so last in the group and below the group are two places to drop.
- **Keys and menus.** Everything a drag does has another way. The scene editor's Group field joins, leaves and starts a group. A scene's menu has Remove from group. A group's menu has Rename, Ungroup, Move up and Move down, and Alt+Up and Alt+Down move the group whose header has focus. Focus follows what moved, and the live region reads its place, such as "Forest Day, 2 of 3 in Forest" or "Forest, a group of 3 scenes, 2 of 5".
- **By location is read only for order.** It has no grips, no Alt+Up or Alt+Down and no drop targets, and a scene's menu drops its move items. The locations decide the order. Play, level, layers, fold and edit work as in My groups.
- **Free text.** The GM types a group's name, so the tab escapes it everywhere, as it does a location. Its tooltips go in `data-tooltip-text`, a menu's labels are fixed words, and the name dialog writes its note as plain text.

### Toggle (ambient layer)
A 38×22 switch. Off: sunk, with a grey knob at the left. On: a green wash and ring, a green knob at the right, and the layer's name in bold.

### Section header (fold)
A full-width button: a chevron, an icon where the section has one, the name, and, only when folded, a summary at the right. `aria-expanded` carries the state.

### Undo strip
- After a remove the footer grows one row: **Undo**, Redo, then what was done, cut with an ellipsis and given in full in the tooltip. Undo is at the left, as in the other two modules. The strip stays while there is anything to undo or redo.
- ⌘Z / Ctrl+Z and ⇧⌘Z work while focus is in the tab; after a remove, focus moves to Undo so the shortcut reaches it. A removed sound comes back with the same id, in the same place, and silent: undo never starts sound for the table.

### Tabs
Four, each with its channel's icon and its name. The current one is `strong`, bold and underlined in amber. The chevron at the end folds the list below.

### Scores list
- A folding section under the queue (section header, summary "3 scores"). Each row (one template for the tab and the Builder, `templates/parts/score-row.hbs`): the name (bold, cut with an ellipsis) over its counts ("4 calm · 2 tense"), then, while it's loaded, a check and "on A" in 12px bold. Then a Builder icon chip (**Edit in Builder**), and an arrow with **A** and an arrow with **B**, chips in the decks' colours with full labels for assistive tech ("Load Forest score onto Deck A"). Hover on hover or focus. Right-click for Edit in Builder, Rename, Duplicate, Update from Deck A or B, and Delete (which confirms).
- Under the rows, two equal chips: "Save Deck A as score…" and "Save Deck B as score…". The empty list explains what a score is in one line.

### Builder drawer
- A glass drawer over the canvas, 6px clear of the sidebar, with rounded corners all round. Its menus are solid.
- **Opening:** a Builder button at the foot of the sidebar's column of tab icons, there only on the Playlists tab. It is Foundry's own tab button, with no colours of ours. Open, a header row names the drawer and has a **Close** button (Esc); a thin grip down its canvas side resizes it.
- **Left column:** the Library, then the Scores, which take at most a third of the height and scroll. **Right:** the list groups, in three columns for Deck A, Deck B and Battle. With a score open they go two by two, A and B over the score and Battle. The layout follows the width of the lists pane, not the window, and keeps every list about 170px wide or more: under 550px the groups make one scrolling column; at 1080px and up each group's two lists sit side by side. At the default drawer width (860px) the pane is about 560px, so the lists are in their group columns; the drawer goes to one column below about 845px and puts the lists side by side from about 1650px.
- **Shared parts:** the list row, the Score row and the undo strip are the tab's own templates (`templates/parts/`), so the two surfaces can't drift. Icons agree: feather for a Calm list, eye for a Tense one, khanda for the Battle deck, book for scores, table columns for the Builder. A Calm list's icon and the tint of its header are Calm Cyan, a Tense list's Tense Gold. The Battle deck's header has no tint.
- **Organising the Library:** on the Playlists source each row's actions end in a menu button (Track info, Rename, Move to, Delete), and they stay up while its menu is open. **New folder** and **New playlist** are link buttons at the end of the source line. On Files the menu holds Track info and "Make a playlist from this folder", and one line says files are read-only.
- **The open score:** an amber wash and ring on its row in Scores. In the lists its name is a field without an edge until hover. A line under it says edits don't reach a deck, over Load onto A and B.
- **Drops:** the amber insertion line between rows, a dashed amber outline on the target list, and for a score dragged over Deck A or B, a dashed amber outline round the whole deck group, since both its queues change. The foot's hint says the same in words, so nothing relies on colour.

### Sound banner (players)
Fixed at the top centre of the player's screen until their first click: a small pane with an amber ring, a crossed speaker in amber and 14px text.

### Table-play note (players)
In a player's Playlists tab during Table play, a short note says the music plays from the GM's speakers. The rest of that tab is Foundry's, so the note is a small solid card and not glass. Its icon is Table Rose.

### Dialogs and windows
Every dialog, the scene editor, Track info and the track editor are panes. `ui/look.ts` makes the dialogs, so each one gets named buttons, no icons on them, and a safe default.
- **Scene editor.** The fields share one label column. A hint in `soft`, a row for each sound (name, C T B, level, remove), and a search field for adding sounds.
- **Location and time.** Under the colour, a Location field with the locations already in use as chips under it, then a row of three radio buttons for Any time, Day and Night. A chip is a `raise` pill with an `edge` rim and `soft` text. A press fills the field, and the chips narrow to the ones that contain what is typed. The three buttons are outlined as the None swatch is, with a sun on Day and a moon on Night. The checked one is filled as a layer's pressed C, T or B is, in `soft` with ink. They stay off, at 50%, until a location is typed. The editor uses no select and no browser suggestion list here. Those open the browser's own pop-ups, which Foundry can't style or place. When the location already has a scene at that time, one line of `soft` with a warning icon says so under the row, and the save still goes through. The line has no colour, because the accent means pending and Danger Red means a field that won't take what was typed.
- **Group.** Under Location and time, a Group field with the groups already in use as chips under it. The chips look and work as the location chips do. A press fills the field, a new name starts a group, and an empty field takes the scene out of its group. No select and no browser suggestion list here either.
- **Colour.** Under the name, a radio group of None and a 26px swatch for each scene colour, filled with the saved colour and numbered in ink (4.7:1 or better), with its name in its tooltip and label, such as "1, Clay". The checked swatch wears a cream ring, and the arrow keys move between them.
- **Track info.** Artist, source, moods and tags. A picked mood is filled and bold.
- **Track editor.** The waveform is sunk into the pane. Cues keep their saved colours, numbered in ink. The selected cue, its row and the drag selection are outlined in amber, and Save is the main button once there is something to save.

## Do's and don'ts

### Do
- Back every channel colour with its letter or icon, and check it in greyscale.
- Give row actions both hover and `:focus-within`.
- Make a remove undoable instead of asking first. Ask only where undo can't reach, such as deleting a sound scene.
- Use Font Awesome icons (Foundry ships Pro), never emoji or typed symbols.
- Scope every rule under the module's own classes and ids, so Foundry's classic view keeps its own look.
- Measure a new colour or text on the glass over a white scene as well as a dark one.

### Don't
- Put glass inside a pane, or a second main button in one.
- Tell two channels apart by hue alone, or use a channel's colour for importance.
- Add fantasy ornament: parchment, scrolls, seals, medieval type.
- Crowd the live view with prep controls. Times, fine levels, ordering, editors and dialogs belong to the Builder and the editors. Sound scenes are the exception: they are listed nowhere but the Ambient tab, so you reorder and group them there.
- Change a channel's colour, letter or name here without changing the Stream Deck plugin to match.
