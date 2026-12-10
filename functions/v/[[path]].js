/* Cloudflare Pages Function: /v/<vehículo>[/<referido>]
   Devuelve la página del catálogo con la vista previa (foto, nombre y datos) de ese vehículo. */
const SITE = "https://lpmotors.com.ar";
const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const nf = (n) => String(Math.round(Number(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

function jpegSize(b) {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] };
    i += 2 + ((b[i + 2] << 8) | b[i + 3]);
  }
  return null;
}

/* Portada del vehículo: la versión liviana de previas/ si existe; si no, la foto original.
   WhatsApp descarta las de más de ~600 KB: en ese caso usa la primera foto que entre. */
const MAX = 600 * 1000;
async function bajar(asset, ruta) {
  const r = await asset("/" + ruta);
  if (!r.ok || !(r.headers.get("content-type") || "").startsWith("image/")) return null;
  return { ruta, bytes: new Uint8Array(await r.arrayBuffer()) };
}
async function elegirFoto(asset, fotos) {
  if (!fotos.length) return null;
  const previa = await bajar(asset, fotos[0].replace(/^fotos\//, "previas/"));
  if (previa) return previa;
  let primera = null;
  for (const f of fotos.slice(0, 6)) {
    const x = await bajar(asset, f);
    if (x && x.bytes.length <= MAX) return x;
    primera = primera || x;
  }
  return primera;
}

export async function onRequestGet({ request, env, params }) {
  const asset = (p) => env.ASSETS.fetch(new Request(new URL(p, request.url)));
  let html = await (await asset("/")).text();
  try {
    const path = [].concat(params.path || []), id = path[0] || "";
    const data = await (await asset("/catalogo.json")).json();
    const c = data.autos.find((x) => String(x.id).replace(/[^a-zA-Z0-9-]/g, "-") === id);
    if (c) {
      const title = c.titulo + (c.anio ? " " + c.anio : "");
      const uso = c.km != null ? nf(c.km) + " km" : c.horas != null ? nf(c.horas) + " hs" : "";
      const desc = [c.version, uso, "lp.motors · Luján"].filter(Boolean).join(" · ");
      const set = (key, value) => {
        html = html.replace(new RegExp(`(<meta (?:property|name)="${key}" content=")[^"]*(">)`), (_, a, b) => a + esc(value) + b);
      };
      const del = (key) => { html = html.replace(new RegExp(`<meta property="${key}" content="[^"]*">`), ""); };
      html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)} · lp.motors</title>`);
      set("description", desc); set("og:title", title); set("og:description", desc);
      set("og:url", SITE + "/v/" + path.join("/"));
      const img = await elegirFoto(asset, c.fotos || []);
      if (img) {
        const url = new URL(img.ruta, SITE + "/").href;
        set("og:image", url); set("og:image:secure_url", url); set("twitter:image", url); set("og:image:alt", title);
        const size = jpegSize(img.bytes);
        if (size) { set("og:image:width", size.w); set("og:image:height", size.h); }
        else { del("og:image:type"); del("og:image:width"); del("og:image:height"); }
      }
    }
  } catch (e) { /* si algo falla, queda la vista previa general */ }
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
}
