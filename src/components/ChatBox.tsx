import React, { useState, useRef, useEffect } from "react";
import { Send, Loader2, User, Bot, Download } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import mermaid from "mermaid";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { vscDarkPlus } from "react-syntax-highlighter/dist/esm/styles/prism";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

const MermaidRenderer: React.FC<{ chart: string }> = ({ chart }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [svg, setSvg] = useState<string>("");

  useEffect(() => {
    const render = async () => {
      if (ref.current && chart) {
        try {
          mermaid.initialize({ startOnLoad: false, theme: 'default' });
          const id = `mermaid-${Math.random().toString(36).substring(2, 9)}`;
          const { svg } = await mermaid.render(id, chart);
          setSvg(svg);
        } catch (e) {
          console.error("Mermaid render error", e);
        }
      }
    };
    render();
  }, [chart]);

  return <div ref={ref} className="mermaid-chart my-4 overflow-x-auto" dangerouslySetInnerHTML={{ __html: svg }} />;
};

interface ChatBoxProps {
  messages: Message[];
  onSendMessage: (message: string) => void;
  isLoading: boolean;
  title: string;
  onDownload: () => void;
  placeholder?: string;
}

export const ChatBox: React.FC<ChatBoxProps> = ({
  messages,
  onSendMessage,
  isLoading,
  title,
  onDownload,
  placeholder = "输入消息..."
}) => {
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;
    onSendMessage(input);
    setInput("");
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center justify-between mb-2 px-1">
        <h3 className="text-[10px] font-bold uppercase tracking-widest text-gray-400">{title}</h3>
        {messages.length > 0 && (
          <button 
            onClick={onDownload}
            className="text-[9px] font-bold text-indigo-600 hover:text-indigo-700 flex items-center gap-1"
          >
            <Download className="w-3 h-3" />
            保存为 MD
          </button>
        )}
      </div>
      
      <div className="mac-card flex-1 flex flex-col min-h-0 overflow-hidden">
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-gray-400">
              <Bot className="w-10 h-10 mb-4 opacity-20" />
              <p className="text-xs">点击上方按钮或在下方输入开始分析</p>
            </div>
          ) : (
            messages.map((msg, idx) => (
              <div key={idx} className={cn(
                "flex gap-3",
                msg.role === 'user' ? "flex-row-reverse" : "flex-row"
              )}>
                <div className={cn(
                  "w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0",
                  msg.role === 'user' ? "bg-indigo-100 text-indigo-600" : "bg-amber-100 text-amber-600"
                )}>
                  {msg.role === 'user' ? <User className="w-3.5 h-3.5" /> : <Bot className="w-3.5 h-3.5" />}
                </div>
                <div className={cn(
                  "max-w-[85%] rounded-2xl px-4 py-2 text-xs leading-relaxed",
                  msg.role === 'user' ? "bg-indigo-600 text-white" : "bg-gray-50 border border-black/5 text-gray-700"
                )}>
                  <div className="prose prose-sm prose-indigo max-w-none dark:prose-invert">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        code({ node, inline, className, children, ...props }: any) {
                          const match = /language-(\w+)/.exec(className || "");
                          const isMermaid = match && match[1] === 'mermaid';
                          
                          if (!inline && isMermaid) {
                            return <MermaidRenderer chart={String(children).replace(/\n$/, "")} />;
                          }

                          return !inline && match ? (
                            <SyntaxHighlighter
                              style={vscDarkPlus}
                              language={match[1]}
                              PreTag="div"
                              className="rounded-xl !my-2 border border-black/10"
                              {...props}
                            >
                              {String(children).replace(/\n$/, "")}
                            </SyntaxHighlighter>
                          ) : (
                            <code className={cn("bg-black/5 px-1 rounded font-mono", className)} {...props}>
                              {children}
                            </code>
                          );
                        },
                      }}
                    >
                      {msg.content}
                    </ReactMarkdown>
                  </div>
                </div>
              </div>
            ))
          )}
          {isLoading && (
            <div className="flex gap-3">
              <div className="w-6 h-6 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center flex-shrink-0">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              </div>
              <div className="bg-gray-50 border border-black/5 rounded-2xl px-4 py-2">
                <div className="flex gap-1">
                  <div className="w-1 h-1 bg-gray-400 rounded-full animate-bounce" />
                  <div className="w-1 h-1 bg-gray-400 rounded-full animate-bounce [animation-delay:0.2s]" />
                  <div className="w-1 h-1 bg-gray-400 rounded-full animate-bounce [animation-delay:0.4s]" />
                </div>
              </div>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="p-3 border-t border-black/5 bg-gray-50/50">
          <div className="relative">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={placeholder}
              disabled={isLoading}
              className="w-full pl-4 pr-10 py-2 bg-white border border-black/5 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500/50 outline-none transition-all disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!input.trim() || isLoading}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all disabled:opacity-30"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
