import { itemRepository, ItemModel } from '@bismarck/database';
import { CreateItemInput } from '../schemas/itemSchemas';

export const getAllItems = async (): Promise<ItemModel[]> => {
  return itemRepository.findAll();
};

export const getItemById = async (id: number): Promise<ItemModel | null> => {
  return itemRepository.findById(id);
};

export const createItem = async (data: CreateItemInput): Promise<ItemModel> => {
  return itemRepository.create(data);
};
