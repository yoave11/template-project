# @bismarck/ethereum

Client for the [Etherscan V2 API](https://docs.etherscan.io/). No database dependency, so it can
be unit tested against a mocked `fetch`.

## Usage

```ts
import { createEtherscanClient } from '@bismarck/ethereum';

const client = createEtherscanClient();

const transactions = await client.fetchNormalTransactions(address, 0, 99_999_999);
const balanceWei = await client.fetchBalance(address);
const blockNumber = await client.fetchBlockNumber();
```

`createEtherscanClient()` reads configuration from the environment and throws if
`ETHERSCAN_API_KEY` is missing. Construct `EtherscanClient` directly to inject configuration,
which is what the tests do.

## Configuration

| variable | default | notes |
| --- | --- | --- |
| `ETHERSCAN_API_KEY` | — | required |
| `ETHERSCAN_BASE_URL` | `https://api.etherscan.io/v2/api` | V1 is retired |
| `ETHERSCAN_CHAIN_ID` | `1` | Ethereum mainnet |
| `ETHERSCAN_TIMEOUT_MS` | `15000` | per request |

## Behaviour worth knowing

- **V1 is dead.** `https://api.etherscan.io/api` returns a deprecation notice. All calls go to V2
  with an explicit `chainid`.
- **An empty range is not an error.** Etherscan answers `{"status":"0","message":"No transactions
  found"}`, which `fetchNormalTransactions` resolves to `[]`. Every other `status: '0'` raises
  `EtherscanError`.
- **Addresses are not validated upstream.** `fetchBalance('0xdeadbeef')` would return `"0"` with a
  success status, so callers must check `isValidEthereumAddress` first.
- **Pagination walks blocks, not pages.** Etherscan caps a query at 10,000 rows and its page
  offsets are unreliable beyond that, so a full page advances `startblock` to the last block seen.
  A split block boundary can repeat rows, so results are deduplicated by hash.
- **Balance is always chain head.** `action=balance` accepts only `tag=latest`. Pair it with
  `fetchBlockNumber()` to record which block a balance belongs to.
- Requests are spaced 200 ms apart for the 5 requests/second free tier, and retried up to three
  times with exponential backoff on network errors, HTTP 429 and 5xx.
