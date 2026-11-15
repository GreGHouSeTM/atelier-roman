/**
 * @deprecated Compatibility layer for routes written before `@/lib/ai/provider`.
 * New code imports `askAI`, `askAIJson`, `aiStreamResponse` and `aiErrorResponse` from "@/lib/ai/provider".
 */
export {
  askAI as askGemini,
  askAIJson as askGeminiJson,
  extractJson,
  getAIHttpStatus,
  testAIProviders,
  type AIProviderHealth,
  type AIProviderHealthStatus,
} from "@/lib/ai/provider";
