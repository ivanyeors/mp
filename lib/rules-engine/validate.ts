import { catalogDef, catalogKeys } from "./catalog";
import { FLOW_LABELS } from "./flow-labels";
import {
  bandsNoShopperReaches,
  graphInputLimits,
  HUMAN_LIMITS,
  limitIsEmpty,
  limitText,
  NO_LIMIT,
} from "./input-limits";
import { CM_PER_INCH } from "./units";
import { BOLSTER_LENGTHS, PILLOW_SIZES } from "./types";
import type {
  BandUnit,
  RangeBand,
  RangeNode,
  RuleFlow,
  RuleGraphJson,
  RuleNode,
  SizeOrLength,
  ValidationError,
} from "./types";

function err(nodeId: string | null, code: string, message: string): ValidationError {
  return { nodeId, code, message };
}

function findCycleNode(graph: RuleGraphJson): string | null {
  const adj = new Map<string, string[]>();
  for (const e of graph.edges) {
    const list = adj.get(e.source) ?? [];
    list.push(e.target);
    adj.set(e.source, list);
  }
  const state = new Map<string, 0 | 1 | 2>();
  for (const n of graph.nodes) state.set(n.id, 0);

  let cycleAt: string | null = null;
  function dfs(id: string): boolean {
    state.set(id, 1);
    for (const t of adj.get(id) ?? []) {
      const s = state.get(t) ?? 0;
      if (s === 1) {
        cycleAt = t;
        return true;
      }
      if (s === 0 && dfs(t)) return true;
    }
    state.set(id, 2);
    return false;
  }
  for (const n of graph.nodes) {
    if (state.get(n.id) === 0 && dfs(n.id)) return cycleAt;
  }
  return null;
}

function bandsValid(bands: RangeBand[]): { ok: true } | { ok: false; message: string } {
  if (bands.length === 0) return { ok: false, message: "This Range has no bands. Add at least one band." };
  const sorted = [...bands].sort((a, b) => {
    const am = a.minCm ?? Number.NEGATIVE_INFINITY;
    const bm = b.minCm ?? Number.NEGATIVE_INFINITY;
    return am - bm;
  });
  for (let i = 0; i < sorted.length; i++) {
    const b = sorted[i]!;
    const min = b.minCm ?? Number.NEGATIVE_INFINITY;
    const max = b.maxCm ?? Number.POSITIVE_INFINITY;
    if (!(min < max)) {
      return {
        ok: false,
        message: `Band "${b.label}" has a Min that is not below its Max. Lower its Min or raise its Max.`,
      };
    }
    if (i > 0) {
      const prev = sorted[i - 1]!;
      const prevMax = prev.maxCm ?? Number.POSITIVE_INFINITY;
      if (prevMax > min) {
        return {
          ok: false,
          message: `Bands "${prev.label}" and "${b.label}" overlap. Set the Min of "${b.label}" to the Max of "${prev.label}".`,
        };
      }
      if (prevMax < min) {
        return {
          ok: false,
          message: `There is a gap between bands "${prev.label}" and "${b.label}". Set the Min of "${b.label}" to the Max of "${prev.label}".`,
        };
      }
    }
  }
  return { ok: true };
}

export function unreachableBandsMessage(
  inputKey: string,
  bands: readonly RangeBand[],
  unit: BandUnit,
): string {
  const human = HUMAN_LIMITS[inputKey] ?? NO_LIMIT;
  const what = inputKey.replace(/_cm$/, "").replace(/_/g, " ");
  const inText = limitText(human, CM_PER_INCH, 2, "in");
  const cmText = limitText(human, 1, 1, "cm");
  const [shown, typed, other] =
    unit === "cm" ? ["cm", "inches", "inches"] : ["inches", "centimetres", "cm"];
  const names = bands.map((b) => `"${b.label}"`);
  const which =
    names.length === 1
      ? `band ${names[0]}`
      : `bands ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `No shopper reaches ${which}: a shopper's ${what} is ${inText} (${cmText}). These bands are in ${shown}; if you typed ${typed}, switch them to ${other} and type them again.`;
}

function reachableFrom(
  graph: RuleGraphJson,
  startIds: string[],
): Set<string> {
  const adj = new Map<string, string[]>();
  for (const e of graph.edges) {
    const list = adj.get(e.source) ?? [];
    list.push(e.target);
    adj.set(e.source, list);
  }
  const seen = new Set<string>();
  const q = [...startIds];
  while (q.length) {
    const id = q.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const t of adj.get(id) ?? []) q.push(t);
  }
  return seen;
}

function ancestorsOf(graph: RuleGraphJson, targetId: string): Set<string> {
  const pred = new Map<string, string[]>();
  for (const e of graph.edges) {
    const list = pred.get(e.target) ?? [];
    list.push(e.source);
    pred.set(e.target, list);
  }
  const seen = new Set<string>();
  const q = [targetId];
  while (q.length) {
    const id = q.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const p of pred.get(id) ?? []) q.push(p);
  }
  return seen;
}

function sizeOnPathTo(
  graph: RuleGraphJson,
  nodes: Map<string, RuleNode>,
  terminalId: string,
): SizeOrLength | null {
  const anc = ancestorsOf(graph, terminalId);
  for (const id of anc) {
    const n = nodes.get(id);
    if (n?.type === "size-output") return n.size;
  }
  return null;
}

const TERMINAL_TYPES = new Set([
  "size-output",
  "template-output",
  "template-by-size",
  "tier-suggestion",
  "flow-route",
  "fallback",
]);

export function validateForPublish(
  flow: RuleFlow,
  graph: RuleGraphJson,
): ValidationError[] {
  const errors: ValidationError[] = [];
  const keys = catalogKeys(flow);
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const ids = new Set(graph.nodes.map((n) => n.id));
  const product = FLOW_LABELS[flow];
  const sizeWord = flow === "mbolster" ? "length" : "size";
  const fallbackIds = graph.nodes.filter((n) => n.type === "fallback").map((n) => n.id);

  for (const e of graph.edges) {
    if (!ids.has(e.source) || !ids.has(e.target)) {
      const kept = ids.has(e.source) ? e.source : ids.has(e.target) ? e.target : null;
      errors.push(
        err(
          kept,
          "dangling-edge",
          "A connection leads to a node that was deleted. Delete that connection and draw it again.",
        ),
      );
    }
  }

  const cycleAt = findCycleNode(graph);
  if (cycleAt) {
    errors.push(
      err(
        cycleAt,
        "cycle",
        "A path loops back to this node. Remove one connection in the loop so every path runs one way.",
      ),
    );
  }

  for (const n of graph.nodes) {
    if (n.type === "input" || n.type === "range" || n.type === "match") {
      const key = n.inputKey;
      if (!keys.has(key)) {
        errors.push(
          err(
            n.id,
            "off-catalog-input",
            `"${key}" is not a ${product} measurement or answer. Pick another in the Node panel.`,
          ),
        );
      }
    }
    if (n.type === "range") {
      const def = catalogDef(flow, n.inputKey);
      if (def && def.valueType !== "number") {
        errors.push(
          err(
            n.id,
            "range-non-numeric",
            `A Range needs a measurement, but "${n.inputKey}" is an answer. Pick a measurement, or use a Match node.`,
          ),
        );
      }
      const bv = bandsValid((n as RangeNode).bands);
      if (!bv.ok) errors.push(err(n.id, "band-invalid", bv.message));
      const unreachable = bandsNoShopperReaches(n.inputKey, n.bands);
      if (unreachable.length > 0) {
        errors.push(
          err(
            n.id,
            "band-unreachable",
            unreachableBandsMessage(n.inputKey, unreachable, n.unit ?? "in"),
          ),
        );
      }
    }
    if (n.type === "flow-route") {
      if (n.targetFlow === flow) {
        errors.push(
          err(
            n.id,
            "flow-route-self",
            `This Flow route leads back to ${product}. Pick a different product to send the shopper to.`,
          ),
        );
      }
      const sib = nodes.get(n.fallbackSiblingId);
      if (!sib || sib.type !== "fallback") {
        errors.push(
          err(
            n.id,
            "flow-route-no-fallback",
            fallbackIds.length > 0
              ? `A shopper who declines this upsell needs a Fallback to land on. Set "Fallback sibling id" to "${fallbackIds[0]}".`
              : `A shopper who declines this upsell needs a Fallback to land on. Add a Fallback, then put its id in "Fallback sibling id".`,
          ),
        );
      }
    }
  }

  const bandIds = new Map<string, Set<string>>();
  for (const n of graph.nodes) {
    if (n.type === "range") {
      bandIds.set(n.id, new Set((n as RangeNode).bands.map((b) => b.id)));
    }
  }
  for (const e of graph.edges) {
    const src = nodes.get(e.source);
    if (src?.type === "range") {
      if (!e.handle) {
        errors.push(
          err(
            e.source,
            "range-edge-no-band",
            "A connection leaves this Range without a band. Delete it and drag from a band's dot instead.",
          ),
        );
      } else if (!bandIds.get(e.source)?.has(e.handle)) {
        errors.push(
          err(
            e.source,
            "range-edge-bad-band",
            `A connection leaves this Range from band "${e.handle}", which is no longer on it. Delete that connection and draw it from a current band.`,
          ),
        );
      }
    }
    if (src?.type === "match" && !e.handle) {
      errors.push(
        err(
          e.source,
          "match-edge-no-value",
          "A connection leaves this Match without a value. Delete it and drag from a value's dot instead.",
        ),
      );
    }
  }

  const fallbacks = graph.nodes.filter((n) => n.type === "fallback");
  if (fallbacks.length === 0) {
    errors.push(
      err(
        null,
        "no-fallback",
        `The graph has no Fallback, the answer used when no path matches. Add one (Add node, then Fallback) and pick its ${sizeWord}. It needs no connections.`,
      ),
    );
  }

  const inputIds = graph.nodes.filter((n) => n.type === "input").map((n) => n.id);
  const reachable = reachableFrom(graph, inputIds);

  for (const fb of fallbacks) {
    if (!reachable.has(fb.id)) {
      const hasInbound = graph.edges.some((e) => e.target === fb.id);
      if (hasInbound && !reachable.has(fb.id)) {
        errors.push(
          err(
            fb.id,
            "unreachable-fallback",
            "A connection runs into this Fallback, but no Input leads to it. Delete that connection: a Fallback needs none.",
          ),
        );
      }
    }
  }

  const revAdj = new Map<string, string[]>();
  for (const e of graph.edges) {
    const list = revAdj.get(e.target) ?? [];
    list.push(e.source);
    revAdj.set(e.target, list);
  }
  const canReachTerminal = new Set<string>();
  const tq = graph.nodes.filter((n) => TERMINAL_TYPES.has(n.type)).map((n) => n.id);
  for (const id of tq) canReachTerminal.add(id);
  const grow = [...tq];
  while (grow.length) {
    const id = grow.shift()!;
    for (const p of revAdj.get(id) ?? []) {
      if (canReachTerminal.has(p)) continue;
      canReachTerminal.add(p);
      grow.push(p);
    }
  }
  for (const n of graph.nodes) {
    if (TERMINAL_TYPES.has(n.type)) continue;
    if (reachable.has(n.id) && !canReachTerminal.has(n.id)) {
      errors.push(
        err(
          n.id,
          "non-terminating",
          "Nothing after this node gives an answer. Connect it on to a Size, Template, Tier or Fallback, or delete it.",
        ),
      );
    }
  }

  for (const n of graph.nodes) {
    if (n.type !== "template-output") continue;
    const pathSize = sizeOnPathTo(graph, nodes, n.id);
    if (pathSize != null && pathSize !== n.size) {
      errors.push(
        err(
          n.id,
          "wrong-size-template",
          `This Template is for ${n.size}, but the Size before it gives ${pathSize}. Make them the same.`,
        ),
      );
    }
    if (pathSize == null) {
      errors.push(
        err(
          n.id,
          "wrong-size-template",
          "No Size comes before this Template. Connect a Size node into it.",
        ),
      );
    }
  }

  const flowSizes: readonly string[] = flow === "mbolster" ? BOLSTER_LENGTHS : PILLOW_SIZES;
  const hasSizeOutput = graph.nodes.some((n) => n.type === "size-output");
  for (const n of graph.nodes) {
    if (n.type !== "template-by-size") continue;
    const slots = Object.entries(n.templates).filter(([, id]) => id);
    if (slots.length === 0) {
      errors.push(
        err(n.id, "template-by-size-empty", `Pick a template for at least one ${sizeWord}.`),
      );
    }
    for (const [s] of slots) {
      if (!flowSizes.includes(s)) {
        errors.push(
          err(
            n.id,
            "template-by-size-bad-size",
            `"${s}" is not a ${product} ${sizeWord}. Clear the template in that slot.`,
          ),
        );
      }
    }
    if (!hasSizeOutput) {
      errors.push(
        err(
          n.id,
          "template-by-size-no-size",
          `This node picks a template by ${sizeWord}, but no Size node is in the graph. Add a Size before it.`,
        ),
      );
    }
  }

  for (const [key, limit] of Object.entries(graphInputLimits(graph))) {
    if (!limitIsEmpty(limit)) continue;
    const first = graph.nodes.find((n) => n.type === "range" && n.inputKey === key);
    errors.push(
      err(
        first?.id ?? null,
        "range-limits-disjoint",
        `The Range nodes on "${key}" share no value, so no shopper could enter one. Widen their bands so they overlap.`,
      ),
    );
  }

  return errors;
}

export function assertPublishable(
  flow: RuleFlow,
  graph: RuleGraphJson,
): { ok: true } | { ok: false; errors: ValidationError[] } {
  const errors = validateForPublish(flow, graph);
  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}
