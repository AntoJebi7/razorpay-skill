# Razorpay MCP server

Razorpay publishes an official MCP server, [razorpay/razorpay-mcp-server](https://github.com/razorpay/razorpay-mcp-server) (MIT). It lets an agent call the Razorpay API on the user's account: fetch payments and orders, create payment links, capture payments, issue refunds and more.

This skill and the MCP server do different jobs:

| This skill | The MCP server |
|---|---|
| Writes and reviews the integration code | Acts on the live or test account |
| Explains the flow, signatures and webhooks | Fetches real orders, payments, refunds and settlements |
| Works offline, needs no keys | Needs API keys |

Use them together when debugging: the skill says what should have happened, the MCP server shows what did happen (for example `fetch_order_payments` for an order a customer says they paid).

## Remote server (hosted by Razorpay)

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
      "args": ["mcp-remote", "https://mcp.razorpay.com/mcp", "--header", "Authorization:${AUTH_HEADER}"],
      "env": { "AUTH_HEADER": "Basic ${RAZORPAY_MCP_TOKEN}" }
    }
  }
}
```

The same `mcpServers` block works in Cursor (`.cursor/mcp.json`) and Claude Desktop (`claude_desktop_config.json`). Requires Node.js for `npx`.

## Local server (Docker)

Run it locally to get every tool (including the ones the remote server leaves out) and to restrict what the agent can do:

```json
{
  "mcpServers": {
    "razorpay": {
      "command": "docker",
      "args": ["run", "--rm", "-i", "-e", "RAZORPAY_KEY_ID", "-e", "RAZORPAY_KEY_SECRET", "-e", "READ_ONLY", "razorpay/mcp"],
      "env": {
        "RAZORPAY_KEY_ID": "${RAZORPAY_KEY_ID}",
        "RAZORPAY_KEY_SECRET": "${RAZORPAY_KEY_SECRET}",
        "READ_ONLY": "true"
      }
    }
  }
}
```

Settings from the README:

| Setting | Effect |
|---|---|
| `READ_ONLY=true` (`--read-only`) | Only read tools are exposed. Start here |
| `TOOLSETS` (`--toolsets`) | Comma separated list of toolsets to enable (default `all`) |
| `RAZORPAY_REGION` (`--region`) | `IN`, `SG`, `MY` or `US`. Detected from the key when possible; Malaysian accounts must set `MY` |
| `LOG_FILE` | Path for server logs |

Pin a version with `razorpay/mcp:<tag>` instead of the latest image.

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
2. **Use test keys** (`rzp_test_`) while building. Switch to live keys only when the user asks.
3. **Investigate before acting.** Fetch the payment or order and read its current status before capturing or refunding. A payment that looks failed may have been authorized late.
4. **Never paste keys or the merchant token into chat, code or commits.** Use environment variables.
5. **Prefer read only mode** for day to day support and reconciliation work.

Tool names and remote support are from the server's README (checked 2026-12-01). Check the README for the current list before relying on a tool.
