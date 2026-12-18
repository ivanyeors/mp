import type { Metadata } from "next";
import { generateMetadata as mpConfigMetadata } from "../mp-config/layout";

export { default } from "../mp-config/layout";

export async function generateMetadata(props: Parameters<typeof mpConfigMetadata>[0]): Promise<Metadata> {
  const meta = await mpConfigMetadata(props);
  return { ...meta, alternates: { canonical: meta.alternates?.canonical } };
}
