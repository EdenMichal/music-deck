# <img src="module/assets/icon.svg" alt="Music Deck icon" height="40"> Music Deck

Two music decks with a crossfader, an ambient channel and sound effects for Foundry VTT v14. You play them from a redesigned Playlists tab or an Elgato Stream Deck+, and everyone in the game hears the same mix, remote players included.

To install, paste this manifest URL into Foundry's **Add-on Modules › Install Module** ([details below](#install)):

```text
https://github.com/EdenMichal/music-deck/releases/latest/download/module.json
```

## Screenshots

| Music: Deck A, Deck B and the Battle deck | Ambient layers and sound scenes |
| :---: | :---: |
| <img src="screenshots/music.png" alt="The Music tab: two decks with a crossfader, the Battle deck and Deck B's queue" width="250"> | <img src="screenshots/ambient-scenes.png" alt="The Ambient tab: sound scenes with their layers and levels" width="250"> |

## What you need

- **Foundry VTT v14.**
- **The Foundry desktop app or Chrome** for the GM. Safari can't link to the Stream Deck (see [Browsers](#browsers)).
- **A Stream Deck+**, if you want one, with the Stream Deck app 7.1 or later on the same computer as the GM's Foundry window (macOS 12+ or Windows 10+). The Playlists tab and the keyboard shortcuts do everything without it.
- **Music** in Foundry's own playlists, in whatever folders you like, or as files in `Data/music/`. MP3 or OGG at 128 to 192 kbps is plenty. The Library shows both.

## Install

### 1. The Foundry module

1. In Foundry's setup screen, open **Add-on Modules**, click **Install Module**, and paste this manifest URL into the box at the bottom:
   ```text
   https://github.com/EdenMichal/music-deck/releases/latest/download/module.json
   ```
2. In your world, tick **Music Deck** in **Game Settings › Manage Modules**.
3. Open the world as GM. The first time, Music Deck creates its own playlists, all named `Music Deck – …`, for the decks, the ambience and the SFX pads.

Foundry's **Check for Updates** finds new versions through the same URL.

### 2. The Stream Deck plugin

1. Download `com.edenmichal.musicdeck.streamDeckPlugin` from the [latest release](https://github.com/EdenMichal/music-deck/releases/latest) and double-click it. The Stream Deck app installs it.
2. In the Stream Deck app, open the **Music Deck** category and drag:
   - **Music Dial** to a dial (dial 1 works well),
   - **Ambient Dial** to another dial,
   - **SFX Dial** to dial 4,
   - **Scene Mix Dial**, if you want it, to a dial on another page, to mix stacked sound scenes,
   - **SFX Pad**, **Auto-fade**, **Panic**, **Next Track**, **Set Track**, **Ambient Layer**, **Sound Scene**, **Scene Combo**, **Tension** and **Score** to keys.

   Each key's settings pick what it plays: the SFX Pad's sound, Set Track's track, Ambient Layer's layer, Sound Scene's scene, Scene Combo's scenes, Tension's level, and Score's score and deck. Make the scenes in Foundry's Ambient tab first. Use more pages for more keys, such as a "Sounds" page of layer and scene keys.

### 3. Pair them (once per browser)

1. Open your world as GM. The Music Deck dials and keys show a 4-digit code, and Foundry asks for it.
2. Type the code and press **Pair**.

From then on, the GM's Foundry window links to the deck by itself whenever both are open, in either order. The deck chip in the Playlists tab's status line is green while they're linked. If you close the code dialog, the chip turns into a **Pair deck** button.

The deck links to one Foundry window at a time. If you have two open as the same GM, the newest one gets it, and it moves when you click into the other.

## Playing

### The GM

- **Playlists tab.** Both decks, the crossfader, the music and ambient levels, and **Fade all** (panic) sit at the top. Below them are the Music queues, Ambient layers, SFX pads and the Library.
- **Scrubbing.** Click the progress bar on deck A, B or the Battle deck to jump to that point in the track, or drag along it and let go. With the bar focused, the arrow keys step 5 seconds, and Home and End go to the start and the end. A playing deck jumps for everyone. A paused or cued deck moves the point where Play resumes. A track playing a cue stays inside its cues, so a jump between two cues lands on the nearest one.
- **Table play or Online play.** One button at the top of the tab shows the mode, and a click switches it for everyone at once. Use **Table play** when everyone is in the room. Only your computer plays sound and every player's Foundry stays quiet, so nothing echoes. Use **Online play** when everyone is remote, and each player hears Foundry on their own device.
- **Status line.** It shows how many players are online. In Online play, an amber **can't hear** chip names anyone whose browser hasn't had its first click yet.
- **Big mixer.** **Open big mixer ↗** in the footer opens the same view in its own window.

### Library

- **Playlists** shows Foundry's Playlists sidebar in its folders, without Music Deck's own playlists. **Files** shows the folders in `Data/music/`. Music Deck remembers which one you picked.
- Click a folder or playlist to open it, and use the breadcrumb at the top to go back up. Search covers the folder you're in and everything below it. It looks in a track's name, its playlist or folder, and its artist, source, moods and tags. Every word has to match, so "bardify sad" finds sad tracks by Bardify.
- **Filter**, beside the search, lists the moods, artists and tags of the tracks in the folder you're in. Pick two moods to see tracks with either. Pick a mood and an artist to see tracks with both. Click an artist or a mood on a track to filter by it. **Clear filters** shows everything again.
- Each track has 🎧 preview (only you hear it), then ＋A ＋B ＋Amb ＋SFX. Hover a folder or playlist for **＋A all** and **＋B all**, which add every track inside to that deck's queue.
- **Battle music.** Right-click a folder or playlist and choose **Use for battle music**. It gets a ⚔.
- **SFX pads fade.** Press a pad and its sound fades in. Press it again before it ends and it fades out. The Stream Deck's SFX Pad key does the same. **SFX fade** in the settings sets how long, and 0 turns the fades off.
- **Random SFX pad.** Hover a folder or playlist and press **＋SFX 🎲**. You get one pad named after the folder. Each time it starts, it plays a different sound from it, never the same one twice in a row, and sounds you add to the folder later are included.
- Undo takes back an add to a deck queue, as it does in the Builder.
- The tab's Library only reads. To add track info, or to rename, move or delete playlists, folders and tracks, use the Library in the Builder.

### Builder

The Playlists tab is where you run the game. The **Builder** is where you prepare the music. It's a drawer that opens beside the sidebar while the Music Deck tab shows, with the Library and your scores on its left and the lists you fill on its right.

- **Open it** with the **Builder** button at the bottom of the sidebar's column of tab icons. The button shows while you're on the Playlists tab. It opens the sidebar first if it's collapsed. **Open Builder** in the Library and **Edit in Builder** over a queue or on a score open it too. Press the button again, **Close** in the drawer's header or Esc to close it. Drag its left edge to make it wider. It remembers whether it was open, its width and the score you had open.
- **The lists.** Deck A's and Deck B's Calm and Tense queues, the open score's Calm and Tense lists, the Battle deck and the Combat playlist. "now" marks the queue a deck plays from.
- **Dragging.** Drag a track, a cue, a folder or a playlist from the Library onto a list, where the amber line shows. Drag a row within its list to reorder it, or onto another list to move it there. Hold Alt (Option) as you drop to copy it instead. The line at the bottom says what the drop will do.
- **The keyboard.** Every drag has a button. **Add** on a Library row opens a menu of lists. On a row, the arrows move it up and down, and **Move or copy to…** opens a menu of the other lists. Arrow keys move through a menu, Enter picks, and Esc closes it.
- **A playing track** can be copied but stays on its list. Stop it first to move it. Removing it stops it, as in the tab. **Clear** on a list asks first and won't clear one with a track playing.
- **Undo.** Adds, moves, copies, removes, clears, score loads and updates from a deck go into the same history as the tab's, with the same Undo button at the bottom left. ⌘Z (Ctrl+Z) works in the drawer too.
- **Undo never cuts the music.** If undo or redo would take off a track that's playing, it tells you which deck and waits until you stop it. The step stays where it was. Each browser keeps its own history. If a score's list was changed from another browser after your edit to it, undoing yours would wipe out that change, so Music Deck drops your step and says so.
- **Only the active GM edits the music lists**: the deck queues, the Battle deck, the Combat playlist and the scores. That covers adds, ＋⚔, moves, reorders, removes and clears, in the tab and in the Builder. Another GM gets a message saying so.

**Track info.** Give a track an artist, a source, moods and tags, so search and Filter can find it. In the Builder's Library, press **⋯** on a track and choose **Track info…**.

- **Moods** are buttons. Nine are there to start with, and you can type your own. A mood is only a label and never changes what plays. **Source** is for a channel's name or a link.
- **Save and next** saves and goes on to the next track in the list, so you can fill in a playlist while you listen with **Preview**.
- **Many tracks at once.** On a playlist or a folder, choose **Track info for all**. A field you leave alone stays as it is on every track. "Varies" means the tracks differ, and "(some)" marks a mood or tag that only some of them have.
- Each save is one step in the Builder's undo. Only the active GM can edit.
- **Where it's kept.** All of it is in `Data/music/music-deck-info.json`, so every world on your server shows the same info. Your audio files aren't changed. Foundry serves that file without a login, as it does your music, so don't put anything private in it.
- Info belongs to the file's path. If you rename or move the audio file on disk, its info stays under the old path.

**Organising the Library.** On the Playlists source, hover a folder, a playlist or a track in the Builder's Library and press **⋯**.

- **Rename** turns the row into a field. Type the name and press Enter, or Esc to keep the old one. Renaming a track changes its name in Foundry, not the file's name on disk.
- **Move to…** lists where it can go. A track goes to another playlist of yours. A playlist or a folder goes into a folder, or back to the top level. Foundry allows folders four levels deep, so a place that would go deeper isn't listed.
- **Delete** takes a track out of its playlist at once, and the file stays on disk. A playlist or a folder asks first and says how much goes with it. Deleting a folder deletes every folder and playlist inside it. The question also tells you if your battle music, General or a random pad uses it.
- **New folder** and **New playlist**, beside the source line, make one in the folder you're in and open its name to type.
- These are real Foundry changes, so Foundry's own Playlists sidebar shows them, and each one is a step in the Builder's undo. Undo holds 25 steps and is cleared when Foundry reloads. A delete can be taken back only until then.
- **A playing track** can be renamed, but not moved or deleted. Stop it first. The same goes for a playlist or a folder with a track playing in it.
- **Music Deck's own playlists stay as they are.** The deck, Ambient and SFX playlists aren't in the Library. The Combat playlist can be moved, but it keeps its name and can't be deleted. A folder that holds any of them can't be deleted from here. Move them out in Foundry's sidebar first.
- **Renaming Ambience.** If General follows your Ambience playlist or folder by its name, it keeps following it under the new name. Moving or deleting tracks in what General follows changes its layers, and a layer that's playing stays until you stop it.
- **Names already copied don't follow a rename.** A track's name on a deck queue, in a score or on a random pad was copied when you added it, so those keep the old name.
- **A moved track gets a new Foundry link**, so a journal link to it stops working. A rename keeps the link. So does a delete that you undo.
- **Files are read-only here.** Foundry can't rename, move or delete files on disk. On a Files folder, **⋯** has **Make a playlist from this folder**. It builds a Foundry playlist from every file in that folder and lands at the top level of Playlists, where you can rename it and move it like any other.
- Dragging rows inside the Library and reordering a playlist's tracks aren't in yet.

**Scores in the Builder.** The **Scores** list under the Library shows each score with its counts, and **on A** or **on B** where it's loaded.

- **Edit a score directly.** Click a score to open its Calm and Tense lists beside the decks. They work like the other lists: drag in from the Library, reorder, move and copy to and from any list, remove, clear, undo. Editing a score changes only the saved score, never a deck, even one it's loaded on. **Load onto A** or **Load onto B** puts your edits on a deck. One score is open at a time.
- **New score** makes an empty one and opens it with its name ready to type. Its name is a field: type a new one and press Enter. The **⋯** on a score renames, duplicates, updates it from Deck A or B, or deletes it.
- **Save as score…** on a deck's heading keeps that deck's two queues as a new score.
- **Load a score by dragging it** onto Deck A or Deck B, on its heading or either queue. **→ A** and **→ B** do the same from the keyboard. Loading works as it does from the tab, described under Scores below. Undo puts the deck's two queues back as they were. If a track on that deck is playing by then, Undo asks you to stop it first, as Clear does.

### SFX Dial and ducking

- **SFX Dial** (dial 4). Turn it for the SFX pads' level, press it to mute, and tap the strip to stop any SFX that's playing. The Playlists tab has the same SFX level row.
- **Ducking.** While an SFX pad plays, the music dips to half and comes back about a second later. Ambience doesn't dip. Settings can turn this off or change how far the music dips.

### Set Track key

Put one track on a key, such as "Tavern Theme" or "Ambush". In the key's settings, pick the track from Foundry's Library. Your own playlists come first, then the folders in `Data/music/`, grouped by playlist or folder. The list arrives when Foundry links and follows the Library as it changes.

- **Something is playing.** The deck that's playing fades from its track to this one, using the deck's own **Fade between tracks**. The track joins the queue that deck is playing from (its Calm or Tense queue) right after the one that was playing, so the queue carries on from there.
- **The track is already on that deck.** The deck fades to that copy instead of adding another. If it's already playing, nothing happens.
- **Nothing is playing.** The track starts on the deck you're hearing.
- **During a battle.** The key works the **Battle deck** the same way and fades the battle music to this track. A and B stay paused where they were, so **Back to A/B** or the end of combat picks them up as usual.
- The crossfader, the other deck and the levels stay as they are. The key shows the track's name and lights up while the track plays on A, B or the Battle deck.

### Combat

The **Battle deck** sits under decks A and B and plays your battle music in a random order. It shows what's playing and its queue (**Play now**, remove), with ▶/⏸, next track, cues and its own **Battle** level. The shuffle button reloads it from the battle music you chose in the Library.

**Begin Combat** fades to it, and so do its ▶ and **Play now** at any time. Decks A and B fade out and pause where they were, and the Battle deck never touches their queues. When the combat ends or is deleted, or you press **Back to A/B**, the Battle deck fades out and stops, and A and B carry on from where they paused. Pressing ▶ or **Play now** on deck A or B during a battle ends it the same way and plays that deck. The Battle deck keeps its queue, so the next battle starts on the track after the last one. It comes in at 30% each time (**Battle deck starting level** in Settings), and its section folds away like Volumes and Decks. **Combat auto-cue** in Settings turns off the combat part.

While the Battle deck is in, the Stream Deck's **Music Dial** works it. Turn it for the level, and tap or hold the strip for the next battle track. **Next Track**, **Set Track** and the cue keys without a deck of their own follow it too.

**Music plays when you select a token?** That's the map's own Ambient Sound, one of the speaker icons on the Ambient Sounds layer. Foundry plays those from the selected token's position at its Environment volume, so Music Deck's levels don't reach them. Delete the speaker, or turn down Environment in Foundry's volume settings.

### Map scenes

In a scene's configuration, under **Miscellaneous › Audio › Music Deck sound scene**, pick a sound scene. When you activate that scene for the players, the sound scene fades in as if you'd pressed its Sound Scene key. "None" leaves the sound alone.

Under it is **Time of day follows this map's darkness**. Tick it and the map's darkness sets Music Deck's Time of day. The **Follow map** button beside the Time of day switch ticks the same box for the active map. See **Locations, day and night** below.

### Players

- **Online play shows "Click to turn on sound."** Browsers won't play sound until you click in the page once. Until a player does, a banner asks for that click, and the GM's status line names them.
- **In Table play** their Foundry's music, ambience and interface sounds stay off, whatever their volume sliders say, and their Playlists tab says the music comes from the GM's speakers. They don't need to do anything.

### Ambient layers and sound scenes

- **Sound scenes.** A sound scene is a named group of ambient layers, such as "Night Camp" with a quiet campfire and crickets. Each scene owns its layers. The Ambient tab lists every scene with its layers underneath, and a layer's slider is its level in that scene. If two scenes both want rain, each has its own rain layer, so changing one never touches the other.
- **Playing a scene.** The ▶ on a scene fades its layers in and every other scene's layers out over 2 seconds. Press it again (■) to fade the scene out. Click a scene's name to show or hide its layers.
- **More than one scene at once.** Hold a Sound Scene key for half a second, or Shift-click a scene's ▶, to add that scene on top of whatever is playing, such as Forest Day with Thunderstorm Camp. Every scene that's playing lights up. Hold or Shift-click again to fade just that scene out. A plain press still switches to that scene alone.
- **Several scenes on one key.** A **Scene Combo** key plays two or more scenes with one press. Tick the scenes in its settings. A **Title** is optional, and without one the key shows the scenes' names. A press fades in every scene it holds and fades out everything else, General layers included. Press it again while just those scenes play to fade them out. The key lights up while all of its scenes play. It skips a scene you've deleted since, and if none are left, the key shows a warning.
- **Mixing scenes against each other.** Each scene has a **Level** slider under its name, which shows even while the scene is folded. It sets that scene's layers against the other scenes, on top of the Ambient level, and Music Deck remembers it. On the deck, press the **Ambient Dial** to step from the Ambient level through each scene that's playing and back, then turn it for the level the strip shows. A separate **Scene Mix Dial** does only the scene part, if you have a spare dial.
- **A scene remembers its mix.** Turn one of its layers off, with its toggle or its Ambient Layer key, and the next time you play the scene that layer stays off until you turn it on again. A layer that's off in its scene shows crossed out while the scene isn't playing. A grassland camp might have wind, campfire and forest, with forest off until the party wanders back to the trees.
- **General layers.** These belong to no scene and play alongside any scene. Switching scenes never fades them, so a thunderstorm can stay on from Forest Day into Forest (Night). Turn them on and off with their own toggles or Ambient Layer keys. Scenes don't remember General layers. Click **General** to show or hide its layers, as with a scene.
- **General follows a folder.** Every sound in your **Ambience** playlist is a General layer and stays in step with it. Add a file there and it appears, remove it and it goes, and 🔗 marks these layers. To follow a different folder or playlist, right-click it in the Library and choose **Use for general ambience** (it gets a ☁). **Stop using for general ambience** turns that off. Layers you add to General yourself stay until you delete them.
- **Moving layers.** Right-click any layer and choose **Move to…** for another scene or General. A General layer that follows the folder gets copied into the scene instead, so General keeps it.
- **Ambient Layer key.** One key per layer, such as a campfire or a General thunderstorm. Press it to fade the layer in and again to fade it out, and the key lights up while the layer plays. Its picker lists each layer as "Scene › Layer" or "General › Layer". The Ambient Dial sets the overall level. Turn it for the level, hold it to mute, and tap its strip to pause or bring back the layers.

**Adding layers to a scene.** Press **＋ Add a layer from the Library** under the scene, then **＋Amb** on the sounds you want, and they go into that scene. Otherwise ＋Amb adds to the scene that's playing, or to General if none is, and its tooltip says which. The **×** on a layer deletes it, and Undo puts it back.

**Making or editing a scene in Foundry.** **＋ New scene…** at the bottom of the Ambient tab opens the editor, and so does the ✎ on a scene or **Edit…** when you right-click its name. Nothing has to be playing.

- Each layer has its level and a **×**. A layer you remove here goes when you press **Save**.
- **＋ Add a sound** searches the other ambient layers and the Library as you type. Click a result or press Enter. A General layer moves into the scene (one that follows the folder gets copied), another scene's layer gets copied, and a Library file becomes a new layer when you press **Save**.
- The swatches under the name set the scene's colour. See **Scene colours** below.
- **Location** and the box beside it join the scene to a place and give it a time of day. See **Locations, day and night** below.
- **Group** puts the scene in a group in the Ambient tab. See **Scene groups and the By location view** below.
- Right-clicking a scene's name also offers **Add the layers playing now**, and **Delete**, which deletes the scene and its layers.

The first time the GM opens a world after this change, Music Deck converts its older scenes. A layer that two scenes shared becomes one layer per scene, at the level each scene had saved.

**Seamless loops.** Ambient layers crossfade their last 3 seconds into their start, so a loop doesn't click or cut. Your files stay as they are. Files over 10 minutes loop the way Foundry loops them.

**A scene on a key, with your lighting.** In the Stream Deck app, drag a **Multi Action** from the Stream Deck category onto a key, then drag these into it, in this order:

1. Philips Hue › **Set Scene**, with your room and Hue scene, such as "Out Night".
2. Music Deck › **Sound Scene**, with the sound scene, such as "Night Camp". Use a **Scene Combo** instead to play several scenes, such as "Night Camp" with "Thunderstorm".

You can add more steps, such as an **SFX Pad** or **Auto-fade**. One press then sets the lights and fades in the sound, and if Foundry isn't open, the lights still change. You can't hold a Multi Action, so a Sound Scene inside one acts as a press. Use a plain Sound Scene key to stack scenes. A Scene Combo works the same inside a Multi Action as on its own key. For several scenes, use one Scene Combo rather than two Sound Scenes, because the second Sound Scene would switch away from the first.

#### Scene colours

A colour helps you find a scene in a long list. Open the scene's editor and pick one of the eight swatches under its name, or **None**. Each swatch has a number and a name, such as "1, Clay", and the arrow keys move between them.

In the Ambient tab the left of the scene's header takes a soft wash of the colour, with a dot before the name. The wash fades out before it reaches the buttons. The green border still means the scene is playing.

- **Eight colours.** Clay, Ochre, Sand, Moss, Slate, Heather, Quartz and Ash. They are earth and stone tones, duller than the deck, play mode and Tension colours on purpose, so you won't take a scene's colour for one of those.
- **Per scene.** Forest Day and Forest Night can share a colour or differ. A new scene has none, and scenes you made before stay as they were.
- **Stream Deck keys** don't show the colour in this version.
- **Macros.** `setScene` keeps a scene's colour when you leave `color` out. Pass `color: null` to clear it.

#### Scene order

Scenes sit in the order you give them. Hover a scene's header, or tab into it, and a grip shows at its right end. Drag the grip and a line shows where the scene will land.

- **With the keyboard.** Alt+Up and Alt+Down move the scene that has focus one place. Right-click a scene's name for **Move up** and **Move down**. Focus stays on the scene, and a screen reader hears its new place, such as "Forest Day, 2 of 5".
- **One at a time.** Forest Day and Forest Night don't move as a pair, unless you put them in a group. See **Scene groups and the By location view** below. General stays last.
- **The same order everywhere.** The scene lists in Stream Deck key settings and the map's sound scene list use it. The Ambient Dial and the Scene Mix Dial step through the playing scenes in it too, so a reorder mid-session changes the order they step in. A Scene Mix Dial with no scene picked sits on the first playing scene, so a reorder can move it to another one.
- **No undo.** Any GM can reorder, and Undo doesn't cover it. Drag the scene back.

#### Locations, day and night

A place often needs two sound scenes, one for the day and one for the night. Give both the same **Location** and Music Deck treats them as one place. Change the **Time of day** and the one that's playing fades to the other.

**Setting up Forest.** You make three scenes. Each is an ordinary sound scene with its own layers.

1. **Forest Day.** Press **＋ New scene…** in the Ambient tab and name it "Forest Day". Type "Forest" in **Location**, and choose **Day** under it. Add the daytime sounds, such as birdsong and wind in the leaves. Press **Save**.
2. **Forest Night.** Make a second scene and name it "Forest Night". Under **Location** the locations you already use show as chips. Press "Forest", so you type it once. Choose **Night**. Add owls and crickets, and save.
3. **Forest River.** Some sounds run day and night, such as a river. Put those in a third scene. Give it the location "Forest" and leave the time at **Any time**. This scene never swaps.

To play the forest by day, press ▶ on Forest Day, then Shift-click ▶ on Forest River to add it on top. A Scene Combo key that holds both does the same with one press. When night falls, press **Night** on the Time switch. Forest Day fades to Forest Night over 2 seconds, and the river runs on without a break.

The third scene is there because a layer belongs to one scene. A river in both Forest Day and Forest Night is two copies of the file, and a swap fades one out and the other in. On a loop with a pattern you may hear it start again. In an Any time scene it never stops.

- **The switch.** The **Time** row sits under Tension at the top of the tab, with a sun for Day and a moon for Night. It needs no map. A new world starts at Day, and a reload keeps the time.
- **What swaps.** A scene swaps when it is on, its time is the other one, and its location has a scene for the new time. Stacked scenes, General layers and the tension level stay as they are. A scene with no location never swaps, and neither does an Any time scene.
- **Pressing a scene plays that scene.** Press Forest Night by day and you hear Forest Night. The time stays at Day.
- **A press on the switch always acts.** Say it is Day and you played Forest Night by hand. Press **Day** again and Forest Night fades to Forest Day.
- **Each scene keeps its own level and mix.** Forest Day at 40% and Forest Night at 100% stay that way. A layer you turned off in Forest Night stays off there. A scene whose Level you had turned down to 0 comes back at full when a swap starts it, so a swap is never silent.
- **A scene with nothing to play.** If Forest Night is empty, or every layer in it is off, Forest Day keeps playing at night.
- **Tension.** The scene that comes in plays its layers for the level now. A waiting layer you turned on by hand stops when its scene swaps, and its tooltip says so.
- **While the ambience is paused.** Change the time and the scenes waiting to come back swap there and then. The next tap on the Ambient Dial's strip, or ▶ on the tab's ambient line, brings back the new ones. With no change of time, it brings back exactly what you paused.
- **Two Day scenes in one location.** The editor warns you and saves anyway. The first of the two in the list is the one that swaps in.
- **Spelling.** Capitals and stray spaces don't matter. "Forest" and "forest" are one place, and each scene shows the name as you typed it.
- **In the Ambient tab** a scene with a location shows it under its name, after a sun or a moon.
- **Following a map.** Press **Follow map**, beside the Time of day switch, and the active map's darkness sets the time. The button stays pressed while that map is followed, and its tooltip names the map. Press it again to stop. It is off by default, because a dungeon is dark at noon. The time turns at once to match the map, so a map that is already more than half dark gives you Night. From then on, while that map is the active one, the time turns to Night when its darkness passes halfway, and back to Day when it drops below. Foundry's own Day and Night lighting buttons do that. The sound takes its usual 2 seconds, at the start of Foundry's longer fade. The button ticks **Time of day follows this map's darkness** in the map's configuration, under **Miscellaneous › Audio**. Tick it there for a map that isn't the active one.
- **Activating a map that follows its darkness** sets the time from that darkness and plays its sound scene for that time. A dark map that names Forest Day plays Forest Night.
- **Only the active map counts.** Darken a map you are only looking at and the table's sound stays as it is. A map whose darkness is locked doesn't change the time either.
- **What ignores the time.** Decks A and B, scores, the Battle deck and General layers.
- **Stream Deck.** There is no Time of day key yet, and the plugin needs no update. After a swap the Forest Night key lights and the Forest Day key goes dark. A Scene Combo key that holds Forest Day goes dark too, and a press on it plays the scenes it names, as before.
- **Keyboard.** Configure Controls lists Time of day: Day, Time of day: Night and Time of day: flip between Day and Night, with no keys set.
- **Macros.** `game.modules.get("music-deck").api.timeOfDay.set("night")` sets the time, and `set("flip")` flips it. `get()` reads it. The `musicDeck.timeOfDay` hook gets the new time and the one before, each time it changes. `setScene` keeps a scene's `location` and `time` when you leave them out. Pass `null` to clear one.

#### Scene groups and the By location view

Two buttons at the top of the Ambient tab choose how it lists your scenes. **My groups** is your own order, with any groups you make. **By location** puts the same scenes under their locations. They show once you have a scene. The tab opens in My groups. Your browser remembers the choice, and the sidebar tab and the big mixer share it.

**Making a group.** In My groups, drag a scene by its grip onto the middle of another scene's header. A dashed outline shows round that header. Drop, and a dialog asks for the group's name. It offers the location when both scenes have the same one, and "New group" when they don't. The two scenes now sit in a box under that name, the dropped one second.

- **Joining.** Drag a scene onto a group's header, or between two of its scenes. A dashed outline shows round the group, and a line shows where the scene will land. A drop on the header puts it last. A folded group takes a drop on its header the same way.
- **Leaving.** Drag the scene to a gap outside the group. Or right-click its name and choose **Remove from group**. The scene stays where it is, and one taken from the middle of a group goes just below it. A group that loses its last scene is gone.
- **Last in the group, or below it.** A group's box has a strip of space under its last scene. Drop there and the scene is last in the group. Drop under the box and it lands below the group.
- **Moving a group.** Hover the group's header, or tab into it, and a grip shows at its right end. Drag it and every scene in the group moves with it.
- **Folding.** Click a group's name to fold it. The header counts its scenes and the ones playing, such as "3 scenes · 1 playing". A folded group keeps the green edge while one of its scenes plays, and it never opens by itself. Your browser remembers which groups you folded.
- **A group's menu.** Right-click a group's name for **Rename…**, **Ungroup**, **Move up** and **Move down**. Ungroup leaves the scenes where they are. Rename a group to another group's name and the two become one. The dialog tells you before you confirm.
- **With the keyboard.** Alt+Up and Alt+Down move a scene inside its group and stop at the group's edges. On a scene outside a group, or on a group's header, one press steps over the whole neighbour, whether that is a scene or a group. To put a scene in a group, open its editor and type the name in **Group**, or press one of the chips under it. A new name starts a group, and an empty field takes the scene out. Focus follows what you moved. A screen reader hears its new place, such as "Forest Day, 2 of 3 in Forest" or "Forest, a group of 3 scenes, 2 of 5".
- **Names.** A group is its name, up to 40 characters. Capitals and stray spaces don't matter, so "Travel" and "travel" are one group, shown as its first scene spells it.
- **The same order everywhere.** A group's scenes sit next to each other in the one scene order. So they sit together in Stream Deck key settings and in the map's sound scene list, and the dials step through them in a row. Stream Deck keys don't show groups, and the plugin needs no update.
- **What a group doesn't do.** A scene is in one group or none, and a group can't hold another group. No button plays a whole group, so use a Scene Combo key for that. A group has no colour. Undo doesn't cover grouping, so drag the scene back out.
- **With no groups** My groups is the list you had before.

**By location.** One section for each location, in the order the locations first appear in your list. Forest Day, Forest Night and Forest River sit together under Forest. Scenes with no location come last, under **No location**. Each section folds and counts its scenes as a group does. Play, level, layers and the editor work as usual.

The locations decide the order here. So this view has no grips, Alt+Up and Alt+Down do nothing, and the scene's menu has no **Move up**, **Move down** or **Remove from group**. To move a scene to another section, edit its **Location**. Your groups don't show in this view, and they are still there when you switch back.

- **Macros.** `setScene` keeps a scene's `group` when you leave it out. Pass `group: null` to take the scene out of its group. `game.modules.get("music-deck").api.scenes` also has `groupScenes(id, withId, name)`, `setSceneGroup(id, name)`, `moveGroup(name, beforeId)`, `nudgeGroup(name, by)`, `renameGroup(name, to)` and `ungroup(name)`.

### Tension

Tension is one level for the whole table: **Calm**, **Tense** or **Battle**. Scene layers and the music on decks A and B follow it, so one click can drop the birdsong and the travelling tune and bring in the wind, the wolves and the drums.

- **The switch.** It sits under the status line at the top of the tab. The current level is filled, and each part has its colour, its icon and its word: a cyan feather for Calm, a gold eye for Tense, a red khanda for Battle. A new world starts at Calm, and a reload keeps the level.
- **Levels on a layer.** In the scene editor, each layer has three small buttons, C, T and B, for the levels it plays at. All three are on by default, so scenes made before Tension play as they always did. At least one stays on.
- **A level change.** Every scene that's playing fades in its layers for the new level and fades out the rest, over the usual 2 seconds. Stacked scenes all follow it. General layers ignore the level. A scene with nothing at the new level stays on, and its layers come back with their level.
- **The tag.** In the Ambient tab, a layer waiting for another level shows a dashed tag that names that level, such as "Tense". A layer you turned off yourself keeps its crossed-out look instead. Turn a waiting layer on with its toggle or its Ambient Layer key and it plays until the next level change. Then it follows its levels again, and its scene doesn't remember the change.
- **Battle.** Begin Combat sets the level to Battle and remembers the level before, as long as **Combat auto-cue** is on. So do the Battle deck's ▶ and Play now. Battle on the switch brings in the Battle deck the same way. When the battle ends, the level goes back, so a fight that began at Tense ends at Tense. That covers the combat ending, its deletion and Back to A/B. Calm or Tense during a battle ends it, as Back to A/B does, at that level.
- **Music.** Decks A and B each have two queues, a Calm queue and a Tense queue (see below). The Battle deck keeps its one queue. A macro or module can also listen for the `musicDeck.tension` hook, which gets the new level and the one before.
- **Tension keys.** Two keys cover it. Drag **Tension** onto a key and leave it as it is: it flips between Calm and Tense on each press, and shows the level now in its colour, a cyan feather at Calm and a gold eye at Tense. Drag a second one and set its level to **Battle**: it brings in the Battle deck, and lights red while a battle is on. During a battle the first key reads "End battle", and a press ends the battle and goes back to the level before. A second press on the Battle key does nothing. For a key per level, set a key to Calm or Tense instead: it lights while that level is on. Offline, a flip key shows three bars and "Tension".
- **Keyboard.** Configure Controls lists Tension: Calm, Tension: Tense and Tension: Battle, with no keys set.

#### Two queues per deck

Each of decks A and B has a **Calm queue**, the queue it always had, and a **Tense queue**. At Tense a deck plays from its Tense queue. At Calm, or when its Tense queue is empty, it plays from its Calm queue. A deck with an empty Tense queue works exactly as before at every level. Shuffle, Repeat and Repeat one belong to the deck, so both queues share them.

- **See and edit either queue.** In the Music tab, under the Deck A / Deck B tabs, a switch shows **Calm queue** or **Tense queue**, each with its track count. The queue the deck plays from now is marked "now". Play now, Cue on the other deck, reordering, cues and remove all work on the queue you're looking at. Play now on the other queue switches the deck to it until the next level change.
- **Fill a Tense queue.** ＋A and ＋B in the Library always add to the Calm queue. To add to a Tense queue, drag tracks onto it in the Builder, or right-click a track in the Library and choose **Add to Deck A, Tense queue** or **Add to Deck B, Tense queue**. Right-click a folder or playlist for **Add all to Deck A, Tense queue** or **B**.
- **A playing deck** fades from its track to the current track of the other queue, with the deck's own **Fade between tracks**. The track it leaves is paused where it was, so going back to that level resumes it at the same second.
- **A cued, paused or silent deck** flips without a sound. It's now cued on the other queue's track. Nothing starts playing on a deck that was silent.
- **On the deck card**, a gold **Tense** tag with an eye icon by the track's name says the deck is on its Tense queue.
- **Battle.** Begin Combat brings in the Battle deck as before. A and B pause on the queue they were playing, and when the battle ends they resume on the queue of the level it goes back to. A fight that began at Tense resumes the Tense queues. Choose Calm during that fight and the decks come back on their Calm queues instead, in one fade.

#### Scores

A **score** is a named set of music for one deck: a Calm list and a Tense list, such as "Forest score" or "Tavern score". Scores live in the world, in the **Scores** section under the queue in the Music tab and in the Builder. Make and edit their lists in the Builder.

- **Save.** **Save Deck A as score…** or **Save Deck B as score…** keeps that deck's two queues under a name you type.
- **Load.** **→ A** or **→ B** on a score's row replaces that deck's two queues with the score's lists, and Undo puts them back. A silent deck is cued on the first track of the queue the level asks for. A playing deck fades to that track with its own track fade, as Set Track does. A deck paused for a battle comes back on the score afterwards, from the first track of the queue for the level it returns to. Nothing else changes. A file that's gone is skipped, with one warning for the lot.
- **Update.** Right-click a score › **Update from Deck A** or **B** overwrites it with that deck's queues. Undo puts the score back as it was.
- **Edit in Builder**, **Rename**, **Duplicate** and **Delete** are on the same menu. Delete asks first, and leaves the decks as they are.
- **Score key.** Its settings pick a score and where it loads: deck A, deck B, or the deck you're not hearing, which follows the crossfader. Load the next score there and fade over. The key shows the score's name and lights while that score is on its deck. Editing that deck's queues by hand turns it off, and undoing that edit turns it back on. If the score was deleted, the key says Deleted and flashes a warning when pressed.

Tension changes how Foundry and the Stream Deck plugin talk to each other, so the link protocol is now 12. Update the module and the plugin together. The plugin won't link to a module on another protocol.

### Levels

- **Every sound plays at the same loudness.** Recordings differ a lot. In one world's Ambience folder, Medieval City was about 12 times louder than Forest (Night). So Music Deck measures each file once and evens them out. A file plays at its own volume for a moment until it's measured.
- **A % is a % of that.** 70% on any Music Deck slider or dial is 0.7 of the sound's matched level. Levels multiply, so an ambient layer at 50% in a scene at 50% with Ambient at 80% plays at 0.5 × 0.5 × 0.8 = 20%.
- **Deck tracks and SFX pads play at full.** The Music and SFX levels set them.
- **Foundry's Music volume**, in its Playlists sidebar, sets all of Music Deck on that computer. Foundry's Ambient and Interface volumes don't touch it.

### Settings

| Setting | Who | What it does |
|---|---|---|
| Where you're playing | World | Table play or Online play (the default). The same switch as the top of the Playlists tab. |
| Crossfade time (seconds) | World | How long Auto-fade takes, from the Fade button, a tap on the Music Dial's strip or the Auto-fade key. Default 4 seconds. |
| Fade between tracks (seconds) | World | When a deck moves to another track (Play now, Next, or a track ending), the old one fades out while the new one fades in, so there's no gap. Default 3 seconds. 0 switches straight away. |
| Match loudness | World | The GM's browser measures every track, layer and SFX once in the background, and Music Deck plays each at the same loudness. Two sounds at the same % then sound equally loud. On by default. |
| SFX fade (seconds) | World | How long an SFX pad takes to fade in when you press it, and to fade out when you press it again. A short sound fades in faster. 0 starts and stops it straight away. Default 1. |
| Duck music under SFX | World | The music dips while an SFX pad plays. On by default. |
| Duck music to (%) | World | How loud the music stays while an SFX plays. Default 50%. |
| Combat auto-cue | World | Begin Combat fades to your battle music, and ending combat fades back. On by default. It does nothing until you choose battle music in the Library. |
| Frosted glass | Each browser | Music Deck's panels blur the scene behind them, so the map shows through. On by default. Turn it off for solid panels if Foundry feels slow with them open. They are also solid when your system asks for less transparency. |
| Use classic Playlists tab | World | Turns the Music Deck tab off and brings back Foundry's own. The decks, the Stream Deck and the shortcuts still work. |
| Connect to Stream Deck | Each browser | Links this browser to the Stream Deck plugin. Only the GM who runs the mixer connects. |

The keyboard shortcuts (auto-fade, fader, music volume, mute, panic, next) have no default keys. Set them in **Configure Controls › Music Deck**.

## Audio routing (a second ambience app, Wave Link and Discord)

This part is optional, for a GM who also runs a separate ambience app beside Foundry. That app plays its own ambience and has no link to Foundry. Elgato's Wave Link mixes it with everything else (version 3.4 or later mixes per app on macOS), and Wave Link's own Stream Deck plugin puts its level on a dial.

1. Set the computer's sound output to **Wave Link › Personal Mix**, and the Personal Mix output to your speakers.
2. In Wave Link, make a software channel called **Ambience** and add the ambience app to it.
3. On the Stream Deck+, drag Wave Link's **Channel Level** action onto a dial, pick "Ambience" and choose **all mixes**, so the room and the remote players both follow the dial.
4. For remote players, set Discord's input to **Wave Link Stream Mix**, with only your mic and the ambience app in that mix.

```
                 ┌─ Personal Mix ──▶ Mac speakers (the table)
 Ambience app ─▶ Wave Link
 Foundry/Chrome ─┤
 Your mic ───────┴─ Stream Mix ────▶ Discord input (remote players)
                    (mic + ambience app only)
```

- **Remote players hear Foundry through Foundry itself**, so leave Foundry and the browser out of the Stream Mix. Otherwise they hear the music twice, slightly out of step.
- They hear the ambience app and your voice through Discord.
- If Wave Link isn't running, the Mac has no sound.

## Browsers

- **Use the Foundry desktop app or Chrome for the GM.** The deck link is a connection from the GM's Foundry window to the plugin on `127.0.0.1:31420`.
- **Chrome may ask to "look for and connect to devices on your local network"** when Foundry runs at an address other than `localhost`, such as a hosting service or another computer's IP. Allow it, or the deck stays on "Foundry not connected".
- **Safari** blocks a secure (https) page from connecting to the deck, so the Stream Deck won't link from it. Players can use any browser.

## Troubleshooting

| What you see | What to do |
|---|---|
| The dials say **Foundry not connected** | Open the world as GM in Chrome or the Foundry app. If another GM is logged in, the status line says who's running the mixer, and only that GM's window links. |
| A Sound Scene or Ambient Layer key flashes a warning | Foundry isn't linked, or someone deleted the key's scene or layer. Pick it again in the key's settings. |
| A Score key says **Deleted** | Someone deleted its score in Foundry. Pick another in the key's settings. |
| A Set Track key's list says **Connect Foundry first**, or misses new files | Open the world as GM so the link sends the list. New files in `Data/music/` show up after **Rescan** in the Library. |
| The dials show a **code** | A browser is waiting to pair. Type the code in its Foundry dialog, or click **Pair deck** in the status line. |
| The deck stops working after you close one of two Foundry windows | Click into the window that's still open. It takes the deck. |
| Foundry says the module and plugin are **different versions** | Update both from the same [release](https://github.com/EdenMichal/music-deck/releases/latest). Update the module in Foundry and double-click the plugin's file, then reload Foundry. |
| A remote player hears nothing | Check that the mode button says **Online play**. If the status line says they can't hear, they need to click once in Foundry. |
| Players' laptops echo the music at the table | Click the mode button so it says **Table play**. |
| Remote players hear the music twice | Take Foundry and the browser out of Wave Link's Stream Mix. |
| A track stutters for remote players | Very large WAV files load slowly over the internet. Convert them to MP3 or OGG. |

## More modules

- **[Encounter Deck](https://github.com/EdenMichal/encounter-deck).** Encounter prep by campaign for D&D 5e. Fights run as real Foundry combat with the monster tokens kept off the map, and a carousel shows the whole table whose turn it is.
- **[Mobile Deck](https://github.com/EdenMichal/mobile-deck).** A phone and tablet interface for Foundry (D&D5e and PF2e), with a Character Builder and party inventory.

## License

[MIT](LICENSE).

The Stream Deck property inspector bundles [sdpi-components](https://sdpi-components.dev) (MIT), © Corsair Memory Inc. and contributors.

The Stream Deck plugin's Tension keys draw the feather, eye and khanda icons from [Font Awesome Free](https://fontawesome.com) 7.2.0 by Fonticons, Inc., under [CC BY 4.0](https://fontawesome.com/license/free). They're the same icons the tab's Tension switch shows. Each is scaled, coloured and placed on the key.
