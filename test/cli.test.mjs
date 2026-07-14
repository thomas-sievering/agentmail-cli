import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

test("help describes core commands without credentials", () => {
  const result = spawnSync(process.execPath, ["bin/agentmail.mjs", "--help"], { encoding: "utf8" });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /AgentMail CLI/);
  assert.match(result.stdout, /messages INBOX/);
  assert.doesNotMatch(result.stdout, /am_[A-Za-z0-9]/);
});

test("unknown commands fail", () => {
  const result = spawnSync(process.execPath, ["bin/agentmail.mjs", "nope"], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /unknown command/);
});
