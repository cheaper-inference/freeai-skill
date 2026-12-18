# FreeAI for coding agents

**Use fewer tokens on your primary coding agent.** Keep the model you already pay for. Let [FreeAI](https://www.freeai.com/) draft the tests, review a diff or trace a bug while your agent handles the design and checks the result.

```sh
npx skills add cheaper-inference/freeai-skill
```

Choose your agent and installation scope when prompted. Use Node.js 22.20 or newer and Git. The skill adds no runtime dependencies and leaves your provider, base URL and model settings alone.

## Make your first request

1. [Create a free FreeAI API token](https://www.freeai.com/settings/api).
2. Set `FREEAI_API_KEY` in your agent's environment or secret manager and start a new session. Keep it out of chats and source control. Leave existing provider keys in place.
3. Try a task that needs no project files.

> Use FreeAI to draft five edge cases for a JavaScript function that returns the last day of a given month. Use synthetic dates only. Verify the expected dates locally and show me the cases that catch a bug.

For a quick check without an API key, run `npx skills add cheaper-inference/freeai-skill --list`. You should see one skill named `freeai`.

## When it saves tokens

Suppose you need tests for 20 similar validators. Give FreeAI one representative contract and ask for a compact table of inputs and expected results. Your coding agent can check those expectations, reuse the pattern and run the suite. It avoids drafting 20 sets of cases from scratch.

Your main agent still spends tokens preparing the request and reviewing the answer. Short tasks can cost more to delegate than to finish locally. Compare your primary provider's usage on similar tasks to measure the difference.

| When you need | FreeAI supplies | Your agent handles |
| --- | --- | --- |
| Unit tests | Test drafts and edge cases | Check assertions and run tests |
| Pull request review | A second opinion on selected changes | Confirm or reject each finding |
| Documentation | Examples and first drafts | Check against the actual API |
| A code explanation | A walkthrough of a focused excerpt | Trace the behavior locally |
| Bug investigation | Two independent hypotheses in parallel | Reproduce the bug and verify the fix |
| Repetitive refactoring | A proposed change for one example | Apply the pattern and check behavior |
| Complex architectural decisions | No delegation | Own the design and tradeoffs |

## What leaves your machine

The [helper](skills/freeai/scripts/delegate.mjs) reads a prompt from standard input. It never scans your repo or applies a patch. Each send makes one request to `https://www.freeai.com/api/v1/chat/completions` using `auto/coding:free` and a separate FreeAI key. It refuses redirects and has no paid fallback.

- **Public or synthetic material** can be sent with `--public`. A local change in a public repo is still private.
- **Private material** requires your permission. The [skill](skills/freeai/SKILL.md) tells your agent to describe the excerpts and purpose, ask first, and stay local if you decline. Some model providers may train on prompts. See [FreeAI's privacy policy](https://www.freeai.com/privacy).
- **Local preview** is the default. Without flags the helper returns only a byte count and SHA-256 digest. After approval, `--approved <digest>` checks that the prompt is unchanged. Your agent is responsible for classifying the content and getting permission. The helper cannot verify a conversation.
- **Secrets** must stay out of prompts. The helper catches some common credential formats and limits input to 16 KiB. Always review the excerpt.

## Compare costs for paid models

If your application also uses paid models, install [Reduce AI Costs](https://github.com/cheaper-inference/reduce-ai-costs) separately in the application directory. The audit requires no API key and leaves your provider settings unchanged.

```sh
npx skills add cheaper-inference/reduce-ai-costs --skill reduce-ai-costs
```

Start a new agent session and try this prompt.

> Compare my paid API calls with Cheaper Inference rates. Exclude free requests. Show the unit prices where usage is missing and leave my code unchanged.

## Verify locally

From a checkout with Node.js 22.20+, run `node --test`. Tests use simulated API replies and require no credentials. To preview a synthetic prompt offline, run

```sh
printf '%s' 'Suggest three cases for an ISO date parser.' | node skills/freeai/scripts/delegate.mjs
```

[MIT license](LICENSE)
