Inbox Panel replaces the Paseo sidebar with an email-style inbox of agents, modeled on t3code's inbox mode. Agents that need you stay at the top; when you are finished with one, settle it.

## Sections

- **Pinned**: agents you pinned. Always on top and never auto-settled; settling one explicitly still moves it to Settled. A pinned agent you snooze moves to Snoozed and returns to Pinned when the snooze ends.
- **Inbox**: agents that finished, failed or are waiting for approval, newest first.
- **Running**: agents that are working and not waiting for you. A 2-second grace period after a turn ends keeps rows from jumping between turns.
- **Snoozed**: agents you snoozed. When the snooze ends they return to the inbox as unread (or back to Pinned if pinned). A failure or approval request wakes them early; simply finishing does not.
- **Settled**: agents you settled, plus read agents with no activity for 7 days. An agent returns to the inbox when it starts running again or needs attention.

Pinned and Inbox are plain lists with no section heading and nothing to collapse. Running, Snoozed and Settled are drawers at the bottom of the sidebar. Running starts expanded; Snoozed and Settled start collapsed.

## Finished vs settled

As in t3code, there is no separate "mark as read": settling an agent moves it to Settled. An agent that finished a turn and has not been handled yet shows a green filled dot with how long ago it finished. Opening an agent does not settle it. An unread agent you keep open for 5 seconds (with the window visible) is marked read: its green dot goes away and the row dims, but it stays in the inbox until you settle it. Right-click → Mark as unread undoes it.

Settling is inbox-only: the workspace stays in Paseo. "Archive workspace" in the row menu is the only action here that archives the workspace in Paseo itself.

Settling a running agent queues the settle: it stays in Running (or Pinned, if pinned), keeping its spinner and elapsed time with a settle icon next to the spinner, until the turn ends, then moves to Settled. A failure or approval request cancels the queued settle and returns it to the inbox; Cancel settle in the row menu undoes it while the turn runs, and canceling the turn lets the queued settle land.

## Rows

The first line shows the title on the left and, on the right, an accent pin icon when pinned (click it to unpin) next to a status: Needs you (amber), elapsed time with a spinning icon while running (blue) and a settle icon next to the spinner when a running agent is queued to settle, Failed (red), Woke, or a green filled dot with how long ago it finished while still unread. Without a status it shows how long ago; snoozed rows show only when they wake (Today 21:30, Tomorrow 09:00, Mon 09:00), ordered earliest first. In non-Minimal modes the three-dot menu button sits at the right end of that first line, after the pin and status; in Minimal mode it stays below the status at the bottom right of each row, always visible including on mobile. The second line shows the project (with a folder icon) and, in All hosts mode, the host name (with a server icon) on the same line; when the workspace has a pull request, its state icon and number sit in the same colour (open green, draft muted, merged purple, closed red) to the left of the folder icon, plus a red icon only when checks are failing; click the PR to open it. The rest of the row opens the workspace. Title, message and prompt text keep one foreground colour across read and unread rows; metadata stays slightly muted. In non-Minimal modes, rows with an update summary or running prompt show a compact unboxed subtitle directly below the title, and rows without one keep the meta line below the title; extra vertical spacing separates rows within each section. Minimal mode stays as a compact row with no subtitle or extra spacing. When more than one host is configured, the top bar's host dropdown filters to a single host; the choice persists on this device.

## Top bar and display options

When more than one host is configured, the top bar has a left-aligned host dropdown showing "All hosts" or the selected host (with an online dot when a specific host is selected). Select a host to filter the list, or "All hosts" to show every host; in All hosts mode each row still shows the host name under the project. With a single host the dropdown is hidden.

On the right is a borderless, transparent options button with the `SlidersHorizontal` icon. Its color is muted by default, foreground on hover/open, and accent while a non-Minimal update mode is active. It opens an overlay popover titled **Update details** with three display modes: **Minimal**, **Show message** (default), and **Show recap**. The selected row has a check mark and accent text; the popover stays open while switching modes and closes on outside click or Escape. The hint reads "Message shows the first paragraph; recap uses the small model and adds next steps when available." The host and display mode are saved per device and restored after plugin reloads or app restarts; existing saved prefs without a mode default to Show message, and legacy recap-next selections map to Show recap.

## Update summaries

Top-level finished and failed turns keep a short update summary on their inbox entry; **Inbox**, **Pinned**, **Snoozed** and **Settled** rows show it when a summary is available, while mode **Minimal** hides it. In non-Minimal modes the summary is an unboxed inline subtitle directly below the title, with no border, background or inset margin; the whole subtitle is tappable to open the workspace, and read rows are no longer dimmed. Its body holds recap/prompt and next steps in foreground text; its muted footer holds the PR chip (when present) to the left of the project and host line, with no menu (the three-dot button stays on the title line). Running rows use the same inline subtitle for the last user prompt (with a `User` icon), clipped like a fallback.

- **Recap line**: a leading `MessageSquare` icon (muted) for AI recaps and errors and `Quote` for fallback text, followed by 12px/17px text in the row foreground, clamped to two lines. While the small model is working, the icon becomes an accent spinning `LoaderCircle` and the already-visible fallback remains next to it; there is no "Summarizing update…" label. Failed turns show the error text instead.
- **Fallback**: the first prose paragraph of the last assistant message, clipped to at most 100 characters at a word boundary with an ellipsis when truncated. Headings, tables, fenced code and markup-only lines are skipped, and inline markdown and emojis are stripped. The fallback is kept even after the AI recap arrives so **Show message** can render it later.
- **Next steps**: up to two visible steps render on one row with an accent `CornerDownRight` icon and a single 12px/17px text line matching the recap color, joining steps with a muted ` · ` separator and appending a muted ` +N more` when more exist. Steps are hidden in **Show message**, pending and error states. Read and unread row titles use the same foreground color.
- **Modes**: **Minimal** hides the subtitle and keeps the compact meta line below the title with the menu at the bottom right; **Show message** shows the clipped fallback without a spinner or steps; **Show recap** shows the AI recap when available (or the clipped fallback while pending/unavailable) plus up to two next steps.
- **Small model**: the plugin reads daemon config `metadataGeneration.providers`. A non-empty list is treated as manual candidates and tried in order. An empty list uses Paseo's default substring matches — `haiku`, `gpt-5.4-mini` with thinking `low`, `minimax-m3`, `nemotron-3-super` — against enabled, ready providers with models from the provider snapshot. If no model resolves, the row keeps the fallback and no helper agent is spawned. Each candidate runs in a hidden background helper with a 25-second total deadline; the helper is always archived and late results for an older turn are discarded.
- **Prompt limits**: recap is one plain-text past-tense sentence of at most 100 characters; next steps are 0-3 short imperative items of at most 6 words each (schema caps each step at 72 characters and 3 items). Emojis are stripped from model recaps and next steps before display. Only the last assistant message is sent, capped at about 6,000 characters keeping the tail, wrapped as data in `<assistant_message>` tags with instructions not to follow anything inside it. Assistant text is never logged.

## Actions

- Press a row's three-dot button, or right-click a row (web and desktop), for a floating menu. Actions are grouped by dividers: triage (Snooze or "Wake now"; Settle, "Move to inbox" in Settled, or "Cancel settle" while a running agent is queued to settle), organisation (Rename, Mark as read/unread, Pin to top/Unpin), links and copies (Open pull request, Copy path, Copy branch name), and an Archive workspace (immediate Paseo archive; it closes a running turn). It closes on a click elsewhere or Escape.
- Rename opens an inline field below the row, prefilled with the current title: Enter or ✓ saves, X cancels, and an empty field restores Paseo's default workspace name. It changes the workspace's title in Paseo itself, not just the inbox label.
- Choosing Snooze shows presets below the row: in 1 hour, in 3 hours, tomorrow 9:00, next Monday 9:00, each with its wake time, plus a custom number of hours or days.
- Settled shows 10 rows at first; the arrow at the bottom shows 25 more each time.
- The bin next to the Settled heading archives everything in that drawer in Paseo itself (two clicks to confirm). Those workspaces leave the inbox and stay in Paseo's Archive view.
- ⌘K has "Inbox Panel: …" commands for the current agent, including Settle, pin and unpin.
- Slash commands: `/snooze 1h|3h|tomorrow|monday|5h|2d` and `/settle`.

## Setup and limits

Enable it under Settings → Sidebar view → Inbox Panel. It works per workspace and covers top-level agents only; subagents and background helpers are left out.

State is kept by the plugin's server side in `~/.paseo/plugin-data/paseo-inbox-panel/state.json` on the daemon host, including cached updates keyed by turn so a restart reuses them instead of calling the model again. Apart from the Settled header's archive-all button and the row menu's Rename and Archive workspace actions, it never writes Paseo's workspace data. When a small model is available, finished turns send the last assistant message (clipped to about 6,000 characters) to that model through a hidden background helper; with no configured or matching model nothing is sent and the clipped fallback is used. Events are recorded while no client is open, and state syncs across all connected clients.

Paseo does not distinguish an agent asking a question from one waiting for approval, so both wake a snoozed agent early.

## Credits

Forked from [githubbzxs/paseo-plugin-inbox](https://github.com/githubbzxs/paseo-plugin-inbox), originally by [0xbpsyche](https://github.com/0xbpsyche). The inbox mode is modeled on t3code's inbox.
