export const persistently = (load: () => unknown) =>
  Object.assign(() => (String(load).includes("supabase/browser") ? load() : Promise.resolve()), {
    value: {},
    toString: () => String(load),
  });
