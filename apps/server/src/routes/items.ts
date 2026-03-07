import { Router, Request, Response } from 'express';
import { validate } from '../middleware/validate';
import { createItemSchema } from '../schemas/itemSchemas';
import { getAllItems, getItemById, createItem } from '../services/itemService';

const router = Router();

router.get('/', async (_req: Request, res: Response) => {
  try {
    const items = await getAllItems();
    res.json(items);
  } catch (error) {
    console.error('Error fetching items:', error);
    res.status(500).json({ error: 'Failed to fetch items' });
  }
});

router.get('/:id', async (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params.id as string);
    if (isNaN(id)) {
      res.status(400).json({ error: 'Invalid ID' });
      return;
    }
    const item = await getItemById(id);
    if (!item) {
      res.status(404).json({ error: 'Item not found' });
      return;
    }
    res.json(item);
  } catch (error) {
    console.error('Error fetching item:', error);
    res.status(500).json({ error: 'Failed to fetch item' });
  }
});

router.post('/', validate(createItemSchema), async (req: Request, res: Response) => {
  try {
    const item = await createItem(req.body);
    res.status(201).json(item);
  } catch (error) {
    console.error('Error creating item:', error);
    res.status(500).json({ error: 'Failed to create item' });
  }
});

export const itemRoutes = router;
