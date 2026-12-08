import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The tab and the Builder each have a general button rule (font: inherit; color: inherit). It must weigh less than
// any rule that names a button's class, or that button loses its own size, weight and colour.

type Weight = [number, number, number];

const root = fileURLToPath(new URL("..", import.meta.url));
const css = readFileSync(join(root, "styles/music-deck.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** Splits at top-level commas, or at top-level combinators when `combinators` is set. */
function splitTop(s: string, combinators = false): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    const cut = depth === 0 && (combinators ? /[\s>+~]/.test(ch) : ch === ",");
    if (cut) { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur);
  return out.map(x => x.trim()).filter(Boolean);
}

const identEnd = (s: string, i: number) => { while (i < s.length && /[\w-]/.test(s[i])) i++; return i; };
function parenEnd(s: string, i: number): number {
  let depth = 0;
  for (; i < s.length; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")" && --depth === 0) return i + 1;
  }
  return s.length;
}
const heaviest = (ws: Weight[]): Weight => ws.reduce((m, w) => (compare(w, m) > 0 ? w : m), [0, 0, 0]);
const compare = (x: Weight, y: Weight) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2];

/** Specificity of one complex selector. :where() counts nothing; :is(), :not() and :has() count their heaviest
 *  argument; attributes and other pseudo-classes count as classes. */
function weight(sel: string): Weight {
  let [a, b, c] = [0, 0, 0];
  for (let i = 0; i < sel.length;) {
    const ch = sel[i];
    if (ch === "#") { a++; i = identEnd(sel, i + 1); }
    else if (ch === ".") { b++; i = identEnd(sel, i + 1); }
    else if (ch === "[") { b++; i = sel.indexOf("]", i) + 1; }
    else if (ch === ":" && sel[i + 1] === ":") { c++; i = identEnd(sel, i + 2); if (sel[i] === "(") i = parenEnd(sel, i); }
    else if (ch === ":") {
      const start = i + 1;
      i = identEnd(sel, start);
      const name = sel.slice(start, i);
      if (sel[i] === "(") {
        const end = parenEnd(sel, i);
        const arg = sel.slice(i + 1, end - 1);
        i = end;
        if (["is", "not", "has"].includes(name)) {
          const w = heaviest(splitTop(arg).map(weight));
          a += w[0]; b += w[1]; c += w[2];
        } else if (name !== "where") b++;
      } else if (["before", "after"].includes(name)) c++;
      else b++;
    } else if (/[a-zA-Z]/.test(ch)) { c++; i = identEnd(sel, i); }
    else i++;
  }
  return [a, b, c];
}

/** Every class on a <button> in the templates and the UI code. A class built in the template, such as
 *  `md-chip-{{otherCss}}`, counts as a prefix: any class that starts with `md-chip-`. */
function buttonClasses(): (name: string) => boolean {
  const files: string[] = [];
  const walk = (dir: string, ext: RegExp) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p, ext);
      else if (ext.test(e.name) && !/ \d\.\w+$/.test(e.name)) files.push(p);
    }
  };
  walk(join(root, "templates"), /\.hbs$/);
  walk(join(root, "src/ui"), /\.ts$/);
  const names = new Set<string>();
  const prefixes: string[] = [];
  for (const f of files) {
    for (const [, tag] of readFileSync(f, "utf8").matchAll(/<button\b([\s\S]*?)>/g)) {
      const attr = tag.match(/class="([^"]*)"/)?.[1] ?? "";
      for (const [, prefix] of attr.matchAll(/([a-z][\w-]*-)(\{\{|\$\{)/g)) prefixes.push(prefix);
      for (const [cls] of attr.matchAll(/[a-z][\w-]*/g)) names.add(cls);
    }
  }
  return name => names.has(name) || prefixes.some(p => name.startsWith(p));
}

/** The selector's last compound, with pseudo-classes and pseudo-elements (and their arguments) taken out. */
function subjectOf(sel: string): string {
  const last = splitTop(sel, true).at(-1)!;
  let out = "";
  for (let i = 0; i < last.length;) {
    if (last[i] !== ":") { out += last[i++]; continue; }
    i = identEnd(last, last[i + 1] === ":" ? i + 2 : i + 1);
    if (last[i] === "(") i = parenEnd(last, i);
  }
  return out;
}

const rules = [...css.matchAll(/([^{}@;]+)\{([^{}]*)\}/g)].map(([, sel, body]) => ({ selectors: splitTop(sel), body: body.trim() }));
const onButtons = (sel: string) => subjectOf(sel) === "button";
// The general rules: every button in their scope inherits the text around it.
const generals = rules.filter(r => /(^|;)\s*font: inherit/.test(r.body) && /(^|;)\s*color: inherit/.test(r.body))
  .flatMap(r => r.selectors).filter(onButtons);
const floor = heaviest(generals.map(weight));
// The typeface rule: font-family alone, at full weight, so another module's button font can't win.
const typefaces = rules.filter(r => /^font-family: inherit;?$/.test(r.body)).flatMap(r => r.selectors).filter(onButtons);
const typefaceFloor = heaviest(typefaces.map(weight));

describe("the general button rules", () => {
  it("weigh 0,0,1, so any rule that names a class beats them", () => {
    expect(generals).toEqual([
      ":where(.music-deck-tab.md-deck-view) button:where(:not(.window-header *, .controls-dropdown *))",
      ":where(#music-deck-builder) button",
    ]);
    expect(generals.map(weight)).toEqual([[0, 0, 1], [0, 0, 1]]);
    // The old forms, which outranked the chips and links:
    expect(weight(".music-deck-tab.md-deck-view button:where(:not(.window-header *))")).toEqual([0, 2, 1]);
    expect(weight("#music-deck-builder button")).toEqual([1, 0, 1]);
  });

  it("keep the typeface at full weight, and nothing else", () => {
    expect(typefaces).toEqual([
      ".music-deck-tab.md-deck-view button:where(:not(.window-header *, .controls-dropdown *))",
      "#music-deck-builder button",
    ]);
    expect(typefaces.map(weight)).toEqual([[0, 2, 1], [1, 0, 1]]);
  });

  it("leave every button's own text alone", () => {
    const isButtonClass = buttonClasses();
    for (const cls of ["md-chip", "md-panic", "md-chip-a", "md-q-calm"]) expect(isButtonClass(cls)).toBe(true);
    const losers: string[] = [];
    for (const { selectors, body } of rules) {
      const props = [...body.matchAll(/(?:^|;)\s*([\w-]+)\s*:/g)].map(m => m[1]);
      const text = props.filter(p => /^(font(-[\w-]+)?|line-height|color)$/.test(p));
      if (!text.length) continue;
      // A rule that sets the typeface has to beat the typeface rule too.
      const bar = text.some(p => p === "font" || p === "font-family") ? heaviest([floor, typefaceFloor]) : floor;
      for (const sel of selectors) {
        if (generals.includes(sel) || typefaces.includes(sel)) continue;
        const subject = subjectOf(sel);
        if (/^[a-z]/i.test(subject) && !subject.startsWith("button")) continue;
        const names = [...subject.matchAll(/\.([\w-]+)/g)].map(m => m[1]);
        if (!names.some(n => n.startsWith("md-")) || !names.every(isButtonClass)) continue;
        if (compare(weight(sel), bar) <= 0) losers.push(sel);
      }
    }
    expect(losers).toEqual([]);
  });
});
