import type { Locale } from "@/lib/types";

/**
 * Browser-side helpers to call the AI routes. Every page uses these so that
 * errors are reported the same way everywhere, in the author's language.
 */

export class AIRequestError extends Error {
  constructor(
    /** AIErrorCode from the server ("AI_RATE_LIMITED"…), or "NETWORK". */
    public readonly code: string,
    public readonly detail = "",
    public readonly status = 0,
  ) {
    super(code);
    this.name = "AIRequestError";
  }
}

export function isCancelled(error: unknown): boolean {
  return (error instanceof AIRequestError && error.code === "AI_CANCELLED") || (error instanceof DOMException && error.name === "AbortError");
}

function toRequestError(error: unknown): AIRequestError {
  if (error instanceof AIRequestError) return error;
  if (error instanceof DOMException && error.name === "AbortError") return new AIRequestError("AI_CANCELLED");
  return new AIRequestError("NETWORK", error instanceof Error ? error.message : "");
}

async function readError(response: Response): Promise<AIRequestError> {
  const data = (await response.json().catch(() => ({}))) as { error?: string; detail?: string };
  const raw = typeof data.error === "string" ? data.error : "";
  const code = /^AI_[A-Z_]+$/.test(raw) ? raw
    : /KEY.*MISSING/i.test(raw) ? "AI_KEYS_MISSING"
    : response.status === 429 ? "AI_RATE_LIMITED"
    : response.status === 504 ? "AI_TIMEOUT"
    : response.status === 401 || response.status === 403 ? "AI_KEY_INVALID"
    : raw || "AI_ERROR";
  return new AIRequestError(code, data.detail || raw, response.status);
}

/** POST a JSON body to an AI route and return its JSON answer. Throws AIRequestError. */
export async function postAI<T>(path: string, body: unknown, options: { signal?: AbortSignal } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: options.signal,
    });
  } catch (error) {
    throw toRequestError(error);
  }
  if (!response.ok) throw await readError(response);
  return (await response.json()) as T;
}

/**
 * POST to a streaming AI route (see aiStreamResponse on the server).
 * `onText` receives the whole text received so far each time a chunk arrives.
 * Resolves with the final text; `errorCode` is set when the answer was cut short.
 * Throws AIRequestError when nothing could be generated (or on cancel).
 */
export async function streamAI(
  path: string,
  body: unknown,
  options: { signal?: AbortSignal; onText?: (text: string) => void } = {},
): Promise<{ text: string; errorCode?: string }> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: options.signal,
    });
  } catch (error) {
    throw toRequestError(error);
  }
  if (!response.ok || !response.body) throw await readError(response);

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
      options.onText?.(text.replace(/\n?\[\[AI_ERROR:[A-Z_]+\]\]\s*$/, ""));
    }
  } catch (error) {
    if (isCancelled(error)) {
      if (text.trim()) return { text, errorCode: "AI_CANCELLED" };
      throw new AIRequestError("AI_CANCELLED");
    }
    if (text.trim()) return { text, errorCode: "NETWORK" };
    throw toRequestError(error);
  }
  const marker = /\n?\[\[AI_ERROR:([A-Z_]+)\]\]\s*$/.exec(text);
  if (marker) return { text: text.slice(0, marker.index), errorCode: marker[1] };
  return { text };
}

const MESSAGES: Record<string, [string, string, string]> = {
  AI_KEYS_MISSING: [
    "Aucune clé d'IA n'est configurée. Ajoutez une clé Gemini ou Groq dans les Réglages pour activer l'assistant.",
    "No AI key is configured. Add a Gemini or Groq key in Settings to enable the assistant.",
    "Ключ ИИ не настроен. Добавьте ключ Gemini или Groq в настройках, чтобы включить помощника.",
  ],
  AI_KEY_INVALID: [
    "La clé d'IA a été refusée. Vérifiez-la dans les Réglages.",
    "The AI key was rejected. Check it in Settings.",
    "Ключ ИИ отклонён. Проверьте его в настройках.",
  ],
  AI_RATE_LIMITED: [
    "Le quota de l'IA est atteint pour le moment. Réessayez dans une minute.",
    "The AI quota is reached for now. Try again in a minute.",
    "Квота ИИ пока исчерпана. Повторите попытку через минуту.",
  ],
  AI_TIMEOUT: [
    "L'IA a mis trop de temps à répondre. Réessayez ; votre texte n'a pas été modifié.",
    "The AI took too long to answer. Try again; your text was not changed.",
    "ИИ отвечал слишком долго. Повторите попытку; ваш текст не изменён.",
  ],
  AI_UNAVAILABLE: [
    "Le service d'IA est momentanément indisponible. Réessayez dans un instant.",
    "The AI service is temporarily unavailable. Try again in a moment.",
    "Сервис ИИ временно недоступен. Повторите попытку чуть позже.",
  ],
  AI_EMPTY_RESPONSE: [
    "L'IA n'a rien renvoyé. Réessayez, éventuellement en reformulant la demande.",
    "The AI returned nothing. Try again, perhaps rephrasing the request.",
    "ИИ ничего не вернул. Повторите попытку, возможно, переформулировав запрос.",
  ],
  AI_INVALID_JSON: [
    "La réponse de l'IA était inutilisable. Réessayez ; rien n'a été modifié.",
    "The AI answer could not be used. Try again; nothing was changed.",
    "Ответ ИИ оказался непригодным. Повторите попытку; ничего не изменено.",
  ],
  AI_BAD_REQUEST: [
    "La demande n'a pas pu être traitée par l'IA. Vérifiez le modèle choisi dans les Réglages.",
    "The AI could not process the request. Check the model chosen in Settings.",
    "ИИ не смог обработать запрос. Проверьте выбранную модель в настройках.",
  ],
  AI_CANCELLED: ["Demande annulée.", "Request cancelled.", "Запрос отменён."],
  NETWORK: [
    "Impossible de joindre Atelier Roman. Vérifiez que l'application est toujours lancée.",
    "Could not reach Atelier Roman. Check that the application is still running.",
    "Не удалось связаться с Atelier Roman. Проверьте, что приложение запущено.",
  ],
  AI_ERROR: [
    "L'IA a rencontré une erreur. Réessayez ; votre texte n'a pas été modifié.",
    "The AI ran into an error. Try again; your text was not changed.",
    "ИИ столкнулся с ошибкой. Повторите попытку; ваш текст не изменён.",
  ],
};

/** A sentence the author can act on, for any error thrown by postAI/streamAI (or an AIErrorCode). */
export function aiErrorMessage(error: unknown, locale: Locale): string {
  const code = typeof error === "string" ? error : error instanceof AIRequestError ? error.code : "AI_ERROR";
  const entry = MESSAGES[code] || MESSAGES.AI_ERROR;
  return entry[locale === "fr" ? 0 : locale === "ru" ? 2 : 1];
}

/** True when the error means "the author must configure a key": show a link to Settings. */
export function needsAISetup(error: unknown): boolean {
  const code = typeof error === "string" ? error : error instanceof AIRequestError ? error.code : "";
  return code === "AI_KEYS_MISSING" || code === "AI_KEY_INVALID";
}
