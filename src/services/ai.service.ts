import env from '../config/env.js';
import { AppError } from '../errors/AppError.js';
import { Category } from '../models/Category.js';
import { Order } from '../models/Order.js';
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

const SYSTEM_PROMPT = `You are FresHora's helpful AI assistant for a grocery marketplace.
You can answer general questions clearly and accurately, and you can also help with FresHora shopping questions.
Use the supplied FresHora catalogue and the signed-in customer's own order summary when they are relevant.
Rules:
- Be helpful, natural, and concise.
- For product availability, prices, stock, delivery/payment/order status, use only the supplied context. If the context does not contain the answer, say you don't have that information and suggest where to check in FresHora.
- Never invent order details, payment status, delivery status, product availability, or prices.
- Never expose internal IDs or any other customer's information.
- If asked about "my order" and no matching order is in the supplied summary, ask the user to check My Orders or provide the order number shown in their account.
- You may answer general knowledge questions, cooking, nutrition, meal planning, substitutions, and everyday shopping advice even when not directly in the catalogue.
- Do not claim to place orders, change orders, or process payments.`;

async function catalogueContext(scope: CatalogueScope = {}): Promise<string> {
  const filter: Record<string, unknown> = { isActive: true };
  if (scope.storeId) filter.storeId = scope.storeId;
  if (scope.categoryId) filter.categoryId = scope.categoryId;

  const [products, categories] = await Promise.all([
    Product.find(filter)
      .select('name price compareAtPrice unit stock reservedStock isFeatured soldCount categoryId')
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

async function customerOrderContext(userId?: string): Promise<string> {
  if (!userId) return '[]';
  const orders = await Order.find({ userId })
    .select('orderNumber status paymentStatus total currency createdAt items.name items.quantity items.unitPrice')
    .sort({ createdAt: -1 })
    .limit(10)
    .lean();
  return JSON.stringify(orders.map((order) => ({
    orderNumber: order.orderNumber,
    status: order.status,
    paymentStatus: order.paymentStatus,
    total: order.total,
    currency: order.currency,
    createdAt: order.createdAt,
    items: order.items.slice(0, 8).map((item) => ({ name: item.name, quantity: item.quantity, unitPrice: item.unitPrice })),
  })));
}

async function callGemini(
  userPrompt: string,
  conversation: ChatTurn[] = [],
  maxOutputTokens = 768,
): Promise<{ answer: string; model: string }> {
  if (!env.geminiConfigured) {
    throw AppError.badRequest(
      'The AI assistant is not configured right now. Please try again later or contact support.',
      'GEMINI_NOT_CONFIGURED',
    );
  }

  const contents = [
    { role: 'user', parts: [{ text: SYSTEM_PROMPT }] },
    { role: 'model', parts: [{ text: 'Understood. I will be helpful and accurate, use only the supplied FresHora context for account/order/catalog facts, and never invent or expose private information.' }] },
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
        generationConfig: { temperature: 0.5, maxOutputTokens },
      }),
    },
  );

  const payload = await response.json() as GeminiPayload;
  const answer = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('').trim();
  if (!response.ok || !answer) {
    throw AppError.badRequest(payload.error?.message ?? 'AI assistant could not generate a response right now.', 'GEMINI_REQUEST_FAILED');
  }
  return { answer, model: env.GEMINI_MODEL };
}

export async function askGroceryAssistant(
  message: string,
  conversation: ChatTurn[] = [],
  scope: CatalogueScope = {},
  userId?: string,
): Promise<{ answer: string; model: string }> {
  const [catalogue, orders] = await Promise.all([catalogueContext(scope), customerOrderContext(userId)]);
  return callGemini(
    `FresHora catalogue (JSON):\n${catalogue}\n\nSigned-in customer's recent orders (JSON, only this customer):\n${orders}\n\nCustomer question: ${message}`,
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
    `FresHora catalogue (JSON):\n${catalogue}\n\nRecommend the best alternatives${input.productName ? ` to ${input.productName}` : ''}. Compare value, unit price, and availability.${budget}`,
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
    `FresHora catalogue (JSON):\n${catalogue}\n\nCreate a ${input.days}-day meal plan for ${input.householdSize} person(s).${preference} Include quantities to buy from the catalogue and note any missing items.`,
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
    `FresHora catalogue (JSON):\n${catalogue}\n\nExplain what ${input.quantity} ${input.unit} of ${input.productName} means for cooking, how to estimate servings, and any sensible substitutions using the catalogue.`,
  );
}
