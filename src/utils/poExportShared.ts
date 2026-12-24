import { getPoThumbs } from "../services/jaonaichan";

// What the three exports (poPng / poPdf / poXlsx) have in common. No picture library here: each export file imports its own, and the page loads only the file it needs, when its button is pressed.

/** a picture (data URL or a URL the browser may read) as a 160 px square JPEG data URL, cropped from the middle like object-cover */
async function toSquareJpeg(src: string): Promise<string> {
  let bmp: ImageBitmap | HTMLImageElement;
  if (src.startsWith("data:")) {   // not fetch(): the page's connect-src does not allow data: URLs (img-src does)
    bmp = new Image();
    bmp.src = src;
    await bmp.decode();
  } else {
    const res = await fetch(src, { mode: "cors", credentials: "omit" });
    if (!res.ok) throw new Error(`image ${res.status}`);
    bmp = await createImageBitmap(await res.blob());
  }
  const c = document.createElement("canvas");
  c.width = c.height = 160;
  const x = c.getContext("2d")!;
  x.fillStyle = "#fff";
  x.fillRect(0, 0, 160, 160);
  const s = Math.min(bmp.width, bmp.height);
  x.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, 160, 160);
  return c.toDataURL("image/jpeg", 0.85);
}

/**
 * The pictures of the products as small JPEG data URLs, keyed by the picture's URL as the document shows it. The image server sends no CORS header, so the browser can show those
 * pictures but not read them: they come through GET /po/thumbs (50 products a call). A picture the server could not give is tried directly (works on a server with CORS); one that
 * fails both ways is not in the map.
 */
export async function loadThumbs(items: { productId: number; image: string }[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const byId = new Map(items.filter(i => i.image).map(i => [i.productId, i.image]));
  const ids = [...byId.keys()];
  for (let i = 0; i < ids.length; i += 50) {
    try {
      const res = await getPoThumbs(ids.slice(i, i + 50));
      await Promise.allSettled(Object.entries(res.items ?? {}).map(async ([id, data]) => {
        const url = byId.get(Number(id));
        if (url) out.set(url, await toSquareJpeg(data));
      }));
    } catch (err) {
      if (import.meta.env.DEV) console.error(err);   // the direct try below is the fallback
    }
  }
  const rest = [...new Set(byId.values())].filter(u => !out.has(u));
  for (let i = 0; i < rest.length; i += 6) await Promise.allSettled(rest.slice(i, i + 6).map(async u => { out.set(u, await toSquareJpeg(u)); }));
  return out;
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
