import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import fs from "fs";
import yaml from "yaml";
import "dotenv/config";
import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";

// AI Provider Logic (Server-side)
type Message = {
  role: 'user' | 'assistant' | 'system';
  content: string;
};

interface AIProvider {
  generateContentStream(messages: Message[]): AsyncGenerator<string>;
}

class GeminiProvider implements AIProvider {
  private ai: any;
  private model: string;
  constructor(apiKey: string, model: string) {
    this.ai = new GoogleGenAI({ apiKey });
    this.model = model || "gemini-3.1-pro-preview";
  }
  async *generateContentStream(messages: Message[]): AsyncGenerator<string> {
    const systemInstruction = messages.find(m => m.role === 'system')?.content;
    const chatHistory = messages
      .filter(m => m.role !== 'system')
      .slice(0, -1)
      .map(m => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: m.content }]
      }));
    const lastMessage = messages[messages.length - 1].content;
    const chat = this.ai.chats.create({
      model: this.model,
      history: chatHistory,
      config: systemInstruction ? { systemInstruction } : undefined
    });
    const result = await chat.sendMessageStream({ message: lastMessage });
    for await (const chunk of result) {
      if (chunk.text) yield chunk.text;
    }
  }
}

class OpenAICompatibleProvider implements AIProvider {
  private client: OpenAI;
  private model: string;
  constructor(apiKey: string, model: string, baseURL?: string) {
    this.client = new OpenAI({ apiKey, baseURL });
    this.model = model;
  }
  async *generateContentStream(messages: Message[]): AsyncGenerator<string> {
    const stream = await this.client.chat.completions.create({
      model: this.model,
      messages: messages as any,
      stream: true,
    });
    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content || "";
      if (content) yield content;
    }
  }
}

class AnthropicProvider implements AIProvider {
  private client: Anthropic;
  private model: string;
  constructor(apiKey: string, model: string) {
    this.client = new Anthropic({ apiKey });
    this.model = model || "claude-3-5-sonnet-20240620";
  }
  async *generateContentStream(messages: Message[]): AsyncGenerator<string> {
    const system = messages.find(m => m.role === 'system')?.content;
    const anthropicMessages = messages
      .filter(m => m.role !== 'system')
      .map(m => ({
        role: m.role === 'user' ? 'user' as const : 'assistant' as const,
        content: m.content
      }));
    const stream = await this.client.messages.create({
      model: this.model,
      system,
      messages: anthropicMessages,
      max_tokens: 4096,
      stream: true,
    });
    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        yield event.delta.text;
      }
    }
  }
}

function getAIProvider(): AIProvider {
  const providerType = (process.env.AI_PROVIDER || 'gemini').toLowerCase();
  const model = process.env.AI_MODEL || "";
  const baseURL = process.env.AI_BASE_URL || "";

  const isPlaceholder = (key: string | undefined) => 
    !key || key === "" || key.includes("MY_API_KEY") || key.includes("TODO") || key.includes("YOUR_API_KEY");

  let apiKey = "";
  if (providerType === 'gemini') {
    // For gemini, prioritize GEMINI_API_KEY which is injected by AI Studio
    apiKey = !isPlaceholder(process.env.GEMINI_API_KEY) 
      ? process.env.GEMINI_API_KEY! 
      : (!isPlaceholder(process.env.API_KEY) ? process.env.API_KEY! : (process.env.AI_API_KEY || ""));
  } else {
    // For others, prioritize AI_API_KEY
    apiKey = !isPlaceholder(process.env.AI_API_KEY)
      ? process.env.AI_API_KEY!
      : (!isPlaceholder(process.env.GEMINI_API_KEY) ? process.env.GEMINI_API_KEY! : (process.env.API_KEY || ""));
  }

  switch (providerType) {
    case 'openai':
      return new OpenAICompatibleProvider(apiKey, model || "gpt-4o", baseURL || undefined);
    case 'anthropic':
      return new AnthropicProvider(apiKey, model || "claude-3-5-sonnet-20240620");
    case 'zhipu':
      return new OpenAICompatibleProvider(apiKey, model || "glm-4", "https://open.bigmodel.cn/api/paas/v4/");
    case 'ollama':
      return new OpenAICompatibleProvider(apiKey || "ollama", model || "llama3", baseURL || "http://localhost:11434/v1/");
    case 'gemini':
    default:
      return new GeminiProvider(apiKey, model || "gemini-3.1-pro-preview");
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '50mb' }));

  // ETL Data Store (In-memory for this demo)
  let etlTasks: any[] = [];
  let analysisResults: Record<string, any> = {};

  // Ensure data directory exists
  const dataDir = path.resolve(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  // Load sample data if exists
  const samplePath = path.resolve(dataDir, "etl_tasks.json");
  const analysisPath = path.resolve(dataDir, "analysis_results.json");

  // Fallback to root for initial migration if they exist there
  const oldSamplePath = path.resolve(process.cwd(), "etl_tasks.json");
  const oldAnalysisPath = path.resolve(process.cwd(), "analysis_results.json");

  if (!fs.existsSync(samplePath) && fs.existsSync(oldSamplePath)) {
    fs.copyFileSync(oldSamplePath, samplePath);
  }
  if (!fs.existsSync(analysisPath) && fs.existsSync(oldAnalysisPath)) {
    fs.copyFileSync(oldAnalysisPath, analysisPath);
  }

  if (fs.existsSync(samplePath)) {
    try {
      const content = fs.readFileSync(samplePath, "utf-8");
      etlTasks = JSON.parse(content);
      console.log(`Loaded ${etlTasks.length} tasks from sample file.`);
    } catch (e) {
      console.error("Failed to load sample ETL data:", e);
    }
  }

  if (fs.existsSync(analysisPath)) {
    try {
      const content = fs.readFileSync(analysisPath, "utf-8");
      analysisResults = JSON.parse(content);
      console.log(`Loaded analysis results from file.`);
    } catch (e) {
      console.error("Failed to load analysis results:", e);
    }
  }

  // API Routes
  app.get("/api/analysis", (req, res) => {
    const { taskId, nodeId } = req.query;
    const key = nodeId ? `${taskId}_${nodeId}` : `${taskId}`;
    res.json({ messages: analysisResults[key] || [] });
  });

  app.post("/api/analysis", (req, res) => {
    const { taskId, nodeId, messages } = req.body;
    const key = nodeId ? `${taskId}_${nodeId}` : `${taskId}`;
    analysisResults[key] = messages;
    
    // Persist to file
    try {
      fs.writeFileSync(analysisPath, JSON.stringify(analysisResults, null, 2));
    } catch (e) {
      console.error("Failed to save analysis results:", e);
    }
    
    res.json({ success: true });
  });

  // API Routes
  app.get("/api/search", (req, res) => {
    const { query, type, isRegex } = req.query;
    const q = (query as string) || "";
    const mode = type as string; // 'task' or 'node'
    const useRegex = isRegex === 'true';

    let regex: RegExp | null = null;
    if (useRegex) {
      try {
        regex = new RegExp(q, 'i');
      } catch (e) {
        return res.status(400).json({ error: "Invalid regex pattern" });
      }
    }

    const matches = (val: any) => {
      if (val === null || val === undefined) return false;
      const text = String(val);
      if (useRegex && regex) return regex.test(text);
      return text.toLowerCase().includes(q.toLowerCase());
    };

    if (mode === 'node') {
      const results: any[] = [];
      etlTasks.forEach(task => {
        const snapMap = task.taskDetail?.detail?.snap_map || {};
        const linkMap = task.taskDetail?.detail?.link_map || {};
        
        Object.values(snapMap).forEach((node: any) => {
          const nodeId = node.instance_id || "";
          const props = node.property_map || {};
          const info = props.info || {};
          const compute = props.compute || {};
          const output = props.output || {};
          
          const matchFound = 
            matches(nodeId) || 
            matches(node.type) ||
            Object.values(info).some(v => matches(v)) ||
            Object.values(compute).some(v => matches(v)) ||
            Object.values(output).some(v => matches(v));

          if (matchFound) {
            // Find upstream/downstream
            const upstream = Object.values(linkMap)
              .filter((l: any) => l.dst_id === nodeId)
              .map((l: any) => snapMap[l.src_id]?.property_map?.info?.label || l.src_id);
            
            const downstream = Object.values(linkMap)
              .filter((l: any) => l.src_id === nodeId)
              .map((l: any) => snapMap[l.dst_id]?.property_map?.info?.label || l.dst_id);

            results.push({
              node,
              taskName: task.taskName,
              taskId: task.task?.taskId,
              upstream,
              downstream
            });
          }
        });
      });
      return res.json(results);
    } else {
      // Task search - dynamic traversal
      const results = etlTasks.filter(t => {
        const taskMeta = t.task || {};
        if (matches(t.taskName)) return true;
        return Object.values(taskMeta).some(val => matches(val));
      }).map(t => ({ taskName: t.taskName, taskId: t.task?.taskId }));
      return res.json(results);
    }
  });

  app.get("/api/tasks", (req, res) => {
    const { query } = req.query;
    if (!query) {
      return res.json(etlTasks.map(t => ({ taskName: t.taskName, taskId: t.task?.taskId })));
    }
    const filtered = etlTasks.filter(t => 
      t.taskName.toLowerCase().includes((query as string).toLowerCase())
    );
    res.json(filtered.map(t => ({ taskName: t.taskName, taskId: t.task?.taskId })));
  });

  app.get("/api/tasks/:name", (req, res) => {
    const task = etlTasks.find(t => t.taskName === req.params.name);
    if (!task) return res.status(404).json({ error: "Task not found" });
    res.json(task);
  });

  app.post("/api/ai/chat", async (req, res) => {
    const { messages } = req.body;
    if (!messages || !Array.isArray(messages)) {
      return res.status(400).json({ error: "Invalid messages" });
    }

    try {
      const provider = getAIProvider();
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');

      for await (const chunk of provider.generateContentStream(messages)) {
        res.write(`data: ${JSON.stringify({ content: chunk })}\n\n`);
      }
      res.write('data: [DONE]\n\n');
      res.end();
    } catch (error: any) {
      console.error("AI Error:", error);
      
      let message = "AI Error";
      if (error.message) {
        message = error.message;
        // If it's a JSON string (common with Gemini SDK errors), try to extract the clean message
        try {
          if (typeof message === 'string' && (message.includes('{') || message.includes('ApiError'))) {
            const jsonStart = message.indexOf('{');
            if (jsonStart !== -1) {
              const jsonStr = message.substring(jsonStart);
              const parsed = JSON.parse(jsonStr);
              // Gemini errors can be nested
              let extracted = parsed.error?.message || message;
              if (typeof extracted === 'string' && extracted.startsWith('{')) {
                try {
                  const inner = JSON.parse(extracted);
                  extracted = inner.error?.message || extracted;
                } catch {}
              }
              message = extracted;
            }
          }
        } catch (e) {
          // Fallback to original message if parsing fails
        }
      }

      res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
      res.end();
    }
  });

  app.post("/api/upload", (req, res) => {
    const { files, mode } = req.body; // files: Array<{data: string, type: string}>, mode: 'overwrite' | 'incremental'
    try {
      let newTasks: any[] = [];
      
      // 1. Parse and merge all uploaded files
      for (const file of files) {
        let parsed: any;
        if (file.type === 'yaml' || file.type === 'yml') {
          parsed = yaml.parse(file.data);
        } else {
          parsed = JSON.parse(file.data);
        }
        
        if (Array.isArray(parsed)) {
          newTasks = [...newTasks, ...parsed];
        } else {
          newTasks.push(parsed);
        }
      }

      // 2. Apply upload mode logic
      if (mode === 'incremental') {
        // Merge with existing tasks, deduplicate by taskId
        const taskMap = new Map();
        
        // Add existing tasks to map
        etlTasks.forEach(task => {
          const id = task.task?.taskId || task.taskId;
          if (id) taskMap.set(id, task);
        });
        
        // Add/Overwrite with new tasks
        newTasks.forEach(task => {
          const id = task.task?.taskId || task.taskId;
          if (id) taskMap.set(id, task);
        });
        
        etlTasks = Array.from(taskMap.values());
      } else {
        // Overwrite mode: just use the new tasks (merged from all uploaded files)
        etlTasks = newTasks;
      }

      // 3. Persist to file
      try {
        fs.writeFileSync(samplePath, JSON.stringify(etlTasks, null, 2));
      } catch (e) {
        console.error("Failed to save ETL tasks:", e);
      }

      res.json({ success: true, count: etlTasks.length });
    } catch (e: any) {
      console.error("Upload error:", e);
      res.status(400).json({ error: "Invalid format or processing error: " + e.message });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(process.cwd(), "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.resolve(process.cwd(), "dist/index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
