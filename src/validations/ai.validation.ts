import { z } from 'zod';

export const aiQuerySchema = z.object({
  body: z.object({
    message: z.string().trim().min(2).max(1000),
    conversation: z.array(z.object({ role: z.enum(['user', 'model']), text: z.string().max(2000) })).max(20).optional(),
  }),
});
