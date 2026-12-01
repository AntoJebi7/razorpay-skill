# Razorpay MCP server

Razorpay publishes an official MCP server, [razorpay/razorpay-mcp-server](https://github.com/razorpay/razorpay-mcp-server) (MIT). It lets an agent call the Razorpay API on the user's account: fetch payments and orders, create payment links, capture payments, issue refunds and more.

This skill and the MCP server do different jobs:

| This skill | The MCP server |
|---|---|
| Writes and reviews the integration code | Acts on the live or test account |
| Explains the flow, signatures and webhooks | Fetches real orders, payments, refunds and settlements |
| Works offline, needs no keys | Needs API keys |

Use them together when debugging: the skill says what should have happened, the MCP server shows what did happen (for example `fetch_order_payments` for an order a customer says they paid).

## Pick the safe setup first

| | Local server, read only | Remote server |
|---|---|---|
| Can be limited to read tools | Yes (`READ_ONLY=true`, `TOOLSETS`) | **No.** It exposes `capture_payment`, `initiate_payment`, `send_payment_link`, `revoke_token` and other write tools |
| Version pinned | Yes, by image tag | The server is Razorpay's; pin the `mcp-remote` client |
| Recommended for | Day to day support, debugging, reconciliation | Test mode experiments only |

Start with the **local server in read only mode with test keys** (`rzp_test_`). Give an agent live keys only for a specific task the user asked for. Prefer a read only setup even then.

## Local server (Docker, recommended)

```json
{
  "mcpServers": {
    "razorpay": {
      "command": "docker",
      "args": ["run", "--rm", "-i", "-e", "RAZORPAY_KEY_ID", "-e", "RAZORPAY_KEY_SECRET", "-e", "READ_ONLY", "razorpay/mcp:v1.3.0"],
      "env": {
        "RAZORPAY_KEY_ID": "${RAZORPAY_KEY_ID}",
        "RAZORPAY_KEY_SECRET": "${RAZORPAY_KEY_SECRET}",
        "READ_ONLY": "true"
      }
    }
  }
}
```

- `razorpay/mcp:v1.3.0` is the latest release at the time of writing (2026-11-13). Pin a tag you have reviewed; do not run an untagged `latest` image. Check https://github.com/razorpay/razorpay-mcp-server/releases before upgrading.
- Keep `READ_ONLY=true` unless the user needs a write tool for a specific task. Then also set `TOOLSETS` to the smallest set that covers it. Switch back afterwards.

Settings from the README:

| Setting | Effect |
|---|---|
| `READ_ONLY=true` (`--read-only`) | Only read tools are exposed. Start here |
| `TOOLSETS` (`--toolsets`) | Comma separated list of toolsets to enable (default `all`) |
| `RAZORPAY_REGION` (`--region`) | `IN`, `SG`, `MY` or `US`. Detected from the key when possible; Malaysian accounts must set `MY` |
| `LOG_FILE` | Path for server logs |

## Remote server (hosted by Razorpay, test mode only)

The remote server **cannot be made read only**: every tool it offers, including the write tools below, is available to the agent. Use it with test keys only.

Endpoint: `https://mcp.razorpay.com/mcp`. It authenticates with a **merchant token**, which is your key id and key secret joined by a colon and base64 encoded:

```bash
printf '%s' 'rzp_test_xxxxxxxx:your_key_secret' | base64
```

PowerShell:

```powershell
[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('rzp_test_xxxxxxxx:your_key_secret'))
```

Razorpay's README uses `echo ... | base64`, which also encodes a trailing newline. `printf '%s'` avoids that.

The official configs connect through `mcp-remote`. For Claude Code, put this in the project's `.mcp.json` and keep the token in an environment variable so it never lands in git:

```json
{
  "mcpServers": {
    "razorpay": {
      "command": "npx",
      "args": ["-y", "mcp-remote@0.17.2", "https://mcp.razorpay.com/mcp", "--header", "Authorization:${AUTH_HEADER}"],
      "env": { "AUTH_HEADER": "Basic ${RAZORPAY_MCP_TOKEN}" }
    }
  }
}
```

The same `mcpServers` block works in Cursor (`.cursor/mcp.json`) and Claude Desktop (`claude_desktop_config.json`). Requires Node.js for `npx`.

- `mcp-remote@0.17.2` pins the client package (latest at the time of writing). Razorpay's README runs plain `npx mcp-remote`, which downloads whatever version is newest on every start. Review a new version before changing the pin.
- The merchant token is your full key pair. Anyone who reads the config or the environment can use it.

## Tools that move money or contact customers

| Tool | Effect | Remote server |
|---|---|---|
| `create_refund` | Refunds a payment | Not available |
| `capture_payment` | Captures an authorized payment | Available |
| `create_instant_settlement` | Requests an instant settlement | Not available |
| `initiate_payment`, `submit_otp` | Charge a saved payment method | Available |
| `create_payment_link`, `create_payment_link_upi`, `send_payment_link` | Create and send payment requests to customers | Available |
| `revoke_token` | Removes a customer's saved payment method | Available |
| `close_qr_code` | Closes a QR code | Not available |
| `create_registration_link` | Creates a subscription registration link | Not available |

Read tools (`fetch_payment`, `fetch_order`, `fetch_order_payments`, `fetch_all_refunds`, `fetch_all_settlements`, `fetch_settlement_recon_details` and others) are safe to run while investigating.

## Rules for agents using the MCP server

1. **Confirm before every tool in the table above.** Show the user the tool, the mode (test or live), the ids and the amount in rupees, then wait for an explicit yes. A yes for one refund does not cover the next one.
2. **Use test keys** (`rzp_test_`) while building. Switch to live keys only when the user asks. Even then, use the local server in read only mode unless a write is the task.
3. **Investigate before acting.** Fetch the payment or order and read its current status before capturing or refunding. A payment that looks failed may have been authorized late.
4. **Never paste keys or the merchant token into chat, code or commits.** Use environment variables.
5. **Default to read only.** Turn write tools on for one task, then turn them off again.

Tool names and remote support are from the server's README (checked 2026-12-01). Check the README for the current list before relying on a tool.
