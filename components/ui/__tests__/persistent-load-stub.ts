export const persistently = (load: () => unknown) => {
  const loaded = () => (String(load).includes("supabase/browser") ? load() : Promise.resolve());
  return Object.assign(loaded, { value: {}, now: loaded, toString: () => String(load) });
};
