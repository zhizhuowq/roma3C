export type Message = {
  role: 'user' | 'assistant' | 'system';
  content: string;
};

const safeJsonStringify = (obj: any) => {
  const cache = new Set();
  return JSON.stringify(obj, (key, value) => {
    if (typeof value === 'object' && value !== null) {
      if (cache.has(value)) return;
      cache.add(value);
    }
    return value;
  }, 2);
};

import { getApiBaseUrl } from './apiConfig';

// Client-side helper to call the backend AI proxy
export async function* runAIStream(messages: Message[]) {
  try {
    const apiBase = getApiBaseUrl();
    const response = await fetch(`${apiBase}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages })
    });

    if (!response.ok) {
      let errorMessage = "AI Request failed";
      try {
        const error = await response.json();
        errorMessage = error.error || errorMessage;
      } catch (e) {
        try {
          const text = await response.text();
          if (text) errorMessage = text;
        } catch {}
      }
      throw new Error(errorMessage);
    }

    const reader = response.body?.getReader();
    if (!reader) throw new Error("No response body");

    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        if (line.startsWith("data: ")) {
          const data = line.slice(6).trim();
          if (data === "[DONE]") return;
      try {
        const parsed = JSON.parse(data);
        if (parsed.error) {
          const msg = typeof parsed.error === 'object' ? JSON.stringify(parsed.error) : String(parsed.error);
          throw new Error(msg);
        }
        if (parsed.content) yield parsed.content;
      } catch (e: any) {
        if (e.message && !e.message.includes("JSON")) {
          // This is a re-thrown error from line 62, just re-throw it
          throw e;
        }
        console.error("Failed to parse SSE data", e, "Raw data:", data);
      }
        }
      }
    }
  } catch (error: any) {
    console.error("AI Service Error:", error);
    yield `AI 服务调用失败: ${error.message || '未知错误'}`;
  }
}

export { safeJsonStringify };
