import React, { useEffect, useRef, useState, useCallback } from "react";
import mermaid from "mermaid";
import { ZoomIn, ZoomOut, Maximize, Move } from "lucide-react";

interface MermaidFlowProps {
  taskDetail: any;
  onNodeClick: (nodeId: string) => void;
}

export const MermaidFlow: React.FC<MermaidFlowProps> = ({ taskDetail, onNodeClick }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<HTMLDivElement>(null);
  const [svg, setSvg] = useState<string>("");
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });

  const resetZoom = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    const detail = taskDetail?.taskDetail?.detail || taskDetail?.detail;
    if (!detail?.snap_map) return;

    const { snap_map, link_map } = detail;
    const nodes = Object.values(snap_map) as any[];
    const links = Object.values(link_map) as any[];

    let definition = "graph TD\n";
    
    const sanitizeId = (id: string) => id.replace(/[^a-zA-Z0-9]/g, '_');

    nodes.forEach(node => {
      const label = (node.property_map?.info?.label || node.instance_id).replace(/"/g, "'");
      const type = node.type;
      const safeId = sanitizeId(node.instance_id);
      
      let shape = `["${label}"]`;
      if (type === 'start') shape = `(("${label}"))`;
      if (type === 'end') shape = `(("${label}"))`;
      
      definition += `  ${safeId}${shape}\n`;
      definition += `  click ${safeId} call mermaidNodeClick("${node.instance_id}")\n`;
    });

    links.forEach(link => {
      definition += `  ${sanitizeId(link.src_id)} --> ${sanitizeId(link.dst_id)}\n`;
    });

    (window as any).mermaidNodeClick = (nodeId: string) => {
      onNodeClick(nodeId);
    };

    const renderFlow = async () => {
      const id = `mermaid-${Math.random().toString(36).substring(2, 9)}`;
      try {
        mermaid.initialize({
          startOnLoad: false,
          theme: 'default',
          securityLevel: 'loose',
          flowchart: {
            useMaxWidth: false,
            htmlLabels: true,
            curve: 'basis'
          }
        });
        
        const { svg, bindFunctions } = await mermaid.render(id, definition);
        setSvg(svg);
        
        // Store bindFunctions to call it after the SVG is in the DOM
        (window as any).lastMermaidBind = () => {
          if (svgRef.current && bindFunctions) {
            console.log("Binding mermaid functions to", svgRef.current);
            bindFunctions(svgRef.current);
          }
        };
      } catch (e: any) {
        console.error("Mermaid render failed", e);
        setSvg(`<div class='text-red-500 text-xs p-4 bg-red-50 rounded-lg border border-red-100'>
          <p class='font-bold mb-1'>流程图渲染失败</p>
          <p class='opacity-70'>${e?.message || '未知错误'}</p>
          <pre class='mt-2 p-2 bg-black/5 rounded text-[8px] overflow-auto max-h-32'>${definition}</pre>
        </div>`);
      }
    };

    renderFlow();
  }, [taskDetail, onNodeClick]);

  // Call bindFunctions after SVG is rendered into the DOM
  useEffect(() => {
    if (!svg || !svgRef.current) return;

    // Ensure global handler is available
    (window as any).mermaidNodeClick = (nodeId: string) => {
      console.log("Global mermaidNodeClick called for:", nodeId);
      onNodeClick(nodeId);
    };

    const timer = setTimeout(() => {
      if (svgRef.current) {
        // 1. Try Mermaid's built-in binding
        if ((window as any).lastMermaidBind) {
          try {
            (window as any).lastMermaidBind();
          } catch (err) {
            console.warn("Mermaid binding failed", err);
          }
        }

        // 2. Manual fallback: Attach click listeners to all node groups
        const nodeGroups = svgRef.current.querySelectorAll('.node');
        const detail = taskDetail?.taskDetail?.detail || taskDetail?.detail;
        const nodes = detail?.snap_map ? Object.values(detail.snap_map) as any[] : [];

        nodeGroups.forEach(group => {
          const idAttr = group.getAttribute('id') || '';
          let matchedNodeId: string | null = null;
          nodes.forEach(n => {
            const safeId = n.instance_id.replace(/[^a-zA-Z0-9]/g, '_');
            if (idAttr.includes(safeId)) {
              matchedNodeId = n.instance_id;
            }
          });

          if (matchedNodeId) {
            (group as HTMLElement).style.cursor = 'pointer';
            // Use onclick directly to ensure it's the only handler if manual
            (group as HTMLElement).onclick = (e) => {
              e.preventDefault();
              e.stopPropagation();
              console.log("Manual click detected for node:", matchedNodeId);
              if (matchedNodeId) onNodeClick(matchedNodeId);
            };
          }
        });
      }
    }, 200);

    return () => clearTimeout(timer);
  }, [svg, onNodeClick, taskDetail]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return; // Only left click
    setIsDragging(true);
    setDragStart({ x: e.clientX - offset.x, y: e.clientY - offset.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    setOffset({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = -e.deltaY;
      const factor = 1.1;
      const newScale = delta > 0 ? scale * factor : scale / factor;
      setScale(Math.min(Math.max(newScale, 0.1), 5));
    }
  };

  return (
    <div 
      ref={containerRef}
      className="w-full h-full relative overflow-hidden bg-white rounded-xl border border-black/5 group"
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onWheel={handleWheel}
      style={{ cursor: isDragging ? 'grabbing' : 'grab' }}
    >
      {/* Controls */}
      <div className="absolute top-4 right-4 z-10 flex flex-col gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
        <button 
          onClick={() => setScale(prev => Math.min(prev * 1.2, 5))}
          className="p-2 bg-white/80 backdrop-blur shadow-sm border border-black/5 rounded-lg hover:bg-white text-gray-600"
          title="放大"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button 
          onClick={() => setScale(prev => Math.max(prev / 1.2, 0.1))}
          className="p-2 bg-white/80 backdrop-blur shadow-sm border border-black/5 rounded-lg hover:bg-white text-gray-600"
          title="缩小"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button 
          onClick={resetZoom}
          className="p-2 bg-white/80 backdrop-blur shadow-sm border border-black/5 rounded-lg hover:bg-white text-gray-600"
          title="重置"
        >
          <Maximize className="w-4 h-4" />
        </button>
      </div>

      <div className="absolute bottom-4 left-4 z-10 text-[10px] text-gray-400 bg-white/50 px-2 py-1 rounded-full backdrop-blur pointer-events-none">
        按住 Ctrl + 滚轮缩放 | 拖动以移动
      </div>

      {/* SVG Container */}
      <div 
        ref={svgRef}
        className="w-full h-full flex items-center justify-center transition-transform duration-75 ease-out"
        style={{ 
          transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
          transformOrigin: 'center'
        }}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    </div>
  );
};
