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

  for (const label of ["Pinned", "Inbox", "Running", "Snoozed", "Settled"]) {
    assert.ok(sidebar.includes(label), `sidebar source is missing section label: ${label}`);
    assert.ok(demo.includes(label), `demo page is missing section label: ${label}`);
  }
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
  assert.ok(
    /<div class="update-body">[\s\S]*?<div class="update-meta">[\s\S]*?class="row-menu"/.test(demo),
    "recap body renders above the metadata footer with the menu inside",
  );
  assert.ok(demo.includes("M19 21v-2a4 4 0 0 0-4-4H9"), "running cards use the user icon for the prompt");
  assert.ok(demo.includes("Upgrade staging to Postgres 17"), "running rows show the last prompt text");
  assert.ok(
    /<div class="update-panel">[\s\S]*?Upgrade staging to Postgres 17[\s\S]*?class="update-meta">[\s\S]*?class="meta-line project"/.test(demo),
    "running cards put metadata in the shared footer",
  );
  const minimal = renderPanel(fixture, { updateMode: "none" });
  assert.ok(!minimal.includes('class="update-panel"'), "minimal mode hides running cards");
  assert.ok(minimal.includes('class="row-bottom'), "minimal running rows use the compact metadata line");
  assert.ok(catalogue.includes('id="updates"'), "catalogue includes the update panel frame");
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
