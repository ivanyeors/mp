export const persistently = (load: () => unknown) =>
  Object.assign(() => (String(load).includes("supabase/browser") ? load() : Promise.resolve()), {
    loaded: true,
    toString: () => String(load),
  });
