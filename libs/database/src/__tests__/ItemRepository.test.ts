import { sequelize, ItemModel, itemRepository } from '../index';

beforeAll(async () => {
  await sequelize.authenticate();
  await sequelize.sync({ force: true });
});

afterAll(async () => {
  await sequelize.close();
});

beforeEach(async () => {
  await ItemModel.destroy({ where: {} });
});

describe('ItemRepository', () => {
  describe('create', () => {
    it('creates an item with name and description', async () => {
      const item = await itemRepository.create({
        name: 'Test Item',
        description: 'A description',
      });

      expect(item.id).toBeDefined();
      expect(item.name).toBe('Test Item');
      expect(item.description).toBe('A description');
      expect(item.createdAt).toBeInstanceOf(Date);
      expect(item.updatedAt).toBeInstanceOf(Date);
    });

    it('creates an item with name only', async () => {
      const item = await itemRepository.create({ name: 'Name Only' });

      expect(item.name).toBe('Name Only');
      expect(item.description).toBeNull();
    });

    it('rejects empty name at DB level', async () => {
      await expect(
        itemRepository.create({ name: '' })
      ).rejects.toThrow();
    });

    it('auto-increments ids', async () => {
      const item1 = await itemRepository.create({ name: 'First' });
      const item2 = await itemRepository.create({ name: 'Second' });
      expect(item2.id).toBeGreaterThan(item1.id);
    });
  });

  describe('findAll', () => {
    it('returns empty array when no items', async () => {
      const items = await itemRepository.findAll();
      expect(items).toEqual([]);
    });

    it('returns all items ordered by createdAt DESC', async () => {
      const older = await ItemModel.create({
        name: 'Older',
        createdAt: new Date('2025-01-01'),
        updatedAt: new Date('2025-01-01'),
      });
      const newer = await ItemModel.create({
        name: 'Newer',
        createdAt: new Date('2025-06-01'),
        updatedAt: new Date('2025-06-01'),
      });

      const items = await itemRepository.findAll();
      expect(items).toHaveLength(2);
      expect(items[0].name).toBe('Newer');
      expect(items[1].name).toBe('Older');
    });

    it('returns items with all fields', async () => {
      await itemRepository.create({ name: 'Full', description: 'Desc' });

      const items = await itemRepository.findAll();
      expect(items[0]).toHaveProperty('id');
      expect(items[0]).toHaveProperty('name');
      expect(items[0]).toHaveProperty('description');
      expect(items[0]).toHaveProperty('createdAt');
      expect(items[0]).toHaveProperty('updatedAt');
    });
  });

  describe('findById', () => {
    it('returns item when found', async () => {
      const created = await itemRepository.create({ name: 'Find Me' });
      const found = await itemRepository.findById(created.id);

      expect(found).not.toBeNull();
      expect(found!.name).toBe('Find Me');
      expect(found!.id).toBe(created.id);
    });

    it('returns null when not found', async () => {
      const found = await itemRepository.findById(99999);
      expect(found).toBeNull();
    });
  });
});
