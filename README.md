# AgentMail CLI

A small, dependency-free, agent-facing CLI for AgentMail.

The CLI is the single interface for agents and scripts; API details and authentication stay inside it. It is designed primarily for agent use: JSON output is stable and explicit, stdout contains results, stderr contains errors, and failures return non-zero exit codes.

See [`AGENTS.md`](AGENTS.md) for operational and safety instructions intended for coding agents.

## Setup

Requires Node.js 20+ and `AGENTMAIL_API_KEY`. The CLI loads credentials in this order:

1. Current process environment
2. `--env FILE` / `AGENTMAIL_ENV_FILE`
3. `.env` in the current directory
4. `~/.config/agentmail/.env`

It never prints the API key.

```bash
cd D:/workspaces/agentmail
npm link                         # optional: installs the `agentmail` command
npm run agentmail -- status
npm run agentmail -- inboxes
```

## Read mail

```bash
agentmail inboxes --limit 20
agentmail messages sievering@agentmail.to --limit 20
agentmail messages sievering@agentmail.to get MESSAGE_ID
agentmail threads sievering@agentmail.to --limit 20
agentmail thread THREAD_ID --inbox sievering@agentmail.to
```

Add `--json` for stable machine-readable output. List filters include `--after`, `--before`, `--labels`, `--ascending`, `--spam`, `--blocked`, and `--trash`.

## Write actions

These commands perform real actions; the CLI does not add an interactive confirmation so automation remains predictable.

```bash
agentmail send INBOX --to user@example.com --subject "Hello" --text "Body"
agentmail send INBOX --to user@example.com --subject "Hello" --file message.txt
agentmail reply INBOX MESSAGE_ID --file reply.txt
agentmail reply INBOX MESSAGE_ID --all --text "Thanks everyone"
agentmail forward INBOX MESSAGE_ID --to user@example.com --text "FYI"
agentmail labels INBOX MESSAGE_ID --add processed --remove unread
```

Use `--file -` to read a plain-text body from stdin. Comma-separate addresses and labels.

## Attachments

A full message contains attachment metadata and IDs:

```bash
agentmail --json messages sievering@agentmail.to get MESSAGE_ID
```

Download an attachment to its original filename in the current directory, or choose a destination with `--output`:

```bash
agentmail attachment INBOX MESSAGE_ID ATTACHMENT_ID
agentmail attachment INBOX MESSAGE_ID ATTACHMENT_ID --output tmp/screenshot.png
```

The download command creates missing destination directories. Attachment downloads were smoke-tested with a real AgentMail PNG.

## Webhooks

Webhooks let an application react to new mail immediately instead of polling. The receiver URL must be publicly reachable over HTTPS.

```bash
# Inspect configured webhooks
agentmail webhooks list
agentmail --json webhooks get WEBHOOK_ID

# Subscribe one endpoint to incoming mail for an inbox
agentmail webhooks create \
  --url https://your-app.example.com/hooks/agentmail \
  --events message.received \
  --inboxes sievering@agentmail.to

# Replace event subscriptions or change inbox/pod subscriptions
agentmail webhooks update WEBHOOK_ID \
  --events message.received,message.received.spam
agentmail webhooks update WEBHOOK_ID --add-inboxes floonetwork@agentmail.to
agentmail webhooks update WEBHOOK_ID --remove-inboxes floonetwork@agentmail.to

# Remove the webhook
agentmail webhooks delete WEBHOOK_ID
```

Supported subscription options are `--inboxes`, `--pods`, `--add-inboxes`, `--remove-inboxes`, `--add-pods`, and `--remove-pods`. Common event types include:

- `message.received`
- `message.received.spam`
- `message.received.blocked`
- `message.received.unauthenticated`

A create response includes a webhook secret. Store it securely and use it in the receiving application to verify webhook signatures. The receiver should return an HTTP `2xx` quickly and move expensive work to a queue or background task.

The webhook flow was tested end-to-end by registering a temporary receiver, sending mail from `floonetwork@agentmail.to` to `sievering@agentmail.to`, receiving `message.received`, and deleting the test webhook. The test resources were cleaned up afterward.

## Agent and automation use

Agents should use this CLI rather than making direct AgentMail HTTP requests. Use `--json` whenever output will be inspected or consumed:

```bash
agentmail --json inboxes --limit 50
agentmail --json messages sievering@agentmail.to --limit 20
agentmail --json webhooks list
```

Message IDs often contain shell-significant `<` and `>` characters, so quote them:

```bash
agentmail --json messages sievering@agentmail.to get '<message-id@example.com>'
```

Write operations do not prompt for confirmation. Agents must ensure the user clearly requested the action and that its target is unambiguous before sending, replying, forwarding, relabeling, or changing webhooks. Secrets must never be printed or committed. See [`AGENTS.md`](AGENTS.md) for the complete policy and recommended workflows.
