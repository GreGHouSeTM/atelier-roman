"use client";

import { apiFetch } from "@/lib/api";
import { useCallback, useEffect, useState } from "react";
import { ChevronRight, ShieldCheck, Sparkles } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { IS_WEB } from "@/lib/platform";
import { Banner, Segmented, Spinner, useConfirm, useToast } from "@/components/ui";
import type { AIProviderHealth } from "@/lib/ai/provider";
import type { AIProviderPreference, AISettingsResponse } from "@/app/api/settings/ai/route";
import { AIKeyRow } from "./AIKeyRow";
import { SettingsBlock, SettingsGroup, SettingsRow, SettingsSection } from "./SettingsLayout";
import styles from "./settings.module.css";

const MEMORY_KEY = "atelier-roman-auto-memory";

type ProviderId = "gemini" | "groq" | "mistral" | "openrouter" | "nvidia";

type SettingsChange = {
  gemini?: { key?: string | null; model?: string | null };
  groq?: { key?: string | null; model?: string | null };
  mistral?: { key?: string | null; model?: string | null };
  openrouter?: { key?: string | null; model?: string | null };
  nvidia?: { key?: string | null; model?: string | null };
  provider?: AIProviderPreference;
  budget?: AISettingsResponse["budget"];
};

type Health = { providers: AIProviderHealth[]; checkedAt: string };

export function AISettings() {
  const { tr } = useLocale();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [settings, setSettings] = useState<AISettingsResponse | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [health, setHealth] = useState<Health | null>(null);
  const [testing, setTesting] = useState(false);
  const [testProvider, setTestProvider] = useState<ProviderId>("gemini");
  const [testError, setTestError] = useState(false);
  const [memory, setMemory] = useState(false);
  const [models, setModels] = useState({ gemini: "", groq: "", mistral: "", openrouter: "", nvidia: "" });

  const load = useCallback(async () => {
    try {
      const response = await apiFetch("/api/settings/ai", { cache: "no-store" });
      if (!response.ok) throw new Error("AI_SETTINGS_READ_FAILED");
      const data = (await response.json()) as AISettingsResponse;
      setSettings(data);
      setModels({ gemini: data.gemini.model, groq: data.groq.model, mistral: data.mistral.model, openrouter: data.openrouter.model, nvidia: data.nvidia.model });
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    void load();
    try { setMemory(window.localStorage.getItem(MEMORY_KEY) === "on"); } catch { /* storage unavailable: default on */ }
  }, [load]);

  async function save(change: SettingsChange, success: string): Promise<boolean> {
    try {
      const response = await apiFetch("/api/settings/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(change),
      });
      const data = (await response.json().catch(() => ({}))) as AISettingsResponse & { error?: string };
      if (!response.ok) throw new Error(data.error || "AI_SETTINGS_WRITE_FAILED");
      setSettings(data);
      setModels({ gemini: data.gemini.model, groq: data.groq.model, mistral: data.mistral.model, openrouter: data.openrouter.model, nvidia: data.nvidia.model });
      setHealth(null);
      toast(success, { tone: "success" });
      return true;
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      toast(
        code === "AI_KEY_INVALID_FORMAT"
          ? tr("Cette clé ne ressemble pas à une clé valide. Copiez-la à nouveau, sans espace ni guillemet.", "This does not look like a valid key. Copy it again, without spaces or quotes.", "Это не похоже на ключ. Скопируйте его снова, без пробелов и кавычек.")
          : code === "AI_MODEL_INVALID_FORMAT"
            ? tr("Ce nom de modèle n'est pas valide.", "This model name is not valid.", "Недопустимое имя модели.")
            : tr("Le réglage n'a pas pu être enregistré sur cet ordinateur.", "The setting could not be saved on this computer.", "Не удалось сохранить настройку на этом компьютере."),
        { tone: "error" },
      );
      return false;
    }
  }

  async function removeKey(provider: ProviderId) {
    const names: Record<ProviderId, string> = {
      gemini: "Gemini", groq: "Groq", mistral: "Mistral", openrouter: "OpenRouter", nvidia: "NVIDIA NIM",
    };
    const name = names[provider];
    const otherConfigured = Object.entries(settings || {}).some(([id, value]) =>
      ["gemini", "groq", "mistral", "openrouter", "nvidia"].includes(id)
      && id !== provider
      && Boolean((value as AISettingsResponse["gemini"]).configured),
    );
    const ok = await confirm({
      title: tr("Supprimer la clé " + name + " ?", "Remove the " + name + " key?", "Удалить ключ " + name + "?"),
      description: otherConfigured
        ? tr("Les autres fournisseurs configurés resteront disponibles.", "Other configured providers will remain available.", "Другие настроенные провайдеры останутся доступны.")
        : tr("Ajoutez une clé pour réactiver les outils IA.", "Add a key to enable AI tools again.", "Добавьте ключ, чтобы снова включить ИИ."),
      confirmLabel: tr("Supprimer la clé", "Remove key", "Удалить ключ"),
      destructive: true,
    });
    if (ok) await save({ [provider]: { key: null } }, tr("Clé " + name + " supprimée", name + " key removed", "Ключ " + name + " удалён"));
  }
  async function testConnection() {
    setTesting(true);
    setTestError(false);
    try {
      const providerNames: Record<ProviderId, string> = { gemini: "Gemini", groq: "Groq", mistral: "Mistral", openrouter: "OpenRouter", nvidia: "NVIDIA NIM" };
      const response = await apiFetch("/api/ai/status", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider: providerNames[testProvider] }) });
      if (!response.ok) throw new Error("AI_HEALTH_CHECK_FAILED");
      setHealth((await response.json()) as Health);
    } catch {
      setTestError(true);
    } finally {
      setTesting(false);
    }
  }

  function toggleMemory(enabled: boolean) {
    setMemory(enabled);
    try { window.localStorage.setItem(MEMORY_KEY, enabled ? "on" : "off"); } catch { /* ignore */ }
  }

  function saveModel(provider: ProviderId) {
    const value = models[provider].trim();
    if (!settings || value === settings[provider].model) return;
    void save({ [provider]: { model: value || null } }, tr("Modèle enregistré", "Model saved", "Модель сохранена"));
  }

  function healthText(item: AIProviderHealth): { tone: string; text: string } {
    const latency = typeof item.latencyMs === "number" ? ` (${item.latencyMs} ms)` : "";
    // Gemini answers an unknown key with HTTP 400 (not 401): read the detail to say "key rejected", not "model not found".
    const status = item.status === "configuration" && /API_KEY_INVALID|API key not valid|invalid api key/i.test(item.detail || "") ? "invalid" : item.status;
    switch (status) {
      case "valid": return { tone: "dot-success", text: tr(`Fonctionne${latency}.`, `Working${latency}.`, `Работает${latency}.`) };
      case "missing": return { tone: "", text: tr("Aucune clé enregistrée.", "No key saved.", "Ключ не сохранён.") };
      case "invalid": return { tone: "dot-danger", text: tr("Clé refusée (HTTP 401).", "Key rejected (HTTP 401).", "Ключ отклонён (HTTP 401).") };
      case "restricted": return { tone: "dot-warning", text: tr("Accès refusé par le fournisseur (HTTP 403) : droits du compte, modèle ou endpoint à vérifier.", "Provider denied access (HTTP 403): check account permissions, model or endpoint.", "Провайдер отказал в доступе (HTTP 403): проверьте права аккаунта, модель или endpoint.") };
      case "limited": return { tone: "dot-warning", text: tr("Limite d'utilisation atteinte : réessayez dans quelques minutes.", "Usage limit reached: try again in a few minutes.", "Достигнут лимит: повторите через несколько минут.") };
      case "configuration": return { tone: "dot-warning", text: tr("Modèle introuvable : vérifiez son nom dans « Avancé ».", "Model not found: check its name under “Advanced”.", "Модель не найдена: проверьте имя в разделе «Дополнительно».") };
      case "unavailable": return { tone: "dot-warning", text: tr("Service momentanément indisponible.", "Service temporarily unavailable.", "Сервис временно недоступен.") };
      default: return { tone: "dot-danger", text: tr("La connexion a échoué. Vérifiez votre connexion Internet.", "The connection failed. Check your Internet connection.", "Соединение не удалось. Проверьте подключение к Интернету.") };
    }
  }

  return (
    <SettingsSection
      id="ai"
      tone="ai"
      icon={<Sparkles size={17} />}
      title={tr("Intelligence artificielle", "Artificial intelligence", "Искусственный интеллект")}
      description={tr("Configurez un ou plusieurs fournisseurs IA et choisissez celui utilisé par défaut.", "Configure one or more AI providers and choose which one is used by default.", "Настройте одного или нескольких поставщиков ИИ и выберите используемого по умолчанию.")}
    >
      {settings?.mock && (
        <Banner tone="ai" icon={<Sparkles size={16} />} title={tr("Mode démonstration", "Demo mode", "Демонстрационный режим")}>
          {tr("L'assistant répond avec des exemples, sans utiliser vos clés. Ce mode est choisi au lancement de l'application.", "The assistant answers with examples, without using your keys. This mode is chosen when the app is launched.", "Ассистент отвечает примерами, не используя ваши ключи. Режим задаётся при запуске приложения.")}
        </Banner>
      )}
      {loadError && (
        <Banner tone="error" actions={<button type="button" className="btn btn-sm btn-secondary" onClick={() => void load()}>{tr("Réessayer", "Retry", "Повторить")}</button>}>
          {tr("Les réglages d'IA n'ont pas pu être lus.", "AI settings could not be read.", "Не удалось прочитать настройки ИИ.")}
        </Banner>
      )}

      <SettingsGroup label={tr("Clés d'IA", "AI keys", "Ключи ИИ")}>
        {settings ? (
          <>
            <AIKeyRow
              name="Gemini"
              role={tr("Google. Rapide et généreux pour écrire de longs passages.", "Google. Fast and generous for long passages.", "Google. Быстрый и щедрый для длинных текстов.")}
              helpUrl="https://aistudio.google.com/apikey"
              helpLabel={tr("Obtenir une clé dans Google AI Studio", "Get a key in Google AI Studio", "Получить ключ в Google AI Studio")}
              settings={settings.gemini}
              onSave={(key) => save({ gemini: { key } }, tr("Clé Gemini enregistrée", "Gemini key saved", "Ключ Gemini сохранён"))}
              onRemove={() => void removeKey("gemini")}
            />
            <AIKeyRow
              name="Groq"
              role={tr("Très rapide. Utilisé en secours quand Gemini ne répond pas.", "Very fast. Used as a fallback when Gemini does not answer.", "Очень быстрый. Резерв, когда Gemini не отвечает.")}
              helpUrl="https://console.groq.com/keys"
              helpLabel={tr("Obtenir une clé dans la console Groq", "Get a key in the Groq console", "Получить ключ в консоли Groq")}
              settings={settings.groq}
              onSave={(key) => save({ groq: { key } }, tr("Clé Groq enregistrée", "Groq key saved", "Ключ Groq сохранён"))}
              onRemove={() => void removeKey("groq")}
            />
            <AIKeyRow
              name="Mistral"
              role={tr("Modèles de rédaction et de raisonnement de Mistral AI.", "Mistral AI writing and reasoning models.", "Модели Mistral AI для письма и рассуждений.")}
              helpUrl="https://console.mistral.ai/api-keys/"
              helpLabel={tr("Obtenir une clé Mistral", "Get a Mistral key", "Получить ключ Mistral")}
              settings={settings.mistral}
              onSave={(key) => save({ mistral: { key } }, tr("Clé Mistral enregistrée", "Mistral key saved", "Ключ Mistral сохранён"))}
              onRemove={() => void removeKey("mistral")}
            />
            <AIKeyRow
              name="OpenRouter"
              role={tr("Une clé pour sélectionner de nombreux modèles de différents fournisseurs.", "One key to choose from many models by different providers.", "Один ключ для выбора множества моделей разных поставщиков.")}
              helpUrl="https://openrouter.ai/keys"
              helpLabel={tr("Obtenir une clé OpenRouter", "Get an OpenRouter key", "Получить ключ OpenRouter")}
              settings={settings.openrouter}
              onSave={(key) => save({ openrouter: { key } }, tr("Clé OpenRouter enregistrée", "OpenRouter key saved", "Ключ OpenRouter сохранён"))}
              onRemove={() => void removeKey("openrouter")}
            />
            <AIKeyRow
              name="NVIDIA NIM"
              role={tr("Accès aux modèles hébergés par NVIDIA via son API NIM.", "Access NVIDIA-hosted models through the NIM API.", "Доступ к моделям NVIDIA через API NIM.")}
              helpUrl="https://build.nvidia.com/"
              helpLabel={tr("Obtenir une clé NVIDIA", "Get an NVIDIA key", "Получить ключ NVIDIA")}
              settings={settings.nvidia}
              onSave={(key) => save({ nvidia: { key } }, tr("Clé NVIDIA NIM enregistrée", "NVIDIA NIM key saved", "Ключ NVIDIA NIM сохранён"))}
              onRemove={() => void removeKey("nvidia")}
            />
            <SettingsRow
              label={tr("Fournisseur", "Provider", "Провайдер")}
              description={settings.provider === "auto"
                ? tr("Utilise les fournisseurs configurés dans l'ordre de secours.", "Uses configured providers in fallback order.", "Использует настроенных поставщиков в порядке резервирования.")
                : tr("Uniquement " + ({ gemini: "Gemini", groq: "Groq", mistral: "Mistral", openrouter: "OpenRouter", nvidia: "NVIDIA NIM" } as const)[settings.provider] + ".", ({ gemini: "Gemini", groq: "Groq", mistral: "Mistral", openrouter: "OpenRouter", nvidia: "NVIDIA NIM" } as const)[settings.provider] + " only.", "Только " + ({ gemini: "Gemini", groq: "Groq", mistral: "Mistral", openrouter: "OpenRouter", nvidia: "NVIDIA NIM" } as const)[settings.provider] + ".")}
            >
              <Segmented<AIProviderPreference>
                label={tr("Fournisseur", "Provider", "Провайдер")}
                size="sm"
                value={settings.provider}
                onChange={(provider) => void save({ provider }, tr("Fournisseur enregistré", "Provider saved", "Провайдер сохранён"))}
                options={[
                  { value: "auto", label: tr("Automatique", "Automatic", "Авто") },
                  { value: "gemini", label: "Gemini" },
                  { value: "groq", label: "Groq" },
                  { value: "mistral", label: "Mistral" },
                  { value: "openrouter", label: "OpenRouter" },
                  { value: "nvidia", label: "NVIDIA NIM" },
                ]}
              />
            </SettingsRow>
            <SettingsRow
              label={tr("Consommation", "Consumption", "Расход")}
              description={settings.budget === "eco"
                ? tr("Économe : chaque demande envoie le strict nécessaire du roman. Recommandé pour les offres gratuites.", "Frugal: each request sends only what it needs from the novel. Recommended for free plans.", "Экономно: каждый запрос отправляет только необходимое. Рекомендуется для бесплатных тарифов.")
                : settings.budget === "standard"
                  ? tr("Équilibrée : plus de contexte par demande, donc plus de jetons dépensés.", "Balanced: more context per request, so more tokens spent.", "Сбалансированно: больше контекста в запросе, значит больше токенов.")
                  : tr("Maximale : pour les offres payantes aux quotas larges.", "Maximum: for paid plans with large quotas.", "Максимум: для платных тарифов с большими квотами.")}
            >
              <Segmented<AISettingsResponse["budget"]>
                label={tr("Consommation", "Consumption", "Расход")}
                size="sm"
                value={settings.budget}
                onChange={(budget) => void save({ budget }, tr("Consommation enregistrée", "Consumption saved", "Расход сохранён"))}
                options={[
                  { value: "eco", label: tr("Économe", "Frugal", "Экономно") },
                  { value: "standard", label: tr("Équilibrée", "Balanced", "Баланс") },
                  { value: "large", label: tr("Maximale", "Maximum", "Максимум") },
                ]}
              />
            </SettingsRow>
            <SettingsRow
              label={tr("Aujourd'hui", "Today", "Сегодня")}
              description={(["Gemini", "Groq", "Mistral", "OpenRouter", "NVIDIA NIM"] as const).map((name) => {
                const entry = settings.usage.providers[name];
                const hold = settings.usage.onHold[name];
                const spent = entry
                  ? tr(
                    `${entry.attempts ?? entry.requests} tentative${(entry.attempts ?? entry.requests) > 1 ? "s" : ""} (${entry.requests} réussie${entry.requests > 1 ? "s" : ""}, ${entry.failed ?? 0} échec${(entry.failed ?? 0) > 1 ? "s" : ""}), environ ${(entry.inputTokens + entry.outputTokens).toLocaleString("fr-FR")} jetons`,
                    `${entry.attempts ?? entry.requests} attempt${(entry.attempts ?? entry.requests) > 1 ? "s" : ""} (${entry.requests} succeeded, ${entry.failed ?? 0} failed), about ${(entry.inputTokens + entry.outputTokens).toLocaleString("en-US")} tokens`,
                    `попыток: ${entry.attempts ?? entry.requests} (${entry.requests} успешных, ${entry.failed ?? 0} ошибок), около ${(entry.inputTokens + entry.outputTokens).toLocaleString("ru-RU")} токенов`,
                  )
                  : tr("aucune demande", "no request", "нет запросов");
                const paused = hold ? tr(` (quota atteint, repris dans ${Math.ceil(hold / 60)} min)`, ` (quota reached, resumes in ${Math.ceil(hold / 60)} min)`, ` (квота исчерпана, возобновится через ${Math.ceil(hold / 60)} мин)`) : "";
                return `${name} : ${spent}${paused}`;
              }).join(" · ")}
            >
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void load()}>{tr("Actualiser", "Refresh", "Обновить")}</button>
            </SettingsRow>
            <SettingsBlock>
              <div className="row row-between row-wrap">
                <div className={styles.rowText}>
                  <span className={styles.rowLabel}>{tr("Connexion", "Connection", "Соединение")}</span>
                  <span className={styles.rowDescription}>{tr("Envoie une vraie requête au fournisseur sélectionné : ce test consomme du quota.", "Sends a real request to the selected provider and consumes quota.", "Отправляет реальный запрос выбранному провайдеру и расходует квоту.")}</span>
                </div>
                <div className="row row-wrap">
                  <select className="input" aria-label={tr("Fournisseur à tester", "Provider to test", "Провайдер для проверки")} value={testProvider} onChange={(event) => { setTestProvider(event.target.value as ProviderId); setHealth(null); }} style={{ width: "auto", minWidth: "150px" }}>
                    <option value="gemini">Gemini</option><option value="groq">Groq</option><option value="mistral">Mistral</option><option value="openrouter">OpenRouter</option><option value="nvidia">NVIDIA NIM</option>
                  </select>
                <button type="button" className="btn btn-secondary" onClick={() => void testConnection()} disabled={testing}>
                  {testing && <Spinner size={15} />}
                  {testing ? tr("Test en cours…", "Testing…", "Проверка…") : tr("Tester la connexion", "Test the connection", "Проверить соединение")}
                </button>
                </div>
              </div>
              <div aria-live="polite">
                {testError && <p className={styles.error}>{tr("Le test n'a pas pu être lancé. Vérifiez qu'Atelier Roman est toujours ouvert.", "The test could not run. Check that Atelier Roman is still running.", "Не удалось запустить проверку. Убедитесь, что Atelier Roman запущен.")}</p>}
                {health && (
                  <div className={styles.health}>
                    {health.providers.map((item) => {
                      const state = healthText(item);
                      return (
                        <div key={item.provider} className={styles.healthRow}>
                          <span className={`dot ${state.tone}`} aria-hidden="true" />
                          <span><strong>{item.provider}</strong> — {state.text}{item.detail && <small className="caption" style={{ display: "block" }}>{item.detail}</small>}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </SettingsBlock>
            <details className={styles.disclosure}>
              <summary><ChevronRight size={15} aria-hidden="true" />{tr("Avancé", "Advanced", "Дополнительно")}</summary>
              <div className={styles.disclosureBody}>
                <p className="caption">{tr("Le nom exact du modèle utilisé par chaque fournisseur. Laissez vide pour revenir au modèle recommandé.", "The exact model name used by each provider. Leave empty to go back to the recommended model.", "Точное имя модели каждого провайдера. Оставьте пустым, чтобы вернуть рекомендуемую.")}</p>
                <div className="form-grid">
                  <label className="field">
                    <span className="field-label">{tr("Modèle Gemini", "Gemini model", "Модель Gemini")}</span>
                    <input className="input" value={models.gemini} spellCheck={false} onChange={(event) => setModels((current) => ({ ...current, gemini: event.target.value }))} onBlur={() => saveModel("gemini")} />
                  </label>
                  <label className="field">
                    <span className="field-label">{tr("Modèle Groq", "Groq model", "Модель Groq")}</span>
                    <input className="input" value={models.groq} spellCheck={false} onChange={(event) => setModels((current) => ({ ...current, groq: event.target.value }))} onBlur={() => saveModel("groq")} />
                  </label>
                  <label className="field">
                    <span className="field-label">{tr("Modèle Mistral", "Mistral model", "Модель Mistral")}</span>
                    <input className="input" value={models.mistral} spellCheck={false} onChange={(event) => setModels((current) => ({ ...current, mistral: event.target.value }))} onBlur={() => saveModel("mistral")} />
                  </label>
                  <label className="field">
                    <span className="field-label">{tr("Modèle OpenRouter", "OpenRouter model", "Модель OpenRouter")}</span>
                    <input className="input" value={models.openrouter} spellCheck={false} onChange={(event) => setModels((current) => ({ ...current, openrouter: event.target.value }))} onBlur={() => saveModel("openrouter")} />
                  </label>
                  <label className="field">
                    <span className="field-label">{tr("Modèle NVIDIA NIM", "NVIDIA NIM model", "Модель NVIDIA NIM")}</span>
                    <input className="input" value={models.nvidia} spellCheck={false} onChange={(event) => setModels((current) => ({ ...current, nvidia: event.target.value }))} onBlur={() => saveModel("nvidia")} />
                  </label>
                </div>
              </div>
            </details>
          </>
        ) : !loadError ? (
          <SettingsBlock>
            <div className="skeleton skeleton-line" />
            <div className="skeleton skeleton-line" style={{ width: "45%" }} />
          </SettingsBlock>
        ) : null}
      </SettingsGroup>
      <p className={styles.note}>
        <ShieldCheck size={14} aria-hidden="true" />
        <span>{IS_WEB ? tr(
          "Vos clés restent dans ce navigateur, sur cet ordinateur, et ne sont jamais affichées en entier. Le texte du roman n'est envoyé au fournisseur choisi que lorsque vous faites appel à l'IA. Sur un ordinateur partagé, supprimez vos clés en partant.",
          "Your keys stay in this browser, on this computer, and are never shown in full. Your novel's text is only sent to the chosen provider when you call on the AI. On a shared computer, remove your keys when you leave.",
          "Ключи остаются в этом браузере и никогда не показываются целиком. Текст романа отправляется провайдеру только при обращении к ИИ. На общем компьютере удаляйте ключи, уходя.",
        ) : tr(
          "Vos clés restent sur cet ordinateur et ne sont jamais affichées en entier. Le texte du roman n'est envoyé au fournisseur choisi que lorsque vous faites appel à l'IA.",
          "Your keys stay on this computer and are never shown in full. Your novel's text is only sent to the chosen provider when you call on the AI.",
          "Ключи остаются на этом компьютере и никогда не показываются целиком. Текст романа отправляется провайдеру только когда вы обращаетесь к ИИ.",
        )}</span>
      </p>

      <SettingsGroup>
        <SettingsRow
          label={tr("Mémoire du roman", "Novel memory", "Память романа")}
          labelFor="auto-memory"
          description={tr(
            "En arrière-plan, l'IA résume les scènes et consomme des requêtes supplémentaires. Désactivée par défaut pour préserver votre quota.",
            "In the background, the AI summarizes scenes and consumes additional requests. Off by default to preserve your quota.",
            "В фоне ИИ пересказывает сцены и расходует дополнительные запросы. По умолчанию отключено для экономии квоты.",
          )}
        >
          <span className="switch">
            <input id="auto-memory" type="checkbox" role="switch" checked={memory} onChange={(event) => toggleMemory(event.target.checked)} />
          </span>
        </SettingsRow>
      </SettingsGroup>
    </SettingsSection>
  );
}
