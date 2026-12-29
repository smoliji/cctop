<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/wordmark-dark.svg">
    <img src="assets/wordmark-light.svg" alt="cctop" width="188">
  </picture>
</p>

<p align="center">
  htop for your Claude Code usage.<br>
  How close you are to the 5-hour limit, and where this week's tokens went.
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/demo-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="assets/demo-light.svg">
    <img alt="cctop starting in a terminal: plan limits show at once, then a week of tokens per day by model, top skills, tools and models fill in. p switches the period to 30 days, 2 opens Skills, s sorts it by tokens, 3 opens History, PgDn pages back to older days and 1 returns to Overview. The window's bottom bar lights each key as it is pressed." src="assets/demo-light.svg" width="868">
  </picture>
  <br>
  <sub>Synthetic data, rendered by <a href="assets/demo/make.sh">assets/demo/make.sh</a>.</sub>
</p>

## Try it

You need Node 22 or newer, pnpm and Claude Code.

```sh
git clone https://github.com/smoliji/cctop && cd cctop
pnpm install && pnpm dev
```

cctop reads the transcripts Claude Code already keeps on disk and never stores
or shows message text. For plan limits it runs `claude -p /usage`, which Claude
Code answers without a model turn, so watching costs no tokens. `--no-usage`
turns that off.

**Overview** has the plan limits with time to reset, totals for the period,
tokens per day by model, and the top skills, tools and models. On a wide
terminal it adds tokens per project and per subagent type. **Skills** shows
what each skill cost in tokens and how often the model reached for it versus
you typing it. **History** goes back 60 days.

Press <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> or <kbd>Tab</kbd> and <kbd>Shift</kbd>+<kbd>Tab</kbd> to switch tabs,
<kbd>p</kbd> to cycle the period through today, 7 and 30 days, and <kbd>s</kbd>
to sort skills by uses, tokens or last use. The arrows and <kbd>PgUp</kbd>
<kbd>PgDn</kbd> scroll, <kbd>r</kbd> refreshes without waiting for the next
tick (every 60 s by default), <kbd>q</kbd> quits.

---

<details>
<summary><b>Flags</b></summary>
<br>

| Flag | Effect |
| --- | --- |
| `--interval <s>` | refresh period, default 60 |
| `--dir <path>` | Claude config dir, default `$CLAUDE_CONFIG_DIR` or `~/.claude` |
| `--print` | print one frame and exit, sized by `COLUMNS` and `LINES` when piped |
| `--tab <name>` | tab for `--print`: `overview`, `skills` or `history` |
| `--json` | print the computed overview as JSON |
| `--no-cache` | do not read or write the transcript cache |
| `--no-usage` | do not run `claude -p /usage` |

</details>

<details>
<summary><b>How the numbers are made</b></summary>
<br>

Transcripts come from `<dir>/projects/**/*.jsonl`, subagents included. From
assistant records cctop takes the model, timestamp and token usage, from
`tool_use` blocks the tool, skill and subagent type, and from user records only
the name of a typed slash command. A response streamed over several lines is
counted once, by message and request id.

A skill's tokens are those of the turns spent inside it. `MODEL` and `YOU` on
the Skills tab split its uses into Skill tool calls and typed slash commands,
and `ALL TIME`, Claude Code's own lifetime counter, shows on wide terminals.
Project and subagent panels appear from 133 and 166 columns.

Plan limits and lifetime skill counts come from `.claude.json` (in `<dir>` when
Claude Code put it there, otherwise `~/.claude.json`). Claude Code updates that
file only when `/usage` runs, so when it is older than the refresh interval (at
least a minute) cctop runs `claude -p /usage --no-session-persistence` in a temp
dir. Print mode answers `/usage` without a model turn, so it costs no tokens; if
a reply ever reports a turn or a cost, cctop shows an error. Either way the age
of the numbers shows next to `LIMITS` and turns yellow after 15 minutes.

Costs are what the same tokens would cost on the pay-as-you-go API, not what a
Pro or Max plan pays, hence the `*`. Prices come from LiteLLM's list and are
baked into `src/pricing.json` (`pnpm prices` regenerates it). A day that
includes a model missing from the list shows no cost rather than a partial one.

Parsed counts are cached per transcript in `~/.cache/cctop` (or
`$XDG_CACHE_HOME/cctop`), so later starts take well under a second. Deleting
the directory is always safe.

History goes back 60 days and older transcripts are not read. Claude Code
deletes transcripts after 30 days by default; raise `cleanupPeriodDays` in its
settings to keep all 60.

</details>

<details>
<summary><b>Install from GitHub Packages</b></summary>
<br>

The package is `@smoliji/cctop` on GitHub Packages, which needs a GitHub token
even for public packages. A classic token with `read:packages` is enough.

```sh
echo "@smoliji:registry=https://npm.pkg.github.com" >> ~/.npmrc
echo "//npm.pkg.github.com/:_authToken=YOUR_GITHUB_TOKEN" >> ~/.npmrc
npm install -g @smoliji/cctop
```

Or from a clone: `pnpm install && pnpm build && pnpm link --global`.

</details>

<br>

<sub>A personal project, not affiliated with or endorsed by Anthropic. MIT. [Changelog](CHANGELOG.md)</sub>
