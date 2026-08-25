import { z } from 'zod';
import { ETHEREUM_ADDRESS_PATTERN } from '@bismarck/ethereum';

/**
 * Etherscan accepts malformed addresses and answers with a zero balance and a success status,
 * so the shape has to be enforced here or a typo becomes a silent empty sync.
 */
const addressSchema = z
  .string()
  .regex(ETHEREUM_ADDRESS_PATTERN, 'Invalid Ethereum address');

/** The task specification sends block numbers as strings, hence the coercion. */
const blockSchema = z.coerce
  .number({ invalid_type_error: 'Block must be a number' })
  .int('Block must be an integer')
  .nonnegative('Block must not be negative');

export const startSyncSchema = z
  .object({
    address: addressSchema,
    start_block: blockSchema,
    end_block: blockSchema,
  })
  .refine((body) => body.end_block >= body.start_block, {
    message: 'end_block must be greater than or equal to start_block',
    path: ['end_block'],
  });

export const addressQuerySchema = z.object({
  address: addressSchema,
});

export const transactionsQuerySchema = z.object({
  address: addressSchema,
  limit: z.coerce.number().int().positive().optional(),
  offset: z.coerce.number().int().nonnegative().optional(),
});

export type StartSyncBody = z.infer<typeof startSyncSchema>;
export type AddressQuery = z.infer<typeof addressQuerySchema>;
export type TransactionsQuery = z.infer<typeof transactionsQuerySchema>;
