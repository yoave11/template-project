/**
 * Etherscan does not validate address format: `action=balance` for `0xdeadbeef` returns
 * `{"status":"1","result":"0"}`. A typo would otherwise produce a successful sync with a zero
 * balance, so callers must validate before making any request.
 */
export const ETHEREUM_ADDRESS_PATTERN = /^0x[a-fA-F0-9]{40}$/;

export const isValidEthereumAddress = (address: string): boolean =>
  ETHEREUM_ADDRESS_PATTERN.test(address);

/** Addresses are stored and compared in lowercase so that checksummed input still matches. */
export const normalizeAddress = (address: string): string => address.toLowerCase();
