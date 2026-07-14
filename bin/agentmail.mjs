#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DEFAULT_BASE = "https://api.agentmail.to";
const args = process.argv.slice(2);
const json = takeFlag("--json");
const envFile = takeOption("--env") || process.env.AGENTMAIL_ENV_FILE;
loadEnv(envFile);

function takeFlag(name) {
  const i = args.indexOf(name);
  if (i < 0) return false;
  args.splice(i, 1); return true;
}
function takeOption(name) {
  const i = args.indexOf(name);
  if (i < 0) return undefined;
  const value = args[i + 1];
  if (!value) fail(`${name} requires a value`);
  args.splice(i, 2); return value;
}
function parseEnv(text) {
  const result = {};
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    result[match[1]] = value;
  }
  return result;
}
function loadEnv(explicit) {
  const candidates = [explicit, path.join(process.cwd(), ".env"), path.join(os.homedir(), ".config", "agentmail", ".env")].filter(Boolean);
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    for (const [key, value] of Object.entries(parseEnv(fs.readFileSync(file, "utf8")))) if (process.env[key] === undefined) process.env[key] = value;
    return;
  }
}
function fail(message, code = 1) { console.error(`agentmail: ${message}`); process.exit(code); }
function split(value) { return value?.split(",").map(x => x.trim()).filter(Boolean); }
function bodyFromOptions({ subject = false, to = false } = {}) {
  const result = {};
  for (const key of ["to", "cc", "bcc", "labels"]) { const value = takeOption(`--${key}`); if (value) result[key] = split(value); }
  const subjectValue = takeOption("--subject");
  let text = takeOption("--text");
  const html = takeOption("--html");
  const file = takeOption("--file");
  if (file) text = file === "-" ? fs.readFileSync(0, "utf8") : fs.readFileSync(file, "utf8");
  if (subject && !subjectValue) fail("--subject is required");
  if (to && !result.to?.length) fail("--to is required");
  if (!text && !html) fail("--text, --html, or --file is required");
  if (subjectValue) result.subject = subjectValue;
  if (text) result.text = text;
  if (html) result.html = html;
  return result;
}
function queryOptions() {
  const q = {};
  for (const key of ["limit", "after", "before", "labels"]) { const value = takeOption(`--${key}`); if (value) q[key] = value; }
  for (const [flag, key] of [["--ascending", "ascending"], ["--spam", "include_spam"], ["--blocked", "include_blocked"], ["--trash", "include_trash"]]) if (takeFlag(flag)) q[key] = true;
  return q;
}
async function request(apiPath, { method = "GET", body, query, raw = false } = {}) {
  const key = process.env.AGENTMAIL_API_KEY;
  if (!key) fail("AGENTMAIL_API_KEY is missing (set it in the environment or use --env FILE)");
  const base = (process.env.AGENTMAIL_API_BASE_URL || DEFAULT_BASE).replace(/\/$/, "");
  const url = new URL(base + apiPath);
  for (const [k, v] of Object.entries(query || {})) url.searchParams.set(k, String(v));
  const response = await fetch(url, { method, headers: { accept: "application/json", authorization: `Bearer ${key}`, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (raw && response.ok) return response;
  const text = await response.text();
  if (!response.ok) { let message = text; try { const e = JSON.parse(text); message = e.message || e.error || text; } catch {} fail(`AgentMail ${response.status}: ${message}`); }
  return text ? JSON.parse(text) : {};
}
function output(data) {
  if (json) return console.log(JSON.stringify(data, null, 2));
  const rows = data.inboxes || data.messages || data.threads;
  if (!Array.isArray(rows)) return console.log(JSON.stringify(data, null, 2));
  for (const item of rows) {
    const id = item.message_id || item.thread_id || item.inbox_id || item.id || "";
    const date = item.timestamp || item.created_at || item.updated_at || "";
    const from = Array.isArray(item.from) ? item.from.join(", ") : (item.from || item.display_name || "");
    console.log([id, date, from, item.subject || item.preview || ""].filter(Boolean).join("  "));
  }
  if (!rows.length) console.log("No results.");
}
function usage() { console.log(`AgentMail CLI

Usage:
  agentmail [--env FILE] [--json] inboxes [--limit N]
  agentmail [--json] messages INBOX [list|get ID] [list options]
  agentmail [--json] threads [INBOX] [--limit N]
  agentmail [--json] thread THREAD_ID [--inbox INBOX]
  agentmail send INBOX --to ADDRS --subject TEXT (--text TEXT|--file FILE|--html HTML)
  agentmail reply INBOX MESSAGE_ID (--text TEXT|--file FILE|--html HTML) [--all]
  agentmail forward INBOX MESSAGE_ID --to ADDRS (--text TEXT|--file FILE|--html HTML)
  agentmail labels INBOX MESSAGE_ID [--add LABELS] [--remove LABELS]
  agentmail attachment INBOX MESSAGE_ID ATTACHMENT_ID [--output FILE]
  agentmail webhooks list|get WEBHOOK_ID
  agentmail webhooks create --url URL --events TYPES [--inboxes IDS] [--pods IDS]
  agentmail webhooks update WEBHOOK_ID [--events TYPES] [--add-inboxes IDS] [--remove-inboxes IDS]
  agentmail webhooks delete WEBHOOK_ID
  agentmail status

List options: --limit N --after DATE --before DATE --labels CSV --ascending --spam --blocked --trash
Global options: --json, --env FILE
Agent use: prefer --json; stdout is data, stderr is errors, and failures return a non-zero exit code.
Credentials: AGENTMAIL_API_KEY. If unset, the CLI also checks .env and
~/.config/agentmail/.env (in that order).`); }

async function main() {
  const cmd = args.shift();
  if (!cmd || ["help", "--help", "-h"].includes(cmd)) return usage();
  if (cmd === "status" || cmd === "inboxes") return output(await request("/v0/inboxes", { query: { limit: cmd === "status" ? 1 : 10, ...queryOptions() } }));
  if (cmd === "messages") {
    const inbox = args.shift(); if (!inbox) fail("messages requires INBOX");
    const action = args[0] === "get" ? args.shift() : "list";
    const id = action === "get" ? args.shift() : undefined;
    return output(await request(`/v0/inboxes/${encodeURIComponent(inbox)}/messages${id ? `/${encodeURIComponent(id)}` : ""}`, { query: queryOptions() }));
  }
  if (cmd === "threads") { const inbox = args[0] && !args[0].startsWith("--") ? args.shift() : null; return output(await request(inbox ? `/v0/inboxes/${encodeURIComponent(inbox)}/threads` : "/v0/threads", { query: queryOptions() })); }
  if (cmd === "thread") { const id = args.shift(); if (!id) fail("thread requires THREAD_ID"); const inbox = takeOption("--inbox"); return output(await request(inbox ? `/v0/inboxes/${encodeURIComponent(inbox)}/threads/${encodeURIComponent(id)}` : `/v0/threads/${encodeURIComponent(id)}`)); }
  if (cmd === "send") { const inbox = args.shift(); if (!inbox) fail("send requires INBOX"); return output(await request(`/v0/inboxes/${encodeURIComponent(inbox)}/messages/send`, { method: "POST", body: bodyFromOptions({ subject: true, to: true }) })); }
  if (["reply", "forward"].includes(cmd)) { const inbox = args.shift(), id = args.shift(); if (!inbox || !id) fail(`${cmd} requires INBOX MESSAGE_ID`); const endpoint = cmd === "forward" ? "forward" : takeFlag("--all") ? "reply-all" : "reply"; return output(await request(`/v0/inboxes/${encodeURIComponent(inbox)}/messages/${encodeURIComponent(id)}/${endpoint}`, { method: "POST", body: bodyFromOptions({ to: cmd === "forward" }) })); }
  if (cmd === "labels") { const inbox = args.shift(), id = args.shift(); if (!inbox || !id) fail("labels requires INBOX MESSAGE_ID"); const add = split(takeOption("--add")), remove = split(takeOption("--remove")); if (!add?.length && !remove?.length) fail("--add or --remove is required"); return output(await request(`/v0/inboxes/${encodeURIComponent(inbox)}/messages/${encodeURIComponent(id)}`, { method: "PATCH", body: { ...(add?.length ? { add_labels: add } : {}), ...(remove?.length ? { remove_labels: remove } : {}) } })); }
  if (cmd === "webhooks") {
    const action = args.shift() || "list";
    if (action === "list") return output(await request("/v0/webhooks", { query: queryOptions() }));
    const id = action === "create" ? null : args.shift();
    if (action !== "create" && !id) fail(`webhooks ${action} requires WEBHOOK_ID`);
    if (action === "get") return output(await request(`/v0/webhooks/${encodeURIComponent(id)}`));
    if (action === "delete") { await request(`/v0/webhooks/${encodeURIComponent(id)}`, { method: "DELETE" }); console.log("Webhook deleted."); return; }
    if (action === "create") {
      const url = takeOption("--url"), eventTypes = split(takeOption("--events"));
      const inboxIds = split(takeOption("--inboxes")), podIds = split(takeOption("--pods"));
      if (!url || !eventTypes?.length) fail("webhooks create requires --url and --events");
      return output(await request("/v0/webhooks", { method: "POST", body: { url, event_types: eventTypes, ...(inboxIds?.length ? { inbox_ids: inboxIds } : {}), ...(podIds?.length ? { pod_ids: podIds } : {}) } }));
    }
    if (action === "update") {
      const fields = [["--events", "event_types"], ["--add-inboxes", "add_inbox_ids"], ["--remove-inboxes", "remove_inbox_ids"], ["--add-pods", "add_pod_ids"], ["--remove-pods", "remove_pod_ids"]];
      const body = {}; for (const [flag, key] of fields) { const value = split(takeOption(flag)); if (value?.length) body[key] = value; }
      if (!Object.keys(body).length) fail("webhooks update requires an events or subscription option");
      return output(await request(`/v0/webhooks/${encodeURIComponent(id)}`, { method: "PATCH", body }));
    }
    fail(`unknown webhooks action: ${action}`);
  }
  if (cmd === "attachment") {
    const inbox = args.shift(), messageId = args.shift(), attachmentId = args.shift();
    if (!inbox || !messageId || !attachmentId) fail("attachment requires INBOX MESSAGE_ID ATTACHMENT_ID");
    const meta = await request(`/v0/inboxes/${encodeURIComponent(inbox)}/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`);
    if (!meta.download_url) fail("AgentMail did not return a download URL");
    const response = await fetch(meta.download_url);
    if (!response.ok) fail(`attachment download failed: HTTP ${response.status}`);
    const safeName = path.basename(meta.filename || `${attachmentId}.bin`).replace(/[<>:\"/\\|?*\x00-\x1f]/g, "_");
    const destination = path.resolve(takeOption("--output") || safeName);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, Buffer.from(await response.arrayBuffer()));
    console.log(json ? JSON.stringify({ path: destination, filename: safeName, contentType: meta.content_type, size: meta.size }, null, 2) : `Saved ${destination}`);
    return;
  }
  fail(`unknown command: ${cmd}`);
}
main().catch(error => fail(error instanceof Error ? error.message : String(error)));
