import { DEF, cop, hm, calcDia, resumen } from "./calculo.js";
import * as D from "./datos.js";
import { configurado } from "./firebase.js";

/* ---------- Utilidades ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nuevoId = () => "c" + Date.now().toString(36);
const hoy = () => new Date().toLocaleDateString("sv");
const SVG = d => `<svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON_TRASH = SVG("M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13");

let CFG = structuredClone(DEF);

/* Skeletons: bloques grises con brillo mientras llegan los datos */
const SK = (cls = "") => `<div class="skeleton ${cls}" aria-hidden="true"></div>`;
const esqueletoPersonas = () => [0, 1, 2].map(i => `
  <div class="flex flex-col justify-between gap-6 rounded-3xl border border-stone-200 bg-white p-5 ${i === 0 ? "md:col-span-2" : ""}">
    ${SK("h-10 w-44")}${SK("h-8 w-32")}
  </div>`).join("");
const esqueletoBento = () =>
  `${SK("col-span-2 h-36 lg:col-span-2")}${SK("h-28")}${SK("h-28")}${SK("h-28")}${SK("col-span-2 h-28 lg:col-span-3")}`;
const esqueletoFilas = () => [0, 1, 2, 3].map(() =>
  `<tr class="border-t border-stone-100"><td colspan="14" class="p-3">${SK("h-6 w-full")}</td></tr>`).join("");

/* Ayuda desplegable: el "?" muestra para qué sirve cada campo */
const ayuda = t => `<details class="relative ml-1 inline-block align-middle">
  <summary class="inline-flex h-5 w-5 cursor-pointer list-none items-center justify-center rounded-full border border-stone-300 bg-white text-[11px] font-bold text-stone-600 hover:border-niko-rojo" aria-label="Ayuda">?</summary>
  <p class="absolute left-0 z-20 mt-1 w-64 rounded-xl border border-stone-200 bg-white p-3 text-xs font-normal leading-relaxed text-stone-700 shadow-xl">${esc(t)}</p>
</details>`;

/* Avisos y acciones con manejo de error */
function aviso(msg, error = false) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.toggle("error", error);
  t.classList.remove("hidden");
  clearTimeout(aviso.timer);
  aviso.timer = setTimeout(() => t.classList.add("hidden"), 3200);
}

async function accion(fn, ok = "", form = null) {
  const botones = form ? [...form.querySelectorAll("button")] : [];
  if (form) {
    form.setAttribute("aria-busy", "true");
    botones.forEach(b => b.disabled = true);
  }
  try {
    await fn();
    if (ok) aviso(ok);
  } catch (err) {
    console.error(err);
    aviso("No se pudo guardar. Revisa la conexión o la configuración de Firebase.", true);
  } finally {
    if (form) {
      form.removeAttribute("aria-busy");
      botones.forEach(b => b.disabled = false);
    }
  }
}

/* ---------- Router y carga AJAX de vistas ---------- */
const VISTAS = ["personas", "persona", "config"];
let navegacion = 0;

async function cargarVista(nombre) {
  const main = $("#main");
  main.innerHTML = `<div class="space-y-6" aria-busy="true" aria-label="Cargando">${SK("h-9 w-56")}${SK("h-40")}</div>`;
  try {
    const r = await fetch(`vistas/${nombre}.html`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    main.innerHTML = await r.text();
    if (nombre === "personas") $("#lista").innerHTML = esqueletoPersonas();
    if (nombre === "persona") {
      $("#bento").innerHTML = esqueletoBento();
      $("#tbody").innerHTML = esqueletoFilas();
    }
  } catch (err) {
    console.error(err);
    main.innerHTML = `<div class="rounded-2xl border border-red-200 bg-red-50 p-5 text-red-900">
      No se pudo cargar la vista. Abre la carpeta con un servidor local, por ejemplo <code>python -m http.server</code>.</div>`;
    return false;
  }
  main.querySelectorAll("[data-ayuda]").forEach(s => s.outerHTML = ayuda(s.dataset.ayuda));
  document.querySelectorAll("[data-nav]").forEach(a =>
    a.setAttribute("aria-current", a.dataset.nav === nombre ? "page" : "false"));
  return true;
}

async function route() {
  if (!configurado) {
    $("#main").innerHTML = `<div class="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-900">
      Falta configurar Firebase. Pega tu configuración en <code>js/firebase.js</code>.</div>`;
    return;
  }
  const [, vista = "personas", id] = (location.hash || "#/personas").split("/");
  const nombre = VISTAS.includes(vista) ? vista : "personas";

  const turno = ++navegacion;                       // evita pintar una vista vieja si el usuario navega rápido
  const ok = await cargarVista(nombre);
  if (!ok || turno !== navegacion) return;

  try {
    CFG = await D.leerCfg();
    if (nombre === "personas") await pintarPersonas();
    if (nombre === "persona") await pintarPersona(id);
    if (nombre === "config") pintarConfig();
  } catch (err) {
    console.error(err);
    aviso("No se pudieron cargar los datos.", true);
  }
}

/* ---------- Personas (bento de tarjetas) ---------- */
async function pintarPersonas() {
  $("#form-persona").onsubmit = e => {
    e.preventDefault();
    const form = e.target;
    const nombre = $("#p-nombre").value.trim();
    if (!nombre) return aviso("Escribe el nombre de la persona.", true);
    accion(async () => { await D.crearPersona(nombre); form.reset(); await pintarPersonas(); }, "Persona agregada", form);
  };

  const personas = await D.listarPersonas();
  const datos = await Promise.all(personas.map(async p => ({ p, r: resumen(await D.listarNomina(p.id), CFG) })));

  const tarjeta = ({ p, r }, i) => `
    <a href="#/persona/${esc(p.id)}" class="group flex flex-col justify-between gap-6 rounded-3xl border border-stone-200 bg-white p-5 transition hover:border-niko-rojo ${i === 0 ? "md:col-span-2" : ""}">
      <div class="flex items-center gap-3">
        <span class="grid h-10 w-10 place-items-center rounded-full bg-niko-hielo font-display font-bold text-niko-rojo">${esc(p.nombre.charAt(0).toUpperCase())}</span>
        <h2 class="font-display text-lg font-bold">${esc(p.nombre)}</h2>
      </div>
      <div class="flex items-end justify-between gap-4">
        <div>
          <p class="text-sm text-stone-600">Por pagar</p>
          <p class="num font-display text-2xl font-bold text-niko-rojo">${cop(r.pendiente)}</p>
        </div>
        <p class="text-sm text-stone-600">${r.diasPend.length} días pendientes</p>
      </div>
    </a>`;

  $("#lista").innerHTML = datos.length
    ? datos.map(tarjeta).join("")
    : `<div class="col-span-full rounded-3xl border border-dashed border-stone-300 p-10 text-center text-stone-600">
         Aún no hay personas. Agrega la primera arriba.</div>`;
}

/* ---------- Nómina de una persona ---------- */
// Cambia el texto del formulario según el checkbox: "Sí almorzó" / "No almorzó"
function sincronizarEtiquetas() {
  $("#t-alm").textContent = $("#d-alm").checked ? "Sí almorzó" : "No almorzó";
  $("#t-brk").textContent = $("#d-brk").checked ? "Sí tomó break" : "No tomó break";
}

async function pintarPersona(pid) {
  const p = await D.obtenerPersona(pid);
  if (!p) { location.hash = "#/personas"; return; }

  $("#p-titulo").textContent = p.nombre;
  $("#p-inicial").textContent = p.nombre.charAt(0).toUpperCase();
  $("#p-cargo").innerHTML = CFG.cargos.map(c => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join("");
  $("#d-fecha").value = hoy();
  $("#d-alm").onchange = sincronizarEtiquetas;
  $("#d-brk").onchange = sincronizarEtiquetas;
  sincronizarEtiquetas();

  $("#btn-del-persona").onclick = () => {
    if (!confirm(`¿Eliminar a ${p.nombre} y toda su nómina?`)) return;
    accion(async () => { await D.eliminarPersona(pid); location.hash = "#/personas"; }, "Persona eliminada");
  };

  $("#form-dia").onsubmit = e => {
    e.preventDefault();
    const form = e.target;
    const dia = {
      fecha: $("#d-fecha").value,
      cargoId: $("#p-cargo").value,
      entrada: $("#d-ent").value,
      salida: $("#d-sal").value,
      almuerzo: $("#d-alm").checked,
      break: $("#d-brk").checked,
      prestamo: Number($("#d-pre").value) || 0,
      pagado: false
    };
    if (!dia.fecha || !dia.entrada || !dia.salida) return aviso("Completa fecha, entrada y salida.", true);
    accion(async () => {
      await D.crearDia(pid, dia);
      form.reset();                       // vuelve a los valores por defecto del HTML
      $("#d-fecha").value = hoy();
      sincronizarEtiquetas();
      await pintarNomina(pid);
    }, "Día agregado", form);
  };

  await pintarNomina(pid);
}

async function pintarNomina(pid) {
  const filas = await D.listarNomina(pid);
  const r = resumen(filas, CFG);
  const chips = r.diasPend.map(f => `<span class="rounded-full bg-white px-2.5 py-1 num">${esc(f)}</span>`).join("");

  $("#bento").innerHTML = `
    <div class="col-span-2 rounded-3xl bg-niko-rojo p-6 text-white lg:col-span-2">
      <p class="text-sm text-white/80">Por pagar</p>
      <p class="num mt-2 font-display text-4xl font-bold">${cop(r.pendiente)}</p>
      <p class="mt-2 text-sm text-white/80">${r.diasPend.length} días sin pagar</p>
    </div>
    <div class="rounded-3xl border border-stone-200 bg-white p-5">
      <p class="text-sm text-stone-600">Ya pagado</p>
      <p class="num mt-2 font-display text-2xl font-bold">${cop(r.pagado)}</p>
    </div>
    <div class="rounded-3xl border border-stone-200 bg-white p-5">
      <p class="text-sm text-stone-600">Tiempo de más</p>
      <p class="num mt-2 font-display text-2xl font-bold">${hm(r.extraMin)}</p>
    </div>
    <div class="rounded-3xl border border-stone-200 bg-white p-5">
      <p class="text-sm text-stone-600">Horas trabajadas</p>
      <p class="num mt-2 font-display text-2xl font-bold">${hm(r.trabMin)}</p>
    </div>
    <div class="col-span-2 rounded-3xl bg-niko-hielo p-5 lg:col-span-3">
      <p class="text-sm font-semibold text-stone-800">Días sin pagar</p>
      <p class="mt-3 flex flex-wrap gap-1.5 text-sm">${chips || '<span class="text-stone-700">Todo pagado</span>'}</p>
      ${r.incompletos ? `<p class="mt-3 text-xs text-stone-700">${r.incompletos} día(s) sin hora de entrada o salida no suman al total.</p>` : ""}
    </div>`;

  const fila = d => {
    const c = calcDia(d, CFG);
    const n = fn => c.ok ? fn() : `<span class="text-stone-400">—</span>`;
    const hora = campo => `<input type="time" data-id="${esc(d.id)}" data-f="${campo}" value="${esc(d[campo])}" class="rounded-lg border border-stone-300 px-2 py-1 text-sm">`;
    const check = campo => `<label class="inline-flex items-center gap-2 whitespace-nowrap text-xs font-medium">
      <input type="checkbox" data-id="${esc(d.id)}" data-f="${campo}" ${d[campo] ? "checked" : ""} class="h-4 w-4 accent-[#B3122E]">
      ${d[campo] ? "Sí" : "No"}</label>`;
    return `<tr class="border-t border-stone-100 hover:bg-stone-50">
      <td class="num whitespace-nowrap p-3 font-medium">${esc(d.fecha)}</td>
      <td>${esc(c.cargo || "—")}${c.huerfano ? ` <span class="text-xs text-amber-700">(cargo borrado)</span>` : ""}</td>
      <td>${hora("entrada")}</td>
      <td>${hora("salida")}</td>
      <td class="text-center">${check("almuerzo")}</td>
      <td class="text-center">${check("break")}</td>
      <td class="num">${n(() => hm(c.trab))}</td>
      <td class="num">${n(() => hm(c.normal))}</td>
      <td class="num">${n(() => hm(c.extra))}</td>
      <td class="num">${n(() => cop(c.pago))}</td>
      <td><input type="number" min="0" data-id="${esc(d.id)}" data-f="prestamo" value="${d.prestamo || 0}" aria-label="Préstamo" class="w-28 rounded-lg border border-stone-300 px-2 py-1 text-sm num"></td>
      <td class="num font-semibold">${n(() => cop(c.neto))}</td>
      <td class="text-center">${check("pagado")}</td>
      <td><button type="button" data-del="${esc(d.id)}" class="rounded-lg p-2 text-stone-500 hover:bg-red-50 hover:text-red-700" aria-label="Eliminar día">${ICON_TRASH}</button></td>
    </tr>`;
  };

  $("#tbody").innerHTML = filas.map(fila).join("") ||
    `<tr><td colspan="14" class="p-8 text-center text-stone-600">Sin días registrados todavía.</td></tr>`;

  $("#tbody").onchange = e => {
    const t = e.target, campo = t.dataset.f;
    if (!campo) return;
    const valor = t.type === "checkbox" ? t.checked : t.type === "number" ? Number(t.value) || 0 : t.value;
    accion(async () => { await D.actualizarDia(pid, t.dataset.id, { [campo]: valor }); await pintarNomina(pid); });
  };

  $("#tbody").onclick = e => {
    const b = e.target.closest("[data-del]");
    if (!b || !confirm("¿Eliminar este día?")) return;
    accion(async () => { await D.eliminarDia(pid, b.dataset.del); await pintarNomina(pid); }, "Día eliminado");
  };
}

/* ---------- Configuración ---------- */
function pintarConfig() {
  const L = structuredClone(CFG);
  $("#c-jor").value = L.jornada;
  $("#c-alm").value = L.almuerzo;
  $("#c-brk").value = L.break;

  // Antes de re-pintar la lista, guarda lo que el usuario escribió.
  const leer = () => document.querySelectorAll("#cargos [data-id]").forEach(i => {
    const c = L.cargos.find(x => x.id === i.dataset.id);
    if (c) c[i.dataset.k] = i.dataset.k === "tarifa" ? Number(i.value) || 0 : i.value;
  });

  const pintar = () => {
    $("#cargos").innerHTML = L.cargos.map(c => `
      <div class="flex items-center gap-2">
        <input data-id="${esc(c.id)}" data-k="nombre" value="${esc(c.nombre)}" aria-label="Nombre del cargo"
               class="flex-1 rounded-xl border border-stone-300 px-3 py-2.5">
        <input data-id="${esc(c.id)}" data-k="tarifa" type="number" min="0" value="${c.tarifa}" aria-label="Tarifa de un día completo"
               class="num w-40 rounded-xl border border-stone-300 px-3 py-2.5">
        <button type="button" data-rm="${esc(c.id)}" aria-label="Quitar cargo"
                class="rounded-lg p-2.5 text-stone-500 hover:bg-red-50 hover:text-red-700">${ICON_TRASH}</button>
      </div>`).join("");
  };
  pintar();

  $("#add-cargo").onclick = () => {
    leer();
    L.cargos.push({ id: nuevoId(), nombre: "Nuevo cargo", tarifa: 60000 });
    pintar();
  };

  $("#cargos").onclick = e => {
    const b = e.target.closest("[data-rm]");
    if (!b) return;
    leer();
    L.cargos = L.cargos.filter(c => c.id !== b.dataset.rm);
    pintar();
  };

  $("#form-cfg").onsubmit = e => {
    e.preventDefault();
    leer();
    if (!L.cargos.length) return aviso("Agrega al menos un cargo.", true);
    L.jornada = Number($("#c-jor").value) || DEF.jornada;
    L.almuerzo = Number($("#c-alm").value) || 0;
    L.break = Number($("#c-brk").value) || 0;
    accion(async () => { await D.guardarCfg(L); CFG = L; location.hash = "#/personas"; }, "Configuración guardada", e.target);
  };
}

/* ---------- Arranque ---------- */
$("#anio").textContent = new Date().getFullYear();
window.addEventListener("hashchange", route);
route();
