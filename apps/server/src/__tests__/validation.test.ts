import { createItemSchema } from '../schemas/itemSchemas';

describe('createItemSchema', () => {
  it('accepts valid input with name only', () => {
    const result = createItemSchema.safeParse({ name: 'Test Item' });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.name).toBe('Test Item');
      expect(result.data.description).toBeUndefined();
    }
  });

  it('accepts valid input with name and description', () => {
    const result = createItemSchema.safeParse({
      name: 'Test Item',
      description: 'A description',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.name).toBe('Test Item');
      expect(result.data.description).toBe('A description');
    }
  });

  it('accepts null description', () => {
    const result = createItemSchema.safeParse({
      name: 'Test Item',
      description: null,
    });
    expect(result.success).toBe(true);
  });

  it('rejects empty name', () => {
    const result = createItemSchema.safeParse({ name: '' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toBe('Name is required');
    }
  });

  it('rejects missing name', () => {
    const result = createItemSchema.safeParse({});
    expect(result.success).toBe(false);
  });

  it('rejects name over 255 characters', () => {
    const result = createItemSchema.safeParse({ name: 'a'.repeat(256) });
    expect(result.success).toBe(false);
  });

  it('rejects description over 1000 characters', () => {
    const result = createItemSchema.safeParse({
      name: 'Test',
      description: 'a'.repeat(1001),
    });
    expect(result.success).toBe(false);
  });

  it('rejects non-string name', () => {
    const result = createItemSchema.safeParse({ name: 123 });
    expect(result.success).toBe(false);
  });

  it('rejects non-string description', () => {
    const result = createItemSchema.safeParse({ name: 'Test', description: 42 });
    expect(result.success).toBe(false);
  });

  it('strips unknown fields', () => {
    const result = createItemSchema.safeParse({
      name: 'Test',
      unknown: 'field',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect((result.data as Record<string, unknown>)['unknown']).toBeUndefined();
    }
  });
});
