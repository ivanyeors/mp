import type { Edge, Node } from "@xyflow/react";
import type { RuleEdge, RuleGraphJson, RuleNode, ValidationError } from "./types";

export type RuleNodeData = {
  rule: RuleNode;
  error?: string;
  fired?: boolean;
};

export function graphToRf(
  graph: RuleGraphJson,
): { nodes: Node<RuleNodeData>[]; edges: Edge[] } {
  const nodes: Node<RuleNodeData>[] = graph.nodes.map((rule, i) => ({
    id: rule.id,
    type: rule.type,
    position: rule.position ?? { x: (i % 5) * 240, y: Math.floor(i / 5) * 160 },
    data: { rule },
  }));
  const edges: Edge[] = graph.edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.handle,
  }));
  return { nodes, edges };
}

const FIRED_EDGE_STYLE = { stroke: "#16a34a", strokeWidth: 2.5 };

export function withOverlay(
  nodes: Node<RuleNodeData>[],
  edges: Edge[],
  errors: ValidationError[],
  firedIds: ReadonlySet<string>,
): { nodes: Node<RuleNodeData>[]; edges: Edge[] } {
  const errBy = new Map<string, string>();
  for (const e of errors) {
    if (!e.nodeId) continue;
    const prev = errBy.get(e.nodeId);
    errBy.set(e.nodeId, prev ? `${prev} ${e.message}` : e.message);
  }
  return {
    nodes: nodes.map((n) => {
      const error = errBy.get(n.id);
      const fired = firedIds.has(n.id);
      return error || fired ? { ...n, data: { ...n.data, error, fired } } : n;
    }),
    edges: edges.map((e) =>
      firedIds.has(e.source) && firedIds.has(e.target)
        ? { ...e, animated: true, style: FIRED_EDGE_STYLE }
        : e,
    ),
  };
}

export function rfToGraph(
  nodes: Node<RuleNodeData>[],
  edges: Edge[],
): RuleGraphJson {
  return {
    nodes: nodes.map((n): RuleNode => ({
      ...n.data.rule,
      id: n.id,
      position: n.position,
    })),
    edges: edges.map(
      (e): RuleEdge => ({
        id: e.id,
        source: e.source,
        target: e.target,
        ...(e.sourceHandle ? { handle: e.sourceHandle } : {}),
      }),
    ),
  };
}

export function newNodeId(type: RuleNode["type"]): string {
  return `${type}-${Math.random().toString(36).slice(2, 8)}`;
}

const NODE_TITLES: Record<RuleNode["type"], string> = {
  input: "Input",
  range: "Range",
  match: "Match",
  combine: "Combine",
  "size-output": "Size",
  "template-output": "Template",
  "template-by-size": "Template by size",
  "tier-suggestion": "Tier suggestion",
  "flow-route": "Flow route",
  fallback: "Fallback",
};

export function nodeName(rule: RuleNode): string {
  const detail =
    rule.type === "input" || rule.type === "range" || rule.type === "match"
      ? rule.inputKey
      : rule.type === "size-output" || rule.type === "template-output" || rule.type === "fallback"
        ? rule.size
        : rule.type === "tier-suggestion"
          ? rule.tier
          : rule.type === "flow-route"
            ? rule.targetFlow
            : rule.label;
  return detail ? `${NODE_TITLES[rule.type]} · ${detail}` : NODE_TITLES[rule.type];
}

export type PublishProblem = {
  key: string;
  nodeId: string | null;
  where: string | null;
  message: string;
};

export function publishProblems(
  errors: readonly ValidationError[],
  nodes: readonly RuleNode[],
): PublishProblem[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return errors.map((e, i) => {
    const node = e.nodeId ? byId.get(e.nodeId) : undefined;
    return {
      key: `${i}-${e.code}`,
      nodeId: node?.id ?? null,
      where: node ? nodeName(node) : null,
      message: e.message,
    };
  });
}

export function problemLine(p: PublishProblem): string {
  return p.where ? `${p.where}: ${p.message}` : p.message;
}
