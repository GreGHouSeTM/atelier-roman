"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AIRequestError, isCancelled, streamAI } from "@/lib/ai-client";
import type { ChatMessage, ChatMessageContext, ChatRequest, ProposalStatus } from "@/lib/chat";
import { getConversation, saveConversation } from "@/lib/storage";
import type { BookProject, Locale } from "@/lib/types";

export type AssistantSelection = { text: string; start: number; end: number };

export type SendInput = {
  content: string;
  context: ChatMessageContext | undefined;
  selection: AssistantSelection | null;
};

export type AssistantState = {
  messages: ChatMessage[];
  loaded: boolean;
  /** Id of the assistant message being written, if any. */
  streamingId: string | null;
  send: (input: SendInput) => void;
  stop: () => void;
  /** Runs again the request that produced a failed or interrupted answer. */
  retry: (messageId: string) => void;
  decide: (messageId: string, decisions: Record<number, ProposalStatus>) => void;
  clear: () => void;
};

function newMessage(role: ChatMessage["role"], content: string, context?: ChatMessageContext): ChatMessage {
  return { id: crypto.randomUUID(), role, content, createdAt: new Date().toISOString(), context };
}

/** History sent to the model: failed empty answers are left out. */
function requestHistory(messages: ChatMessage[]): ChatRequest["messages"] {
  return messages
    .filter((message) => message.content.trim())
    .map((message) => ({ role: message.role, content: message.content }));
}

/**
 * The novel's permanent conversation with the assistant: loading, streaming, persistence.
 * Lives above the panes so that switching scene or closing the panel never interrupts an answer.
 */
export function useAssistant(projectId: string, getProject: () => BookProject, locale: Locale): AssistantState {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const dirtyRef = useRef(false);
  const streamingIdRef = useRef<string | null>(null);

  const commit = useCallback((change: (current: ChatMessage[]) => ChatMessage[]) => {
    const next = change(messagesRef.current);
    messagesRef.current = next;
    dirtyRef.current = true;
    setMessages(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    getConversation(projectId)
      .then((conversation) => {
        if (cancelled) return;
        // Messages sent before the conversation finished loading are kept after the stored ones.
        const next = [...conversation.messages, ...messagesRef.current.filter((message) => !conversation.messages.some((item) => item.id === message.id))];
        messagesRef.current = next;
        setMessages(next);
      })
      .catch(() => undefined)
      .finally(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, [projectId]);

  // Persist once an answer is complete (never chunk by chunk).
  useEffect(() => {
    if (!loaded || streamingId || !dirtyRef.current) return;
    dirtyRef.current = false;
    void saveConversation({ projectId, messages, updatedAt: new Date().toISOString() }).catch(() => { dirtyRef.current = true; });
  }, [loaded, streamingId, messages, projectId]);

  // Leaving the studio while an answer streams: stop it and keep what was received.
  useEffect(() => () => {
    if (!abortRef.current) return;
    abortRef.current.abort();
    const kept = messagesRef.current
      .filter((message) => message.role === "user" || message.content.trim() || message.error)
      .map((message) => (message.role === "assistant" && !message.error && message.id === streamingIdRef.current ? { ...message, error: "AI_CANCELLED" } : message));
    void saveConversation({ projectId, messages: kept, updatedAt: new Date().toISOString() }).catch(() => undefined);
  }, [projectId]);

  const run = useCallback(async (history: ChatMessage[], answer: ChatMessage, selection: AssistantSelection | null) => {
    const controller = new AbortController();
    abortRef.current = controller;
    streamingIdRef.current = answer.id;
    setStreamingId(answer.id);
    const patch = (fields: Partial<ChatMessage>) => commit((current) => current.map((message) => (message.id === answer.id ? { ...message, ...fields } : message)));
    const body: ChatRequest = {
      project: getProject(),
      documentId: answer.context?.documentId ?? null,
      selection,
      messages: requestHistory(history),
      locale,
    };
    try {
      const result = await streamAI("/api/ai/chat", body, { signal: controller.signal, onText: (text) => patch({ content: text }) });
      patch({ content: result.text, error: result.errorCode });
    } catch (error) {
      if (isCancelled(error)) commit((current) => current.filter((message) => message.id !== answer.id));
      else patch({ content: "", error: error instanceof AIRequestError ? error.code : "AI_ERROR" });
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      streamingIdRef.current = null;
      setStreamingId(null);
    }
  }, [commit, getProject, locale]);

  const send = useCallback((input: SendInput) => {
    if (abortRef.current || !input.content.trim()) return;
    const question = newMessage("user", input.content.trim(), input.context);
    const answer = newMessage("assistant", "", input.context);
    const history = [...messagesRef.current, question];
    commit((current) => [...current, question, answer]);
    void run(history, answer, input.selection);
  }, [commit, run]);

  const retry = useCallback((messageId: string) => {
    if (abortRef.current) return;
    const index = messagesRef.current.findIndex((message) => message.id === messageId);
    if (index < 1) return;
    const failed = messagesRef.current[index];
    const history = messagesRef.current.slice(0, index);
    const question = [...history].reverse().find((message) => message.role === "user");
    const answer = newMessage("assistant", "", failed.context);
    commit((current) => [...current.slice(0, index), answer, ...current.slice(index + 1)]);
    const selectionText = question?.context?.selection;
    void run(history, answer, selectionText ? { text: selectionText, start: 0, end: 0 } : null);
  }, [commit, run]);

  const stop = useCallback(() => { abortRef.current?.abort(); }, []);

  const decide = useCallback((messageId: string, decisions: Record<number, ProposalStatus>) => {
    commit((current) => current.map((message) => (message.id === messageId ? { ...message, decisions: { ...message.decisions, ...decisions } } : message)));
  }, [commit]);

  const clear = useCallback(() => {
    abortRef.current?.abort();
    commit(() => []);
  }, [commit]);

  return useMemo(
    () => ({ messages, loaded, streamingId, send, stop, retry, decide, clear }),
    [messages, loaded, streamingId, send, stop, retry, decide, clear],
  );
}
