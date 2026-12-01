# Contributing

Corrections and new examples are welcome. These rules keep the skill accurate.

## Ground rules

- **Facts need a source.** Link the Razorpay doc page or the `razorpay` SDK file that backs any new or changed fact in the pull request description.
- **No secrets.** Never commit or paste real keys, webhook secrets, payment ids or customer data. Use placeholders like `rzp_test_xxxxxxxxxxxxxx`.
- **Keep `SKILL.md` short.** It must stay under 500 lines. Put detail in `references/`, one level deep.
- **Plain language.** Write short, exact sentences and code that compiles.
- **No AI attribution trailers** in commit messages.

## Before opening a pull request

```bash
node scripts/validate.mjs
```

It checks the skill frontmatter, file links, line limits and the plugin manifests. If you have Claude Code, also run `claude plugin validate .`.

## Commit messages

Conventional commits, for example `fix(webhooks): handle refund.failed` or `docs(readme): add Express example`.

## Ideas that fit

- Corrections backed by the official docs
- Other frameworks (Express, Hono, Remix) as new reference files
- Subscriptions or Payment Links as new references, following the same structure
