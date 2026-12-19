import { expect } from "vitest";

export type IcsComponent = { name: string; props: Map<string, string>; children: IcsComponent[] };

export function parseIcs(text: string): IcsComponent {
  expect(text.endsWith("\r\n")).toBe(true);
  const physical = text.slice(0, -2).split("\r\n");
  for (const line of physical) {
    expect(line).not.toMatch(/[\r\n]/);
    expect(Buffer.byteLength(line, "utf8"), line).toBeLessThanOrEqual(75);
  }
  const logical = physical.reduce<string[]>((out, line) => {
    if (line.startsWith(" ")) out[out.length - 1] += line.slice(1);
    else out.push(line);
    return out;
  }, []);
  const stack: IcsComponent[] = [{ name: "", props: new Map(), children: [] }];
  for (const line of logical) {
    const [head, ...rest] = line.split(":");
    const value = rest.join(":");
    if (head === "BEGIN") {
      const c: IcsComponent = { name: value, props: new Map(), children: [] };
      stack[stack.length - 1]!.children.push(c);
      stack.push(c);
    } else if (head === "END") {
      expect(stack.pop()?.name, `END:${value} closes the last BEGIN`).toBe(value);
    } else {
      stack[stack.length - 1]!.props.set(head!, value);
    }
  }
  expect(stack.map((c) => c.name)).toEqual([""]);
  expect(stack[0]!.children.map((c) => c.name)).toEqual(["VCALENDAR"]);
  return stack[0]!.children[0]!;
}
