export { EtherscanClient } from './lib/etherscanClient';
export { createEtherscanClient, readEtherscanConfig } from './lib/etherscanConfig';
export { EtherscanError } from './lib/errors';
export {
  ETHEREUM_ADDRESS_PATTERN,
  isValidEthereumAddress,
  normalizeAddress,
} from './lib/address';
export type {
  EtherscanClientConfig,
  EtherscanProxyResponse,
  EtherscanResponse,
  EtherscanTransaction,
} from './lib/types';
