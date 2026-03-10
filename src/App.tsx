import React, { useState, useEffect } from "react";
import { Search, FileJson, ArrowRight, Code, FileText, Upload, Database, CheckCircle2, AlertCircle, Loader2, LayoutGrid, GitGraph, X, Download, ChevronDown, PanelLeftClose, PanelLeftOpen, GripVertical } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import ReactMarkdown from "react-markdown";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { vscDarkPlus } from "react-syntax-highlighter/dist/esm/styles/prism";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { analyzeETLTaskStream, analyzeNodeLogicStream, chatWithGeminiStream } from "./services/geminiService";
import { NodeDetail } from "./components/NodeDetail";
import { MermaidFlow } from "./components/MermaidFlow";
import { ChatBox } from "./components/ChatBox";

import { getApiBaseUrl } from "./services/apiConfig";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const apiBase = getApiBaseUrl();

interface TaskSummary {
  taskName: string;
  taskId: number;
}

interface NodeSearchResult {
  node: any;
  taskName: string;
  taskId: number;
  upstream: string[];
  downstream: string[];
}

export default function App() {
  const [tasks, setTasks] = useState<TaskSummary[]>([]);
  const [nodeResults, setNodeResults] = useState<NodeSearchResult[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchMode, setSearchMode] = useState<'task' | 'node'>('task');
  const [isRegex, setIsRegex] = useState(false);
  const [selectedTask, setSelectedTask] = useState<any>(null);
  const [selectedNode, setSelectedNode] = useState<NodeSearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [taskMessages, setTaskMessages] = useState<{role: 'user' | 'assistant', content: string}[]>([]);
  const [nodeMessages, setNodeMessages] = useState<{role: 'user' | 'assistant', content: string}[]>([]);
  const [nodeViewMode, setNodeViewMode] = useState<'logic' | 'json'>('logic');
  const [isUploading, setIsUploading] = useState(false);
  const [taskViewMode, setTaskViewMode] = useState<'list' | 'flow'>('list');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [drawerNode, setDrawerNode] = useState<NodeSearchResult | null>(null);
  const [isFlowExpanded, setIsFlowExpanded] = useState(false);
  const [showTaskPrompts, setShowTaskPrompts] = useState(false);
  const [showNodePrompts, setShowNodePrompts] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [splitRatio, setSplitRatio] = useState(50); // percentage for the left side of the split
  const [isResizingState, setIsResizingState] = useState(false);
  const [uploadMode, setUploadMode] = useState<'overwrite' | 'incremental'>('overwrite');
  const isResizing = React.useRef(false);
  const splitContainerRef = React.useRef<HTMLDivElement>(null);

  const taskQuickPrompts = [
    "分析任务逻辑",
    "生成详细迁移计划",
    "识别潜在性能瓶颈",
    "提供 Spring Batch 实现建议"
  ];

  const nodeQuickPrompts = [
    "分析节点逻辑",
    "解析 SQL 业务规则",
    "生成 Java 实现代码",
    "检查数据质量风险"
  ];

  useEffect(() => {
    if (searchMode === 'task') {
      fetchTasks(searchQuery);
    } else {
      fetchNodes(searchQuery);
    }
  }, [searchMode, isRegex]);

  const fetchTasks = async (query = "") => {
    try {
      const res = await fetch(`${apiBase}/api/search?query=${encodeURIComponent(query)}&type=task&isRegex=${isRegex}`);
      const data = await res.json();
      setTasks(data);
    } catch (e) {
      console.error("Failed to fetch tasks", e);
    }
  };

  const fetchNodes = async (query = "") => {
    if (!query && searchMode === 'node') {
      setNodeResults([]);
      return;
    }
    try {
      const res = await fetch(`${apiBase}/api/search?query=${encodeURIComponent(query)}&type=node&isRegex=${isRegex}`);
      const data = await res.json();
      setNodeResults(data);
    } catch (e) {
      console.error("Failed to fetch nodes", e);
    }
  };

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchQuery(val);
    if (searchMode === 'task') {
      fetchTasks(val);
    } else {
      fetchNodes(val);
    }
  };

  const selectTask = async (name: string) => {
    setLoading(true);
    setTaskMessages([]);
    setSelectedNode(null);
    try {
      const res = await fetch(`${apiBase}/api/tasks/${name}`);
      const data = await res.json();
      setSelectedTask(data);
      
      // Fetch persisted analysis
      const analysisRes = await fetch(`${apiBase}/api/analysis?taskId=${data.task?.taskId || data.taskId}`);
      const analysisData = await analysisRes.json();
      if (analysisData.messages?.length > 0) {
        setTaskMessages(analysisData.messages);
      }
    } catch (e) {
      console.error("Failed to fetch task details", e);
    } finally {
      setLoading(false);
    }
  };

  const selectNode = async (result: NodeSearchResult) => {
    setSelectedNode(result);
    setSelectedTask(null);
    setNodeMessages([]);
    setNodeViewMode('logic');
    
    try {
      // Fetch persisted analysis
      const analysisRes = await fetch(`${apiBase}/api/analysis?taskId=${result.taskId}&nodeId=${result.node.instance_id}`);
      const analysisData = await analysisRes.json();
      if (analysisData.messages?.length > 0) {
        setNodeMessages(analysisData.messages);
      }
    } catch (e) {
      console.error("Failed to fetch node analysis", e);
    }
  };

  const saveAnalysis = async (taskId: string | number, nodeId: string | null, messages: any[]) => {
    try {
      // Clean messages to ensure no circular references or complex objects
      const cleanMessages = messages.map(m => ({
        role: m.role,
        content: String(m.content || "")
      }));

      await fetch(`${apiBase}/api/analysis`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId, nodeId, messages: cleanMessages })
      });
    } catch (e) {
      console.error("Failed to persist analysis", e);
    }
  };

  const runNodeAnalysis = async (customPrompt?: string) => {
    const targetNode = isDrawerOpen ? drawerNode : selectedNode;
    if (!targetNode) return;
    
    setLoading(true);
    let updatedMessages: any[] = [];
    
    // If it's a follow-up question
    if (nodeMessages.length > 0 && customPrompt) {
      const history = nodeMessages.map(m => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: m.content }]
      }));
      
      const newMessages = [...nodeMessages, { role: 'user' as const, content: customPrompt }];
      setNodeMessages(newMessages);
      let assistantMsg = "";
      const assistantMsgObj = { role: 'assistant' as const, content: "" };
      setNodeMessages([...newMessages, assistantMsgObj]);

      try {
        const stream = chatWithGeminiStream(history, customPrompt);
        for await (const chunk of stream) {
          assistantMsg += chunk;
          setNodeMessages(prev => {
            const newMsgs = [...prev];
            newMsgs[newMsgs.length - 1].content = assistantMsg;
            return newMsgs;
          });
        }
        const finalMessages = [...newMessages, { role: 'assistant' as const, content: assistantMsg }];
        await saveAnalysis(targetNode.taskId, targetNode.node.instance_id, finalMessages);
      } catch (e) {
        console.error("Node chat failed", e);
      } finally {
        setLoading(false);
      }
      return;
    }

    // Initial analysis
    const initialMessages = [{ role: 'user' as const, content: customPrompt || "分析该节点逻辑" }];
    setNodeMessages(initialMessages);
    let assistantMsg = "";
    setNodeMessages([...initialMessages, { role: 'assistant' as const, content: "" }]);

    try {
      const stream = analyzeNodeLogicStream(targetNode.node, { taskName: targetNode.taskName }, customPrompt);
      for await (const chunk of stream) {
        assistantMsg += chunk;
        setNodeMessages(prev => {
          const newMsgs = [...prev];
          newMsgs[newMsgs.length - 1].content = assistantMsg;
          return newMsgs;
        });
      }
      const finalMessages = [{ role: 'user' as const, content: customPrompt || "分析该节点逻辑" }, { role: 'assistant' as const, content: assistantMsg }];
      await saveAnalysis(targetNode.taskId, targetNode.node.instance_id, finalMessages);
    } catch (e) {
      console.error("Node analysis failed", e);
    } finally {
      setLoading(false);
    }
  };

  const runTaskAnalysis = async (customPrompt?: string) => {
    if (!selectedTask) return;
    setLoading(true);
    let updatedMessages: any[] = [];

    const taskId = selectedTask.task?.taskId || selectedTask.taskId;

    // If it's a follow-up question
    if (taskMessages.length > 0 && customPrompt) {
      const history = taskMessages.map(m => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: m.content }]
      }));
      
      const newMessages = [...taskMessages, { role: 'user' as const, content: customPrompt }];
      setTaskMessages(newMessages);
      let assistantMsg = "";
      setTaskMessages([...newMessages, { role: 'assistant' as const, content: "" }]);

      try {
        const stream = chatWithGeminiStream(history, customPrompt);
        for await (const chunk of stream) {
          assistantMsg += chunk;
          setTaskMessages(prev => {
            const newMsgs = [...prev];
            newMsgs[newMsgs.length - 1].content = assistantMsg;
            return newMsgs;
          });
        }
        const finalMessages = [...newMessages, { role: 'assistant' as const, content: assistantMsg }];
        await saveAnalysis(taskId, null, finalMessages);
      } catch (e) {
        console.error("Task chat failed", e);
      } finally {
        setLoading(false);
      }
      return;
    }

    // Initial analysis
    const initialMessages = [{ role: 'user' as const, content: customPrompt || "分析该任务逻辑" }];
    setTaskMessages(initialMessages);
    let assistantMsg = "";
    setTaskMessages([...initialMessages, { role: 'assistant' as const, content: "" }]);

    try {
      const stream = analyzeETLTaskStream(selectedTask, customPrompt);
      for await (const chunk of stream) {
        assistantMsg += chunk;
        setTaskMessages(prev => {
          const newMsgs = [...prev];
          newMsgs[newMsgs.length - 1].content = assistantMsg;
          return newMsgs;
        });
      }
      const finalMessages = [{ role: 'user' as const, content: customPrompt || "分析该任务逻辑" }, { role: 'assistant' as const, content: assistantMsg }];
      await saveAnalysis(taskId, null, finalMessages);
    } catch (e) {
      console.error("Analysis failed", e);
    } finally {
      setLoading(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploading(true);
    const filePromises = Array.from(files).map(file => {
      return new Promise<{data: string, type: string}>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (event) => {
          const content = event.target?.result as string;
          const type = file.name.endsWith('.yaml') || file.name.endsWith('.yml') ? 'yaml' : 'json';
          resolve({ data: content, type });
        };
        reader.onerror = reject;
        reader.readAsText(file);
      });
    });

    try {
      const fileData = await Promise.all(filePromises);
      const res = await fetch(`${apiBase}/api/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: fileData, mode: uploadMode })
      });
      const result = await res.json();
      if (result.success) {
        alert(`成功上传并处理。当前共有 ${result.count} 个任务。`);
        fetchTasks();
      } else {
        alert(`上传失败: ${result.error}`);
      }
    } catch (err) {
      console.error("Upload error:", err);
      alert("上传错误。请检查控制台。");
    } finally {
      setIsUploading(false);
      // Reset input
      e.target.value = '';
    }
  };

  const getOrderedNodes = () => {
    if (!selectedTask?.taskDetail?.detail) return [];
    const { snap_map, link_map } = selectedTask.taskDetail.detail;
    const nodes = Object.values(snap_map);
    const links = Object.values(link_map) as any[];
    
    const ordered: any[] = [];
    const visited = new Set();
    
    const startNode = nodes.find((n: any) => n.type === 'start');
    if (!startNode) return nodes;

    const traverse = (nodeId: string) => {
      if (visited.has(nodeId)) return;
      visited.add(nodeId);
      const node = snap_map[nodeId];
      if (node) ordered.push(node);
      
      const nextLinks = links.filter(l => l.src_id === nodeId);
      nextLinks.forEach(l => traverse(l.dst_id));
    };

    const startNodeId = (startNode as any).instance_id;
    traverse(startNodeId);
    
    nodes.forEach((n: any) => {
      if (!visited.has(n.instance_id)) ordered.push(n);
    });

    return ordered;
  };

  const handleNodeClick = React.useCallback((nodeId: string) => {
    if (!selectedTask?.taskDetail?.detail?.snap_map) return;
    const node = selectedTask.taskDetail.detail.snap_map[nodeId];
    if (!node) return;

    // Calculate upstream/downstream for the drawer node
    const links = Object.values(selectedTask.taskDetail.detail.link_map) as any[];
    const upstreamIds = links.filter(l => l.dst_id === nodeId).map(l => l.src_id);
    const downstreamIds = links.filter(l => l.src_id === nodeId).map(l => l.dst_id);

    const getLabel = (id: string) => selectedTask.taskDetail.detail.snap_map[id]?.property_map?.info?.label || id;

    const nodeResult: NodeSearchResult = {
      node,
      taskName: selectedTask.taskName,
      taskId: selectedTask.task?.taskId || selectedTask.taskId,
      upstream: upstreamIds.map(getLabel),
      downstream: downstreamIds.map(getLabel)
    };

    setDrawerNode(nodeResult);
    setIsDrawerOpen(true);
    setNodeMessages([]);
  }, [selectedTask]);

  const downloadMarkdown = (messages: any[], filename: string) => {
    const content = messages.map(m => `### ${m.role === 'user' ? '用户' : 'AI'}\n\n${m.content}`).join('\n\n---\n\n');
    const blob = new Blob([content], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing.current) return;
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const newRatio = ((e.clientX - rect.left) / rect.width) * 100;
      if (newRatio > 10 && newRatio < 90) {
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

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-mac-bg text-mac-text">
      {/* macOS Sidebar */}
      <aside className={cn(
        "flex-shrink-0 flex flex-col mac-sidebar mac-glass z-20 transition-all duration-300",
        isSidebarCollapsed ? "w-0 opacity-0 -translate-x-full" : "w-72 opacity-100 translate-x-0"
      )}>
        {/* macOS Traffic Lights Decoration */}
        <div className="h-12 flex items-center px-4 gap-2 flex-shrink-0">
          <div className="w-3 h-3 rounded-full bg-[#ff5f57] border border-[#e0443e]" />
          <div className="w-3 h-3 rounded-full bg-[#ffbd2e] border border-[#dea123]" />
          <div className="w-3 h-3 rounded-full bg-[#27c93f] border border-[#1aab29]" />
        </div>

        <div className="px-4 pb-4 space-y-4 flex-1 overflow-y-auto">
          <div className="flex items-center gap-2 mb-6">
            <div className="bg-indigo-600 p-1.5 rounded-lg">
              <Database className="text-white w-5 h-5" />
            </div>
            <h1 className="text-sm font-bold tracking-tight">ETL Java 迁移助手</h1>
          </div>

          <div className="space-y-3">
            <div className="flex bg-black/5 p-1 rounded-lg">
              <button
                onClick={() => setSearchMode('task')}
                className={cn(
                  "flex-1 py-1 text-[11px] font-semibold rounded-md transition-all",
                  searchMode === 'task' ? "bg-white shadow-sm text-indigo-600" : "text-gray-500 hover:text-gray-700"
                )}
              >
                任务
              </button>
              <button
                onClick={() => setSearchMode('node')}
                className={cn(
                  "flex-1 py-1 text-[11px] font-semibold rounded-md transition-all",
                  searchMode === 'node' ? "bg-white shadow-sm text-indigo-600" : "text-gray-500 hover:text-gray-700"
                )}
              >
                节点
              </button>
            </div>

            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 w-3.5 h-3.5" />
              <input
                type="text"
                placeholder={searchMode === 'task' ? "搜索任务..." : "搜索节点..."}
                className="w-full pl-8 pr-3 py-1.5 bg-white/50 border border-black/5 rounded-lg focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500/50 outline-none transition-all text-xs"
                value={searchQuery}
                onChange={handleSearch}
              />
            </div>

            <label className="flex items-center gap-2 cursor-pointer group px-1">
              <div className={cn(
                "w-7 h-3.5 rounded-full transition-colors relative",
                isRegex ? "bg-indigo-600" : "bg-gray-300"
              )} onClick={() => setIsRegex(!isRegex)}>
                <div className={cn(
                  "absolute top-0.5 left-0.5 w-2.5 h-2.5 bg-white rounded-full transition-transform",
                  isRegex ? "translate-x-3.5" : "translate-x-0"
                )} />
              </div>
              <span className="text-[9px] font-bold uppercase tracking-wider text-gray-400 group-hover:text-gray-600 transition-colors">
                正则模式
              </span>
            </label>
          </div>

          <div className="mt-6">
            <h2 className="px-1 text-[10px] font-bold uppercase tracking-widest text-gray-400 mb-2">
              {searchMode === 'task' ? "任务列表" : "节点结果"}
            </h2>
            <div className="space-y-0.5">
              {searchMode === 'task' ? (
                tasks.length > 0 ? (
                  tasks.map((task) => (
                    <button
                      key={task.taskName}
                      onClick={() => selectTask(task.taskName)}
                      className={cn(
                        "w-full text-left px-3 py-2 rounded-lg transition-all group flex items-center justify-between",
                        selectedTask?.taskName === task.taskName ? "bg-indigo-600 text-white shadow-md shadow-indigo-200" : "hover:bg-black/5 text-gray-600"
                      )}
                    >
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs font-medium truncate">
                          {task.taskName}
                        </span>
                        <span className={cn("text-[9px] font-mono", selectedTask?.taskName === task.taskName ? "text-indigo-100" : "text-gray-400")}>ID: {task.taskId}</span>
                      </div>
                      <ArrowRight className={cn(
                        "w-3 h-3 shrink-0 transition-all",
                        selectedTask?.taskName === task.taskName ? "text-white translate-x-0.5" : "text-gray-300 opacity-0 group-hover:opacity-100"
                      )} />
                    </button>
                  ))
                ) : (
                  <div className="py-8 text-center text-gray-400 italic text-[11px]">未找到任务</div>
                )
              ) : (
                nodeResults.length > 0 ? (
                  nodeResults.map((res, idx) => (
                    <button
                      key={`${res.taskName}-${res.node.instance_id}-${idx}`}
                      onClick={() => selectNode(res)}
                      className={cn(
                        "w-full text-left px-3 py-2 rounded-lg transition-all group flex items-center justify-between",
                        selectedNode?.node.instance_id === res.node.instance_id && selectedNode?.taskName === res.taskName ? "bg-indigo-600 text-white shadow-md shadow-indigo-200" : "hover:bg-black/5 text-gray-600"
                      )}
                    >
                      <div className="flex flex-col min-w-0">
                        <span className="text-xs font-medium truncate">
                          {res.node.property_map?.info?.label}
                        </span>
                        <span className={cn("text-[9px] truncate", selectedNode?.node.instance_id === res.node.instance_id ? "text-indigo-100" : "text-gray-400")}>{res.taskName}</span>
                      </div>
                      <ArrowRight className={cn(
                        "w-3 h-3 shrink-0 transition-all",
                        selectedNode?.node.instance_id === res.node.instance_id ? "text-white translate-x-0.5" : "text-gray-300 opacity-0 group-hover:opacity-100"
                      )} />
                    </button>
                  ))
                ) : (
                  <div className="py-8 text-center text-gray-400 italic text-[11px]">未找到节点</div>
                )
              )}
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-black/5 space-y-2">
          <div className="flex items-center gap-2">
            <select 
              value={uploadMode} 
              onChange={(e) => setUploadMode(e.target.value as any)}
              className="flex-1 bg-white/50 border border-black/5 rounded-lg py-1 px-2 text-[10px] outline-none focus:ring-1 focus:ring-indigo-500/30"
            >
              <option value="overwrite">覆盖上传 (Overwrite)</option>
              <option value="incremental">增量上传 (Incremental)</option>
            </select>
          </div>
          <label className="w-full cursor-pointer mac-button-secondary flex items-center justify-center gap-2 text-xs py-2">
            <Upload className="w-3.5 h-3.5" />
            {isUploading ? "上传中..." : "上传清单"}
            <input type="file" className="hidden" accept=".json,.yaml,.yml" multiple onChange={handleFileUpload} />
          </label>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 bg-white relative z-10">
        <header className="h-12 flex-shrink-0 border-b border-black/5 flex items-center px-6 justify-between bg-white/80 mac-glass sticky top-0 z-30">
          <div className="flex items-center gap-4">
            <button 
              onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
              className="p-1.5 hover:bg-black/5 rounded-lg transition-colors text-gray-500"
              title={isSidebarCollapsed ? "展开侧边栏" : "收起侧边栏"}
            >
              {isSidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>
            <div className="flex items-center gap-2">
            {selectedTask ? (
              <>
                <FileText className="w-4 h-4 text-indigo-600" />
                <span className="text-sm font-semibold truncate max-w-md">{selectedTask.taskName}</span>
              </>
            ) : selectedNode ? (
              <>
                <Database className="w-4 h-4 text-amber-600" />
                <span className="text-sm font-semibold truncate max-w-md">{selectedNode.node.property_map?.info?.label}</span>
              </>
            ) : (
              <span className="text-sm font-medium text-gray-400">请选择任务或节点</span>
            )}
          </div>
        </div>

        {(selectedTask || selectedNode) && (
            <div className="flex items-center gap-2">
              {selectedTask && (
                <div className="flex bg-black/5 p-0.5 rounded-lg mr-2">
                  <button
                    onClick={() => setTaskViewMode('list')}
                    className={cn(
                      "p-1.5 rounded-md transition-all",
                      taskViewMode === 'list' ? "bg-white shadow-sm text-indigo-600" : "text-gray-400 hover:text-gray-600"
                    )}
                    title="列表视图"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setTaskViewMode('flow')}
                    className={cn(
                      "p-1.5 rounded-md transition-all",
                      taskViewMode === 'flow' ? "bg-white shadow-sm text-indigo-600" : "text-gray-400 hover:text-gray-600"
                    )}
                    title="流程图视图"
                  >
                    <GitGraph className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              
              <div className="relative">
                <div className="flex items-center bg-indigo-600 rounded-lg overflow-hidden shadow-sm">
                  <button
                    onClick={selectedTask ? () => runTaskAnalysis() : () => runNodeAnalysis()}
                    disabled={loading}
                    className="flex items-center gap-2 text-xs py-1.5 px-3 text-white hover:bg-indigo-700 transition-colors disabled:opacity-50"
                  >
                    {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Code className="w-3.5 h-3.5" />}
                    {selectedTask ? (taskMessages.length > 0 ? "重新分析" : "分析任务") : (nodeMessages.length > 0 ? "重新分析" : "分析节点")}
                  </button>
                  <button
                    onClick={() => selectedTask ? setShowTaskPrompts(!showTaskPrompts) : setShowNodePrompts(!showNodePrompts)}
                    className="p-1.5 border-l border-white/20 text-white hover:bg-indigo-700 transition-colors"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>

                <AnimatePresence>
                  {((selectedTask && showTaskPrompts) || (!selectedTask && showNodePrompts)) && (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 10 }}
                      className="absolute right-0 mt-2 w-48 bg-white rounded-xl shadow-xl border border-black/5 p-1 z-50"
                    >
                      {(selectedTask ? taskQuickPrompts : nodeQuickPrompts).map((p) => (
                        <button
                          key={p}
                          onClick={() => {
                            if (selectedTask) {
                              runTaskAnalysis(p);
                              setShowTaskPrompts(false);
                            } else {
                              runNodeAnalysis(p);
                              setShowNodePrompts(false);
                            }
                          }}
                          className="w-full text-left px-3 py-2 text-[11px] hover:bg-indigo-50 hover:text-indigo-600 rounded-lg transition-colors"
                        >
                          {p}
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          )}
        </header>

        <div className="flex-1 overflow-hidden p-6">
          <AnimatePresence mode="wait">
            {selectedTask ? (
              <motion.div
                key={`task-${selectedTask.taskName}`}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="h-full flex flex-col gap-6"
              >
                {/* Task Header Card */}
                <div className="mac-card p-5 flex-shrink-0">
                  <div className="flex items-start justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-3 mb-2">
                        <span className="px-2 py-0.5 bg-indigo-50 text-indigo-600 rounded text-[10px] font-bold uppercase">Task</span>
                        <span className="text-xs text-gray-400 font-mono">v{selectedTask.task?.version || 1}</span>
                      </div>
                      <h2 className="text-xl font-bold truncate">{selectedTask.taskName}</h2>
                      <p className="text-xs text-gray-500 mt-1 line-clamp-2">{selectedTask.task?.description || "暂无描述"}</p>
                    </div>
                    
                    <div className="grid grid-cols-4 gap-8 ml-8 pl-8 border-l border-black/5">
                      <div className="space-y-0.5">
                        <span className="text-[8px] font-bold text-gray-400 uppercase tracking-widest">类型</span>
                        <p className="text-[11px] font-medium whitespace-nowrap">{selectedTask.task?.taskType === '2' ? '数据集成' : '标准'}</p>
                      </div>
                      <div className="space-y-0.5">
                        <span className="text-[8px] font-bold text-gray-400 uppercase tracking-widest">应用 ID</span>
                        <p className="text-[11px] font-medium truncate max-w-[80px]">{selectedTask.task?.appId || '无'}</p>
                      </div>
                      <div className="space-y-0.5">
                        <span className="text-[8px] font-bold text-gray-400 uppercase tracking-widest">数据源</span>
                        <p className="text-[11px] font-medium truncate max-w-[100px]">{selectedTask.taskDetail?.dataSources || '无'}</p>
                      </div>
                      <div className="space-y-0.5">
                        <span className="text-[8px] font-bold text-gray-400 uppercase tracking-widest">状态</span>
                        <div className="flex items-center gap-1.5">
                          <div className={cn("w-1.5 h-1.5 rounded-full", selectedTask.task?.enableStatus === 1 ? "bg-emerald-500" : "bg-gray-300")} />
                          <p className="text-[11px] font-medium">{selectedTask.task?.enableStatus === 1 ? '启用' : '禁用'}</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div 
                  ref={splitContainerRef}
                  className={cn(
                    "flex-1 flex gap-0 min-h-0 relative",
                    isFlowExpanded && taskViewMode === 'flow' ? "flex-col" : "flex-row"
                  )}
                >
                  {/* Resizing Overlay to prevent pointer events interference */}
                  {isResizingState && (
                    <div className="absolute inset-0 z-50 cursor-col-resize bg-transparent" />
                  )}
                  {/* Flow Section */}
                  <div 
                    className={cn(
                      "flex flex-col min-h-0",
                      isFlowExpanded && taskViewMode === 'flow' ? "flex-1" : ""
                    )}
                    style={{ 
                      width: isFlowExpanded && taskViewMode === 'flow' ? '100%' : `${splitRatio}%`,
                      flexShrink: 0
                    }}
                  >
                    <div className="flex items-center justify-between mb-2 px-1">
                      <h3 className="text-[10px] font-bold uppercase tracking-widest text-gray-400">
                        {taskViewMode === 'list' ? "执行逻辑流" : "流程可视化"}
                      </h3>
                      {taskViewMode === 'flow' && (
                        <button 
                          onClick={() => setIsFlowExpanded(!isFlowExpanded)}
                          className="text-[9px] font-bold text-indigo-600 hover:text-indigo-700 flex items-center gap-1"
                        >
                          {isFlowExpanded ? "收起视图" : "全屏展开"}
                        </button>
                      )}
                    </div>
                    <div className="flex-1 min-h-0">
                      {taskViewMode === 'list' ? (
                        <div className="mac-card h-full overflow-y-auto p-4 space-y-4">
                          {getOrderedNodes().map((node, idx) => (
                            <div key={node.instance_id} className="relative pl-8 pb-6 last:pb-0">
                              {idx < getOrderedNodes().length - 1 && (
                                <div className="absolute left-[11px] top-6 bottom-0 w-px bg-black/5" />
                              )}
                              <div className={cn(
                                "absolute left-0 top-1 w-6 h-6 rounded-full flex items-center justify-center z-10 border shadow-sm cursor-pointer hover:scale-110 transition-transform",
                                node.type === 'start' ? "bg-emerald-50 border-emerald-100 text-emerald-600" :
                                node.type === 'end' ? "bg-rose-50 border-rose-100 text-rose-600" :
                                "bg-white border-black/5 text-indigo-600"
                              )} onClick={() => handleNodeClick(node.instance_id)}>
                                {node.type === 'start' ? <CheckCircle2 className="w-3 h-3" /> : 
                                 node.type === 'end' ? <AlertCircle className="w-3 h-3" /> : 
                                 <div className="text-[9px] font-bold">{idx}</div>}
                              </div>
                              
                              <div className="bg-gray-50/50 rounded-xl p-4 border border-black/5 hover:border-indigo-500/30 transition-all cursor-pointer"
                                   onClick={() => handleNodeClick(node.instance_id)}>
                                <div className="flex items-center justify-between mb-2">
                                  <span className="text-xs font-bold truncate">{node.property_map?.info?.label}</span>
                                  <span className="text-[8px] font-mono text-gray-400 uppercase">{node.type}</span>
                                </div>
                                {node.property_map?.compute?.sql && (
                                  <div className="mt-2 bg-white rounded-lg border border-black/5 p-3 overflow-x-auto">
                                    <code className="text-[10px] text-gray-600 block whitespace-pre font-mono">
                                      {node.property_map.compute.sql}
                                    </code>
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <MermaidFlow taskDetail={selectedTask} onNodeClick={handleNodeClick} />
                      )}
                    </div>
                  </div>

                  {/* Resizer Divider */}
                  {(!isFlowExpanded || taskViewMode === 'list') && (
                    <div 
                      className="w-1.5 hover:w-2 bg-transparent hover:bg-indigo-500/20 cursor-col-resize flex items-center justify-center transition-all group z-40"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        isResizing.current = true;
                        setIsResizingState(true);
                        document.body.style.cursor = 'col-resize';
                      }}
                    >
                      <div className="w-0.5 h-8 bg-black/5 rounded-full group-hover:bg-indigo-500/40" />
                    </div>
                  )}

                  {/* Analysis Section */}
                  {(!isFlowExpanded || taskViewMode === 'list') && (
                    <div 
                      className="flex flex-col min-h-0"
                      style={{ flex: 1 }}
                    >
                      <ChatBox
                        messages={taskMessages}
                        onSendMessage={runTaskAnalysis}
                        isLoading={loading}
                        title="迁移分析报告"
                        onDownload={() => downloadMarkdown(taskMessages, `${selectedTask.taskName}_分析报告`)}
                        placeholder="追问或输入自定义分析要求..."
                      />
                    </div>
                  )}
                </div>
              </motion.div>
            ) : selectedNode ? (
              <motion.div
                key={`node-${selectedNode.node.instance_id}`}
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="h-full"
              >
                <NodeDetail 
                  selectedNode={selectedNode}
                  messages={nodeMessages}
                  loading={loading}
                  nodeViewMode={nodeViewMode}
                  setNodeViewMode={setNodeViewMode}
                  onRunAnalysis={runNodeAnalysis}
                  onDownload={() => downloadMarkdown(nodeMessages, `${selectedNode.node.property_map?.info?.label}_分析报告`)}
                  showInternalAnalysisButton={false}
                />
              </motion.div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center">
                <div className="bg-indigo-50 p-8 rounded-[40px] mb-8">
                  <Database className="w-20 h-20 text-indigo-600" />
                </div>
                <h2 className="text-2xl font-bold text-gray-900 mb-3">ETL Java 迁移助手</h2>
                <p className="text-sm text-gray-400 max-w-sm mx-auto leading-relaxed">
                  在左侧边栏搜索任务或节点，点击“分析”按钮获取由 Gemini 驱动的迁移建议与 Java 代码。
                </p>
              </div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* Node Detail Drawer */}
      <AnimatePresence>
        {isDrawerOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsDrawerOpen(false)}
              className="fixed inset-0 bg-black/20 backdrop-blur-sm z-40"
            />
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="fixed right-0 top-0 bottom-0 w-[80vw] bg-mac-bg shadow-2xl z-50 flex flex-col border-l border-black/5"
            >
              <div className="h-12 flex items-center justify-between px-6 border-b border-black/5 bg-white/80 mac-glass flex-shrink-0">
                <div className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-amber-600" />
                  <span className="text-sm font-semibold">节点详情</span>
                </div>
                <div className="flex items-center gap-4">
                  {nodeMessages.length > 0 && (
                    <button 
                      onClick={() => downloadMarkdown(nodeMessages, `${drawerNode?.node.property_map?.info?.label}_分析报告`)}
                      className="text-[10px] font-bold text-indigo-600 hover:text-indigo-700 flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      保存为 MD
                    </button>
                  )}
                  <button
                    onClick={() => setIsDrawerOpen(false)}
                    className="p-1.5 hover:bg-black/5 rounded-full transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-hidden p-8">
                {drawerNode && (
                  <NodeDetail
                    selectedNode={drawerNode}
                    messages={nodeMessages}
                    loading={loading}
                    nodeViewMode={nodeViewMode}
                    setNodeViewMode={setNodeViewMode}
                    onRunAnalysis={runNodeAnalysis}
                    onDownload={() => downloadMarkdown(nodeMessages, `${drawerNode?.node.property_map?.info?.label}_分析报告`)}
                    showInternalAnalysisButton={true}
                  />
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
