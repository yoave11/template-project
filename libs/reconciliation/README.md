# @bismarck/reconciliation

Finds and repairs disagreements between the transactions stored for a wallet and what the chain
actually holds.

## How it works

The arithmetic is deterministic code; only the diagnosis is a language model.

1. **Check A — completeness.** Re-fetch `txlist` for the sync's block range and diff it against
   stored transactions **by hash set**. Produces the three repairs the pipeline knows how to apply:
   a missing transaction, a row with no chain counterpart, or a field that drifted.
2. **Check B — balance.** Compute `inflow − outflow − gas` in SQL and compare it to the stored
   balance, then classify the gap. Most gaps are expected: a partial block range has no opening
   balance, internal transactions are excluded by design, and beacon withdrawals are not
   transactions at all.
3. **Agent 1 (Detective)** reads that evidence plus the fetcher's source and returns a root cause.
4. **Agent 2 (Data Fixer)** applies the row repairs, re-verifying every one against Etherscan.
5. **Agent 3 (Code Fixer)** opens a pull request when the fault is in our own code.
6. **The Supervisor** is plain TypeScript, not a model.

## Two rules that are not style preferences

**Never convert a wei or block value to `number`.** The example wallet's eight transactions sum to
a gas total of `12253009094761515`, which is above `Number.MAX_SAFE_INTEGER`. Computing the balance
identity in `number` returns `526758870078516` instead of `526758870078514` — a phantom two-wei
discrepancy on a database that is perfectly correct. Use `BigInt`, or keep the arithmetic in SQL's
`NUMERIC(78,0)`.

**Never diff by count.** A missing row and a fabricated row cancel out: both `chainCount` and
`storedCount` read 8 while both sides of the set are wrong. Compare hash sets.

## Configuration

| variable | default | purpose |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | — | required |
| `RECONCILE_ALLOW_PR` | `false` | Agent 3 opens no pull request unless this is `true` |
| `RECONCILE_AGENT_TIMEOUT_MS` | `300000` | per-agent wall clock |
| `RECONCILE_TOTAL_TIMEOUT_MS` | `900000` | whole-pipeline wall clock |

## Trying it

```bash
docker exec -i bismarck-postgres psql -U postgres -d bismarck \
  < libs/reconciliation/fixtures/seedDiscrepancies.sql

curl -s -X POST localhost:5000/reconcile \
  -H 'content-type: application/json' \
  -d '{"address":"0x613700baf1481f3781a6b3ec9e44a4585f89dfbc"}' | jq
```

`resetDiscrepancies.sql` restores the database if you want to run it again.

## Security

`allowedTools` is **not** a restriction — the SDK documents it as "auto-allowed without prompting",
and a run configured with `allowedTools: ['Read']` was observed executing `Bash`. Restriction comes
from `disallowedTools`, `permissionMode: 'dontAsk'`, and the `canUseTool` handler in
`lib/toolGuard.ts`, which denies by default and logs what was attempted.

Chain data is attacker-controlled: anyone can send a wallet a transaction whose decoded
`functionName` contains text aimed at an agent reading it. Agent 1 therefore holds no write or
shell tools, and both downstream agents re-derive truth independently — Agent 2 from Etherscan,
Agent 3 from `pnpm test`.
