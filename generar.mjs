// Junta programas.json con los últimos releases de GitHub y la fecha de cada web,
// y crea sitio/datos.json y los códigos QR. Lo ejecuta el flujo «Publicar web».
import { readFile, writeFile, mkdir } from "node:fs/promises";
import QRCode from "qrcode";

const programas = JSON.parse(await readFile("programas.json", "utf8"));
const token = process.env.GH_TOKEN;
await mkdir("sitio/qr", { recursive: true });

await Promise.all(programas.map(async (p) => {
  if (p.repo) {
    const r = await fetch(`https://api.github.com/repos/${p.repo}/releases?per_page=5`, {
      headers: { Accept: "application/vnd.github+json", ...(token && { Authorization: `Bearer ${token}` }) },
    });
    if (!r.ok) throw new Error(`${p.repo}: GitHub respondió ${r.status}`);
    p.releases = (await r.json()).filter((v) => !v.draft && !v.prerelease).map((v) => ({
      tag_name: v.tag_name, published_at: v.published_at, body: v.body,
      assets: v.assets.map((a) => ({ name: a.name, size: a.size, browser_download_url: a.browser_download_url })),
    }));
  }
  if (p.web) {
    const r = await fetch(p.web, { method: "HEAD" });
    if (!r.ok) throw new Error(`${p.web}: respondió ${r.status}`);
    const fecha = r.headers.get("last-modified");
    if (fecha) p.webFecha = new Date(fecha).toISOString();
  }
  const enlace = p.archivo ? `https://github.com/${p.repo}/releases/latest/download/${p.archivo}` : p.web ?? (p.archivos && p.pagina);
  if (enlace) {
    p.enlace = enlace;
    await writeFile(`sitio/qr/${p.id}.svg`, await QRCode.toString(enlace, { type: "svg", margin: 2 }));
  }
}));
await writeFile("sitio/datos.json", JSON.stringify(programas));
console.log(programas.map((p) => `${p.nombre}: ${p.releases?.[0]?.tag_name ?? "web"}`).join("\n"));
