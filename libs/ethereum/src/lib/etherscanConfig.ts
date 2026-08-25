import { EtherscanClient } from './etherscanClient';
import { EtherscanClientConfig } from './types';

/** Etherscan V1 was retired; V2 requires an explicit `chainid`. */
const DEFAULT_BASE_URL = 'https://api.etherscan.io/v2/api';
const DEFAULT_CHAIN_ID = '1';
const DEFAULT_TIMEOUT_MS = '15000';

export const readEtherscanConfig = (): EtherscanClientConfig => {
  const apiKey = process.env['ETHERSCAN_API_KEY'];

  if (!apiKey) {
    throw new Error(
      'ETHERSCAN_API_KEY is not set. Add it to .env before starting the server.'
    );
  }

  return {
    apiKey,
    baseUrl: process.env['ETHERSCAN_BASE_URL'] || DEFAULT_BASE_URL,
    chainId: parseInt(process.env['ETHERSCAN_CHAIN_ID'] || DEFAULT_CHAIN_ID),
    timeoutMs: parseInt(process.env['ETHERSCAN_TIMEOUT_MS'] || DEFAULT_TIMEOUT_MS),
  };
};

export const createEtherscanClient = (): EtherscanClient =>
  new EtherscanClient(readEtherscanConfig());
