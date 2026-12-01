<p align="center">
  <img src="assets/banner.svg" alt="razorpay-skill: an Agent Skill for correct Razorpay payments in Next.js and Node.js" width="100%">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Razorpay-0C2451?logo=razorpay&logoColor=white" alt="Razorpay">
  <img src="https://img.shields.io/badge/Next.js-000000?logo=nextdotjs&logoColor=white" alt="Next.js">
  <img src="https://img.shields.io/badge/Node.js_18+-5FA04E?logo=nodedotjs&logoColor=white" alt="Node.js 18+">
  <img src="https://img.shields.io/badge/Claude_Code-D97757?logo=claude&logoColor=white" alt="Claude Code">
  <img src="https://img.shields.io/badge/Agent_Skills-standard-3395FF" alt="Agent Skills standard">
  <img src="https://img.shields.io/badge/License-MIT-22c55e" alt="MIT License">
</p>

razorpay-skill is an [Agent Skill](https://agentskills.io) for Claude Code, Cursor, Codex and other coding agents. It gives the agent the payment flow, the rules and working code for Razorpay one-time payments in Next.js and Node.js.

> Unofficial. Not affiliated with, endorsed by or sponsored by Razorpay. Logos belong to their owners and appear here only to show compatibility. Where this skill and the [official docs](https://razorpay.com/docs) disagree, follow the official docs.

## The bugs it prevents

When an agent writes Razorpay code from memory, these mistakes are common:

- The amount comes from the browser or goes out in rupees instead of paise.
- The Checkout response is trusted without a server-side signature check.
- Webhooks are verified against re-stringified JSON, so every genuine event fails.
- The verify call and the webhook both fulfil the same order.
- Payments are never captured and Razorpay refunds them after 3 days.

Each rule in the skill comes from Razorpay's documentation or the official `razorpay` Node SDK (2.9.8). The signature code was tested against the SDK.

## Install

### Claude Code

```
/plugin marketplace add AntoJebi7/razorpay-skill
/plugin install razorpay-skill@antojebi7-razorpay
```

### Other agents

With [skills.sh](https://skills.sh):

```
npx skills add AntoJebi7/razorpay-skill
```

### Manual

Copy `skills/razorpay-payments` into `~/.claude/skills/` to use it in every project. For one project only, copy it into that project's `.claude/skills/`.

### Claude.ai

Zip the `skills/razorpay-payments` folder and upload it as a custom skill. Anthropic's guide [Using skills in Claude](https://support.claude.com/en/articles/12512180-using-skills-in-claude) shows where.

## Usage

The skill loads when a request mentions Razorpay or taking payments in India. Some requests that trigger it:

- "Add Razorpay checkout to the course page of this Next.js app"
- "Review my Razorpay integration for security issues"
- "My Razorpay webhook signature check always fails"
- "Add a refund button to the admin orders page"

In Claude Code you can also run it by name: `/razorpay-skill:razorpay-payments`.

## Contents

```
skills/razorpay-payments/
├── SKILL.md                            payment flow, 10 rules, review checklist
└── references/
    ├── nextjs-app-router.md            order, verify and webhook routes plus a pay button
    ├── orders-and-checkout.md          orders, payment states, Checkout options
    ├── verification-and-webhooks.md    signatures, raw body, retries, idempotency
    ├── capture-and-refunds.md          capture settings, refunds, SDK errors
    └── testing-and-go-live.md          test mode, local webhooks, go-live checklist
```

The agent reads `SKILL.md` first. It opens a reference file only when the task needs it, which keeps context use low (about 200 tokens until the skill runs).

## Scope

Covered: one-time payments with Orders and Standard Checkout, signature checks, webhooks, capture and refunds.

Not covered yet: Subscriptions, Payment Links, Route, Smart Collect and the mobile SDKs.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Every factual change needs a link to Razorpay's docs or SDK.

## Security

Never post real API keys in an issue. To report unsafe guidance privately, follow [SECURITY.md](SECURITY.md).

## Author

<img src="assets/icon.png" alt="AntoJebi7" width="56" align="left">

Built by [AntoJebi7](https://github.com/AntoJebi7).<br>
Found a mistake? Open an issue.

<br clear="left">

## License

[MIT](LICENSE)
