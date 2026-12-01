import relativeLinksRule from "markdownlint-rule-relative-links";
import fs from "node:fs";

// Third-party skills are vendored by the skills CLI (`pnpm dlx skills add`) and stay as upstream wrote them.
// Their files live in `.agents/skills/`; `.claude/skills/` holds symlinks to them, which markdownlint follows.
const vendoredSkillNames = Object.keys(
  JSON.parse(fs.readFileSync(new URL("skills-lock.json", import.meta.url), "utf8")).skills,
);

export default {
  config: {
    default: true,
    MD013: false,
    "relative-links": { root_path: "." },
  },
  customRules: [relativeLinksRule],
  globs: ["**/*.md"],
  gitignore: true,
  ignores: [
    ".patricktree-stack/**",
    ".claude/worktrees/**",
    ".agents/**",
    ...vendoredSkillNames.map((name) => `.claude/skills/${name}/**`),
  ],
};
