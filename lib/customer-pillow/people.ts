export type PillowAudience = "staff" | "customer";

export type Sleeper = { id: string; name: string };

export type UnitAnswer = {
  orderItemId: string;
  unit: number;
  sleeperId: string | null;
  removedAt: string | null;
};

export type PersonsThings<B, L, F> = {
  sleeper: Sleeper | null;
  bought: B[];
  link: L | null;
  fittings: F[];
};

export type ByPerson<B, L, F> = [PersonsThings<B, L, F>, ...PersonsThings<B, L, F>[]];

export function answeredSleeperId(answer: UnitAnswer | undefined, audience: PillowAudience): string | null {
  if (!answer || answer.sleeperId === null) return null;
  if (audience === "customer" && answer.removedAt !== null) return null;
  return answer.sleeperId;
}

export function pillowsByPerson<
  B extends { orderItemId: string; unit: number; resultId?: string | null },
  L extends { sleeper_id?: string | null },
  F extends { id: string },
>(input: {
  audience: PillowAudience;
  sleepers: readonly Sleeper[];
  bought: readonly B[];
  answers: readonly UnitAnswer[];
  links: readonly L[];
  fittings: readonly F[];
  fittingSleepers: ReadonlyMap<string, string | null>;
  forOthers?: ReadonlySet<string>;
}): ByPerson<B, L, F> {
  const answers = new Map(input.answers.map((a) => [`${a.orderItemId}#${a.unit}`, a]));
  const owner = (b: B): string | null | undefined => {
    const answer = answers.get(`${b.orderItemId}#${b.unit}`);
    if (!answer && b.resultId && input.forOthers?.has(b.resultId)) return undefined;
    return answeredSleeperId(answer, input.audience);
  };
  const person = (sleeper: Sleeper | null): PersonsThings<B, L, F> => {
    const id = sleeper?.id ?? null;
    return {
      sleeper,
      bought: input.bought.filter((b) => owner(b) === id),
      link: input.links.find((l) => (l.sleeper_id ?? null) === id) ?? null,
      fittings: input.fittings.filter((f) => (input.fittingSleepers.get(f.id) ?? null) === id),
    };
  };
  return [person(null), ...input.sleepers.map(person)];
}
