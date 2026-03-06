import { runAIStream, Message, safeJsonStringify } from "./aiService";

export async function* analyzeETLTaskStream(task: any, customPrompt?: string) {
  const prompt = customPrompt || `
    你是一位 ETL 迁移专家。请分析以下 ETL 任务定义，并提供迁移报告和 Java 实现策略。
    请务必使用 **中文** 进行回答。
    
    任务名称: ${task.taskName}
    任务描述: ${task.task?.description}
    
    任务节点:
    ${safeJsonStringify(task.taskDetail?.detail?.snap_map)}
    
    任务连线 (流程):
    ${safeJsonStringify(task.taskDetail?.detail?.link_map)}
    
    请提供以下内容：
    1. 任务逻辑总结。
    2. 详细的执行流程分析。
    3. 迁移建议（例如：使用 Spring Batch、JDBC 或自定义框架）。
    4. 针对该任务核心逻辑的 Java 实现示例代码。
  `;

  const messages: Message[] = [
    { role: 'system', content: '你是一位专业的 ETL 迁移专家。' },
    { role: 'user', content: prompt }
  ];

  yield* runAIStream(messages);
}

export async function* analyzeNodeLogicStream(node: any, taskContext: any, customPrompt?: string) {
  const prompt = customPrompt || `
    你是一位 ETL 专家。请分析以下具体的 ETL 节点逻辑，并提供详细的业务逻辑解释和迁移建议。
    请务必使用 **中文** 进行回答。
    
    任务名称: ${taskContext.taskName}
    节点名称: ${node.property_map?.info?.label}
    节点类型: ${node.type}
    节点 ID: ${node.instance_id}
    
    节点详细配置:
    ${safeJsonStringify(node)}
    
    请提供：
    1. 节点功能总结。
    2. SQL/逻辑详细解析。
    3. 该节点在 Java 平台实现时的注意事项。
  `;

  const messages: Message[] = [
    { role: 'system', content: '你是一位专业的 ETL 专家。' },
    { role: 'user', content: prompt }
  ];

  yield* runAIStream(messages);
}

export async function* chatWithGeminiStream(history: { role: string, parts: { text: string }[] }[], message: string) {
  const messages: Message[] = history.map(h => ({
    role: h.role === 'user' ? 'user' : 'assistant',
    content: h.parts[0].text
  }));
  
  messages.push({ role: 'user', content: message });

  yield* runAIStream(messages);
}

// Helper for non-streaming calls if needed (though the app seems to prefer streaming)
async function runAI(messages: Message[]): Promise<string> {
  let fullText = "";
  for await (const chunk of runAIStream(messages)) {
    fullText += chunk;
  }
  return fullText;
}

export async function analyzeETLTask(task: any) {
  const prompt = `分析任务: ${task.taskName}`;
  return runAI([{ role: 'user', content: prompt }]);
}

export async function analyzeNodeLogic(node: any, taskContext: any) {
  const prompt = `分析节点: ${node.property_map?.info?.label}`;
  return runAI([{ role: 'user', content: prompt }]);
}

export async function generateJavaForNode(node: any, taskContext: any) {
  const prompt = `生成Java代码: ${node.property_map?.info?.label}`;
  return runAI([{ role: 'user', content: prompt }]);
}
