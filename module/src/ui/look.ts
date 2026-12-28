/**
 * The classes that give an element Music Deck's look (styles/deck-look.css), and the module's dialogs and menus in it.
 *
 * The look is always dark, so everything here also carries Foundry's dark theme: what Foundry draws inside a pane
 * (a scrollbar, a select's list, a menu opened from it) then matches, whatever theme the GM uses.
 */
const LOOK = ["md-look", "themed", "theme-dark"];
/** For a window, a tab or a dialog: the look, on glass. */
export const PANE = [...LOOK, "md-pane"];

/**
 * Put the look on the tab's own element, or take it off and give back Foundry's theme. `classes` is the app's own
 * options.classes: Foundry leaves an app with "themed" there alone when the GM changes the interface theme.
 */
export function dress(el: HTMLElement, on: boolean, popout: boolean, classes: string[] = []): void {
  const at = classes.indexOf("themed");
  if (on && at < 0) classes.push("themed");
  else if (!on && at >= 0) classes.splice(at, 1);
  const had = el.classList.contains("md-look");
  if (on) {
    el.classList.remove("theme-light");
    el.classList.add(...PANE);
  } else if (had) {
    el.classList.remove(...PANE);
    // Foundry gives only a pop-out its interface theme; a docked tab takes the sidebar's.
    const theme = popout ? game.settings.get("core", "uiConfig")?.colorScheme?.interface : "";
    if (theme) el.classList.add("themed", `theme-${theme}`);
  }
}

interface Confirm { title: string; content: string; yes: string; no: string; risky?: boolean }

/**
 * A yes or no question. Both buttons say what they do, with no check mark or cross. Something that deletes or throws
 * away has its button in soft red, and the main button, which Enter presses, is the one that keeps things as they are.
 */
export async function confirmDialog({ title, content, yes, no, risky = false }: Confirm): Promise<boolean> {
  return !!await foundry.applications.api.DialogV2.confirm({
    classes: [...PANE, "md-dialog"],
    window: { title },
    content,
    yes: { label: yes, icon: "", default: !risky, ...(risky ? { class: "md-risky" } : {}) },
    no: { label: no, icon: "", default: risky },
    rejectClose: false,
  });
}

/** A dialog with fields and one button. `classes` are added to the look's own. */
export function promptDialog({ classes = [], ok, ...config }: Record<string, any>): Promise<any> {
  return foundry.applications.api.DialogV2.prompt({
    ...config,
    classes: [...PANE, "md-dialog", ...classes],
    ok: { ...ok, icon: "" },
    rejectClose: false,
  });
}

/** A right-click menu in the look. It opens over a pane, so it is solid, never glass. */
export function lookMenu(root: HTMLElement, selector: string, items: any[], onOpen?: (target: HTMLElement) => void): void {
  const Base: new (...args: any[]) => any = foundry.applications.ux.ContextMenu.implementation;
  new class extends Base {
    async _preRenderEntries(options: any) {
      await super._preRenderEntries(options);
      this.element.classList.add("md-look", "md-menu");
    }
  }(root, selector, items, { jQuery: false, fixed: true, onOpen });
}
