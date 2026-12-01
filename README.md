<p align="center">
  <img src="assets/banner.svg" alt="razorpay-skill: an Agent Skill for correct Razorpay payments in Next.js and Node.js" width="100%">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Razorpay-0C2451?style=flat-square&logo=razorpay&logoColor=white" alt="Razorpay">
  <img src="https://img.shields.io/badge/Next.js-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js">
  <img src="https://img.shields.io/badge/Node.js_18+-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js 18+">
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

razorpay-skill is an [Agent Skill](https://agentskills.io) for Claude Code, Cursor, Codex and other coding agents. It gives the agent the payment flow, the rules and working code for Razorpay one-time payments in Next.js and Node.js.

> [!NOTE]
> Unofficial. Not affiliated with, endorsed by or sponsored by Razorpay. Logos belong to their owners and appear here only to show compatibility. Where this skill and the [official docs](https://razorpay.com/docs) disagree, follow the official docs.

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

The agent builds every payment in these four steps. The order is fulfilled by whichever of steps 3 and 4 arrives first, exactly once. Each rule comes from Razorpay's documentation or the official `razorpay` Node SDK (2.9.8). The signature code was tested against the SDK.

## The bugs it prevents

| Common mistake | What the skill does instead |
|---|---|
| Amount sent in rupees or taken from the browser | Prices come from the server, as integer paise (₹299 is `29900`) |
| Checkout response trusted as proof of payment | The signature is verified on the server before any success message |
| Webhook checked against re-stringified JSON | The raw body is verified with the webhook secret in constant time |
| Verify call and webhook both fulfil the order | One conditional database update lets fulfilment run only once |
| Payments never captured | Auto-capture is set up, since Razorpay refunds uncaptured payments after 3 days |
| Duplicate or late webhooks change the order | Events are deduplicated on `x-razorpay-event-id` and a late event never undoes a paid order |

## Usage

The skill loads when a request mentions Razorpay or taking payments in India. Some requests that trigger it:

```text
Add Razorpay checkout to the course page of this Next.js app
Review my Razorpay integration for security issues
My Razorpay webhook signature check always fails
Add a refund button to the admin orders page
```

In Claude Code you can also run it by name: `/razorpay-skill:razorpay-payments`.

## Contents

```text
skills/razorpay-payments/
├── SKILL.md                            payment flow, 10 rules, review checklist
└── references/
    ├── nextjs-app-router.md            order, verify and webhook routes plus a pay button
    ├── orders-and-checkout.md          orders, payment states, Checkout options
    ├── verification-and-webhooks.md    signatures, raw body, retries, idempotency
    ├── capture-and-refunds.md          capture settings, refunds, SDK errors
    └── testing-and-go-live.md          test mode, local webhooks, go-live checklist
```

The agent reads `SKILL.md` first and opens a reference file only when the task needs it. Until the skill runs it costs about 200 tokens of context.

| Covered | Not covered yet |
|---|---|
| One-time payments with Orders and Standard Checkout | Subscriptions and Payment Links |
| Signature checks and webhooks | Route and Smart Collect |
| Capture settings and refunds | Mobile SDKs |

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

[MIT](LICENSE)
