import env from '../config/env.js';
import { AppError } from '../errors/AppError.js';

interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

const SYSTEM_PROMPT = `You are GreenBasket's grocery marketplace assistant. Help customers compare groceries, suggest recipes, explain delivery and ordering steps, and estimate quantities. Never invent prices or claim an order was placed. Keep answers concise and practical.`;

export async function askGroceryAssistant(message: string, conversation: ChatTurn[] = []): Promise<{ answer: string; model: string }> {
  if (!env.geminiConfigured) throw AppError.internal('Gemini AI is not configured', 'GEMINI_NOT_CONFIGURED');

  const contents = [
    { role: 'user', parts: [{ text: SYSTEM_PROMPT }] },
    { role: 'model', parts: [{ text: 'Understood. I will help with grocery questions for GreenBasket.' }] },
    ...conversation.map((turn) => ({ role: turn.role, parts: [{ text: turn.text }] })),
    { role: 'user', parts: [{ text: message }] },
  ];

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY ?? '')}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents,
        generationConfig: { temperature: 0.4, maxOutputTokens: 512 },
      }),
    },
  );

  const payload = await response.json() as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    error?: { message?: string };
  };
  if (!response.ok || !payload.candidates?.[0]?.content?.parts?.[0]?.text) {
    throw AppError.badRequest(payload.error?.message ?? 'Gemini request failed', 'GEMINI_REQUEST_FAILED');
  }
  return { answer: payload.candidates[0].content.parts[0].text, model: env.GEMINI_MODEL };
}
