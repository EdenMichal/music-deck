import { configDefaults, defineConfig } from "vitest/config";

// Git worktrees sit in .claude/worktrees, inside the repo. Each has its own copy of the tests, from its own branch.
export default defineConfig({ test: { exclude: [...configDefaults.exclude, ".claude/**"] } });
