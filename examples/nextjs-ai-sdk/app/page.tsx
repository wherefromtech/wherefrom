"use client";

import { useChat } from "@ai-sdk/react";
import { ProvenanceText } from "@wherefromtech/react";
import { type FormEvent, useState } from "react";
import { DOCS } from "@/lib/docs";
import type { ChatMessage } from "@/lib/message";

const SUGGESTIONS = [
  "How does Tidewater encrypt my backups?",
  "Can I get my data back if I forget the password?",
  "Which snapshots does pruning keep? Answer as a table.",
];

export default function Page() {
  const [input, setInput] = useState("");
  const { messages, sendMessage, status, error } = useChat<ChatMessage>();
  const busy = status === "submitted" || status === "streaming";

  const ask = (text: string) => {
    if (!text.trim() || busy) return;
    sendMessage({ text });
    setInput("");
  };

  return (
    <main className="page">
      <h1>Ask the Tidewater docs</h1>
      <p className="lead">
        The answer streams in as usual. When it's complete, every sentence shows where it comes
        from.
      </p>

      {messages.map((message) =>
        message.role === "user" ? (
          <p key={message.id} className="question">
            {textOf(message)}
          </p>
        ) : (
          <Answer key={message.id} message={message} />
        ),
      )}
      {error ? (
        <p className="error" role="alert">
          Something went wrong. Check the server's output and your key.
        </p>
      ) : null}

      <form
        className="ask"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          ask(input);
        }}
      >
        <label htmlFor="q" className="visually-hidden">
          Your question
        </label>
        <input
          id="q"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Ask something about Tidewater"
          autoComplete="off"
        />
        <button type="submit" disabled={busy}>
          Ask
        </button>
      </form>
      <div className="suggestions">
        {SUGGESTIONS.map((s) => (
          <button key={s} type="button" onClick={() => ask(s)} disabled={busy}>
            {s}
          </button>
        ))}
      </div>
    </main>
  );
}

/** One component for all three stages: streaming, being checked, labelled. */
function Answer({ message }: { message: ChatMessage }) {
  const provenance = message.parts.find((part) => part.type === "data-provenance")?.data;
  return (
    <section className="answer">
      <ProvenanceText
        answer={textOf(message)}
        result={provenance?.result}
        checking={!!provenance && !provenance.result && !provenance.error}
        sources={DOCS}
        headingLevel={2}
      />
      {provenance?.error ? <p className="muted">{provenance.error}</p> : null}
    </section>
  );
}

const textOf = (message: ChatMessage) =>
  message.parts.map((part) => (part.type === "text" ? part.text : "")).join("");
