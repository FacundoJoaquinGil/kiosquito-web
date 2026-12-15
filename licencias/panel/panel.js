// Panel de administración. Sin dependencias; todo texto del servidor se escribe con textContent.
'use strict';

const $ = (id) => document.getElementById(id);
const fecha = (iso) => (iso ? new Date(iso).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
let token = sessionStorage.getItem('token');

async function api(ruta, opciones = {}) {
  const respuesta = await fetch(`api${ruta}`, {
    ...opciones,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  const datos = await respuesta.json().catch(() => ({}));
  if (respuesta.status === 401 && ruta !== '/ingresar') salir();
  if (!respuesta.ok) throw new Error(datos.error?.mensaje ?? 'Error del servidor');
  return datos;
}

function celda(fila, texto, clase) {
  const td = document.createElement('td');
  td.textContent = texto;
  if (clase) td.className = clase;
  fila.appendChild(td);
  return td;
}

function boton(td, texto, accion, deshabilitado = false, peligro = false) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = peligro ? 'chico peligro' : 'chico';
  b.textContent = texto;
  b.disabled = deshabilitado;
  b.addEventListener('click', () => accion().catch((e) => ($('error-general').textContent = e.message)));
  td.appendChild(b);
}

async function cargarLicencias() {
  const lista = await api(`/licencias?buscar=${encodeURIComponent($('buscar-licencias').value)}`);
  const cuerpo = $('tabla-licencias');
  cuerpo.replaceChildren();
  for (const l of lista) {
    const fila = document.createElement('tr');
    celda(fila, `${l.email}${l.nombre ? ` · ${l.nombre}` : ''}`);
    celda(fila, l.tipo === 'ADICIONAL' ? 'Adicional' : 'Nueva');
    celda(fila, l.edicion);
    celda(fila, `…${l.claveFinal}`, 'mono');
    celda(
      fila,
      l.revocadaEn ? `De baja: ${l.motivoRevocacion}` : l.activadaEn ? `Activa desde ${fecha(l.activadaEn)} (${l.variante ?? ''})` : 'Sin activar',
      l.revocadaEn ? 'baja' : l.activadaEn ? 'ok' : '',
    );
    celda(fila, fecha(l.ultimaRevisionEn));
    const acciones = celda(fila, '');
    if (!l.revocadaEn) {
      boton(acciones, 'Dar de baja', async () => {
        const motivo = prompt(`Motivo de la baja de la licencia de ${l.email} (contracargo, reembolso, clave filtrada…):`);
        if (!motivo) return;
        await api(`/licencias/${l.id}/revocar`, { method: 'POST', body: JSON.stringify({ motivo }) });
        await cargarLicencias();
      }, false, true);
    }
    cuerpo.appendChild(fila);
  }
}

async function cargarPruebas() {
  const lista = await api(`/pruebas?buscar=${encodeURIComponent($('buscar-pruebas').value)}`);
  const cuerpo = $('tabla-pruebas');
  cuerpo.replaceChildren();
  for (const p of lista) {
    const fila = document.createElement('tr');
    celda(fila, p.email);
    celda(fila, fecha(p.inicio));
    celda(fila, fecha(p.vence));
    celda(fila, `${p.vigente ? 'Vigente' : 'Vencida'}${p.extendidaEn ? ' · extendida' : ''}`, p.vigente ? 'ok' : 'baja');
    celda(fila, fecha(p.ultimaRevisionEn));
    const acciones = celda(fila, '');
    boton(
      acciones,
      p.extendidaEn ? 'Ya extendida' : 'Extender 7 días',
      async () => {
        if (!confirm(`¿Extender 7 días la prueba de ${p.email}? Solo se puede una vez.`)) return;
        await api(`/pruebas/${p.id}/extender`, { method: 'POST' });
        await cargarPruebas();
      },
      Boolean(p.extendidaEn),
    );
    cuerpo.appendChild(fila);
  }
}

async function cargarEventos() {
  const lista = await api('/eventos');
  const cuerpo = $('tabla-eventos');
  cuerpo.replaceChildren();
  for (const e of lista) {
    const fila = document.createElement('tr');
    celda(fila, fecha(e.en));
    celda(fila, e.actor);
    celda(fila, e.tipo);
    celda(fila, JSON.stringify(e.detalle), 'mono');
    cuerpo.appendChild(fila);
  }
}

const cargas = { licencias: cargarLicencias, pruebas: cargarPruebas, eventos: cargarEventos };

function mostrar(seccion) {
  for (const nombre of Object.keys(cargas)) {
    $(`seccion-${nombre}`).hidden = nombre !== seccion;
    document.querySelector(`[data-seccion=${nombre}]`).classList.toggle('activa', nombre === seccion);
  }
  $('error-general').textContent = '';
  cargas[seccion]().catch((e) => ($('error-general').textContent = e.message));
}

function entrar() {
  $('ingreso').hidden = true;
  $('panel').hidden = false;
  mostrar('licencias');
}

function salir() {
  token = null;
  sessionStorage.removeItem('token');
  $('panel').hidden = true;
  $('ingreso').hidden = false;
}

$('form-ingreso').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const datos = Object.fromEntries(new FormData(evento.target));
  try {
    token = (await api('/ingresar', { method: 'POST', body: JSON.stringify(datos) })).token;
    sessionStorage.setItem('token', token);
    $('error-ingreso').textContent = '';
    evento.target.reset();
    entrar();
  } catch (e) {
    $('error-ingreso').textContent = e.message;
  }
});

$('form-emitir').addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const datos = Object.fromEntries(new FormData(evento.target));
  for (const campo of ['nombre', 'cuit', 'nota']) if (datos[campo] === '') datos[campo] = null;
  try {
    const { clave, licencia } = await api('/licencias', { method: 'POST', body: JSON.stringify(datos) });
    $('clave-email').textContent = licencia.email;
    $('clave-tipo').textContent = licencia.tipo === 'ADICIONAL' ? 'licencia adicional: corresponde el descuento' : 'licencia nueva';
    $('clave-valor').textContent = clave;
    $('clave-emitida').hidden = false;
    $('error-emitir').textContent = '';
    evento.target.reset();
    await cargarLicencias();
  } catch (e) {
    $('error-emitir').textContent = e.message;
  }
});

document.querySelectorAll('[data-seccion]').forEach((b) => b.addEventListener('click', () => mostrar(b.dataset.seccion)));
$('salir').addEventListener('click', salir);
let espera;
for (const [campo, carga] of [['buscar-licencias', cargarLicencias], ['buscar-pruebas', cargarPruebas]]) {
  $(campo).addEventListener('input', () => {
    clearTimeout(espera);
    espera = setTimeout(() => carga().catch((e) => ($('error-general').textContent = e.message)), 300);
  });
}

if (token) entrar();
