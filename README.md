# Multi-Project AI Video Studio (HyperFrames)

A universal, cross-agent video workspace designed so **any AI coding agent** (Google Antigravity, Claude Code, Cursor, GitHub Copilot, Codex, Windsurf) can create and edit professional videos without overwriting previous projects or defaulting to generic dark-neon AI templates.

---

## 📁 Workspace Structure

```
editing/
├── IMP.txt                         # 1-minute plain-English quickstart
├── AGENTS.md                       # Master studio rules (Antigravity, Codex)
├── CLAUDE.md                       # Master studio rules (Claude Code)
├── .cursorrules & .cursor/rules/   # Master studio rules (Cursor)
├── .windsurfrules                  # Master studio rules (Windsurf)
├── .github/copilot-instructions.md # Master studio rules (VS Code Copilot)
├── .claude/skills/ -> .agents/skills/ # Cross-agent HyperFrames skills
├── scripts/new-video.mjs           # Generates isolated projects cleanly
├── _template/                      # Clean starter project (light theme + SFX)
└── projects/                       # Each video lives safely in its own folder
    ├── readyforfile/               # Light-themed SaaS product launch video
    └── instagram-reel/             # Vertical viral Instagram Reel archive
```

---

## 🚀 Usage with Any AI Agent

### Make a New Video
Open this workspace folder in **any** AI agent and ask:
> *"Make a video for https://example.com"*

The agent automatically:
1. Runs `npm run new -- <slug>` to create `projects/<slug>/` from `_template/`.
2. Runs `npx hyperframes capture <url>` to extract the real brand theme (keeping light websites light), local `.woff2` fonts, and crisp SVGs.
3. Builds modular scenes in `compositions/` with real interactive UI flows (no emojis, no neon slop).
4. Runs `npm run check` (`0` errors / WCAG AA contrast) and inspects `snapshots/contact-sheet.jpg` before calling `npm run render`.

### Manual Commands (inside any `projects/<name>/`)
```bash
cd projects/readyforfile
npm run dev      # Interactive Studio preview at http://localhost:3002
npm run check    # Lint + Layout + Motion + WCAG Contrast audit
npm run render   # Render final MP4 into renders/
```
