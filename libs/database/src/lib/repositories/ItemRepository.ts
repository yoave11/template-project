import { ItemModel, ItemCreationAttributes } from '../models/ItemModel';

export class ItemRepository {
  async findAll(): Promise<ItemModel[]> {
    // `createdAt` has millisecond resolution, so rows created in the same millisecond tie and
    // come back in arbitrary order. `id` breaks the tie and keeps "newest first" deterministic.
    return ItemModel.findAll({
      order: [
        ['createdAt', 'DESC'],
        ['id', 'DESC'],
      ],
    });
  }

  async findById(id: number): Promise<ItemModel | null> {
    return ItemModel.findByPk(id);
  }

  async create(data: ItemCreationAttributes): Promise<ItemModel> {
    return ItemModel.create(data);
  }
}

export const itemRepository = new ItemRepository();
