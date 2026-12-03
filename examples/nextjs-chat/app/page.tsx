"use client";

import { ProvenanceText } from "@wherefromtech/react";
import { type FormEvent, useState } from "react";
import type { AskResponse } from "./api/ask/route";

const SUGGESTIONS = [
  "How does Tidewater encrypt my backups?",
  "Can I get my data back if I forget the password?",
  "Which snapshots does pruning keep?",
];

export default function Page() {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [response, setResponse] = useState<AskResponse | null>(null);
  const [error, setError] = useState("");

  async function ask(q: string) {
    setQuestion(q);
    setBusy(true);
    setError("");
    setResponse(null);
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: q }),
      });
      const data = (await res.json()) as AskResponse & { error?: string };
      if (!res.ok) setError(data.error ?? "Something went wrong.");
      else setResponse(data);
    } catch {
      setError("Couldn't reach the server.");
    } finally {
      setBusy(false);
    }
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (question.trim()) ask(question.trim());
  };

  return (
    <main className="page">
      <h1>Ask the Tidewater docs</h1>
      <p className="lead">
        Every answer shows where each sentence comes from: the docs, a conclusion from them, or the
        model alone.
      </p>

      <form onSubmit={onSubmit} className="ask">
        <label htmlFor="q" className="visually-hidden">
          Your question
        </label>
        <input
          id="q"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask something about Tidewater"
          autoComplete="off"
        />
        <button type="submit" disabled={busy}>
          {busy ? "Thinking…" : "Ask"}
        </button>
      </form>

      <div className="suggestions">
        {SUGGESTIONS.map((s) => (
          <button key={s} type="button" onClick={() => ask(s)} disabled={busy}>
            {s}
          </button>
        ))}
      </div>

      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}

      {response ? (
        <section className="answer" aria-live="polite">
          {response.provenance ? (
            <ProvenanceText
              result={response.provenance}
              sources={response.sources}
              cardMode="panel"
            />
          ) : (
            <>
              <p>{response.answer}</p>
              <p className="muted">Labels are unavailable: {response.error}</p>
            </>
          )}
        </section>
      ) : null}
    </main>
  );
}
