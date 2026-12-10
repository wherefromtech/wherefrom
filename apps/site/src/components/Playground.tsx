import {
  anthropic,
  labelAnswer,
  type ModelAdapter,
  openaiCompatible,
  type ProvenanceResult,
} from "@wherefromtech/core";
import { ProvenanceText } from "@wherefromtech/react";
import { type FormEvent, useEffect, useRef, useState } from "react";

type ProviderId = "openrouter" | "openai" | "anthropic" | "ollama" | "lmstudio";

const PROVIDERS: Record<
  ProviderId,
  { name: string; baseURL?: string; needsKey: boolean; modelHint: string; note: string }
> = {
  openrouter: {
    name: "OpenRouter",
    baseURL: "https://openrouter.ai/api/v1",
    needsKey: true,
    modelHint: "e.g. openai/gpt-4.1-mini",
    note: "Your key goes straight from this page to OpenRouter.",
  },
  openai: {
    name: "OpenAI",
    baseURL: "https://api.openai.com/v1",
    needsKey: true,
    modelHint: "a model id from your OpenAI account",
    note: "Your key goes straight from this page to OpenAI.",
  },
  anthropic: {
    name: "Anthropic",
    needsKey: true,
    modelHint: "a model id from your Anthropic console",
    note: "Your key goes straight from this page to Anthropic, using its direct browser access header.",
  },
  ollama: {
    name: "Ollama (local)",
    baseURL: "http://localhost:11434/v1",
    needsKey: false,
    modelHint: "e.g. qwen3:8b",
    note: "Runs on your computer. Start Ollama with OLLAMA_ORIGINS=https://wherefrom.tech so the page may call it.",
  },
  lmstudio: {
    name: "LM Studio (local)",
    baseURL: "http://localhost:1234/v1",
    needsKey: false,
    modelHint: "the model id shown in LM Studio",
    note: "Runs on your computer. Turn on CORS in LM Studio's server settings.",
  },
};

type SourceDraft = { id: string; title: string; text: string };

const EXAMPLE = {
  answer:
    "The Bremen plant opened in 2019. It employs 150 people. The company plans to expand in northern Germany. The plant runs on solar power.",
  sources: [
    {
      id: "report",
      title: "Plant report",
      text: "The Bremen plant opened in 2019 with 120 staff. It produces oat drinks for northern Germany.",
    },
    {
      id: "news",
      title: "Press release",
      text: "In 2023 the company announced a second plant near Hamburg.",
    },
  ],
};

function buildModel(provider: ProviderId, model: string, apiKey: string): ModelAdapter {
  if (provider === "anthropic") {
    return anthropic({ apiKey, model, dangerouslyAllowBrowser: true });
  }
  const config = PROVIDERS[provider];
  const local = provider === "ollama" || provider === "lmstudio";
  return openaiCompatible({
    baseURL: config.baseURL as string,
    model,
    ...(apiKey ? { apiKey } : {}),
    ...(local ? { responseFormat: "json_object" as const } : {}),
    ...(provider === "openrouter"
      ? { headers: { "HTTP-Referer": "https://wherefrom.tech", "X-Title": "Wherefrom playground" } }
      : {}),
  });
}

/**
 * Bring-your-own-key playground. Everything runs in the visitor's browser: the key lives only
 * in this component's state, is never stored and is sent only to the provider they pick.
 */
export default function Playground() {
  const [provider, setProvider] = useState<ProviderId>("openrouter");
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [answer, setAnswer] = useState("");
  const [sources, setSources] = useState<SourceDraft[]>([{ id: "source-1", title: "", text: "" }]);
  const [result, setResult] = useState<ProvenanceResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const resultRef = useRef<HTMLElement>(null);
  const resultModel = result?.model;

  // A fresh result fades in sentence by sentence.
  useEffect(() => {
    if (!resultModel) return;
    resultRef.current?.querySelectorAll<HTMLElement>(".wf-claim").forEach((el, i) => {
      el.style.setProperty("--i", String(i));
    });
  }, [resultModel]);

  const config = PROVIDERS[provider];

  const updateSource = (index: number, patch: Partial<SourceDraft>) =>
    setSources((list) => list.map((s, i) => (i === index ? { ...s, ...patch } : s)));

  const loadExample = () => {
    setAnswer(EXAMPLE.answer);
    setSources(EXAMPLE.sources.map((s) => ({ ...s })));
    setResult(null);
  };

  const run = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setResult(null);
    const filled = sources.filter((s) => s.text.trim());
    if (!answer.trim()) return setError("Paste an answer first.");
    if (filled.length === 0) return setError("Add at least one source.");
    if (!model.trim()) return setError("Enter a model id.");
    if (config.needsKey && !apiKey.trim()) return setError(`Enter your ${config.name} API key.`);
    setBusy(true);
    try {
      const labelled = await labelAnswer({
        answer,
        sources: filled.map((s, i) => ({
          id: s.id || `source-${i + 1}`,
          ...(s.title ? { title: s.title } : {}),
          text: s.text,
        })),
        model: buildModel(provider, model.trim(), apiKey.trim()),
      });
      setResult(labelled);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(
        message.includes("Failed to fetch")
          ? `Couldn't reach ${config.name}. Check the model id, your key and, for local servers, the CORS setting.`
          : message,
      );
    } finally {
      setBusy(false);
    }
  };

  const download = () => {
    if (!result) return;
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "wherefrom-result.json";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="pg">
      <form className="pg-form" onSubmit={run}>
        <fieldset className="pg-group">
          <legend className="pg-step">01 · Model</legend>
          <div className="pg-row">
            <div className="field">
              <label htmlFor="pg-provider">Provider</label>
              <select
                id="pg-provider"
                value={provider}
                onChange={(e) => setProvider(e.target.value as ProviderId)}
              >
                {(Object.keys(PROVIDERS) as ProviderId[]).map((id) => (
                  <option key={id} value={id}>
                    {PROVIDERS[id].name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="pg-model">Model</label>
              <input
                id="pg-model"
                value={model}
                placeholder={config.modelHint}
                onChange={(e) => setModel(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          </div>
          {config.needsKey ? (
            <div className="field">
              <label htmlFor="pg-key">API key</label>
              <input
                id="pg-key"
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          ) : null}
          <p className="pg-hint">
            {config.note} Nothing is stored, logged or sent to wherefrom.tech.
          </p>
        </fieldset>

        <fieldset className="pg-group">
          <legend className="pg-step">02 · Answer</legend>
          <div className="field">
            <label htmlFor="pg-answer">AI answer</label>
            <textarea
              id="pg-answer"
              value={answer}
              rows={6}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Paste the answer your assistant gave."
            />
          </div>
        </fieldset>

        <fieldset className="pg-group">
          <legend className="pg-step">03 · Sources</legend>
          {sources.map((source, index) => (
            <div className="pg-source" key={source.id}>
              <label className="pg-source-label" htmlFor={`pg-source-${index}`}>
                Source {index + 1}
              </label>
              <input
                aria-label={`Source ${index + 1} title`}
                value={source.title}
                placeholder="Title (optional)"
                onChange={(e) => updateSource(index, { title: e.target.value })}
              />
              <textarea
                id={`pg-source-${index}`}
                value={source.text}
                rows={5}
                onChange={(e) => updateSource(index, { text: e.target.value })}
                placeholder="Paste the text the answer was built from."
              />
            </div>
          ))}
          {sources.length < 5 ? (
            <button
              className="pg-add"
              type="button"
              onClick={() =>
                setSources((list) => [
                  ...list,
                  { id: `source-${list.length + 1}`, title: "", text: "" },
                ])
              }
            >
              + Add a source
            </button>
          ) : null}
        </fieldset>

        <div className="pg-actions">
          <button className="button" type="submit" disabled={busy}>
            {busy ? "Labelling…" : "Label the answer"}
          </button>
          <button className="button secondary" type="button" onClick={loadExample}>
            Load an example
          </button>
        </div>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
      </form>

      <div className="pg-output" aria-live="polite">
        {result ? (
          <section className="pg-result result" ref={resultRef}>
            <span className="stage-label">04 · Result · {result.model}</span>
            <ProvenanceText
              result={result}
              cardMode="panel"
              reviewer={{ id: "you" }}
              onReview={(_, updated) => setResult(updated)}
              sources={sources.map((s, i) => ({
                id: s.id || `source-${i + 1}`,
                title: s.title || s.id,
              }))}
            />
            <div className="pg-result-foot">
              <button className="button secondary" type="button" onClick={download}>
                Download the result as JSON
              </button>
              <p className="pg-hint">
                Open a sentence to confirm, reject or correct its label. Your reviews go into the
                downloaded JSON and stay in this page only.
              </p>
            </div>
          </section>
        ) : (
          <div className="pg-empty">
            <span className="stage-label">04 · Result</span>
            {busy ? (
              <p className="live-status">
                <span className="live-dot" />
                Checking every sentence against your sources
              </p>
            ) : (
              <>
                <p className="pg-empty-title">Your labelled answer appears here.</p>
                <p className="pg-hint">
                  Fill in the model, the answer and at least one source, or{" "}
                  <button className="pg-link" type="button" onClick={loadExample}>
                    load an example
                  </button>{" "}
                  to see how it works.
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
