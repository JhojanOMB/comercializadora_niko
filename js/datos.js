/* Acceso a datos en Firestore.
   Estructura:
   config/general            -> jornada, almuerzo, break, cargos[]
   personas/{pid}            -> nombre
   personas/{pid}/nomina/{id}-> fecha, cargoId, entrada, salida, almuerzo, break, prestamo, pagado */

import { db } from "./firebase.js";
import { DEF } from "./calculo.js";

const cfgRef = () => db.collection("config").doc("general");
const personas = () => db.collection("personas");
const nomina = pid => personas().doc(pid).collection("nomina");
const conId = d => ({ id: d.id, ...d.data() });

export async function leerCfg() {
  const d = await cfgRef().get();
  return d.exists ? { ...structuredClone(DEF), ...d.data() } : structuredClone(DEF);
}
export const guardarCfg = cfg => cfgRef().set(cfg);

export async function listarPersonas() {
  return (await personas().orderBy("nombre").get()).docs.map(conId);
}
export async function obtenerPersona(pid) {
  if (!pid) return null;
  const d = await personas().doc(pid).get();
  return d.exists ? conId(d) : null;
}
export const crearPersona = nombre => personas().add({ nombre: String(nombre ?? "").trim() });
export const actualizarPersona = (pid, nombre) =>
  personas().doc(pid).update({ nombre: String(nombre ?? "").trim() });

export async function eliminarPersona(pid) {
  const dias = (await nomina(pid).get()).docs;
  const lote = db.batch();
  dias.forEach(d => lote.delete(d.ref));
  lote.delete(personas().doc(pid));
  await lote.commit();
}

export async function listarNomina(pid) {
  return (await nomina(pid).orderBy("fecha").get()).docs.map(conId);
}
export const crearDia = (pid, dia) => nomina(pid).add(dia);
export const actualizarDia = (pid, id, campos) => nomina(pid).doc(id).update(campos);
export const eliminarDia = (pid, id) => nomina(pid).doc(id).delete();