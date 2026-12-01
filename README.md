<p align="center">
  <img src="assets/banner.jpg" alt="razorpay-skill: correct Razorpay payments for any backend. Works with Claude, Codex and Cursor. Shows a sample checkout with a verified signature and a webhook that returned 200 OK." width="100%">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Razorpay-0C2451?style=flat-square&logo=razorpay&logoColor=white" alt="Razorpay">
  <img src="https://img.shields.io/badge/Next.js-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js">
  <img src="https://img.shields.io/badge/Node.js-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js">
  <img src="https://img.shields.io/badge/Python-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python">
  <img src="https://img.shields.io/badge/PHP-777BB4?style=flat-square&logo=php&logoColor=white" alt="PHP">
  <img src="https://img.shields.io/badge/Java-E76F00?style=flat-square&logo=openjdk&logoColor=white" alt="Java">
  <img src="https://img.shields.io/badge/Go-00ADD8?style=flat-square&logo=go&logoColor=white" alt="Go">
  <img src="https://img.shields.io/badge/Ruby-CC342D?style=flat-square&logo=ruby&logoColor=white" alt="Ruby">
  <img src="https://img.shields.io/badge/.NET-512BD4?style=flat-square&logo=dotnet&logoColor=white" alt=".NET">
  <img src="https://img.shields.io/badge/Rust-000000?style=flat-square&logo=rust&logoColor=white" alt="Rust">
  <img src="https://img.shields.io/badge/Flutter-02569B?style=flat-square&logo=flutter&logoColor=white" alt="Flutter">
  <img src="https://img.shields.io/badge/Claude_Code-D97757?style=flat-square&logo=claude&logoColor=white" alt="Claude Code">
  <img src="https://img.shields.io/badge/Agent_Skills-standard-1D6FE8?style=flat-square" alt="Agent Skills standard">
  <img src="https://img.shields.io/badge/License-MIT-16A34A?style=flat-square" alt="MIT License">
</p>

<p align="center">
  <a href="#install"><b>Install</b></a> ·
  <a href="#how-it-works"><b>How it works</b></a> ·
  <a href="#the-bugs-it-prevents"><b>Bugs it prevents</b></a> ·
  <a href="#usage"><b>Usage</b></a> ·
  <a href="#contents"><b>Contents</b></a>
</p>

razorpay-skill is an [Agent Skill](https://agentskills.io) for Claude Code, Cursor, Codex and other coding agents. It gives the agent the payment flow, the rules and working code for Razorpay payments in any backend or app: Next.js, Express, Django, FastAPI, Laravel, Spring Boot, Go, Rails, ASP.NET, Rust, React Native or Flutter. It covers one-time payments, Subscriptions, Payment Links, UPI QR codes, saved cards, Smart Collect, marketplace splits with Route and RazorpayX payouts. It also shows the agent how to reconcile settlements with your orders and recover when webhooks go missing.

> [!TIP]
> Community built and checked line by line against Razorpay's [documentation](https://razorpay.com/docs) and the source of its official SDKs. If the two ever disagree, the docs win and an issue here is welcome.

## Install

**Claude Code**

```text
/plugin marketplace add AntoJebi7/razorpay-skill
/plugin install razorpay-skill@antojebi7-razorpay
```

**Cursor, Codex and other agents** through [skills.sh](https://skills.sh)

```bash
npx skills add AntoJebi7/razorpay-skill
```

<details>
<summary><b>Manual install and Claude.ai</b></summary>

<br>

Manual: copy `skills/razorpay-payments` into `~/.claude/skills/` to use it in every project. For one project only, copy it into that project's `.claude/skills/`.

Claude.ai: zip the `skills/razorpay-payments` folder and upload it as a custom skill. Anthropic's guide [Using skills in Claude](https://support.claude.com/en/articles/12512180-using-skills-in-claude) shows where.

</details>

## How it works

<p align="center">
  <img src="assets/flow.svg" alt="Four steps: the server creates an order, the browser opens Checkout, the server verifies the signature and the webhook confirms the payment" width="100%">
</p>

The agent builds every payment in these four steps. The order is fulfilled by whichever of steps 3 and 4 arrives first, exactly once. Each rule comes from Razorpay's documentation or the source of its official SDKs. The Node signature code was tested against the `razorpay` package (2.9.8).

## The bugs it prevents

| Common mistake | What the skill does instead |
|---|---|
| Amount sent in rupees or taken from the browser | Prices come from the server, as integer paise (₹299 is `29900`) |
| Checkout response trusted as proof of payment | The signature is verified on the server, then the payment is fetched and must be `captured` for that order and amount |
| Webhook checked against re-stringified JSON | The raw body is verified with the webhook secret in constant time |
| Verify call and webhook both fulfil the order | One conditional database update lets fulfilment run only once |
| Payments never captured | Auto-capture is set up, since Razorpay refunds uncaptured payments after 3 days |
| Duplicate or late webhooks change the order | Events are deduplicated on `x-razorpay-event-id` and a late event never undoes a paid order |
| A webhook fails after its id is saved, so the retry is skipped | The event id and its effects are saved in one transaction, so a failure rolls back and the retry runs |
| A late event turns a refunded order back into paid | Every status change is conditional; only `created` or `failed` orders can become paid |
| Payment routes open to anyone | Samples check the signed in user, validate input and note where rate limiting goes |
| A failed payment closes the order, then the bank confirms it | Orders stay open for late authorisation and a reconciliation job catches missed webhooks |
| A timeout is retried and the customer is refunded twice | The current state is fetched before any retry |
| The agent refunds or captures on its own | Every action that moves money needs the user's explicit yes |

## Usage

The skill loads when a request mentions Razorpay or taking payments in India. Some requests that trigger it:

```text
Add Razorpay checkout to the course page of this Next.js app
Accept Razorpay payments in my Django shop
Set up monthly Razorpay subscriptions with a 7 day grace period
Send a Razorpay payment link for each unpaid invoice
Show a UPI QR code on the order page and confirm it from the webhook
Write a daily job that reconciles Razorpay settlements with our orders
Split each order between the seller and us with Razorpay Route
Pay vendors through RazorpayX without paying anyone twice
Add Razorpay to our Flutter app
Review my Razorpay integration for security issues
My Razorpay webhook signature check always fails in Laravel
Connect the Razorpay MCP server in read only mode
```

In Claude Code you can also run it by name: `/razorpay-skill:razorpay-payments`.

## Contents

```text
skills/razorpay-payments/
├── SKILL.md                            payment flow, 12 rules, review checklist
└── references/
    ├── nextjs-app-router.md            order, verify and webhook routes plus a pay button
    ├── stacks.md                       Express, Python, PHP, Java, Go, Ruby, .NET and Rust
    ├── mobile-apps.md                  Android, iOS, React Native and Flutter
    ├── orders-and-checkout.md          orders, payment states, Checkout options
    ├── verification-and-webhooks.md    signatures, raw body, retries, idempotency
    ├── capture-and-refunds.md          capture settings, refunds, SDK errors
    ├── subscriptions.md                plans, states, retries, subscription webhooks
    ├── payment-links.md                links, callback signature, link webhooks
    ├── qr-codes.md                     UPI QR codes, expiry rules, QR webhooks
    ├── settlements-and-reconciliation.md  settlement timing, recon report, daily job
    ├── saved-cards-and-smart-collect.md   card tokens, customer identifiers
    ├── route.md                        marketplace splits, holds, reversals
    ├── payouts.md                      RazorpayX payouts with idempotency keys
    ├── errors-and-recovery.md          error codes, late payments, reconciliation, disputes
    ├── mcp-server.md                   official Razorpay MCP server, safe setup
    └── testing-and-go-live.md          test mode, local webhooks, go-live checklist
```

The agent reads `SKILL.md` first and opens a reference file only when the task needs it. Until the skill runs it costs under 300 tokens of context.

| Area | Covered |
|---|---|
| Payments | Orders, Standard Checkout, capture, refunds, saved cards |
| Recurring and requests | Subscriptions, Payment Links, UPI QR codes, Smart Collect |
| Money movement | Route splits, RazorpayX payouts, settlements and reconciliation |
| Reliability | Signatures, webhooks, late payments, disputes, error recovery |
| Platforms | Node, Python, PHP, Java, Go, Ruby, .NET, Rust, Android, iOS, React Native, Flutter |

## How it is verified

- Every Razorpay fact links back to Razorpay's documentation or the official SDK source. Where the two disagree, the skill follows the docs and says so.
- The Next.js routes (typechecked) and the Express sample are run against these cases: a captured payment, an authorized one (answered as processing), another user's order, a bad signature, a payment for a different order or amount, a handler error followed by a retry, a duplicate event, a late event on a refunded order and a late authorisation after a failure.
- Signature checks are tested against the Node SDK's own helper. The capture checks are compiled against the official Java (1.4.10) and .NET (3.3.2) SDKs, and the Rust code is compiled and tested.
- CI checks the skill format and the plugin manifest on every push.

The samples show the payment logic. Connect them to your own sign in, database, queue and rate limiter before production. Test in test mode first.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Every factual change needs a link to Razorpay's docs or SDK.

> [!WARNING]
> Never post real API keys in an issue. To report unsafe guidance privately, follow [SECURITY.md](SECURITY.md).

## Author

<img src="assets/icon.png" alt="AntoJebi7" width="56" align="left">

Built by [AntoJebi7](https://github.com/AntoJebi7).<br>
Found a mistake? Open an issue.

<br clear="left">

## License

[MIT](LICENSE). Razorpay and the other product names and logos shown here are trademarks of their owners.
