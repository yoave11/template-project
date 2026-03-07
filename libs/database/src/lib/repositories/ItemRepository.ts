import { ItemModel, ItemCreationAttributes } from '../models/ItemModel';

export class ItemRepository {
  async findAll(): Promise<ItemModel[]> {
    return ItemModel.findAll({ order: [['createdAt', 'DESC']] });
  }

  async findById(id: number): Promise<ItemModel | null> {
    return ItemModel.findByPk(id);
  }

  async create(data: ItemCreationAttributes): Promise<ItemModel> {
    return ItemModel.create(data);
  }
}

export const itemRepository = new ItemRepository();
