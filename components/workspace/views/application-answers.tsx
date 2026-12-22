"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/glass/button";
import { readApplicationAnswers, type ApplicationAnswerItem, type WorkspaceEntry } from "../types";

export type UpdateApplication = (
  app: WorkspaceEntry,
  patch: { status?: string; data?: Record<string, unknown> },
  confirmed?: boolean
) => Promise<boolean>;

export function ApplicationAnswers({ app, canWrite, onUpdate }: {
  app: WorkspaceEntry;
  canWrite: boolean;
  onUpdate: UpdateApplication;
}) {
  const answers = readApplicationAnswers(app.data);
  const [editing, setEditing] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(items: ApplicationAnswerItem[]) {
    setBusy(true);
    try {
      return await onUpdate(app, {
        data: {
          ...app.data,
          answers: items.map(item => ({ key: item.id, question: item.question, answer: item.answer })),
        },
      });
    } finally {
      setBusy(false);
    }
  }

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite || busy || !question.trim() || !answer.trim()) return;
    if (await save([...answers, { id: crypto.randomUUID(), question: question.trim(), answer: answer.trim() }])) {
      setQuestion("");
      setAnswer("");
      setEditing(false);
    }
  }

  return (
    <div className="grid min-w-0 gap-2">
      {answers.length === 0 ? <p className="text-sm text-glass-label-secondary">Henüz form cevabı eklenmedi.</p> : (
        <dl className="grid min-w-0 gap-2">
          {answers.map(item => (
            <div key={item.id} className="min-w-0 rounded-lg bg-fill px-2.5 py-2 [overflow-wrap:anywhere]">
              <dt className="font-semibold">{item.question}</dt>
              <dd className="mt-1 whitespace-pre-wrap">{item.answer}</dd>
              {canWrite && (
                <Button variant="ghost" size="sm" type="button" disabled={busy}
                  aria-label={`Yanıtı kaldır: ${item.question}`}
                  onClick={() => void save(answers.filter(value => value.id !== item.id))}>
                  Kaldır
                </Button>
              )}
            </div>
          ))}
        </dl>
      )}
      {canWrite && !editing && (
        <Button variant="glass" size="sm" type="button" className="justify-self-start" onClick={() => setEditing(true)}>
          Soru ekle
        </Button>
      )}
      {canWrite && editing && (
        <form onSubmit={add} className="grid min-w-0 gap-2">
          <label className="grid gap-1">
            Form sorusu
            <input className="glass-input" value={question} maxLength={240}
              onChange={e => setQuestion(e.target.value)} required />
          </label>
          <label className="grid gap-1">
            Form yanıtı
            <textarea className="glass-textarea" value={answer} maxLength={4000}
              onChange={e => setAnswer(e.target.value)} required />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button variant="glass" size="sm" type="submit" disabled={busy}>Yanıtı kaydet</Button>
            <Button variant="ghost" size="sm" type="button" onClick={() => setEditing(false)}>Vazgeç</Button>
          </div>
        </form>
      )}
    </div>
  );
}
