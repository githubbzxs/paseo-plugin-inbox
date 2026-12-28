// Run: npm test
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fixture, NOW, orderedSections, renderCataloguePage, renderDemoPage, renderPanel } from "../demo/render";
import { applyOp } from "../shared/inbox";

async function main() {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const sidebar = await readFile(path.join(root, "client/sidebar.tsx"), "utf8");
  const shared = await readFile(path.join(root, "shared/inbox.ts"), "utf8");
  const renderer = await readFile(path.join(root, "demo/render.ts"), "utf8");
  const demo = renderDemoPage();
  const catalogue = renderCataloguePage();
  const settledCount = orderedSections(fixture).settled.length;

  for (const label of ["Running", "Snoozed", "Settled"]) {
    assert.ok(sidebar.includes(label), `sidebar source is missing drawer label: ${label}`);
    assert.ok(demo.includes(label), `demo page is missing drawer label: ${label}`);
  }
  assert.ok(!demo.includes('section-title">Pinned'), "Pinned has no section heading");
  assert.ok(!demo.includes('section-title">Inbox'), "Inbox has no section heading");
  for (const label of ["Needs you", "Failed", "Woke"]) {
    assert.ok(shared.includes(label), `shared inbox logic is missing status label: ${label}`);
    assert.ok(demo.includes(label), `demo page is missing status label: ${label}`);
  }
  assert.ok(demo.includes("status-dot"), "finished unread rows show a filled dot");
  // A running agent settled during its turn keeps its timer and shows a settle mark next to the spinner.
  const settlingDemo = renderDemoPage(
    { ...fixture, state: { ...fixture.state, "postgres-17": applyOp({}, "settle", NOW) } },
    NOW,
  );
  assert.ok(settlingDemo.includes("status-ic tone-finished"), "queued settle shows the settle mark next to the running spinner");
  assert.ok(settlingDemo.includes("M20 6 9 17l-5-5"), "demo renderer is missing the settle icon");
  // State-dependent labels live in the renderer even when the default demo page doesn't show them.
  for (const label of ["Show more (", "Inbox zero", "Archive all "]) {
    assert.ok(renderer.includes(label), `renderer is missing label: ${label}`);
  }

  assert.ok(demo.includes("Inbox Panel"), "demo uses the Inbox Panel name");
  assert.ok(catalogue.includes("Inbox Panel"), "catalogue uses the Inbox Panel name");
  assert.ok(demo.includes("Add rate limiting to the upload endpoint"), "demo shows the active inbox row");
  assert.ok(demo.includes("42s"), "demo shows the running elapsed label");
  assert.ok(demo.includes("42"), "demo shows a pull request number");
  assert.ok(demo.includes("Added per-IP rate limiting and tests."), "demo shows an AI update recap");
  assert.ok(demo.includes("Open the pull request"), "demo shows next steps");
  assert.ok(demo.includes("+1 more"), "demo collapses extra next steps");
  assert.ok(demo.includes("Failed: missing migration file."), "demo shows an error update");
  assert.ok(demo.includes("Approval requested to migrate the orders table."), "demo shows a pending fallback");
  assert.ok(demo.includes("Update details"), "demo shows the display options button");
  assert.ok(demo.includes('<div class="update-inline">'), "updates render as unboxed inline blocks");
  assert.ok(!demo.includes("update-panel") && !renderer.includes("update-panel"), "update cards are gone");
  const inlineCss = renderer.match(/\.update-inline \{([^}]*)\}/)?.[1] ?? "";
  assert.ok(inlineCss.length > 0 && !/border|background|margin/.test(inlineCss), "update inline block has no card box");
  assert.ok(/\.update-body \{ padding: 2px 10px 0 10px; \}/.test(renderer), "subtitle body padding matches spec");
  assert.ok(/\.update-meta \{[^}]*padding: 6px 8px 0 10px;/.test(renderer), "subtitle footer padding matches spec");
  assert.ok(
    /class="update-meta"><span class="pr-chip[\s\S]*?<div class="row-meta">/.test(demo),
    "PR chip sits left of the project meta",
  );
  assert.ok(/\.update-ic \{[^}]*height: 17px;[^}]*width: 12px;/.test(renderer), "subtitle icons sit in the 17px by 12px column");
  assert.ok(/\.update-steps \{ margin-top: 3px; \}/.test(renderer), "next steps row has margin-top 3px");
  assert.ok(!demo.includes('class="update-step"'), "next steps render as one joined line, not separate rows");
  const plain = demo.replace(/<[^>]+>/g, "");
  assert.ok(
    plain.includes("Open the pull request · Review config defaults +1 more"),
    "next steps join with a muted separator and collapse extra steps",
  );
  const menuCss = renderer.match(/\.row-menu \{([^}]*)\}/)?.[1] ?? "";
  assert.ok(menuCss.includes("28px") && !menuCss.includes("position: absolute"), "row menu is inline in the title row");
  assert.ok(/\.row-menu\.absolute \{[^}]*position: absolute/.test(renderer), "minimal row menu stays absolute");
  assert.ok(/\.row-bottom \{[^}]*padding-right: 8px;/.test(renderer), "active meta line clears the inline menu");
  assert.ok(/\.row\.minimal \.row-top \{ padding-right: 6\.5px; \}/.test(renderer), "minimal title row keeps its inset");
  assert.ok(/\.row\.minimal \.row-bottom \{ padding-right: 31px; \}/.test(renderer), "minimal meta line keeps its menu inset");
  assert.ok(
    /\.row:not\(\.minimal\) \+ \.row \{ margin-top: 6px; \}/.test(renderer),
    "active rows gain vertical spacing instead of dividers",
  );
  const single = renderPanel(fixture, {
    updateMode: "recap",
    pinned: { shown: [], total: 0 },
    inbox: { shown: ["rate-limit"], total: 1 },
    working: { shown: [], total: 0 },
    snoozed: { collapsed: true },
    settled: { collapsed: true },
  });
  assert.ok(single.indexOf('class="row-menu"') < single.indexOf('class="update-inline"'), "row menu sits in the title line above the subtitle");
  assert.ok(!single.slice(single.indexOf('class="update-meta"')).includes("row-menu"), "subtitle footer has no row menu");
  assert.ok(demo.includes("M19 21v-2a4 4 0 0 0-4-4H9"), "running rows use the user icon for the prompt");
  assert.ok(demo.includes("Upgrade staging to Postgres 17"), "running rows show the last prompt text");
  assert.ok(
    /<div class="update-inline">[\s\S]*?Upgrade staging to Postgres 17[\s\S]*?<div class="update-meta">[\s\S]*?class="meta-line project"/.test(demo),
    "running rows use the inline subtitle with the shared footer",
  );
  assert.ok(!demo.includes("row-divider"), "rows have no horizontal rules");
  const minimal = renderPanel(fixture, { updateMode: "none" });
  assert.ok(!minimal.includes('class="update-inline"'), "minimal mode hides running subtitles");
  assert.ok(minimal.includes('class="row-menu absolute"'), "minimal keeps the menu at the bottom right");
  assert.ok(minimal.includes('class="row-bottom'), "minimal rows use the compact metadata line");
  assert.ok(catalogue.includes('id="updates"'), "catalogue includes the update summary frame");
  assert.ok(!demo.includes("rstacruz"), "demo fixture uses generic project names");
  for (const label of [
    "MessageSquare",
    "Quote",
    "User",
    "CornerDownRight",
    "LoaderCircle",
    "SlidersHorizontal",
    "Minimal",
    "Show message",
    "Show recap",
    "Message shows the first paragraph; recap uses the small model and adds next steps when available.",
  ]) {
    assert.ok(sidebar.includes(label), `sidebar source is missing update label or icon: ${label}`);
  }
  assert.ok(catalogue.includes("Inbox zero"), "settled frame shows the empty inbox state");
  assert.ok(
    catalogue.includes(`Show more (${settledCount - 6} left)`),
    "settled frame collapses past the first six settled rows",
  );
  assert.ok(!demo.toLowerCase().includes("blood"), "demo fixture stays generic");
  assert.ok(!catalogue.toLowerCase().includes("blood"), "catalogue fixture stays generic");

  console.log("demo tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
