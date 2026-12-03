/**
 * The two dialogs of scene groups (scene-groups.ts): the name asked for when one scene is dropped onto another, and
 * a group's new name. Each is one text field in Foundry's own dialog. A name is free text: everything here that
 * shows one escapes it, and the note under the field is written as plain text.
 */
import { GROUP_MAX, cleanGroup, mergeNote, suggestedGroupName } from "../scene-groups";
import * as scenes from "../scenes";

const esc = (s: string) => foundry.utils.escapeHTML(s);

/**
 * The dialog's content: an optional first line (markup, already escaped by the caller), the name field, and the note
 * under it, which is hidden while it has nothing to say. No browser pop-up is used: no suggestion list, no autofill.
 */
export function groupNameHtml(value: string, note: string, lead = ""): string {
  return `${lead ? `<p>${lead}</p>` : ""}<div class="form-group"><label for="md-group-name">Name</label><input id="md-group-name" name="name" type="text"
      maxlength="${GROUP_MAX}" autocomplete="off" value="${esc(value)}" placeholder="e.g. Travel" autofocus></div>
    <p class="hint md-group-note" role="status"${note ? "" : " hidden"}>${esc(note)}</p>`;
}

/**
 * Ask for a group's name. `noteFor` gives the line under the field for what is typed ("" for none). Returns the name
 * as it will be kept, or null when the dialog was closed or the field left empty.
 */
async function askGroupName(title: string, okLabel: string, value: string, noteFor: (typed: string) => string, lead = ""): Promise<string | null> {
  const typed = await foundry.applications.api.DialogV2.prompt({
    window: { title, icon: "fa-solid fa-folder" },
    content: groupNameHtml(value, noteFor(value), lead),
    ok: { label: okLabel, callback: (_e: Event, button: any) => String(button.form.elements.name.value ?? "") },
    render: (_event: Event, dialog: any) => {
      const root: HTMLElement = dialog.element;
      const input = root.querySelector<HTMLInputElement>("input[name=name]");
      const note = root.querySelector<HTMLElement>(".md-group-note");
      if (!input || !note) return;
      input.select();
      input.addEventListener("input", () => {
        const text = noteFor(input.value);
        note.textContent = text;
        note.hidden = !text;
      });
    },
    rejectClose: false,
  });
  if (typeof typed !== "string") return null;
  const name = cleanGroup(typed);
  if (!name) ui.notifications.info("Music Deck: a group needs a name, so nothing changed.");
  return name ?? null;
}

/**
 * One scene was dropped onto another: ask what to call the group of the two. The field starts with their location
 * when both have the same one, else with "New group".
 */
export function askPairName(id: string, withId: string): Promise<string | null> {
  const all = scenes.scenesOf();
  const dropped = all.find(s => s.id === id);
  const onto = all.find(s => s.id === withId);
  if (!dropped || !onto) return Promise.resolve(null);
  return askGroupName(
    "New group", "Group", suggestedGroupName(dropped, onto, all),
    typed => mergeNote(all, typed, "These two scenes join it."),
    `Group <strong>${esc(onto.name)}</strong> and <strong>${esc(dropped.name)}</strong>.`,
  );
}

/** Ask for a group's new name. */
export function askRename(name: string): Promise<string | null> {
  const all = scenes.scenesOf();
  return askGroupName("Rename group", "Rename", name, typed => mergeNote(all, typed, "The two become one group.", name));
}
