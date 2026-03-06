import React from "react";
import { Loader2, Code } from "lucide-react";
import { ChatBox } from "./ChatBox";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { vscDarkPlus } from "react-syntax-highlighter/dist/esm/styles/prism";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface NodeDetailProps {
  selectedNode: any;
  messages: any[];
  loading: boolean;
  nodeViewMode: 'logic' | 'json';
  setNodeViewMode: (mode: 'logic' | 'json') => void;
  onRunAnalysis: (customPrompt?: string) => void;
  onDownload: () => void;
  showInternalAnalysisButton?: boolean;
}

export const NodeDetail: React.FC<NodeDetailProps> = ({
  selectedNode,
  messages,
  loading,
  nodeViewMode,
  setNodeViewMode,
  onRunAnalysis,
  onDownload,
  showInternalAnalysisButton = true
}) => {
  const [splitRatio, setSplitRatio] = React.useState(50);
  const [isResizingState, setIsResizingState] = React.useState(false);
  const isResizing = React.useRef(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing.current) return;
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const newRatio = ((e.clientX - rect.left) / rect.width) * 100;
      if (newRatio > 20 && newRatio < 80) {
        setSplitRatio(newRatio);
      }
    };
    const handleMouseUp = () => {
      isResizing.current = false;
      setIsResizingState(false);
      document.body.style.cursor = 'default';
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  if (!selectedNode) return null;

  return (
    <div ref={containerRef} className="h-full flex flex-col gap-6">
      <div className="mac-card p-5 flex-shrink-0">
        <div className="flex items-start justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-3 mb-2">
              <span className="px-2 py-0.5 bg-amber-50 text-amber-600 rounded text-[10px] font-bold uppercase">Node</span>
              <span className="text-xs text-gray-400 font-mono">{selectedNode.node.type}</span>
            </div>
            <h2 className="text-xl font-bold truncate">{selectedNode.node.property_map?.info?.label}</h2>
            <p className="text-xs text-gray-500 mt-1">
              所属任务: <span className="font-semibold text-indigo-600">{selectedNode.taskName}</span>
            </p>
          </div>
          
          {showInternalAnalysisButton && (
            <button
              onClick={() => onRunAnalysis()}
              disabled={loading}
              className="mac-button-primary flex items-center gap-2 text-xs py-1.5 ml-4"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Code className="w-3.5 h-3.5" />}
              分析节点
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-8 mt-4 pt-4 border-t border-black/5">
          <div className="space-y-1">
            <span className="text-[8px] font-bold text-gray-400 uppercase tracking-widest">节点 ID</span>
            <p className="text-[10px] font-mono bg-gray-50 px-2 py-1 rounded border border-black/5 truncate">{selectedNode.node.instance_id}</p>
          </div>
          <div className="space-y-1">
            <span className="text-[8px] font-bold text-gray-400 uppercase tracking-widest">上游节点</span>
            <div className="flex flex-wrap gap-1">
              {selectedNode.upstream.length > 0 ? selectedNode.upstream.slice(0, 3).map((u: string) => (
                <span key={u} className="px-1.5 py-0.5 bg-gray-50 text-gray-500 rounded text-[9px] border border-black/5 truncate max-w-[80px]">{u}</span>
              )) : <span className="text-[9px] text-gray-400 italic">无</span>}
              {selectedNode.upstream.length > 3 && <span className="text-[9px] text-gray-400">+{selectedNode.upstream.length - 3}</span>}
            </div>
          </div>
          <div className="space-y-1">
            <span className="text-[8px] font-bold text-gray-400 uppercase tracking-widest">下游节点</span>
            <div className="flex flex-wrap gap-1">
              {selectedNode.downstream.length > 0 ? selectedNode.downstream.slice(0, 3).map((d: string) => (
                <span key={d} className="px-1.5 py-0.5 bg-gray-50 text-gray-500 rounded text-[9px] border border-black/5 truncate max-w-[80px]">{d}</span>
              )) : <span className="text-[9px] text-gray-400 italic">无</span>}
              {selectedNode.downstream.length > 3 && <span className="text-[9px] text-gray-400">+{selectedNode.downstream.length - 3}</span>}
            </div>
          </div>
        </div>
      </div>

      <div className="flex-1 flex gap-0 min-h-0 relative">
        {/* Resizing Overlay */}
        {isResizingState && (
          <div className="absolute inset-0 z-50 cursor-col-resize bg-transparent" />
        )}
        <div 
          className="flex flex-col min-h-0"
          style={{ width: `${splitRatio}%`, flexShrink: 0 }}
        >
          <div className="flex items-center justify-between px-1 mb-2">
            <h3 className="text-[10px] font-bold uppercase tracking-widest text-gray-400">节点配置</h3>
            <div className="flex bg-black/5 p-0.5 rounded-lg">
              <button
                onClick={() => setNodeViewMode('logic')}
                className={cn("px-3 py-1 text-[9px] font-bold rounded-md transition-all", nodeViewMode === 'logic' ? "bg-white shadow-sm text-indigo-600" : "text-gray-500")}
              >
                逻辑
              </button>
              <button
                onClick={() => setNodeViewMode('json')}
                className={cn("px-3 py-1 text-[9px] font-bold rounded-md transition-all", nodeViewMode === 'json' ? "bg-white shadow-sm text-indigo-600" : "text-gray-500")}
              >
                JSON
              </button>
            </div>
          </div>
          <div className="mac-card flex-1 overflow-y-auto p-6">
            {nodeViewMode === 'logic' ? (
              <div className="space-y-6">
                <div className="flex items-center gap-4">
                  <div className="bg-indigo-50 px-4 py-3 rounded-2xl border border-indigo-100">
                    <span className="text-[9px] text-indigo-400 font-bold uppercase block mb-1">执行顺序</span>
                    <span className="text-xl font-mono font-bold text-indigo-700">{selectedNode.node.order ?? 'N/A'}</span>
                  </div>
                  <div className="bg-gray-50 px-4 py-3 rounded-2xl border border-black/5 flex-1">
                    <span className="text-[9px] text-gray-400 font-bold uppercase block mb-1">节点类型</span>
                    <span className="text-xs font-semibold">{selectedNode.node.type}</span>
                  </div>
                </div>

                {selectedNode.node.property_map?.compute?.sql && (
                  <div className="space-y-2">
                    <span className="text-[9px] font-bold text-gray-400 uppercase tracking-widest">SQL 语句</span>
                    <div className="rounded-xl overflow-hidden border border-black/5">
                      <SyntaxHighlighter style={vscDarkPlus} language="sql" className="!m-0 text-[11px]" customStyle={{ padding: '1.25rem' }}>
                        {selectedNode.node.property_map.compute.sql}
                      </SyntaxHighlighter>
                    </div>
                  </div>
                )}

                {selectedNode.node.property_map?.output && (
                  <div className="bg-gray-50/50 p-5 rounded-2xl border border-black/5 space-y-4">
                    <span className="text-[9px] font-bold text-gray-400 uppercase tracking-widest">输出配置</span>
                    <div className="grid grid-cols-2 gap-6">
                      <div className="space-y-1">
                        <span className="text-[8px] text-gray-400 font-bold uppercase">目标表</span>
                        <p className="text-[11px] font-mono text-indigo-600 break-all">{selectedNode.node.property_map.output.targetTable || '无'}</p>
                      </div>
                      <div className="space-y-1">
                        <span className="text-[8px] text-gray-400 font-bold uppercase">写入模式</span>
                        <p className="text-[11px] font-medium">{selectedNode.node.property_map.output.writeMode || '无'}</p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <SyntaxHighlighter style={vscDarkPlus} language="json" className="rounded-xl text-[10px]">
                {JSON.stringify(selectedNode.node, null, 2)}
              </SyntaxHighlighter>
            )}
          </div>
        </div>

        {/* Resizer Divider */}
        <div 
          className="w-1.5 hover:w-2 bg-transparent hover:bg-indigo-500/20 cursor-col-resize flex items-center justify-center transition-all group mx-1 z-40"
          onMouseDown={(e) => {
            e.preventDefault();
            isResizing.current = true;
            setIsResizingState(true);
            document.body.style.cursor = 'col-resize';
          }}
        >
          <div className="w-0.5 h-8 bg-black/5 rounded-full group-hover:bg-indigo-500/40" />
        </div>

        <div className="flex flex-col min-h-0 flex-1">
          <ChatBox
            messages={messages}
            onSendMessage={onRunAnalysis}
            isLoading={loading}
            title="AI 逻辑解析"
            onDownload={onDownload}
            placeholder="追问或输入自定义分析要求..."
          />
        </div>
      </div>
    </div>
  );
};
