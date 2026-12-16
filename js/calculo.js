/* Lógica pura: sin Firebase ni DOM. Así es fácil de probar. */

export const DEF = {
  jornada: 8,      // horas de un día completo
  almuerzo: 45,    // minutos descontados si almorzó
  break: 15,       // minutos descontados si tomó break
  cargos: [
    { id: "produccion", nombre: "Producción", tarifa: 60000 },
    { id: "cocina", nombre: "Cocina", tarifa: 70000 },
    { id: "horno", nombre: "Horno", tarifa: 70000 }
  ]
};

export const cop = n => "$ " + Math.round(n || 0).toLocaleString("es-CO");

export const hm = m => `${Math.floor(m / 60)} h ${String(Math.round(m % 60)).padStart(2, "0")} min`;

const toMin = h => {
  if (!h) return null;
  const [a, b] = h.split(":").map(Number);
  return a * 60 + b;
};

/* Calcula un día. Devuelve ok:false si faltan entrada o salida. */
export function calcDia(d, cfg) {
  const ent = toMin(d.entrada), sal = toMin(d.salida);
  if (ent == null || sal == null) return { ok: false };

  let mins = sal - ent;
  if (mins < 0) mins += 1440;                       // turno que pasa de medianoche

  // Almuerzo siempre se descuenta si se tomó.
  const tomoBreak = d.break === true;
  const breakMin = Number(d.breakMin || 0);
  // Break: si se tomó, se descuenta. Si NO se tomó, se agregan esos minutos como tiempo a pagar.
  const descanso = Number(d.almuerzoMin || 0) + (tomoBreak ? breakMin : 0);
  let trab = Math.max(0, mins - descanso);
  if (!tomoBreak && breakMin > 0) {
    trab += breakMin; // Los minutos de break no tomado se pagan como tiempo extra
  }
  const jornada = cfg.jornada * 60;

  const encontrado = cfg.cargos.find(c => c.id === d.cargoId);
  const cargo = encontrado || cfg.cargos[0] || { nombre: "—", tarifa: 0 };
  const valorHora = cargo.tarifa / cfg.jornada;     // tarifa del día ÷ jornada normal

  const pago = (trab / 60) * valorHora;
  const prestamo = Number(d.prestamo) || 0;

  return {
    ok: true,
    cargo: cargo.nombre,
    huerfano: !encontrado,                          // cargo borrado de la configuración
    trab,
    normal: Math.min(trab, jornada),
    extra: Math.max(0, trab - jornada),
    valorHora,
    pago,
    prestamo,
    neto: pago - prestamo
  };
}

/* Resumen de una nómina completa. */
export function resumen(rows, cfg) {
  const r = { pagado: 0, pendiente: 0, diasPend: [], extraMin: 0, trabMin: 0, incompletos: 0 };
  for (const d of rows) {
    const c = calcDia(d, cfg);
    if (!c.ok) { r.incompletos++; continue; }
    r.extraMin += c.extra;
    r.trabMin += c.trab;
    if (d.pagado) r.pagado += c.neto;
    else { r.pendiente += c.neto; r.diasPend.push(d.fecha); }
  }
  return r;
}
