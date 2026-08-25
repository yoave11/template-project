import { z } from 'zod';
import { ETHEREUM_ADDRESS_PATTERN } from '@bismarck/ethereum';

/**
 * The address is the only untrusted input that reaches an agent's prompt directly, so it is
 * validated to the exact 20-byte hex shape rather than merely being non-empty.
 */
export const reconcileSchema = z.object({
  address: z
    .string()
    .regex(
      ETHEREUM_ADDRESS_PATTERN,
      'address must be a 20-byte hex Ethereum address',
    ),
});
