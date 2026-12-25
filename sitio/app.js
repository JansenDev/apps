// Dibuja la lista con datos.json (creado al publicar) y luego pregunta a GitHub por versiones
// más nuevas. Si GitHub no responde, se queda con lo que trae datos.json.
const $ = (id) => document.getElementById(id);
const TIPOS = { android: "Android", web: "Web", escritorio: "Mac y Windows", pc: "Consola" };
let programas = [], tipo = "";

function el(etiqueta, props = {}, ...hijos) {
  const e = Object.assign(document.createElement(etiqueta), props);
  e.append(...hijos.filter(Boolean));
  return e;
}
const fecha = (iso) => new Date(iso).toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" });
const tamano = (b) => b >= 1048576 ? `${(b / 1048576).toLocaleString("es", { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;
const version = (r) => r.tag_name.replace(/^v/i, "");
const plano = (t) => t.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const instalable = (p) => !p.archivos && p.releases?.[0]?.assets.find((a) => p.archivo ? a.name === p.archivo : /\.(apk|deb)$/.test(a.name));

function novedades(p) {
  if (!p.releases?.length) return null;
  const d = el("details", {}, el("summary", { textContent: "Novedades" }));
  for (const r of p.releases.slice(0, 5)) {
    const lineas = (r.body || "").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && !/^(curl|```)/.test(l))
      .map((l) => l.replace(/^[-*] /, "").replace(/[*`]/g, "")).slice(0, 8);
    d.append(el("h4", { textContent: `${version(r)}, ${fecha(r.published_at)}` }),
      el("ul", {}, ...lineas.map((l) => el("li", { textContent: l }))));
  }
  return d;
}

function tarjeta(p) {
  const r = p.releases?.[0], archivo = instalable(p);
  const dato = el("p", { className: "dato" });
  if (r) dato.append(el("b", { textContent: `Versión ${version(r)}` }), ` · ${fecha(r.published_at)}${archivo ? ` · ${tamano(archivo.size)}` : ""}`);
  else if (p.webFecha) dato.append(el("b", { textContent: "En línea" }), ` · actualizada el ${fecha(p.webFecha)}`);

  const acciones = el("div", { className: "acciones" });
  if (archivo) acciones.append(el("a", { className: "boton", href: archivo.browser_download_url, textContent: p.archivo ? "Descargar" : "Descargar .deb" }));
  // Programas con un instalador por sistema.
  for (const [sistema, nombre] of Object.entries(p.archivos ?? {})) {
    const a = r?.assets.find((x) => x.name === nombre);
    if (a) acciones.append(el("a", { className: "boton", href: a.browser_download_url, textContent: sistema, ariaLabel: `Descargar ${p.nombre} para ${sistema}`, title: tamano(a.size) }));
  }
  if (p.web) acciones.append(el("a", { className: archivo ? "boton segundo" : "boton", href: p.web, textContent: "Abrir web" }));
  if (p.pagina) acciones.append(el("a", { className: "boton segundo", href: p.pagina, textContent: p.paginaTexto ?? "Ver más" }));
  if (p.enlace) acciones.append(el("button", { type: "button", textContent: "QR", ariaLabel: `Código QR de ${p.nombre}`, onclick: () => {
    $("qr-titulo").textContent = p.nombre;
    $("qr-imagen").src = `qr/${p.id}.svg`;
    $("qr-imagen").alt = `Código QR de ${p.nombre}`;
    $("qr").showModal();
  } }));

  let comando = null;
  if (p.comando) {
    const copiar = el("button", { type: "button", textContent: "Copiar", ariaLabel: `Copiar el comando de ${p.nombre}` });
    copiar.onclick = async () => {
      try { await navigator.clipboard.writeText(p.comando); copiar.textContent = "Copiado"; }
      catch { copiar.textContent = "No se pudo"; }
      setTimeout(() => { copiar.textContent = "Copiar"; }, 1800);
    };
    comando = el("div", {}, el("p", { className: "dato", textContent: `Instalar en ${p.sistema}:` }),
      el("div", { className: "comando" }, el("code", { textContent: p.comando, tabIndex: 0 }), copiar));
  }
  return el("li", {},
    el("div", { className: "cabeza" }, el("img", { src: `iconos/${p.id}.svg`, alt: "" }),
      el("div", {}, el("h3", { textContent: p.nombre }), el("p", { className: "dato", textContent: p.tipos.map((t) => TIPOS[t]).join(p.archivos ? ", " : " y ") }))),
    el("p", { textContent: p.descripcion }), dato, comando, novedades(p), acciones);
}

function dibujar() {
  const q = plano($("buscar").value.trim());
  const visibles = programas.filter((p) => (!tipo || p.tipos.includes(tipo)) && plano(`${p.nombre} ${p.descripcion}`).includes(q));
  $("lista").replaceChildren(...visibles.map(tarjeta));
  $("aviso").textContent = "Ningún programa coincide. Prueba con otra palabra o elige «Todos».";
  $("aviso").hidden = visibles.length > 0;
}

async function actualizar() {
  const CLAVE = "releases-v1", CADA = 15 * 60 * 1000;
  let guardado = null;
  try { guardado = JSON.parse(localStorage.getItem(CLAVE)); } catch {}
  if (!guardado || Date.now() - guardado.hora > CADA) {
    const datos = {};
    await Promise.all(programas.filter((p) => p.repo).map(async (p) => {
      try {
        const r = await fetch(`https://api.github.com/repos/${p.repo}/releases?per_page=5`);
        if (r.ok) datos[p.id] = (await r.json()).filter((v) => !v.draft && !v.prerelease)
          .map(({ tag_name, published_at, body, assets }) => ({ tag_name, published_at, body, assets: assets.map(({ name, size, browser_download_url }) => ({ name, size, browser_download_url })) }));
      } catch {}
    }));
    guardado = { hora: Date.now(), datos };
    try { localStorage.setItem(CLAVE, JSON.stringify(guardado)); } catch {}
  }
  let cambio = false;
  for (const p of programas) {
    const nuevos = guardado.datos[p.id];
    if (nuevos?.length && (!p.releases?.length || nuevos[0].published_at > p.releases[0].published_at)) { p.releases = nuevos; cambio = true; }
  }
  if (cambio) dibujar();
}

$("buscar").oninput = dibujar;
$("filtros").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  tipo = b.dataset.tipo;
  for (const x of $("filtros").children) x.setAttribute("aria-pressed", x === b);
  dibujar();
};
const raiz = document.documentElement, panel = $("panel");
function abrirTemas(abierto) {
  panel.hidden = !abierto;
  $("tema").setAttribute("aria-expanded", abierto);
}
function marcarTema() {
  const { theme, modo } = raiz.dataset;
  for (const b of panel.children) {
    b.dataset.modo = modo;
    b.setAttribute("aria-pressed", b.dataset.theme === theme);
  }
  const texto = modo === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro";
  $("modo").setAttribute("aria-label", texto);
  $("modo").title = texto;
  document.querySelector("meta[name=theme-color]").content = getComputedStyle(raiz).getPropertyValue("--sol").trim();
}
$("modo").onclick = () => {
  raiz.dataset.modo = raiz.dataset.modo === "dark" ? "light" : "dark";
  try { localStorage.setItem("modo", raiz.dataset.modo); } catch {}
  marcarTema();
};
$("tema").onclick = () => abrirTemas(panel.hidden);
panel.onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  raiz.dataset.theme = b.dataset.theme;
  try { localStorage.setItem("tema", b.dataset.theme); } catch {}
  marcarTema();
};
document.addEventListener("click", (e) => { if (!e.target.closest(".temas")) abrirTemas(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) { abrirTemas(false); $("tema").focus(); } });
marcarTema();

fetch("datos.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((d) => {
  programas = d;
  $("resumen").textContent = `${d.length} programas gratis: apps para Android, webs y herramientas de consola.`;
  $("mosaico").replaceChildren(...d.slice(0, 8).map((p) => el("img", { src: `iconos/${p.id}.svg`, alt: "" })));
  dibujar();
  return actualizar();
}).catch(() => { if (!programas.length) $("aviso").textContent = "No se pudo cargar la lista. Recarga la página."; });
