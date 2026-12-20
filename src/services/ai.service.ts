import env from '../config/env.js';
import { AppError } from '../errors/AppError.js';
import { Category } from '../models/Category.js';
import { Product } from '../models/Product.js';

interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

interface CatalogueScope {
  storeId?: string;
  categoryId?: string;
  limit?: number;
}

interface GeminiPayload {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  error?: { message?: string };
}

const SYSTEM_PROMPT = `You are FresHora's grocery marketplace assistant. Answer grocery questions, compare available products, suggest recipes and alternatives, explain units and quantities, and help plan weekly meals. Only use catalogue data supplied in the prompt. Never invent prices, claim an order was placed, or expose internal IDs. Keep answers concise and practical.`;

async function catalogueContext(scope: CatalogueScope = {}): Promise<string> {
  const filter: Record<string, unknown> = { isActive: true };
  if (scope.storeId) filter.storeId = scope.storeId;
  if (scope.categoryId) filter.categoryId = scope.categoryId;

  const [products, categories] = await Promise.all([
    Product.find(filter)
      .select('name price compareAtPrice unit stock reservedStock isFeatured soldCount categoryId storeId')
      .sort({ isFeatured: -1, soldCount: -1 })
      .limit(Math.min(Math.max(scope.limit ?? 20, 1), 50))
      .lean(),
    Category.find({ isActive: true }).select('name').lean(),
  ]);
  const categoryNames = new Map(categories.map((category) => [String(category._id), category.name]));
  return JSON.stringify(products.map((product) => ({
    name: product.name,
    price: product.price,
    compareAtPrice: product.compareAtPrice,
    unit: product.unit,
    available: Math.max(0, product.stock - (product.reservedStock ?? 0)),
    category: product.categoryId ? categoryNames.get(String(product.categoryId)) : undefined,
    featured: product.isFeatured,
  })));
}

async function callGemini(
  userPrompt: string,
  conversation: ChatTurn[] = [],
  maxOutputTokens = 768,
): Promise<{ answer: string; model: string }> {
  if (!env.geminiConfigured) throw AppError.internal('Gemini AI is not configured', 'GEMINI_NOT_CONFIGURED');

  const contents = [
    { role: 'user', parts: [{ text: SYSTEM_PROMPT }] },
    { role: 'model', parts: [{ text: 'Understood. I will only use the supplied FresHora catalogue data.' }] },
    ...conversation.map((turn) => ({ role: turn.role, parts: [{ text: turn.text }] })),
    { role: 'user', parts: [{ text: userPrompt }] },
  ];

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY ?? '')}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents,
        generationConfig: { temperature: 0.4, maxOutputTokens },
      }),
    },
  );

  const payload = await response.json() as GeminiPayload;
  const answer = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('').trim();
  if (!response.ok || !answer) {
    throw AppError.badRequest(payload.error?.message ?? 'Gemini request failed', 'GEMINI_REQUEST_FAILED');
  }
  return { answer, model: env.GEMINI_MODEL };
}

export async function askGroceryAssistant(
  message: string,
  conversation: ChatTurn[] = [],
  scope: CatalogueScope = {},
): Promise<{ answer: string; model: string }> {
  const catalogue = await catalogueContext(scope);
  return callGemini(
    `Available FresHora catalogue (JSON):\n${catalogue}\n\nCustomer question: ${message}`,
    conversation,
  );
}

export async function recommendAlternatives(input: {
  productName?: string;
  categoryId?: string;
  storeId?: string;
  budget?: number;
  limit?: number;
}): Promise<{ answer: string; model: string }> {
  const catalogue = await catalogueContext({
    storeId: input.storeId,
    categoryId: input.categoryId,
    limit: input.limit ?? 20,
  });
  const budget = typeof input.budget === 'number' ? ` Keep suggestions under ${input.budget} per unit.` : '';
  return callGemini(
    `Available FresHora catalogue (JSON):\n${catalogue}\n\nRecommend the best alternatives${input.productName ? ` to ${input.productName}` : ''}. Compare value, unit price, and availability.${budget}`,
  );
}

export async function weeklyMealPlan(input: {
  householdSize: number;
  days: number;
  dietaryPreference?: string;
  storeId?: string;
}): Promise<{ answer: string; model: string }> {
  const catalogue = await catalogueContext({ storeId: input.storeId, limit: 30 });
  const preference = input.dietaryPreference ? ` Dietary preference: ${input.dietaryPreference}.` : '';
  return callGemini(
    `Available FresHora catalogue (JSON):\n${catalogue}\n\nCreate a ${input.days}-day meal plan for ${input.householdSize} person(s).${preference} Include quantities to buy from the catalogue and note any missing items.`,
    [],
    1024,
  );
}

export async function explainUnits(input: {
  productName: string;
  quantity: number;
  unit: string;
}): Promise<{ answer: string; model: string }> {
  const catalogue = await catalogueContext({ limit: 10 });
  return callGemini(
    `Available FresHora catalogue (JSON):\n${catalogue}\n\nExplain what ${input.quantity} ${input.unit} of ${input.productName} means for cooking, how to estimate servings, and any sensible substitutions using the catalogue.`,
  );
}
