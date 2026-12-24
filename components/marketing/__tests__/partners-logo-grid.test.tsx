import { renderToStaticMarkup } from "react-dom/server";
import { ImageConfigContext } from "next/dist/shared/lib/image-config-context.shared-runtime";
import { imageConfigDefault } from "next/dist/shared/lib/image-config";
import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";
import { PartnersLogoGrid } from "../partners-logo-grid";

const LOGO_BOX_HEIGHT = 64;
const PARTNER = {
  id: "p1",
  name: "Wide Logo Clinic",
  logoUrl: "https://irgxjthamhiaolvdfgar.supabase.co/storage/v1/object/public/media/wide.webp",
  websiteUrl: null,
  description: null,
  locations: [],
};

function logoFiles() {
  const html = renderToStaticMarkup(
    <ImageConfigContext.Provider value={{ ...imageConfigDefault, ...nextConfig.images } as typeof imageConfigDefault}>
      <PartnersLogoGrid partners={[PARTNER]} locale="en-US" />
    </ImageConfigContext.Provider>,
  );
  const srcset = html.match(/srcSet="([^"]+)"/i)?.[1] ?? "";
  return Object.fromEntries([...srcset.matchAll(/[?&;]w=(\d+)&amp;q=\d+ (\dx)/g)].map(([, w, density]) => [density, Number(w)]));
}

function drawn(fileWidth: number, density: number, ratio: number) {
  const height = Math.min(LOGO_BOX_HEIGHT, fileWidth / density / ratio);
  return { width: height * ratio, height };
}

describe("a partner's logo, which is drawn at the size of the file it gets", () => {
  it("fills 256 by 64 when it is four times as wide as tall, on a 1x screen", () => {
    expect(drawn(logoFiles()["1x"]!, 1, 4)).toEqual({ width: 256, height: 64 });
  });

  it("keeps the files it has always asked for", () => {
    expect(logoFiles()).toEqual({ "1x": 256, "2x": 384 });
  });
});
