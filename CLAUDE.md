## Agent skills

### Issue tracker

Issues and specs are tracked as GitHub issues in `justdice/react-native-face-verification` (via the `gh` CLI; no PR-as-issue surface). The AFK agent (`.sandcastle/`) only acts on issues opened by an org member or owner and carrying both `ready-for-agent` and `Sandcastle`; it opens a PR, never merges.

### Triage labels

Default label vocabulary (needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix), unmodified. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout: `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
