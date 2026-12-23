import { beforeEach, expect, it, vi } from "vitest";
import { PREVIEW_HOOK, previewingPath, togglePreview } from "../src/library";

/** The private preview: one track at a time, also while it's still loading. */
let loads: { src: string; sound: any; done: (fail?: Error) => void }[];
let told: (string | undefined)[];
const flush = () => new Promise(r => setTimeout(r));
beforeEach(async () => {
  loads = []; told = [];
  (globalThis as any).Hooks = { callAll: (hook: string) => { if (hook === PREVIEW_HOOK) told.push(previewingPath()); } };
  (globalThis as any).foundry = { audio: { AudioHelper: { play: ({ src }: any) => new Promise((resolve, reject) => {
    const sound = { stop: vi.fn(), addEventListener: (_: string, end: () => void) => { sound.end = end; }, end: () => {} };
    loads.push({ src, sound, done: fail => (fail ? reject(fail) : resolve(sound)) });
  }) } } };
  if (previewingPath()) await togglePreview(previewingPath()!);
  told = [];
});

it("counts as previewing from the press, and says so when it starts and ends", async () => {
  const a = togglePreview("a.mp3");
  expect(previewingPath()).toBe("a.mp3");
  loads[0].done(); await a;
  loads[0].sound.end();
  expect(previewingPath()).toBeUndefined();
  expect(told).toEqual(["a.mp3", undefined]);
});
it("stops one that was still loading when it was pressed again", async () => {
  const a = togglePreview("a.mp3");
  await togglePreview("a.mp3");
  expect(loads).toHaveLength(1);
  loads[0].done(); await a;
  expect(loads[0].sound.stop).toHaveBeenCalled();
  expect(previewingPath()).toBeUndefined();
});
it("plays only the last one pressed", async () => {
  const a = togglePreview("a.mp3"), b = togglePreview("b.mp3");
  loads[1].done(); loads[0].done(); await Promise.all([a, b]);
  expect(loads[0].sound.stop).toHaveBeenCalled();
  expect(loads[1].sound.stop).not.toHaveBeenCalled();
  // The first one's end isn't the second one's.
  loads[0].sound.end();
  expect(previewingPath()).toBe("b.mp3");
  await togglePreview("b.mp3");
  expect(loads[1].sound.stop).toHaveBeenCalledWith({ fade: 200 });
});
it("isn't previewing a file that couldn't be loaded", async () => {
  const a = togglePreview("a.mp3");
  loads[0].done(new Error("no such file"));
  await expect(a).rejects.toThrow("no such file");
  await flush();
  expect(previewingPath()).toBeUndefined();
  expect(told).toEqual(["a.mp3", undefined]);

  // Foundry's own way: a sound that says it failed.
  const b = togglePreview("b.mp3");
  loads[1].sound.failed = true;
  loads[1].done();
  await expect(b).rejects.toThrow("b.mp3");
  expect(previewingPath()).toBeUndefined();
});
