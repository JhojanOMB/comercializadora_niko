import { DEF, cop, hm, calcDia, resumen } from "./calculo.js";
import * as D from "./datos.js";
import { configurado } from "./firebase.js";

/* ---------- Utilidades ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
}[c]));
const nuevoId = () => "c" + Date.now().toString(36);
const hoy = () => new Date().toLocaleDateString("sv");
const SVG = d => `<svg viewBox="0 0 24 24" class="h-4 w-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON_TRASH = SVG("M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13");

let CFG = structuredClone(DEF);
let filtroTexto = "";
let filtroEstado = "todos";
let filasNomina = [];

/* Skeletons: bloques grises con brillo mientras llegan los datos */
const SK = (cls = "") => `<div class="skeleton max-w-full ${cls}" aria-hidden="true"></div>`;
const esqueletoPersonas = () => [0, 1, 2].map(i => `
  <div class="flex min-w-0 flex-col justify-between gap-6 rounded-3xl border border-stone-200 bg-white p-5 ${i === 0 ? "md:col-span-2" : ""}">
    ${SK("h-10 w-44")}${SK("h-8 w-32")}
  </div>`).join("");
const esqueletoBento = () =>
  `${SK("col-span-2 h-36 lg:col-span-2")}${SK("h-28")}${SK("h-28")}${SK("h-28")}${SK("col-span-2 h-28 lg:col-span-3")}`;
const esqueletoFilas = () => [0, 1, 2, 3].map(() =>
  `<tr class="border-t border-stone-100"><td colspan="14" class="p-3">${SK("h-6 w-full")}</td></tr>`).join("");

/* Ayuda desplegable: ajustada para no desbordarse en pantallas pequeñas */
const ayuda = t => `<details class="relative ml-1 inline-block shrink-0 align-middle">
  <summary class="inline-flex h-6 w-6 cursor-pointer list-none items-center justify-center rounded-full border border-stone-300 bg-white text-xs font-bold text-stone-700 touch-manipulation transition-colors hover:border-niko-rojo hover:text-niko-rojo focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-niko-rojo" aria-label="Ayuda">?</summary>
  <p class="fixed inset-x-4 z-30 mt-1.5 rounded-xl border border-stone-200 bg-white p-3 text-xs font-normal leading-relaxed text-stone-700 shadow-xl sm:absolute sm:inset-x-auto sm:left-0 sm:w-64">${esc(t)}</p>
</details>`;

/* Avisos y acciones con manejo de error */
function aviso(msg, error = false) {
  const t = $("#toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.toggle("error", Boolean(error));
  t.classList.toggle("border-red-500/50", Boolean(error));
  t.classList.remove("hidden");
  clearTimeout(aviso.timer);
  aviso.timer = setTimeout(() => t.classList.add("hidden"), 3400);
}

async function accion(fn, ok = "", form = null) {
  const botones = form ? [...form.querySelectorAll("button, input[type='submit']")] : [];
  if (form) {
    form.setAttribute("aria-busy", "true");
    botones.forEach(b => { b.disabled = true; });
  }
  try {
    await fn();
    if (ok) aviso(ok, false);
  } catch (err) {
    console.error(err);
    aviso("No se pudo completar la acción. Revisa la conexión o la configuración de Firebase.", true);
  } finally {
    if (form) {
      form.removeAttribute("aria-busy");
      botones.forEach(b => { b.disabled = false; });
    }
  }
}

/* Solicita doble clic en el mismo botón para acciones destructivas */
function pedirConfirmacion(btn, mensajeInicial, mensajeConfirmar) {
  if (!btn) return false;
  if (btn.dataset.confirmar === "1") {
    delete btn.dataset.confirmar;
    return true;
  }
  btn.dataset.confirmar = "1";
  const textoOriginal = btn.dataset.textoOriginal ?? btn.innerHTML;
  btn.dataset.textoOriginal = textoOriginal;
  btn.textContent = mensajeConfirmar;
  aviso(mensajeInicial, true);
  clearTimeout(btn._confirmTimer);
  btn._confirmTimer = setTimeout(() => {
    delete btn.dataset.confirmar;
    if (btn.isConnected) btn.innerHTML = textoOriginal;
  }, 4000);
  return false;
}

/* ---------- Router y carga AJAX de vistas ---------- */
const VISTAS = ["personas", "persona", "config"];
let navegacion = 0;

async function cargarVista(nombre) {
  const main = $("#main");
  main.classList.add("min-w-0", "overflow-x-clip");
  main.innerHTML = `<div class="min-w-0 space-y-6" aria-busy="true" aria-label="Cargando vista">${SK("h-9 w-56 max-w-full")}${SK("h-40 w-full")}</div>`;
  try {
    const r = await fetch(`vistas/${nombre}.html`, { cache: "no-store" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    main.innerHTML = await r.text();
    if (nombre === "personas") {
      const lista = $("#lista");
      if (lista) lista.innerHTML = esqueletoPersonas();
    }
    if (nombre === "persona") {
      const bento = $("#bento");
      const tbody = $("#tbody");
      if (bento) bento.innerHTML = esqueletoBento();
      if (tbody) tbody.innerHTML = esqueletoFilas();
    }
  } catch (err) {
    console.error(err);
    main.innerHTML = `<div class="rounded-2xl border border-red-200 bg-red-50 p-5 text-red-900" role="alert">
      <p class="font-semibold">No se pudo cargar la vista.</p>
      <p class="mt-1 text-sm">Abre la carpeta con un servidor local, por ejemplo <code class="rounded bg-red-100 px-1.5 py-0.5">python -m http.server</code>.</p>
    </div>`;
    return false;
  }
  main.querySelectorAll("[data-ayuda]").forEach(s => {
    s.outerHTML = ayuda(s.dataset.ayuda);
  });
  document.querySelectorAll("[data-nav]").forEach(a => {
    const activa = a.dataset.nav === nombre;
    if (activa) {
      a.setAttribute("aria-current", "page");
    } else {
      a.removeAttribute("aria-current");
    }
  });
  main.focus({ preventScroll: true });
  return true;
}

async function route() {
  const main = $("#main");
  if (!configurado) {
    main.innerHTML = `<div class="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-950" role="alert">
      <p class="font-semibold">Falta configurar Firebase.</p>
      <p class="mt-1 text-sm">Verifica tu configuración en <code class="rounded bg-amber-100 px-1.5 py-0.5">js/firebase.js</code> o los secretos de despliegue.</p>
    </div>`;
    return;
  }
  const [, vista = "personas", id] = (location.hash || "#/personas").split("/");
  const nombre = VISTAS.includes(vista) ? vista : "personas";

  const turno = ++navegacion;
  const ok = await cargarVista(nombre);
  if (!ok || turno !== navegacion) return;

  try {
    const cfgCargada = await D.leerCfg();
    if (turno !== navegacion) return;
    CFG = cfgCargada ? structuredClone(cfgCargada) : structuredClone(DEF);

    if (nombre === "personas") await pintarPersonas(turno);
    if (nombre === "persona") await pintarPersona(id, turno);
    if (nombre === "config") pintarConfig();
  } catch (err) {
    console.error(err);
    if (turno === navegacion) {
      aviso("No se pudieron cargar los datos desde Firebase.", true);
    }
  }
}

/* ---------- Personas (bento de tarjetas) ---------- */
async function pintarPersonas(turno = navegacion) {
  const form = $("#form-persona");
  const inputNombre = $("#p-nombre");
  const errorNombre = $("#p-nombre-error");

  const limpiarError = () => {
    if (!errorNombre) return;
    errorNombre.textContent = "";
    errorNombre.classList.add("hidden");
    inputNombre?.removeAttribute("aria-invalid");
  };

  const mostrarError = msg => {
    if (errorNombre) {
      errorNombre.textContent = msg;
      errorNombre.classList.remove("hidden");
    }
    inputNombre?.setAttribute("aria-invalid", "true");
    inputNombre?.focus();
    aviso(msg, true);
  };

  if (form) {
    form.classList.add("min-w-0");
    inputNombre?.addEventListener("input", limpiarError);

    form.onsubmit = e => {
      e.preventDefault();
      const nombre = (inputNombre?.value || "").trim();
      if (!nombre) {
        return mostrarError("Escribe el nombre de la persona.");
      }
      limpiarError();
      accion(async () => {
        await D.crearPersona(nombre);
        form.reset();
        limpiarError();
        await pintarPersonas(navegacion);
      }, "Persona agregada", form);
    };
  }

  const personas = await D.listarPersonas();
  const datos = await Promise.all(
    personas.map(async p => ({
      p,
      r: resumen(await D.listarNomina(p.id), CFG)
    }))
  );
  if (turno !== navegacion) return;

  const tarjeta = ({ p, r }, i) => `
    <a href="#/persona/${esc(p.id)}" class="group flex min-h-32 min-w-0 flex-col justify-between gap-6 rounded-3xl border border-stone-200 glass p-5 touch-manipulation transition-colors duration-200 hover:border-niko-rojo focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-niko-rojo focus-visible:ring-offset-2 ${i === 0 ? "md:col-span-2" : ""}">
      <div class="flex min-w-0 items-center gap-3">
        <span aria-hidden="true" class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-niko-hielo font-display font-bold text-niko-rojo">${esc((p.nombre || "?").charAt(0).toUpperCase())}</span>
        <h2 class="min-w-0 truncate font-display text-lg font-bold text-stone-900">${esc(p.nombre)}</h2>
      </div>
      <div class="flex flex-wrap items-end justify-between gap-2 sm:gap-4">
        <div class="min-w-0">
          <p class="text-sm text-stone-600">Por pagar</p>
          <p class="num font-display text-2xl font-bold text-niko-rojo tabular-nums">${cop(r.pendiente)}</p>
        </div>
        <p class="text-sm text-stone-600 tabular-nums">${r.diasPend.length} días pendientes</p>
      </div>
    </a>`;

  const lista = $("#lista");
  if (lista) {
    lista.classList.add("min-w-0");
    lista.innerHTML = datos.length
      ? datos.map(tarjeta).join("")
      : `<div class="col-span-full min-w-0 rounded-3xl border border-dashed border-stone-300 bg-white/60 p-8 text-center text-sm text-stone-600 sm:p-10 sm:text-base">
           Aún no hay personas. Agrega la primera arriba.
         </div>`;
  }
}

/* ---------- Nómina de una persona ---------- */
function sincronizarEtiquetas() {
  const almCheck = $("#d-alm");
  const almInput = $("#d-alm-min");
  const almBadge = $("#alm-min-badge");
  const almAsk = $("#alm-ask");
  const brkCheck = $("#d-brk");
  const brkInput = $("#d-brk-min");
  const brkBadge = $("#brk-min-badge");
  const brkAsk = $("#brk-ask");

  if (almCheck && almInput && almBadge && almAsk) {
    if (!almCheck.checked) {
      almInput.value = "0";
      almInput.disabled = true;
      almInput.classList.add("bg-stone-100", "opacity-70", "cursor-not-allowed");
      almAsk.classList.add("hidden");
      almBadge.textContent = "0 min";
    } else {
      almInput.disabled = false;
      almInput.classList.remove("bg-stone-100", "opacity-70", "cursor-not-allowed");
      almAsk.classList.remove("hidden");
      almBadge.textContent = `${almInput.value || 0} min`;
    }
  }
  if (brkCheck && brkInput && brkBadge && brkAsk) {
    if (!brkCheck.checked) {
      brkInput.value = "0";
      brkInput.disabled = true;
      brkInput.classList.add("bg-stone-100", "opacity-70", "cursor-not-allowed");
      brkAsk.classList.add("hidden");
      brkBadge.textContent = "0 min";
    } else {
      brkInput.disabled = false;
      brkInput.classList.remove("bg-stone-100", "opacity-70", "cursor-not-allowed");
      brkAsk.classList.remove("hidden");
      brkBadge.textContent = `${brkInput.value || 0} min`;
    }
  }
}

function configurarEdicionNombre(pid, persona) {
  const btnEditar = $("#btn-editar-nombre");
  const formEditar = $("#form-editar-nombre");
  const inputNombre = $("#input-nombre-persona");
  const btnCancelar = $("#btn-cancelar-nombre");

  if (!btnEditar || !formEditar || !inputNombre) return;

  const cerrarEdicion = () => {
    inputNombre.value = persona.nombre || "";
    formEditar.classList.add("hidden");
  };

  btnEditar.onclick = () => {
    inputNombre.value = persona.nombre || "";
    formEditar.classList.remove("hidden");
    inputNombre.focus();
    inputNombre.select();
  };

  if (btnCancelar) {
    btnCancelar.onclick = cerrarEdicion;
  }

  formEditar.onsubmit = e => {
    e.preventDefault();
    const nuevoNombre = (inputNombre.value || "").trim();
    if (!nuevoNombre) {
      inputNombre.focus();
      return aviso("Escribe un nombre válido.", true);
    }
    if (nuevoNombre === persona.nombre) {
      cerrarEdicion();
      return;
    }
    accion(async () => {
      await D.actualizarPersona(pid, nuevoNombre);
      persona.nombre = nuevoNombre;
      const titulo = $("#p-titulo");
      const inicial = $("#p-inicial");
      if (titulo) titulo.textContent = nuevoNombre;
      if (inicial) inicial.textContent = nuevoNombre.charAt(0).toUpperCase();
      cerrarEdicion();
    }, "Nombre actualizado", formEditar);
  };
}

async function pintarPersona(pid, turno = navegacion) {
  const p = await D.obtenerPersona(pid);
  if (turno !== navegacion) return;
  if (!p) {
    location.hash = "#/personas";
    return;
  }

  const pTitulo = $("#p-titulo");
  const pInicial = $("#p-inicial");
  const pCargo = $("#p-cargo");
  const dFecha = $("#d-fecha");
  const dAlm = $("#d-alm");
  const dAlmInput = $("#d-alm-min");
  const dBrk = $("#d-brk");
  const dBrkInput = $("#d-brk-min");
  if (pTitulo) pTitulo.textContent = p.nombre;
  if (pInicial) pInicial.textContent = (p.nombre || "?").charAt(0).toUpperCase();
  if (pCargo) pCargo.innerHTML = CFG.cargos.map(c =>
    `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`
  ).join("");
  if (dFecha) dFecha.value = hoy();
  if (dAlm) dAlm.onchange = sincronizarEtiquetas;
  if (dBrk) dBrk.onchange = sincronizarEtiquetas;
  if (dAlmInput) dAlmInput.oninput = sincronizarEtiquetas;
  if (dBrkInput) dBrkInput.oninput = sincronizarEtiquetas;
  sincronizarEtiquetas();

  configurarEdicionNombre(pid, p);

  const btnDel = $("#btn-del-persona");
  if (btnDel) {
    btnDel.onclick = () => {
      const listo = pedirConfirmacion(
        btnDel,
        `Pulsa de nuevo para eliminar a ${p.nombre} y su nómina.`,
        "Confirmar eliminar"
      );
      if (!listo) return;
      accion(async () => {
        await D.eliminarPersona(pid);
        location.hash = "#/personas";
      }, "Persona eliminada");
    };
  }

  const modal = $("#modal-dia");
  const formDia = $("#form-dia");
  let btnSubmitDia = null;

  const abrirModal = () => {
    if (!modal) return;
    formDia?.reset();
    $("#d-fecha").value = hoy();
    if (formDia) delete formDia.dataset.editingId;
    if (btnSubmitDia) btnSubmitDia.textContent = "Agregar día";
    // Checkboxes marcados por defecto con valores de configuración
    $("#d-alm").checked = true;
    $("#d-brk").checked = true;
    $("#d-alm-min").value = CFG.almuerzo || 45;
    $("#d-brk-min").value = CFG.break || 15;
    sincronizarEtiquetas();
    modal.showModal();
    $("#d-ent")?.focus();
  };
  const cerrarModal = () => modal?.close();

  if (formDia) {
    formDia.classList.add("min-w-0");
    btnSubmitDia = formDia.querySelector("button[type='submit']");
    formDia.onsubmit = e => {
      e.preventDefault();
      const form = e.target;
      const editingId = form.dataset.editingId;
      const prestamoRaw = Number($("#d-pre").value);
      const almMin = Number($("#d-alm-min").value) || 0;
      const brkMin = Number($("#d-brk-min").value) || 0;
      const dia = {
        fecha: $("#d-fecha").value,
        cargoId: $("#p-cargo").value,
        entrada: $("#d-ent").value,
        salida: $("#d-sal").value,
        almuerzo: $("#d-alm").checked,
        almuerzoMin: almMin,
        break: $("#d-brk").checked,
        breakMin: brkMin,
        prestamo: Number.isFinite(prestamoRaw) && prestamoRaw > 0 ? prestamoRaw : 0,
        pagado: editingId ? ($("#d-pagado") ? $("#d-pagado").checked : false) : false
      };
      if (!dia.fecha || !dia.entrada || !dia.salida) {
        return aviso("Completa fecha, entrada y salida.", true);
      }
      accion(async () => {
        if (editingId) {
          await D.actualizarDia(pid, editingId, dia);
          delete form.dataset.editingId;
          if (btnSubmitDia) btnSubmitDia.textContent = "Agregar día";
          $("#modal-dia-titulo").textContent = "Registrar día trabajado";
          $("#btn-cancelar-modal-dia").textContent = "Cancelar";
        } else {
          await D.crearDia(pid, dia);
        }
        form.reset();
        $("#d-fecha").value = hoy();
        sincronizarEtiquetas();
        await pintarNomina(pid, navegacion);
        modal?.close();
      }, editingId ? "Día actualizado" : "Día agregado", form);
    };
  }

  $("#btn-abrir-modal-dia")?.addEventListener("click", abrirModal);
  const cerrarModalDia = () => {
    if (formDia) delete formDia.dataset.editingId;
    if (btnSubmitDia) btnSubmitDia.textContent = "Agregar día";
    const grupoPago = $("#grupo-pago-edicion");
    if (grupoPago) grupoPago.classList.add("hidden");
    const chkPagado = $("#d-pagado");
    if (chkPagado) chkPagado.checked = false;
    $("#modal-dia-titulo").textContent = "Registrar día trabajado";
    $("#btn-cancelar-modal-dia").textContent = "Cancelar";
    cerrarModal();
  };

  $("#btn-cerrar-modal-dia")?.addEventListener("click", cerrarModalDia);
  $("#btn-cancelar-modal-dia")?.addEventListener("click", cerrarModalDia);

  await pintarNomina(pid, turno);

  // Abre el modal precargado para editar un día existente
  window.abrirModalEdicion = async idDia => {
    if (!modal || !formDia) return;

    const dia = filasNomina.find(d => d.id === idDia);
    if (!dia) return;

    // Para datos antiguos: si tiene almuerzoMin/breakMin usarlos, si no, inferir de almuerzo/break booleano + cfg
    const almMin = Number(dia.almuerzoMin !== undefined ? dia.almuerzoMin : (dia.almuerzo === true ? CFG.almuerzo || 45 : 0));
    const brkMin = Number(dia.breakMin !== undefined ? dia.breakMin : (dia.break === true ? CFG.break || 15 : 0));

    // Precargar valores en el formulario
    $("#d-fecha").value = dia.fecha;
    $("#p-cargo").value = dia.cargoId || "";
    $("#d-ent").value = dia.entrada || "";
    $("#d-sal").value = dia.salida || "";
    $("#d-pre").value = Number.isFinite(Number(dia.prestamo)) ? Number(dia.prestamo) : 0;

    // Checkboxes y minutos
    $("#d-alm").checked = almMin > 0;
    $("#d-brk").checked = brkMin > 0;
    $("#d-alm-min").value = almMin;
    $("#d-brk-min").value = brkMin;

    // Badges
    $("#alm-min-badge").textContent = `${almMin} min`;
    $("#brk-min-badge").textContent = `${brkMin} min`;

    // Sincronizar estados (habilitar/deshabilitar inputs según checkbox)
    sincronizarEtiquetas();

    // Mostrar campo de pagado solo en modo edición
    const grupoPago = $("#grupo-pago-edicion");
    const chkPagado = $("#d-pagado");
    if (grupoPago && chkPagado) {
      grupoPago.classList.remove("hidden");
      chkPagado.checked = dia.pagado === true;
    }

    // Marcar el form como modo edición guardando el id del día
    formDia.dataset.editingId = idDia;
    $("#modal-dia-titulo").textContent = "Editar día trabajado";
    $("#btn-cancelar-modal-dia").textContent = "Cerrar";
    if (btnSubmitDia) btnSubmitDia.textContent = "Guardar cambios";

    modal.showModal();
    $("#d-ent")?.focus();
  };

  // Listeners de filtros
  const filtroTextoEl = $("#filtro-texto");
  const filtroEstadoEl = $("#filtro-estado");
  const btnLimpiar = $("#btn-limpiar-filtros");
  const btnMarcarPagado = $("#btn-marcar-todos-pagado");

  if (filtroTextoEl) {
    filtroTextoEl.oninput = () => {
      filtroTexto = filtroTextoEl.value;
      pintarNomina(pid, navegacion);
    };
  }
  if (filtroEstadoEl) {
    filtroEstadoEl.onchange = () => {
      filtroEstado = filtroEstadoEl.value;
      pintarNomina(pid, navegacion);
    };
  }
  if (btnLimpiar) {
    btnLimpiar.onclick = () => {
      filtroTexto = "";
      filtroEstado = "todos";
      if (filtroTextoEl) filtroTextoEl.value = "";
      if (filtroEstadoEl) filtroEstadoEl.value = "todos";
      pintarNomina(pid, navegacion);
    };
  }
  // Estado del modal de pago múltiple
  let pagoMultipleSeleccionados = new Set();

  const abrirModalPagoMultiple = () => {
    const modal = $("#modal-pago-multiple");
    const lista = $("#pago-multiple-lista");
    const contador = $("#pago-multiple-contador");
    const totalEl = $("#pago-multiple-total");
    const chkTodos = $("#pago-multiple-seleccionar-todos");
    if (!modal || !lista || !contador || !totalEl || !chkTodos) return;

    const pendientes = filasNomina.filter(d => d.pagado !== true);
    pagoMultipleSeleccionados = new Set();

    const calcularTotal = () => {
      let total = 0;
      for (const id of pagoMultipleSeleccionados) {
        const d = filasNomina.find(x => x.id === id);
        if (d) {
          const c = calcDia(d, CFG);
          if (c.ok) total += c.neto;
        }
      }
      totalEl.textContent = cop(total);
      contador.textContent = `${pagoMultipleSeleccionados.size} día${pagoMultipleSeleccionados.size !== 1 ? "s" : ""}`;
    };

    const renderLista = () => {
      lista.innerHTML = pendientes.map(d => {
        const c = calcDia(d, CFG);
        const neto = c.ok ? c.neto : 0;
        const seleccionado = pagoMultipleSeleccionados.has(d.id);
        return `<label class="flex items-center justify-between gap-2 p-2 rounded-xl border border-stone-200 bg-white cursor-pointer touch-manipulation transition-colors hover:bg-stone-50 ${seleccionado ? "bg-niko-hielo/30 border-niko-rojo/30" : ""}">
          <div class="flex-1 min-w-0">
            <p class="text-sm font-medium text-stone-900 truncate">${esc(d.fecha)}</p>
            <p class="text-xs text-stone-500 truncate">${esc(c.cargo || "—")}</p>
          </div>
          <div class="text-right">
            <p class="num text-sm font-semibold text-stone-800 tabular-nums">${cop(neto)}</p>
            <input type="checkbox" data-id="${esc(d.id)}" class="h-4 w-4 shrink-0 accent-[#B3122E] focus-visible:ring-2 focus-visible:ring-niko-rojo ${seleccionado ? "checked" : ""}">
          </div>
        </label>`;
      }).join("");
    };

    renderLista();
    calcularTotal();

    chkTodos.checked = false;
    chkTodos.onchange = () => {
      if (chkTodos.checked) {
        pendientes.forEach(d => pagoMultipleSeleccionados.add(d.id));
      } else {
        pagoMultipleSeleccionados.clear();
      }
      renderLista();
      calcularTotal();
    };

    lista.onchange = e => {
      const chk = e.target.closest("input[type=checkbox][data-id]");
      if (!chk) return;
      const id = chk.dataset.id;
      if (chk.checked) pagoMultipleSeleccionados.add(id);
      else pagoMultipleSeleccionados.delete(id);
      // Actualizar "seleccionar todos" si todos están seleccionados
      chkTodos.checked = pendientes.length > 0 && pendientes.every(d => pagoMultipleSeleccionados.has(d.id));
      calcularTotal();
    };

    modal.showModal();
  };

  // Reemplazar btn-marcar-todos-pagado por apertura de modal de pago múltiple
  if (btnMarcarPagado) {
    btnMarcarPagado.textContent = "Pagar días pendientes";
    btnMarcarPagado.onclick = () => {
      const pendientes = filasNomina.filter(d => d.pagado !== true);
      if (pendientes.length === 0) {
        aviso("No hay días pendientes de pago");
        return;
      }
      abrirModalPagoMultiple();
    };
  }

  // Listeners del modal de pago múltiple
  const btnCerrarPagoMultiple = $("#btn-cerrar-modal-pago-multiple");
  const btnConfirmarPagoMultiple = $("#btn-confirmar-pago-multiple");

  if (btnCerrarPagoMultiple) {
    btnCerrarPagoMultiple.onclick = () => {
      $("#modal-pago-multiple")?.close();
      pagoMultipleSeleccionados = new Set();
    };
  }

  if (btnConfirmarPagoMultiple) {
    btnConfirmarPagoMultiple.onclick = async () => {
      if (pagoMultipleSeleccionados.size === 0) {
        aviso("Selecciona al menos un día", true);
        return;
      }
      btnConfirmarPagoMultiple.disabled = true;
      try {
        for (const id of pagoMultipleSeleccionados) {
          await D.actualizarDia(pid, id, { pagado: true });
        }
        $("#modal-pago-multiple")?.close();
        pagoMultipleSeleccionados = new Set();
        await pintarNomina(pid, navegacion);
        aviso("Días marcados como pagados");
      } catch (err) {
        aviso("No se pudieron marcar los días como pagados", true);
      } finally {
        btnConfirmarPagoMultiple.disabled = false;
      }
    };
  }
}

async function pintarNomina(pid, turno = navegacion) {
  const filas = await D.listarNomina(pid);
  filasNomina = filas;
  if (turno !== navegacion) return;

  const r = resumen(filas, CFG);
  let filasFiltradas = filas;
  if (filtroTexto) {
    const q = filtroTexto.toLowerCase();
    filasFiltradas = filasFiltradas.filter(d => {
      const c = calcDia(d, CFG);
      return d.fecha.toLowerCase().includes(q) || (c.cargo || "").toLowerCase().includes(q) || cop(c.pago || 0).toLowerCase().includes(q) || cop(c.neto || 0).toLowerCase().includes(q);
    });
  }
  if (filtroEstado !== "todos") {
    filasFiltradas = filasFiltradas.filter(d => { const estaPagado = d.pagado === true; return filtroEstado === "pagado" ? estaPagado : !estaPagado; });
  }

  const bento = $("#bento");
  if (bento) {
    bento.classList.add("min-w-0");
    bento.innerHTML = `
      <div class="col-span-2 min-w-0 rounded-3xl bg-niko-rojo p-5 text-white sm:p-6 lg:col-span-2">
        <p class="text-sm text-white/85">Por pagar</p>
        <p class="num mt-2 font-display text-3xl font-bold sm:text-4xl">${cop(r.pendiente)}</p>
        <p class="mt-2 text-sm text-white/85">${r.diasPend.length} días sin pagar</p>
      </div>
      <div class="min-w-0 rounded-3xl border border-stone-200 glass p-4 sm:p-5">
        <p class="text-sm text-stone-600">Ya pagado</p>
        <p class="num mt-2 font-display text-xl font-bold text-stone-900 sm:text-2xl">${cop(r.pagado)}</p>
      </div>
      <div class="min-w-0 rounded-3xl border border-stone-200 glass p-4 sm:p-5">
        <p class="text-sm text-stone-600">Tiempo de más</p>
        <p class="num mt-2 font-display text-xl font-bold text-stone-900 sm:text-2xl">${hm(r.extraMin)}</p>
      </div>
      <div class="min-w-0 rounded-3xl border border-stone-200 glass p-4 sm:p-5">
        <p class="text-sm text-stone-600">Horas trabajadas</p>
        <p class="num mt-2 font-display text-xl font-bold text-stone-900 sm:text-2xl">${hm(r.trabMin)}</p>
      </div>
      <div class="col-span-2 min-w-0 rounded-3xl bg-niko-hielo p-4 sm:p-5 lg:col-span-3">
        <p class="text-sm font-semibold text-stone-900">Días sin pagar</p>
        <p class="mt-3 flex flex-wrap gap-1.5 text-sm">${chipsFilas(filas) || '<span class="text-stone-700">Todo pagado</span>'}</p>
        ${r.incompletos ? `<p class="mt-3 text-xs text-stone-700">${r.incompletos} día(s) sin hora de entrada o salida no suman al total.</p>` : ""}
      </div>`;
  }

  const fila = d => {
    const c = calcDia(d, CFG);
    const n = fn => (c.ok ? fn() : `<span class="text-stone-500">—</span>`);
    const estaPagado = d.pagado === true;
    const filaClase = estaPagado ? "fila-pagado" : "fila-pendiente";
    const estadoHTML = estaPagado
      ? `<span class="estado-badge estado-pagado">Pagado</span>`
      : `<span class="estado-badge estado-pendiente">Por pagar</span>`;

    // Texto de pausas: mostrar estado y minutos
    const almChecked = d.almuerzo === true;
    const brkChecked = d.break === true;
    const almMin = Number(d.almuerzoMin !== undefined ? d.almuerzoMin : (almChecked ? CFG.almuerzo || 45 : 0));
    const brkMin = Number(d.breakMin !== undefined ? d.breakMin : (brkChecked ? CFG.break || 15 : 0));
    const almTexto = almChecked ? `Sí <span class="text-stone-500">${almMin} min</span>` : "No";
    const brkTexto = brkChecked ? `Sí <span class="text-stone-500">${brkMin} min</span>` : "No";

    const prestamoVal = Number.isFinite(Number(d.prestamo)) ? Number(d.prestamo) : 0;

    return `<tr class="border-t border-stone-100 transition-colors hover:bg-stone-50 ${filaClase}">
      <td class="num whitespace-nowrap p-3 font-medium text-stone-900">${esc(d.fecha)}</td>
      <td class="p-3 text-stone-800">${esc(c.cargo || "—")}${c.huerfano ? ` <span class="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900">(cargo borrado)</span>` : ""}</td>
      <td class="p-3 font-mono text-sm text-stone-800">${esc(d.entrada || "—")}</td>
      <td class="p-3 font-mono text-sm text-stone-800">${esc(d.salida || "—")}</td>
      <td class="p-3 text-center text-stone-800">${almTexto}</td>
      <td class="p-3 text-center text-stone-800">${brkTexto}</td>
      <td class="num p-3 text-stone-800">${n(() => hm(c.trab))}</td>
      <td class="num p-3 text-stone-800">${n(() => hm(c.extra))}</td>
      <td class="num p-3 text-stone-800">${n(() => cop(c.pago))}</td>
      <td class="p-3 num text-stone-800">${esc(cop(prestamoVal))}</td>
      <td class="num p-3 font-semibold text-stone-900">${n(() => cop(c.neto))}</td>
      <td class="p-3 text-center">${estadoHTML}</td>
      <td class="p-3 text-right">
        <div class="acciones-fila">
          <button type="button" data-edit="${esc(d.id)}" class="btn-editar-fila" aria-label="Editar día" title="Editar">${SVG("M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z")}</button>
          <button type="button" data-del="${esc(d.id)}" class="btn-eliminar-fila" aria-label="Eliminar día" title="Eliminar">${ICON_TRASH}</button>
        </div>
      </td>
    </tr>`;
  };

  const tbody = $("#tbody");
  if (!tbody) return;
  tbody.innerHTML = filasFiltradas.map(fila).join("") ||
    `<tr><td colspan="13" class="p-8 text-center text-stone-600">Sin días registrados todavía.</td></tr>`;

  tbody.onclick = e => {
    const editar = e.target.closest("[data-edit]");
    const eliminar = e.target.closest("[data-del]");
    if (editar) {
      abrirModalEdicion(editar.dataset.edit);
      return;
    }
    if (eliminar) {
      const listo = pedirConfirmacion(
        eliminar,
        "Pulsa de nuevo en la papelera para eliminar este día.",
        "¿Eliminar?"
      );
      if (!listo) return;
      accion(async () => {
        await D.eliminarDia(pid, eliminar.dataset.del);
        await pintarNomina(pid, navegacion);
      }, "Día eliminado");
    }
  };
}

/* Chips de días sin pagar para el bento */
function chipsFilas(filas) {
  return filas
    .filter(d => d.pagado !== true)
    .map(f => `<span class="rounded-full bg-white px-2.5 py-1 text-stone-900 num">${esc(f.fecha)}</span>`)
    .join("");
}

/* ---------- Configuración ---------- */
function pintarConfig() {
  const L = structuredClone(CFG);
  $("#c-jor").value = L.jornada ?? DEF.jornada;
  $("#c-alm").value = L.almuerzo ?? 0;
  $("#c-brk").value = L.break ?? 0;

  const leer = () => {
    document.querySelectorAll("#cargos [data-id]").forEach(i => {
      const c = L.cargos.find(x => x.id === i.dataset.id);
      if (!c) return;
      if (i.dataset.k === "tarifa") {
        const val = Number(i.value);
        c.tarifa = Number.isFinite(val) && val >= 0 ? val : 0;
      } else {
        c[i.dataset.k] = i.value;
      }
    });
  };

  const pintar = () => {
    const cont = $("#cargos");
    if (!cont) return;
    cont.classList.add("min-w-0");
    cont.innerHTML = L.cargos.map(c => `
      <div class="flex min-w-0 flex-col gap-2 rounded-2xl border border-stone-200/80 bg-stone-50/50 p-2.5 sm:flex-row sm:items-center sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0">
        <input type="text" data-id="${esc(c.id)}" data-k="nombre" value="${esc(c.nombre)}" aria-label="Nombre del cargo"
               class="min-h-11 w-full min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-base text-stone-900 touch-manipulation transition-colors duration-200 focus:border-niko-rojo focus:outline-none focus-visible:ring-2 focus-visible:ring-niko-rojo sm:text-sm">
        <div class="flex min-w-0 items-center gap-2 sm:contents">
          <input type="number" min="0" step="500" data-id="${esc(c.id)}" data-k="tarifa" value="${esc(c.tarifa)}" aria-label="Tarifa de un día completo"
                 class="num min-h-11 min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-base text-stone-900 touch-manipulation transition-colors duration-200 focus:border-niko-rojo focus:outline-none focus-visible:ring-2 focus-visible:ring-niko-rojo sm:w-40 sm:flex-none sm:shrink-0 sm:text-sm">
          <button type="button" data-rm="${esc(c.id)}" aria-label="Quitar cargo"
                  class="inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-stone-200 bg-white p-2.5 text-stone-600 touch-manipulation transition-colors duration-200 hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-niko-rojo sm:border-0 sm:bg-transparent">
            ${ICON_TRASH}
          </button>
        </div>
      </div>`).join("");
  };
  pintar();

  const btnAdd = $("#add-cargo");
  if (btnAdd) {
    btnAdd.onclick = () => {
      leer();
      L.cargos.push({ id: nuevoId(), nombre: "Nuevo cargo", tarifa: 60000 });
      pintar();
    };
  }

  const cargosCont = $("#cargos");
  if (cargosCont) {
    cargosCont.onclick = e => {
      const b = e.target.closest("[data-rm]");
      if (!b) return;
      leer();
      L.cargos = L.cargos.filter(c => c.id !== b.dataset.rm);
      pintar();
    };
  }

  const formCfg = $("#form-cfg");
  if (formCfg) {
    formCfg.classList.add("min-w-0");
    formCfg.onsubmit = e => {
      e.preventDefault();
      leer();
      const cargosLimpios = L.cargos
        .map(c => ({ ...c, nombre: (c.nombre || "").trim() }))
        .filter(c => c.nombre.length > 0);
      if (!cargosLimpios.length) {
        return aviso("Agrega al menos un cargo con nombre válido.", true);
      }
      L.cargos = cargosLimpios;
      const jor = Number($("#c-jor").value);
      const alm = Number($("#c-alm").value);
      const brk = Number($("#c-brk").value);
      L.jornada = Number.isFinite(jor) && jor > 0 ? jor : DEF.jornada;
      L.almuerzo = Number.isFinite(alm) && alm >= 0 ? alm : 0;
      L.break = Number.isFinite(brk) && brk >= 0 ? brk : 0;

      accion(async () => {
        await D.guardarCfg(L);
        CFG = structuredClone(L);
        location.hash = "#/personas";
      }, "Configuración guardada", formCfg);
    };
  }
}

/* ---------- Arranque ---------- */
const anioEl = $("#anio");
if (anioEl) anioEl.textContent = String(new Date().getFullYear());
window.addEventListener("hashchange", route);
route();