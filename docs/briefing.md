# Run a security review without uploading reports

Start with the [interactive review](https://puneetkumar.in/afterspan/security/) or the local CLI. Use [an inventory and existing provider exports](posture.md). No model, service account or network access is required for a report.

```sh
node cli.mjs security site/security/sample.json --baseline site/security/baseline.json --brief
node cli.mjs security site/security/sample.json --baseline site/security/baseline.json --preview-ai
```

In the example, one position has an open critical finding and three have open high findings. One report is missing, one is stale and one is partial. The brief asks the owner of each case to verify the underlying evidence. The three coverage gaps also prevent conclusive comparisons. Reasons can overlap.

## Decide what needs a human review

A position is one asset in one scope and layer. The queue includes reported open critical or high findings, unrated open findings, unknown disposition, coverage gaps, inventory removals, increases in comparable counts and inconclusive comparisons. It sorts first by the number of open critical findings, then high, unknown and unrated counts, incomplete coverage and count increases. Stable ties follow inventory order.

A review is a list of evidence questions. The list cannot estimate the probability of a breach or infer exploitability. The queue can be empty while medium or lower findings remain open. `--strict` enforces the [documented coverage and status checks](posture.md). A count increase on its own can be a review item without failing that policy. A separate [workflow health connector](workflow-health.md) can flag CI jobs which stopped reporting.

## Choose a data boundary

| Mode | What leaves the process |
| --- | --- |
| `--brief` | Redacted Markdown goes to stdout. No network. |
| `--brief --details` | Adds declared aliases and local rule labels. Use only for a private handoff. No network. |
| `--preview-ai` | Prints the exact aggregate data object used in an optional model request. No network. |
| `--brief --ai local` | Sends the aggregate object and a fixed prompt to the loopback Ollama endpoint. Verify local-only server settings first. |
| `--brief --ai openai --send-counts` | Sends counts and the fixed prompt to OpenAI using the operator’s key. The request leaves your environment and may incur charges. |

The model receives counts of inventory coverage, reported findings and review reasons, plus comparison counts when a baseline is present. The request also contains the chosen model name and inference settings. The CLI omits raw records, rule text, paths, asset names, aliases and timestamps. Counts can reveal sensitive information about your organization. Use the preview with exactly the same files and flags, including the baseline, before opting in.

### Local draft

Install an approved model and configure your Ollama server with [cloud features disabled](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features). Restart the server and verify its settings. A local URL by itself cannot guarantee what the server does. Keep outbound networking disabled for fully isolated use.

```sh
AFTERSPAN_MODEL=your-installed-model node cli.mjs security site/security/sample.json --brief --ai local
```

The CLI uses [Ollama’s chat endpoint](https://docs.ollama.com/api/openai-compatibility) at `127.0.0.1:11434`. It never sends an OpenAI key there. There is no automatic fallback to a hosted service.

### Hosted draft with your own key

Only after approval to send these aggregates externally, inject `OPENAI_API_KEY` through your team’s secret manager. Set `AFTERSPAN_MODEL` to a model supported by your account with the [Chat Completions API](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create). Keep keys outside shell histories, reports, workflow logs and this repository.

```sh
node cli.mjs security site/security/sample.json --brief --ai openai --send-counts
```

The only hosted endpoint is `https://api.openai.com/v1/chat/completions`. Requests use `store: false`. Review [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data) for abuse-monitoring retention and your project’s settings.

AI output is a separate, unverified draft of questions. Models cannot call tools, change the priority list or set exit codes. Invalid inputs or a failed model request return 1. Omit the AI flags to run the full deterministic review. CI and the website do not run a model.
