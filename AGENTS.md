# Agent instructions

Use `node bin/agentmail.mjs` (or the linked `agentmail` binary) as the only AgentMail interface. Do not reproduce direct HTTP requests in agent workflows.

## Operating rules

- Add `--json` to every command whose output you need to inspect or parse.
- Treat inbox, message, thread, attachment, and webhook IDs as opaque strings. Quote message IDs because they commonly contain `<` and `>`.
- Read/list actions may be performed when needed.
- Sending, replying, reply-all, forwarding, changing labels, and creating/updating/deleting webhooks are consequential actions. Perform them only when the user has clearly requested them and the target is unambiguous.
- Inspect the message/thread before replying or forwarding.
- Never claim a mutation succeeded unless the command exits with code 0 and returns confirmation.
- Never print, copy, or commit `AGENTMAIL_API_KEY` or webhook secrets.
- Download attachments only when relevant. Use `--output tmp/...`; `tmp/` is ignored by Git.
- Prefer body files or stdin for multiline mail instead of complex shell quoting: `--file draft.txt` or `--file -`.
- Errors are written to stderr and commands return a non-zero exit code on failure.

## Discovery workflow

```bash
agentmail --json inboxes --limit 50
agentmail --json messages INBOX --limit 20
agentmail --json messages INBOX get 'MESSAGE_ID'
agentmail --json threads INBOX --limit 20
agentmail --json thread THREAD_ID --inbox INBOX
```

## Attachment workflow

1. Get the full message as JSON.
2. Read `attachments[].attachment_id` and `attachments[].filename`.
3. Download only the needed item.

```bash
agentmail attachment INBOX 'MESSAGE_ID' ATTACHMENT_ID --output tmp/FILENAME
```

## Webhook workflow

```bash
agentmail --json webhooks list
agentmail --json webhooks get WEBHOOK_ID
```

Before creating a webhook, ensure the receiver is public HTTPS, verifies AgentMail signatures, responds quickly with `2xx`, and handles duplicate deliveries safely.
