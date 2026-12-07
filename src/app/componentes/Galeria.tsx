'use client';

// Página de piezas: cada componente del mapa, aislado, con sus estados, en claro y en oscuro.
// Es la prueba del sistema de diseño antes de armar pantallas. Todos los datos son ficticios.

import { useState, type ReactNode } from 'react';
import {
  ArrowLeftRight,
  Bell,
  CalendarDays,
  ClipboardCheck,
  Clock,
  Hand,
  Inbox,
  LayoutGrid,
  Monitor,
  Moon,
  Plus,
  Send,
  Split,
  Sun,
  Trash2,
  User,
} from 'lucide-react';
import { AppBar, TabBar } from '@/componentes/AppBar';
import { ListaAvisos, type AvisoVista } from '@/componentes/Avisos';
import { AvisoCobertura, tituloAvisoCobertura } from '@/componentes/AvisoCobertura';
import { AvisoRegla } from '@/componentes/AvisoRegla';
import { Avatar, Badge } from '@/componentes/Badge';
import { Banner, EmptyState, OfflineBanner } from '@/componentes/Banner';
import { Button, IconButton } from '@/componentes/Button';
import { MesTurnos, SemanaTurnos, type DiaMes, type DiaSemana } from '@/componentes/Calendario';
import { EditorCobertura, type ReemplazosCobertura, type TipoCobertura, type ValoresCobertura } from '@/componentes/Cobertura';
import { Checkbox, SegmentedControl, Switch } from '@/componentes/Controls';
import { Cuadrante, type DiaCuadrante, type FilaCobertura, type FilaCuadrante } from '@/componentes/Cuadrante';
import { ActionItem, ActionList, Dialog } from '@/componentes/Dialog';
import { EnlaceCalendario } from '@/componentes/EnlaceCalendario';
import { EtiquetaTurno } from '@/componentes/EtiquetaTurno';
import { SelectField, TextArea, TextField } from '@/componentes/Field';
import { FestivosAnio, type AmbitoFestivo, type EstadoFestivo, type FestivoVista } from '@/componentes/Festivos';
import { FormApunteHoras, FormAusencia, FormHoras, FormPermuta } from '@/componentes/Formularios';
import { ArchivoPlanilla, ComoSeLee, PasosImportar, PersonasPlanilla, RevisionImportacion, ResumenImportacion, PieImportar, type DiaImportado, type MarcaVista, type NombrePlanilla, type TurnoImportado } from '@/componentes/Importar';
import { ListaPersonas, type PersonaFila } from '@/componentes/Personas';
import { SaldoHoras } from '@/componentes/SaldoHoras';
import { PlanillaMes, ValidarMes } from '@/componentes/Planilla';
import { MenuServiciosVista, SelectorServicio, type Servicio } from '@/componentes/SelectorServicio';
import { SkeletonList } from '@/componentes/Skeleton';
import { TarjetaSolicitud } from '@/componentes/Solicitudes';
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from '@/componentes/Tabs';
import { TarjetaOferta } from '@/componentes/TarjetaOferta';
import { TarjetaTurno } from '@/componentes/TarjetaTurno';
import { FormTipoTurno } from '@/componentes/TiposTurno';
import { Toast, ToastProvider, ToastViewport } from '@/componentes/Toast';
import { COLORES_TURNO, NOMBRE_COLOR, type ColorTurno } from '@/lib/turnos';
import { cx } from '@/lib/cx';
import { FORMATO_MIRAMAR } from '@/lib/planillaEjemplo';
import { MES_DEMO, TIPOS_CALENDARIO } from './planillaDemo';
import g from './galeria.module.css';

export type Tema = 'claro' | 'oscuro' | 'sistema';

// ---------- datos ficticios ----------

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function etiquetaFecha(anio: number, mes: number, dia: number): string {
  const f = new Date(Date.UTC(anio, mes, dia));
  return `${DIAS[f.getUTCDay()]} ${f.getUTCDate()} de ${MESES[f.getUTCMonth()]}`;
}

const SEMANA: DiaSemana[] = [
  { diaSemana: 'Lun', dia: 7, fechaLarga: 'Lunes 7 de diciembre', hoy: true, turnos: [{ sigla: 'M', color: 'ambar', nombre: 'Mañana', inicio: '08:00', fin: '15:00' }] },
  {
    diaSemana: 'Mar',
    dia: 8,
    fechaLarga: 'Martes 8 de diciembre',
    festivo: true,
    turnos: [{ sigla: 'G24', color: 'rosa', nombre: 'Guardia 24 h', inicio: '08:00', fin: '08:00', diaSiguiente: true, pendiente: true }],
  },
  { diaSemana: 'Mié', dia: 9, fechaLarga: 'Miércoles 9 de diciembre', libre: 'saliente' },
  { diaSemana: 'Jue', dia: 10, fechaLarga: 'Jueves 10 de diciembre', turnos: [{ sigla: 'T', color: 'verde', nombre: 'Tarde', inicio: '15:00', fin: '22:00' }] },
  { diaSemana: 'Vie', dia: 11, fechaLarga: 'Viernes 11 de diciembre', turnos: [{ sigla: 'M', color: 'ambar', nombre: 'Mañana', inicio: '08:00', fin: '15:00', aviso: true }] },
  { diaSemana: 'Sáb', dia: 12, fechaLarga: 'Sábado 12 de diciembre', libre: 'libre' },
  {
    diaSemana: 'Dom',
    dia: 13,
    fechaLarga: 'Domingo 13 de diciembre',
    ausencia: 'permiso',
    turnos: [{ sigla: 'M', color: 'ambar', nombre: 'Mañana', inicio: '08:00', fin: '15:00', porCambiar: true }],
  },
];

type TurnoMes = NonNullable<DiaMes['turnos']>[number];
const M: TurnoMes = { sigla: 'M', color: 'ambar', nombre: 'Mañana' };
const T: TurnoMes = { sigla: 'T', color: 'verde', nombre: 'Tarde' };
const N: TurnoMes = { sigla: 'N', color: 'violeta', nombre: 'Noche' };
const G: TurnoMes = { sigla: 'G24', color: 'rosa', nombre: 'Guardia 24 h' };

function construirMes(): DiaMes[][] {
  const plan: Record<number, Partial<DiaMes>> = {
    1: { turnos: [M] },
    2: { turnos: [T] },
    4: { turnos: [G] },
    7: { turnos: [M], hoy: true },
    8: { turnos: [{ ...G, pendiente: true }], festivo: true },
    10: { turnos: [T] },
    11: { turnos: [{ ...M, aviso: true }] },
    13: { ausencia: 'permiso', turnos: [{ ...M, porCambiar: true }] },
    14: { turnos: [M] },
    15: { turnos: [M] },
    16: { turnos: [G], seleccionado: true },
    18: { turnos: [T] },
    21: { turnos: [M] },
    22: { turnos: [T] },
    23: { turnos: [N] },
    25: { turnos: [G], festivo: true },
    28: { ausencia: 'vacaciones' },
    29: { ausencia: 'vacaciones', turnos: [{ ...T, porCambiar: true }] },
    30: { ausencia: 'vacaciones' },
    31: { ausencia: 'vacaciones' },
  };
  const celdas: DiaMes[] = [{ dia: 30, etiqueta: etiquetaFecha(2026, 10, 30), fuera: true }];
  for (let d = 1; d <= 31; d++) celdas.push({ dia: d, etiqueta: etiquetaFecha(2026, 11, d), ...plan[d] });
  for (let d = 1; d <= 3; d++) celdas.push({ dia: d, etiqueta: etiquetaFecha(2027, 0, d), fuera: true, festivo: d === 1 });
  const semanas: DiaMes[][] = [];
  for (let i = 0; i < celdas.length; i += 7) semanas.push(celdas.slice(i, i + 7));
  return semanas;
}

const MES = construirMes();

const DIAS_CUADRANTE: DiaCuadrante[] = [
  { diaSemana: 'Lun', dia: 7, fechaLarga: 'lunes 7 de diciembre', hoy: true },
  { diaSemana: 'Mar', dia: 8, fechaLarga: 'martes 8 de diciembre', festivo: true },
  { diaSemana: 'Mié', dia: 9, fechaLarga: 'miércoles 9 de diciembre' },
  { diaSemana: 'Jue', dia: 10, fechaLarga: 'jueves 10 de diciembre' },
  { diaSemana: 'Vie', dia: 11, fechaLarga: 'viernes 11 de diciembre' },
  { diaSemana: 'Sáb', dia: 12, fechaLarga: 'sábado 12 de diciembre' },
  { diaSemana: 'Dom', dia: 13, fechaLarga: 'domingo 13 de diciembre' },
];

const cM = { sigla: 'M', color: 'ambar' as ColorTurno, nombre: 'Mañana' };
const cT = { sigla: 'T', color: 'verde' as ColorTurno, nombre: 'Tarde' };
const cG = { sigla: 'G24', color: 'rosa' as ColorTurno, nombre: 'Guardia 24 h' };

const FILAS_CUADRANTE: FilaCuadrante[] = [
  { persona: 'Ana Ruiz', celdas: [cM, { ...cG, pendiente: true }, null, cT, { ...cM, aviso: true }, null, null] },
  { persona: 'Bruno Sastre', celdas: [cM, cM, cG, null, cG, null, { ...cG, fraccionado: true }] },
  { persona: 'David Pons', celdas: [cG, null, cM, cM, null, null, null] },
  { persona: 'Elena Ferrer', celdas: [cT, null, cM, { ...cG, porCambiar: true }, cM, null, null] },
  { persona: 'Marc Bauzà', celdas: [null, cT, cT, cM, cG, null, null] },
  { persona: 'sin-cubrir', sinCubrir: true, celdas: [null, null, null, null, null, { ...cG, abierto: true }, null] },
];

// Cobertura del cuadrante de arriba. Entre semana: 2 de mañana, 1 de tarde y 1 de guardia;
// sábado, domingo y festivo (el martes 8), solo la guardia. El festivo quedaron una mañana con
// motivo y una tarde sin él. El viernes 11 la guardia va con dos y la segunda ocupa el lugar de
// la tarde: ni la guardia sale de más ni la tarde como falta.
const COBERTURA_CUADRANTE: FilaCobertura[] = [
  { ...cM, celdas: [[2, 2], [1, 0, 1, 0], [2, 2], [2, 2], [2, 2], [0, 0], [0, 0]].map(([c, r, m = 0, sm = 0]) => ({ cubiertas: c, requeridas: r, deMas: m, deMasSinMotivo: sm })) },
  {
    ...cT,
    celdas: [[1, 1], [1, 0, 1, 1], [1, 1], [1, 1], [0, 0], [0, 0], [0, 0]].map(([c, r, m = 0, sm = 0], j) => ({
      cubiertas: c,
      requeridas: r,
      deMas: m,
      deMasSinMotivo: sm,
      reemplazo: j === 4 ? 'la cubre la guardia que va con dos' : undefined,
    })),
  },
  {
    ...cG,
    celdas: [[1, 1], [1, 1], [1, 1], [0, 1], [2, 2], [0, 1], [1, 1]].map(([c, r], j) => ({
      cubiertas: c,
      requeridas: r,
      reemplazo: j === 4 ? 'la segunda va en lugar de la tarde' : undefined,
    })),
  },
];

// Miramar, tal como lo contó Andrés: mañana, tarde y noche de 6, 6 y 12 h, y la tarde empieza a
// las 15:00 (de 09:00 a 15:00, de 15:00 a 21:00 y de 21:00 a 09:00). Entre semana un turno de 6 h,
// uno de 12 h y uno de 24 h (3 de mañana, 2 de tarde, 1 de noche); el fin de semana y los
// festivos, uno de 6 h y uno de 24 h. Si la guardia va con dos, la segunda ocupa el lugar del de
// 12 entre semana y del de 6 el fin de semana.
const TIPOS_MIRAMAR: TipoCobertura[] = [
  { id: 'm6', sigla: 'M6', color: 'ambar', nombre: 'Mañana 6 h', inicio: '09:00', minutos: 360 },
  { id: 'd12', sigla: 'D12', color: 'verde', nombre: 'Día 12 h', inicio: '09:00', minutos: 720 },
  { id: 'g24', sigla: 'G24', color: 'rosa', nombre: 'Guardia 24 h', inicio: '09:00', minutos: 1440 },
];
const COBERTURA_MIRAMAR: ValoresCobertura = {
  laborable: { m6: 1, d12: 1, g24: 1 },
  fin_de_semana: { m6: 1, d12: 0, g24: 1 },
  festivo: { m6: 1, d12: 0, g24: 1 },
};
const REEMPLAZOS_MIRAMAR: ReemplazosCobertura = {
  laborable: { tipo: 'g24', reemplaza: 'd12' },
  fin_de_semana: { tipo: 'g24', reemplaza: 'm6' },
};

function festivo(
  fecha: string,
  nombre: string,
  ambito: AmbitoFestivo | null,
  estado: EstadoFestivo,
  origen: FestivoVista['origen'] = 'calendario_publico',
  cadaAnio = false,
): FestivoVista {
  const [a, m, d] = fecha.split('-').map(Number);
  const dia = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return {
    id: fecha,
    fecha,
    etiqueta: etiquetaFecha(a, m - 1, d),
    nombre,
    ambito,
    estado,
    origen,
    cadaAnio,
    desde: cadaAnio ? a : undefined,
    delCalendario: origen === 'calendario_publico',
    finDeSemana: dia === 0 || dia === 6,
  };
}

// 2027 en Palma: los 13 que trae el calendario público, el 15 de agosto marcado como que no se
// aplica (domingo; el Govern no lo incluye), los dos locales añadidos a mano (San Sebastián se
// repite solo cada año) y el 24 y el 31 de diciembre, que en Miramar van como festivos.
const FESTIVOS_2027: FestivoVista[] = [
  festivo('2027-01-01', 'Año Nuevo', 'nacional', 'propuesto'),
  festivo('2027-01-06', 'Día de los Reyes Magos', 'nacional', 'propuesto'),
  festivo('2027-01-20', 'San Sebastián', 'local', 'confirmado', 'manual', true),
  festivo('2027-03-01', 'Día de les Illes Balears', 'regional', 'propuesto'),
  festivo('2027-03-25', 'Jueves Santo', 'regional', 'propuesto'),
  festivo('2027-03-26', 'Viernes Santo', 'nacional', 'propuesto'),
  festivo('2027-03-29', 'Lunes de Pascua', 'regional', 'propuesto'),
  festivo('2027-05-01', 'Día del Trabajador', 'nacional', 'propuesto'),
  festivo('2027-06-24', 'San Juan', 'local', 'confirmado', 'manual'),
  festivo('2027-08-15', 'Asunción', 'nacional', 'descartado'),
  festivo('2027-10-12', 'Fiesta Nacional de España', 'nacional', 'propuesto'),
  festivo('2027-11-01', 'Todos los Santos', 'nacional', 'propuesto'),
  festivo('2027-12-06', 'Día de la Constitución Española', 'nacional', 'propuesto'),
  festivo('2027-12-08', 'La inmaculada concepción', 'nacional', 'propuesto'),
  festivo('2027-12-24', 'Nochebuena', null, 'confirmado', 'manual', true),
  festivo('2027-12-25', 'Navidad', 'nacional', 'propuesto'),
  festivo('2027-12-31', 'Nochevieja', null, 'confirmado', 'manual', true),
];

// Importar la planilla: una lectura inventada de diciembre, con los casos que hay que ver.
const tG = (quien: string[]): TurnoImportado => ({ sigla: 'G24', color: 'rosa', nombre: 'Guardia 24 h', tramos: quien });
const tD = (quien: string): TurnoImportado => ({ sigla: 'D12', color: 'verde', nombre: 'Día 12 h', tramos: [quien] });
const tM = (quien: string): TurnoImportado => ({ sigla: 'M6', color: 'ambar', nombre: 'Mañana 6 h', tramos: [quien] });

const MARCAS_DEMO: MarcaVista[] = [
  { clave: 'mayus', muestra: 'SERRA', mayusculas: true, color: 'negro', descripcion: 'En mayúsculas', cuenta: 124, valor: 'g24' },
  { clave: 'rojo', muestra: 'Vidal', mayusculas: false, color: 'rojo', descripcion: 'En rojo', cuenta: 62, valor: 'd12' },
  { clave: 'negro', muestra: 'Coll', mayusculas: false, color: 'negro', descripcion: 'En negro', cuenta: 133, valor: 'm6' },
  { clave: 'azul', muestra: 'Roig', mayusculas: false, color: 'azul', descripcion: 'En azul (cambios a mano)', cuenta: 3, valor: 'deducir' },
];

const NOMBRES_DEMO: NombrePlanilla[] = [
  { texto: 'Bauzà', turnos: 31, persona: 'marc', encontrado: 'apellido' },
  { texto: 'Coll', turnos: 29, persona: 'laura', encontrado: 'recordado' },
  { texto: 'Ferrer', turnos: 30, persona: '', encontrado: 'varias' },
  { texto: 'Pons', turnos: 6, persona: 'david', encontrado: 'apellido' },
  { texto: 'Sastre', turnos: 9, persona: 'bruno', encontrado: 'apellido' },
  { texto: 'Riera', turnos: 2, persona: '', encontrado: 'nadie' },
];

const PERSONAS_DEMO = [
  { id: 'marc', nombre: 'Marc Bauzà' },
  { id: 'laura', nombre: 'Laura Coll Martí' },
  { id: 'elena', nombre: 'Elena Ferrer' },
  { id: 'joan', nombre: 'Joan Ferrer' },
  { id: 'david', nombre: 'David Pons' },
  { id: 'bruno', nombre: 'Bruno Sastre' },
];

const DIAS_IMPORTADOS: DiaImportado[] = [
  { fecha: '2026-12-07', corto: 'lunes 7', largo: 'lunes 7 de diciembre', clase: 'laborable', estado: 'nuevo', turnos: [tG(['Serra']), tD('Vidal'), tM('Coll')], avisos: [] },
  {
    fecha: '2026-12-08',
    corto: 'martes 8',
    largo: 'martes 8 de diciembre',
    clase: 'festivo',
    festivo: 'Inmaculada Concepción',
    estado: 'igual',
    turnos: [tG(['Roig']), tM('Mas')],
    avisos: [],
  },
  {
    fecha: '2026-12-15',
    corto: 'martes 15',
    largo: 'martes 15 de diciembre',
    clase: 'laborable',
    estado: 'nuevo',
    turnos: [tG(['Coll 9–15 h', 'Sastre 15–9 h']), tD('Ferrer'), tM('Bauzà')],
    avisos: [
      {
        tipo: 'deducido',
        texto: 'Al turno de guardia 24 h le faltaba la mañana y la cubre «Coll», que es el primero de la mañana y sobraba en el turno de mañana 6 h.',
      },
    ],
  },
  {
    fecha: '2026-12-18',
    corto: 'viernes 18',
    largo: 'viernes 18 de diciembre',
    clase: 'laborable',
    estado: 'cambia',
    turnos: [tG(['Ferrer']), tG(['Pons']), tM('Oliver')],
    entran: ['Oliver (mañana 6 h)'],
    salen: ['Llull (mañana 6 h)'],
    avisos: [],
  },
  {
    fecha: '2026-12-24',
    corto: 'jueves 24',
    largo: 'jueves 24 de diciembre',
    clase: 'festivo',
    estado: 'nuevo',
    turnos: [tG(['Mas']), tM('Roig')],
    avisos: [{ tipo: 'festivo', texto: 'La planilla trata el jueves 24/12/2026 como festivo y en Relevo no lo es. Si lo es, añádelo en Festivos.' }],
  },
  {
    fecha: '2026-12-28',
    corto: 'lunes 28',
    largo: 'lunes 28 de diciembre',
    clase: 'laborable',
    estado: 'cambia',
    turnos: [tG(['Ferrer']), tD('Llull'), tM('Coll')],
    entran: ['Ferrer (guardia 24 h)'],
    salen: ['Bauzà (guardia 24 h)'],
    protegido: 'permuta aprobada el 03/12/2026',
    publicado: true,
    afectados: ['Elena Ferrer', 'Marc Bauzà'],
    avisos: [],
  },
];

const DIA_TRES: DiaImportado = {
  fecha: '2027-01-03',
  corto: 'domingo 3',
  largo: 'domingo 3 de enero',
  clase: 'fin_de_semana',
  estado: 'nuevo',
  turnos: [tG(['Coll']), tM('Ferrer')],
  bloque: 'enero',
  otraHoja: { bloque: 'diciembre', turnos: [tG(['Coll']), tM('Serra')] },
  avisos: [{ tipo: 'paginas', texto: 'El domingo 03/01/2027 no coincide entre el bloque de diciembre de 2026 y el de enero de 2027. Vale el de enero de 2027; puedes elegir el otro.' }],
};

function PasoDemo({ n, titulo, children }: { n: number; titulo: string; children: ReactNode }) {
  return (
    <div className={g.col}>
      <PasosImportar actual={n} />
      <h3 className={g.pasoTitulo}>{titulo}</h3>
      {children}
    </div>
  );
}

const INTERESADOS: PersonaFila[] = [
  { id: 'elena', nombre: 'Elena Ferrer', detalle: 'Médica · UCI', meta: '24 h esta semana', interes: 'Se apuntó a las 09:14:32', recomendado: true },
  { id: 'david', nombre: 'David Pons', detalle: 'Médico · UCI', meta: '31 h esta semana', interes: 'Se apuntó a las 09:15:07' },
  {
    id: 'marc',
    nombre: 'Marc Bauzà',
    detalle: 'Médico · UCI',
    meta: '38 h esta semana',
    interes: 'Se apuntó a las 09:22:51',
    aviso: 'Le quedarían 10 h de descanso; el mínimo es 12 h.',
  },
  { id: 'bruno', nombre: 'Bruno Sastre', detalle: 'Médico · UCI', bloqueo: 'Trabajaría 32 h seguidas; el máximo es 24 h.' },
];

const SERVICIOS: Servicio[] = [
  { id: 'uci', nombre: 'UCI' },
  { id: 'urg', nombre: 'Urgencias' },
  { id: 'rea', nombre: 'Reanimación' },
  { id: 'hosp', nombre: 'Hospitalización' },
];

const AVISOS: AvisoVista[] = [
  {
    id: '0',
    tipo: 'por_cambiar',
    texto: 'Tienes 1 turno en las fechas de tu ausencia. Sigue a tu nombre hasta que se cambie; tu jefe ya está avisado.',
    cuando: 'Hace 10 min',
  },
  { id: '1', tipo: 'solicitud', texto: 'Bruno Sastre te propone una permuta: tu mañana del lunes 7 por su tarde del miércoles 9.', cuando: 'Hace 2 h' },
  { id: '2', tipo: 'oferta', texto: 'Hay una guardia sin cubrir el sábado 12. Puedes apuntarte.', cuando: 'Hace 3 h' },
  { id: '3', tipo: 'cuadrante', texto: 'Carmen Vidal publicó el cuadrante de enero.', cuando: 'Ayer, 21:40', leido: true },
  { id: '4', tipo: 'resultado', texto: 'Carmen Vidal aprobó tu corrección de horas del martes 1.', cuando: 'Lunes 30', leido: true },
];

const PALETA_EJEMPLO: Record<ColorTurno, string> = {
  ambar: 'M',
  verde: 'T',
  violeta: 'N',
  rosa: 'G24',
  naranja: 'G17',
  azul: 'L',
  cian: 'C',
  oliva: 'R',
  gris: 'F',
};

const ROLES: Array<[string, string]> = [
  ['bg', 'Fondo'],
  ['surface', 'Superficie'],
  ['surface-alt', 'Superficie alterna'],
  ['border', 'Borde'],
  ['border-input', 'Borde de campo'],
  ['text', 'Texto'],
  ['text-muted', 'Texto suave'],
  ['accent', 'Acento'],
  ['accent-soft', 'Acento suave'],
  ['danger', 'Peligro'],
  ['success', 'Éxito'],
  ['warning', 'Aviso'],
];

const TIPOS: Array<[string, string, string]> = [
  ['display', '40/44', 'Relevo'],
  ['xl', '28/34', '−8 h 30 min'],
  ['lg', '20/28', 'Guardia del sábado 12'],
  ['md', '18/26', 'No tienes cambios pendientes'],
  ['base', '16/24', 'Tu mañana del lunes 7 por su tarde del miércoles 9.'],
  ['sm', '14/20', 'Quedan 10 h de descanso; el mínimo es 12 h.'],
  ['xs', '12/16', 'Se apuntó a las 09:14:32'],
];

// ---------- piezas de la página ----------

function Seccion({ titulo, pantallas, children }: { titulo: string; pantallas?: string; children: ReactNode }) {
  return (
    <section className={g.seccion}>
      <div className={g.seccionHead}>
        <h2 className={g.seccionTitulo}>{titulo}</h2>
        {pantallas ? <span className={g.pantallas}>{pantallas}</span> : null}
      </div>
      <div className={g.rejilla}>{children}</div>
    </section>
  );
}

function Ficha({ titulo, children, ancha = false }: { titulo: string; children: ReactNode; ancha?: boolean }) {
  return (
    <div className={cx(g.ficha, ancha && g.ancha)}>
      <p className={g.fichaTitulo}>{titulo}</p>
      {children}
    </div>
  );
}

/** Marco para ventanas: un fondo de app falso con el velo encima y la ventana dentro. */
function MarcoVentana({ children, alto = 380 }: { children: (contenedor: HTMLElement) => ReactNode; alto?: number }) {
  const [caja, setCaja] = useState<HTMLDivElement | null>(null);
  return (
    <div className={g.marco} ref={setCaja} style={{ height: alto }}>
      <div className={g.fondoFalso} aria-hidden="true">
        <span className={g.barraFalsa} style={{ width: '45%' }} />
        <span className={g.barraFalsa} style={{ width: '80%' }} />
        <span className={g.barraFalsa} style={{ width: '65%' }} />
        <span className={g.barraFalsa} style={{ width: '75%' }} />
      </div>
      <div className={g.velo} aria-hidden="true" />
      {caja ? children(caja) : null}
    </div>
  );
}

function SelectorDemo({ inicial }: { inicial: string[] }) {
  const [sel, setSel] = useState(inicial);
  return <SelectorServicio servicios={SERVICIOS} seleccion={sel} onChange={setSel} />;
}

function OfertaDemo(props: Omit<Parameters<typeof TarjetaOferta>[0], 'onApuntarse' | 'onBorrarse'>) {
  const [hora, setHora] = useState(props.apuntadoA);
  return (
    <TarjetaOferta
      {...props}
      apuntadoA={hora}
      onApuntarse={() => setHora(new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' }))}
      onBorrarse={() => setHora(undefined)}
    />
  );
}

function FestivosDemo() {
  const [lista, setLista] = useState(FESTIVOS_2027);
  return (
    <FestivosAnio
      anio={2027}
      lugar="Palma, Illes Balears (España)"
      region="Illes Balears"
      fuente="date-holidays (CC BY-SA 4.0)"
      festivos={lista}
      onConfirmarTodos={() => setLista((l) => l.map((f) => (f.estado === 'propuesto' ? { ...f, estado: 'confirmado' } : f)))}
      onGuardar={(g) =>
        setLista((l) => {
          const previo = g.id ? l.find((f) => f.id === g.id) : undefined;
          const fecha = g.fecha ?? previo!.fecha;
          const nuevo = festivo(
            fecha,
            g.nombre ?? previo!.nombre,
            g.ambito,
            g.estado ?? 'confirmado',
            previo?.origen === 'calendario_publico' && !g.cadaAnio ? 'calendario_publico' : 'manual',
            g.cadaAnio,
          );
          nuevo.delCalendario = previo?.delCalendario;
          return [...l.filter((f) => f.id !== g.id && f.fecha !== fecha), nuevo].sort((a, b) => a.fecha.localeCompare(b.fecha));
        })
      }
      onQuitar={(id) => setLista((l) => l.filter((f) => f.id !== id))}
    />
  );
}

function ToastsDemo() {
  const [ok, setOk] = useState(true);
  const [error, setError] = useState(true);
  return (
    <ToastProvider>
      <div className={g.marcoToast}>
        <Button
          size="sm"
          onClick={() => {
            setOk(true);
            setError(true);
          }}
        >
          Volver a mostrar
        </Button>
        <Toast
          open={ok}
          onOpenChange={setOk}
          duration={Infinity}
          tone="success"
          title="Permuta propuesta"
          description="Bruno Sastre ya tiene el aviso."
          action={{ label: 'Deshacer', altText: 'Cancelar la permuta propuesta', onClick: () => setOk(false) }}
        />
        <Toast open={error} onOpenChange={setError} tone="danger" title="No se pudo enviar" description="Revisa la conexión y vuelve a intentarlo." />
        <ToastViewport contained />
      </div>
    </ToastProvider>
  );
}

// ---------- la página ----------

export function Galeria({ temaInicial }: { temaInicial: Tema }) {
  const [tema, setTema] = useState<Tema>(temaInicial);
  const [checks, setChecks] = useState({ a: true, b: false });
  const [segmento, setSegmento] = useState('semana');
  const [interesado, setInteresado] = useState<string[]>(['elena']);

  return (
    <div className={g.pagina} data-tema={tema === 'sistema' ? undefined : tema}>
      <header className={g.cabecera}>
        <div className={g.marca}>
          <h1 className={g.marcaNombre}>Relevo</h1>
          <p className={g.marcaBajada}>turnos y guardias</p>
        </div>
        <div className={g.cabeceraDerecha}>
          <p className={g.nota}>Piezas del sistema de diseño. Todos los datos son ficticios.</p>
          <SegmentedControl
            label="Tema"
            value={tema}
            onValueChange={(v) => setTema(v as Tema)}
            items={[
              { value: 'claro', label: 'Claro', icon: <Sun aria-hidden="true" /> },
              { value: 'oscuro', label: 'Oscuro', icon: <Moon aria-hidden="true" /> },
              { value: 'sistema', label: 'Sistema', icon: <Monitor aria-hidden="true" /> },
            ]}
          />
        </div>
      </header>

      <main className={g.contenido}>
        <Seccion titulo="Identidad">
          <Ficha titulo="Colores por rol (tokens.json)" ancha>
            <div className={g.swatches}>
              {ROLES.map(([clave, nombre]) => (
                <div key={clave} className={g.swatch}>
                  <span className={g.muestra} style={{ background: `var(--color-${clave})` }} aria-hidden="true" />
                  <span className={g.swatchTextos}>
                    <span className={g.swatchNombre}>{nombre}</span>
                    <span className={g.swatchClave}>{clave}</span>
                  </span>
                </div>
              ))}
            </div>
          </Ficha>
          <Ficha titulo="Paleta de tipos de turno: la clave que guarda tipos_turno.color">
            <div className={g.paleta}>
              {COLORES_TURNO.map((c) => (
                <div key={c} className={g.paletaItem}>
                  <EtiquetaTurno sigla={PALETA_EJEMPLO[c]} color={c} />
                  <span>{NOMBRE_COLOR[c]}</span>
                </div>
              ))}
            </div>
          </Ficha>
          <Ficha titulo="Tipografía: Inter, escala en px (tamaño/interlineado)">
            <div className={g.tipos}>
              {TIPOS.map(([clave, medida, ejemplo]) => (
                <div key={clave} className={g.tipoFila}>
                  <span className={g.tipoClave}>
                    {clave} {medida}
                  </span>
                  <span
                    className="num"
                    style={{ fontSize: `var(--text-${clave})`, lineHeight: `var(--leading-${clave})`, fontWeight: `var(--weight-${clave})` }}
                  >
                    {ejemplo}
                  </span>
                </div>
              ))}
            </div>
          </Ficha>
        </Seccion>

        <Seccion titulo="Botones" pantallas="S04, S06, S13, S14">
          <Ficha titulo="Variantes: una sola principal por vista">
            <div className={g.fila}>
              <Button variant="primary">Aprobar</Button>
              <Button>Rechazar</Button>
              <Button variant="ghost">Ver detalle</Button>
              <Button variant="danger" icon={<Trash2 aria-hidden="true" />}>
                Anular turno
              </Button>
            </div>
          </Ficha>
          <Ficha titulo="Tamaños: 36, 44 y 52 px">
            <div className={g.fila}>
              <Button size="sm">Pequeño</Button>
              <Button>Normal</Button>
              <Button size="lg" variant="primary">
                Grande
              </Button>
            </div>
          </Ficha>
          <Ficha titulo="Estados: deshabilitado y cargando">
            <div className={g.fila}>
              <Button disabled>Sin cambios</Button>
              <Button variant="primary" loading>
                Enviando
              </Button>
            </div>
          </Ficha>
          <Ficha titulo="Botón de ícono, con y sin contador">
            <div className={g.fila}>
              <IconButton label="Avisos, 2 sin leer" badge={2}>
                <Bell aria-hidden="true" />
              </IconButton>
              <IconButton label="Nuevo turno" variant="secondary">
                <Plus aria-hidden="true" />
              </IconButton>
              <IconButton label="Proponer permuta" variant="primary">
                <ArrowLeftRight aria-hidden="true" />
              </IconButton>
            </div>
          </Ficha>
        </Seccion>

        <Seccion titulo="Campos y controles" pantallas="S03, S05, S07, S08, S22">
          <Ficha titulo="Texto: normal, con ayuda, con error y deshabilitado">
            <div className={g.col}>
              <TextField label="Nombre del tipo de turno" defaultValue="Guardia 24 h" hint="Así lo verá todo el equipo." />
              <TextField label="Sigla" defaultValue="G 24" error="La sigla no lleva espacios: G24." required />
              <TextField label="Unidad" defaultValue="UCI" disabled />
            </div>
          </Ficha>
          <Ficha titulo="Fecha, hora, selector y texto largo">
            <div className={g.col}>
              <div className={g.par}>
                <TextField label="Fecha" type="date" defaultValue="2026-12-12" />
                <TextField label="Hora" type="time" defaultValue="08:00" />
              </div>
              <SelectField label="Estamento" defaultValue="med">
                <option value="med">Medicina</option>
                <option value="enf">Enfermería</option>
                <option value="tcae">TCAE</option>
              </SelectField>
              <TextArea label="Mensaje (opcional)" placeholder="Tengo médico el lunes por la mañana." />
            </div>
          </Ficha>
          <Ficha titulo="Casilla, interruptor y control segmentado">
            <div className={g.col}>
              <Checkbox
                label="Las permutas necesitan mi aprobación"
                description="Si no, quedan firmes cuando el compañero acepta."
                checked={checks.a}
                onCheckedChange={(v) => setChecks((c) => ({ ...c, a: v }))}
              />
              <Checkbox label="Avisarme por correo" checked={checks.b} onCheckedChange={(v) => setChecks((c) => ({ ...c, b: v }))} />
              <Checkbox label="Opción no disponible" disabled />
              <Switch label="Turnos disponibles" description="Cualquiera del equipo puede pedir un turno libre." defaultChecked />
              <SegmentedControl
                label="Vista"
                value={segmento}
                onValueChange={setSegmento}
                items={[
                  { value: 'semana', label: 'Semana' },
                  { value: 'mes', label: 'Mes' },
                ]}
              />
            </div>
          </Ficha>
        </Seccion>

        <Seccion titulo="Etiqueta de turno" pantallas="S01, S02, S06, S12">
          <Ficha titulo="Estados: normal, sin cubrir, con cambio pendiente, por tramos y con aviso">
            <div className={g.fila}>
              <EtiquetaTurno sigla="M" color="ambar" nombre="Mañana" />
              <EtiquetaTurno sigla="G24" color="rosa" nombre="Guardia 24 h" abierto />
              <EtiquetaTurno sigla="G24" color="rosa" nombre="Guardia 24 h" pendiente />
              <EtiquetaTurno sigla="G24" color="rosa" nombre="Guardia 24 h" fraccionado />
              <EtiquetaTurno sigla="M" color="ambar" nombre="Mañana" aviso />
            </div>
          </Ficha>
          <Ficha titulo="Tamaños: 26 px en listas, 20 px en el mes">
            <div className={g.fila}>
              <EtiquetaTurno sigla="N" color="violeta" nombre="Noche" />
              <EtiquetaTurno sigla="N" color="violeta" nombre="Noche" size="sm" />
              <EtiquetaTurno sigla="T" color="verde" nombre="Tarde" />
              <EtiquetaTurno sigla="T" color="verde" nombre="Tarde" size="sm" />
            </div>
          </Ficha>
        </Seccion>

        <Seccion titulo="Tarjeta de turno" pantallas="S01, S06, S08, S12">
          <TarjetaTurno
            sigla="G24"
            color="rosa"
            nombre="Guardia 24 h"
            fecha="Martes 8 de diciembre"
            festivo
            inicio="08:00"
            fin="08:00"
            diaSiguiente
            duracion="24 h"
            lugar="UCI"
            pendiente="Cesión a Elena Ferrer, esperando su respuesta."
            acciones={<Button variant="ghost">Cancelar la cesión</Button>}
          />
          <TarjetaTurno
            sigla="M"
            color="ambar"
            nombre="Mañana"
            fecha="Viernes 11 de diciembre"
            inicio="08:00"
            fin="15:00"
            duracion="7 h"
            lugar="UCI"
            cambiado="Antes era de Bruno Sastre (permuta aprobada el 3 de diciembre)."
            aviso="Descanso de 10 h desde la tarde del jueves; el mínimo es 12 h. Forzada por Carmen Vidal."
            acciones={
              <>
                <Button variant="primary" icon={<ArrowLeftRight aria-hidden="true" />}>
                  Proponer permuta
                </Button>
                <Button>Más acciones</Button>
              </>
            }
          />
          <TarjetaTurno
            sigla="G24"
            color="rosa"
            nombre="Guardia 24 h"
            fecha="Domingo 13 de diciembre"
            inicio="08:00"
            fin="08:00"
            diaSiguiente
            duracion="24 h"
            estado="fraccionado"
            tramos={[
              { inicio: '08:00', fin: '20:00', persona: 'Bruno Sastre' },
              { inicio: '20:00', fin: '08:00', persona: 'Ana Ruiz', yo: true },
            ]}
          />
          <TarjetaTurno
            sigla="T"
            color="verde"
            nombre="Tarde"
            fecha="Martes 1 de diciembre"
            inicio="15:00"
            fin="22:00"
            duracion="7 h"
            estado="realizado"
            acciones={<Button icon={<Clock aria-hidden="true" />}>Corregir horas</Button>}
          />
          <TarjetaTurno
            sigla="T"
            color="verde"
            nombre="Tarde"
            fecha="Martes 29 de diciembre"
            inicio="15:00"
            fin="22:00"
            duracion="7 h"
            lugar="UCI"
            porCambiar="Por cambiar: tienes vacaciones aprobadas del 28 al 31 de diciembre."
            acciones={
              <>
                <Button variant="primary" icon={<ArrowLeftRight aria-hidden="true" />}>
                  Proponer permuta
                </Button>
                <Button>Ceder</Button>
              </>
            }
          />
          <TarjetaTurno sigla="M" color="ambar" nombre="Mañana" fecha="Lunes 4 de enero" inicio="08:00" fin="15:00" duracion="7 h" estado="borrador" />
        </Seccion>

        <Seccion titulo="Calendario de turnos" pantallas="S01, S02, S10">
          <Ficha titulo="Semana (móvil): hoy, festivo, saliente, cambio pendiente, aviso y un turno por cambiar en un día de permiso">
            <SemanaTurnos titulo="Del 7 al 13 de diciembre" dias={SEMANA} horas={{ hechas: '7 h', programadas: '45 h' }} />
          </Ficha>
          <Ficha titulo="Mes: hoy, elegido, festivos, vacaciones, turnos por cambiar y días de otro mes">
            <MesTurnos titulo="Diciembre de 2026" semanas={MES} />
          </Ficha>
        </Seccion>

        <Seccion titulo="Cuadrante del jefe" pantallas="S02, S12">
          <Ficha
            titulo="Borrador con un hueco, una guardia por tramos, un aviso de regla, una guardia por cambiar y una celda elegida. Abajo, la cobertura por turno: falta, completa, de más con motivo y sin él, y el viernes una guardia con dos que ocupa el lugar de la tarde"
            ancha
          >
            <Cuadrante
              titulo="UCI · Medicina · del 7 al 13 de diciembre"
              dias={DIAS_CUADRANTE}
              filas={FILAS_CUADRANTE}
              coberturaPorTurno={COBERTURA_CUADRANTE}
              estado="borrador"
              seleccion={[0, 4]}
            />
          </Ficha>
        </Seccion>

        <Seccion titulo="Turnos, cobertura y festivos de la unidad" pantallas="S12, S17, S19">
          <Ficha titulo="Tipo de turno nuevo: se pregunta a qué hora entra y sale, y la app calcula cuánto dura" ancha>
            <FormTipoTurno unidad="UCI de Juaneda Miramar · Medicina" />
          </Ficha>
          <Ficha titulo="Cobertura de Miramar: entre semana 6, 12 y 24 h; el fin de semana 6 y 24 h; si la guardia va con dos, la segunda ocupa el lugar del de 12 o del de 6" ancha>
            <EditorCobertura
              unidad="la UCI de Juaneda Miramar"
              estamento="Medicina"
              tipos={TIPOS_MIRAMAR}
              inicial={COBERTURA_MIRAMAR}
              reemplazos={REEMPLAZOS_MIRAMAR}
              desde="2027-01-01"
            />
          </Ficha>
          <Ficha titulo="Festivos de 2027: llegan solos, se revisan y se añaden los locales y los del centro, que pueden repetirse cada año" ancha>
            <FestivosDemo />
          </Ficha>
        </Seccion>

        <Seccion titulo="Importar la planilla de la unidad" pantallas="S12">
          <Ficha titulo="Paso 1: el archivo. Se lee en el servidor y no se guarda" ancha>
            <PasoDemo n={1} titulo="Sube la planilla">
              <ArchivoPlanilla unidad="la UCI de Juaneda Miramar" />
            </PasoDemo>
          </Ficha>
          <Ficha titulo="Si no se puede leer, el error queda arriba y se puede elegir otro archivo" ancha>
            <ArchivoPlanilla
              unidad="la UCI de Juaneda Miramar"
              estado="error"
              error="No encuentro ninguna hoja con semanas de lunes a domingo (la cabecera L M X J V S D). Por ahora Relevo lee planillas con esa forma o una lista de turnos en CSV."
            />
          </Ficha>
          <Ficha titulo="Paso 2: cómo se lee. Solo la primera vez o si aparece una marca nueva" ancha>
            <PasoDemo n={2} titulo="Cómo se lee la planilla">
              <ComoSeLee
                franjas={FORMATO_MIRAMAR.franjas}
                marcas={MARCAS_DEMO}
                tipos={[
                  { id: 'g24', nombre: 'Guardia 24 h' },
                  { id: 'd12', nombre: 'Día 12 h' },
                  { id: 'm6', nombre: 'Mañana 6 h' },
                ]}
                combinadas={['N']}
              />
              <PieImportar>
                <Button>Volver</Button>
                <Button variant="primary">Seguir</Button>
              </PieImportar>
            </PasoDemo>
          </Ficha>
          <Ficha titulo="Paso 3: personas. Por el apellido; si hay dos con el mismo o nadie, se elige" ancha>
            <PasoDemo n={3} titulo="Quién es quién">
              <PersonasPlanilla nombres={NOMBRES_DEMO} personas={PERSONAS_DEMO} />
            </PasoDemo>
          </Ficha>
          <Ficha
            titulo="Paso 4: revisión día por día. Nuevo, igual, deducido, festivo que Relevo no tiene, un cambio sobre un borrador, uno que viene de una permuta aprobada (se queda como está) y dos bloques que no coinciden"
            ancha
          >
            <PasoDemo n={4} titulo="Revisa lo que he leído">
              <RevisionImportacion
                resumen="121 días y 332 turnos, del 1 de diciembre al 31 de marzo. Hay 5 días para revisar; en 2, la planilla no coincide con lo que ya hay en Relevo."
                meses={[
                  { clave: 'dic', nombre: 'Diciembre', dias: DIAS_IMPORTADOS },
                  { clave: 'ene', nombre: 'Enero', dias: [DIA_TRES] },
                  { clave: 'feb', nombre: 'Febrero', dias: [] },
                  { clave: 'mar', nombre: 'Marzo', dias: [] },
                ]}
              />
            </PasoDemo>
          </Ficha>
          <Ficha titulo="Paso 5: importar. Lo nuevo entra en borrador" ancha>
            <PasoDemo n={5} titulo="Importar">
              <ResumenImportacion
                desde="01/12/2026"
                hasta="31/03/2027"
                lineas={[
                  'Se crean 330 turnos en borrador.',
                  'El viernes 18 de diciembre cambia según la planilla.',
                  'El lunes 28 de diciembre se queda como está: tiene una permuta aprobada en Relevo.',
                  'Los 2 turnos de Riera no se importan: no es de la unidad.',
                ]}
              />
            </PasoDemo>
          </Ficha>
        </Seccion>

        <Seccion titulo="Planilla del mes" pantallas="S02, S12">
          <Ficha
            titulo="Diciembre como calendario: quién hace cada turno, la guardia destacada, los martes partidos con su hora, fines de semana y festivos marcados, y al final los primeros días de enero. Es la misma hoja que sale en Excel"
            ancha
          >
            <PlanillaMes
              mes={MES_DEMO}
              tipos={TIPOS_CALENDARIO}
              unidad="UCI · Juaneda Miramar · Medicina"
              generado="6 de diciembre de 2026"
              onDescargar={() => undefined}
              onImprimir={() => undefined}
            />
          </Ficha>
          <Ficha titulo="El jefe valida el mes: hasta entonces sale como tentativo. Con borradores no se puede; validado, se puede cerrar cuando termine" ancha>
            <div className={g.col}>
              <ValidarMes mes={1} anio={2027} estado={{ tipo: 'tentativo' }} onValidar={() => undefined} />
              <ValidarMes mes={2} anio={2027} estado={{ tipo: 'tentativo' }} borradores={3} />
              <ValidarMes mes={12} anio={2026} estado={{ tipo: 'validado', por: 'Carmen Vidal', el: '28/11/2026' }} />
            </div>
          </Ficha>
        </Seccion>

        <Seccion titulo="Solicitudes" pantallas="S03, S04, S05, S08, S13">
          <TarjetaSolicitud
            tipo="permuta"
            estado="pendiente_colega"
            rol="recibida"
            titulo="Permuta con Bruno Sastre"
            meta="Hace 2 h · caduca el jueves 10 a las 08:00"
            mio={{ sigla: 'M', color: 'ambar', nombre: 'Mañana', fecha: 'Lun 7 dic', horario: '08:00–15:00' }}
            suyo={{ sigla: 'T', color: 'verde', nombre: 'Tarde', fecha: 'Mié 9 dic', horario: '15:00–22:00' }}
            etiquetaMio="Das"
            etiquetaSuyo="Recibes"
            mensaje="Tengo médico el lunes por la mañana, ¿te va bien?"
          />
          <TarjetaSolicitud
            tipo="fraccionamiento"
            estado="pendiente_jefe"
            rol="aprobar"
            titulo="Guardia del domingo 13, por tramos"
            meta="Elena Ferrer aceptó hace 20 min"
            tramos={[
              { horario: '08:00–20:00', persona: 'Bruno Sastre' },
              { horario: '20:00–08:00', persona: 'Elena Ferrer' },
            ]}
          />
          <TarjetaSolicitud
            tipo="traspaso"
            estado="pendiente_colega"
            rol="enviada"
            titulo="Cesión de turno a Elena Ferrer"
            meta="Enviada ayer a las 21:40"
            mio={{ sigla: 'G24', color: 'rosa', nombre: 'Guardia 24 h', fecha: 'Mar 8 dic', horario: '08:00–08:00 +1' }}
            etiquetaMio="Cedes"
            esperando="Elena"
          />
          <TarjetaSolicitud
            tipo="horas"
            estado="aprobada"
            rol="enviada"
            titulo="Corrección de horas"
            meta="Tarde del martes 1 · aprobada por Carmen Vidal"
            horas={{ antes: '15:00–22:00', despues: '15:00–23:30' }}
          />
          <TarjetaSolicitud tipo="permuta" estado="caducada" rol="enviada" titulo="Permuta con David Pons" meta="Nadie respondió antes del lunes 30 a las 08:00" />
          <Ficha titulo="Bandeja del funcionario">
            <TabsRoot defaultValue="responder">
              <TabsList label="Mis solicitudes">
                <TabsTrigger value="responder" count={1}>
                  Por responder
                </TabsTrigger>
                <TabsTrigger value="enviadas" count={1}>
                  Enviadas
                </TabsTrigger>
                <TabsTrigger value="historial">Historial</TabsTrigger>
              </TabsList>
              <TabsContent value="responder">
                <TarjetaSolicitud
                  tipo="permuta"
                  estado="pendiente_colega"
                  rol="recibida"
                  titulo="Permuta con Bruno Sastre"
                  meta="Hace 2 h"
                  mio={{ sigla: 'M', color: 'ambar', nombre: 'Mañana', fecha: 'Lun 7 dic', horario: '08:00–15:00' }}
                  suyo={{ sigla: 'T', color: 'verde', nombre: 'Tarde', fecha: 'Mié 9 dic', horario: '15:00–22:00' }}
                  etiquetaMio="Das"
                  etiquetaSuyo="Recibes"
                  cargando="aceptar"
                />
              </TabsContent>
              <TabsContent value="enviadas">
                <TarjetaSolicitud tipo="traspaso" estado="pendiente_colega" rol="enviada" titulo="Cesión de turno a Elena Ferrer" esperando="Elena" />
              </TabsContent>
              <TabsContent value="historial">
                <EmptyState icon={<Inbox />} title="Aún no hay historial">
                  Aquí quedan las solicitudes cerradas.
                </EmptyState>
              </TabsContent>
            </TabsRoot>
          </Ficha>
        </Seccion>

        <Seccion titulo="Formularios de solicitud" pantallas="S03, S07, S08">
          <Ficha titulo="Proponer permuta: inválido y con error del servidor">
            <FormPermuta
              mostrarErrores
              errorServidor="Tu mañana del lunes 7 ya tiene una solicitud pendiente. Cancélala antes de proponer otra."
              misTurnos={[
                { id: 'a', etiqueta: 'Lun 7 dic · M 08:00–15:00' },
                { id: 'b', etiqueta: 'Jue 10 dic · T 15:00–22:00' },
              ]}
              susTurnos={[
                { persona: 'Bruno Sastre', turnos: [{ id: 'c', etiqueta: 'Mié 9 dic · T 15:00–22:00' }] },
                { persona: 'David Pons', turnos: [{ id: 'd', etiqueta: 'Mié 9 dic · M 08:00–15:00' }] },
              ]}
            />
          </Ficha>
          <Ficha titulo="Pedir una ausencia">
            <FormAusencia hoy="2026-12-29" turnos={[{ inicioIso: '2026-12-29T08:00:00Z', finIso: '2026-12-30T08:00:00Z', etiqueta: 'Mar 29 dic · G24 09:00–09:00 (+1)' }]} />
          </Ficha>
          <Ficha titulo="Corregir horas de un turno hecho">
            <FormHoras inicio="15:00" fin="22:00" />
          </Ficha>
        </Seccion>

        <Seccion titulo="Lista de personas" pantallas="S05, S14, S15">
          <Ficha titulo="Interesados por hora exacta: recomendado, con aviso y bloqueado">
            <ListaPersonas titulo="¿A quién le das la guardia del sábado 12?" personas={INTERESADOS} seleccion={interesado} onSeleccion={setInteresado} />
          </Ficha>
          <Ficha titulo="Búsqueda sin resultados (no distingue tildes ni mayúsculas)">
            <ListaPersonas titulo="Ceder a" personas={INTERESADOS} seleccion={[]} onSeleccion={() => undefined} busquedaInicial="Lucía" />
          </Ficha>
        </Seccion>

        <Seccion titulo="Aviso de regla" pantallas="S12, S15, S18">
          <AvisoRegla tipo="informativa" titulo="Le quedan 13 h de descanso antes de este turno" fuente="Norma de la unidad, 12 h entre turnos">
            Dentro del mínimo.
          </AvisoRegla>
          <AvisoRegla tipo="forzable" titulo="Descanso de 10 h antes de la mañana del viernes 11" fuente="Norma de la unidad, 12 h entre turnos">
            El mínimo es 12 h. Es una regla relativa: puedes seguir si escribes el motivo, que queda registrado con tu nombre y la hora.
          </AvisoRegla>
          <AvisoRegla tipo="bloqueante" titulo="32 h de trabajo seguidas" fuente="Norma de la unidad, máximo 24 h seguidas">
            Bruno saldría de la guardia del domingo y entraría a la mañana del lunes sin pausa. Es una regla absoluta: no se puede forzar.
          </AvisoRegla>
          <AvisoRegla
            tipo="forzable"
            titulo="Descanso de 10 h antes de la mañana del viernes 11"
            forzado={{ por: 'Carmen Vidal', motivo: 'Cobertura mínima en Navidad', compensacion: 'Quedan 2 h de descanso por compensar.' }}
          />
        </Seccion>

        <Seccion titulo="Turnos disponibles" pantallas="S06">
          <OfertaDemo sigla="G24" color="rosa" nombre="Guardia 24 h" fecha="Sábado 12 de diciembre" horario="08:00–08:00 +1" alcance="Todo el equipo" interesados={3} />
          <OfertaDemo
            sigla="N"
            color="violeta"
            nombre="Noche"
            fecha="Miércoles 23 de diciembre"
            horario="22:00–08:00 +1"
            alcance="Para ti y 2 personas más"
            interesados={2}
            apuntadoA="09:14:32"
          />
          <OfertaDemo sigla="T" color="verde" nombre="Tarde" fecha="Lunes 21 de diciembre" horario="15:00–22:00" alcance="Todo el equipo" interesados={4} asignadaA="Elena Ferrer" />
        </Seccion>

        <Seccion titulo="Selector de servicio" pantallas="S02, S12, S17">
          <Ficha titulo="Uno, varios y todos">
            <div className={g.col}>
              <SelectorDemo inicial={['uci']} />
              <SelectorDemo inicial={['uci', 'urg', 'rea']} />
              <SelectorDemo inicial={SERVICIOS.map((x) => x.id)} />
            </div>
          </Ficha>
          <Ficha titulo="Menú abierto: no se cierra al marcar">
            <MenuServiciosVista servicios={SERVICIOS} seleccion={['uci', 'urg', 'rea']} />
          </Ficha>
        </Seccion>

        <Seccion titulo="Calendario suscrito" pantallas="S09">
          <EnlaceCalendario url="webcal://relevo.ejemplo/api/calendario/7f3a9c2e…b81d.ics" />
          <EnlaceCalendario url="webcal://relevo.ejemplo/api/calendario/7f3a9c2e…b81d.ics" activoInicial={false} />
        </Seccion>

        <Seccion titulo="Informe de horas" pantallas="S11, S20">
          <SaldoHoras
            titulo="Horas de noviembre"
            cerrado
            asignadas={133 * 60}
            realizadas={133 * 60}
            jornada={140 * 60}
            acumulado={-3 * 60}
            corte="el 30 de noviembre"
            movimientos={[
              { texto: 'Saldo anterior', minutos: 240 },
              { texto: 'Horas pagadas aparte', minutos: -360 },
              { texto: 'Sesión de formación a residentes (apuntado por Carmen Vidal)', minutos: 90 },
            ]}
            porClase={[
              { clase: 'Laborable', minutos: 96 * 60 },
              { clase: 'Fin de semana', minutos: 24 * 60 },
              { clase: 'Festivo', minutos: 12 * 60 },
            ]}
            porTipo={[
              { sigla: 'M', color: 'ambar', nombre: 'Mañana', minutos: 49 * 60 },
              { sigla: 'T', color: 'verde', nombre: 'Tarde', minutos: 35 * 60 },
              { sigla: 'G24', color: 'rosa', nombre: 'Guardia 24 h', minutos: 48 * 60 },
            ]}
          />
          <SaldoHoras titulo="Horas de diciembre" asignadas={151 * 60} realizadas={38 * 60} jornada={140 * 60} borrador={12 * 60} acumulado={2 * 60} corte="hoy" />
          <SaldoHoras titulo="Horas de enero" asignadas={0} realizadas={0} jornada={0} />
          <Ficha titulo="El jefe apunta horas que no salen de un turno, con su concepto">
            <FormApunteHoras
              hoy="2026-12-07"
              personas={[
                { id: 'ana', nombre: 'Ana Ruiz' },
                { id: 'bruno', nombre: 'Bruno Sastre' },
                { id: 'elena', nombre: 'Elena Ferrer' },
              ]}
            />
          </Ficha>
        </Seccion>

        <Seccion titulo="Avisos" pantallas="todas">
          <ListaAvisos avisos={AVISOS} />
        </Seccion>

        <Seccion titulo="Navegación" pantallas="todas">
          <Ficha titulo="Cabecera y barra inferior del funcionario">
            <div className={g.telefono}>
              <AppBar
                title="Relevo"
                subtitle="UCI · Medicina"
                actions={
                  <>
                    <IconButton label="Avisos, 2 sin leer" badge={2}>
                      <Bell aria-hidden="true" />
                    </IconButton>
                    <Avatar nombre="Ana Ruiz" size="sm" />
                  </>
                }
              />
              <div className={g.telefonoCuerpo}>
                <OfflineBanner>Sin conexión. Ves los datos de las 07:42.</OfflineBanner>
              </div>
              <TabBar
                items={[
                  { href: '#semana', label: 'Semana', icon: <CalendarDays aria-hidden="true" />, current: true },
                  { href: '#cambios', label: 'Cambios', icon: <ArrowLeftRight aria-hidden="true" />, badge: 1 },
                  { href: '#disponibles', label: 'Disponibles', icon: <Hand aria-hidden="true" /> },
                  { href: '#horas', label: 'Horas', icon: <Clock aria-hidden="true" /> },
                  { href: '#perfil', label: 'Perfil', icon: <User aria-hidden="true" /> },
                ]}
              />
            </div>
          </Ficha>
          <Ficha titulo="Barra inferior del jefe">
            <div className={g.telefono}>
              <TabBar
                items={[
                  { href: '#cuadrante', label: 'Cuadrante', icon: <LayoutGrid aria-hidden="true" /> },
                  { href: '#aprobar', label: 'Aprobar', icon: <ClipboardCheck aria-hidden="true" />, badge: 3, current: true },
                  { href: '#disponibles', label: 'Disponibles', icon: <Hand aria-hidden="true" /> },
                  { href: '#horas', label: 'Horas', icon: <Clock aria-hidden="true" /> },
                  { href: '#perfil', label: 'Perfil', icon: <User aria-hidden="true" /> },
                ]}
              />
            </div>
          </Ficha>
        </Seccion>

        <Seccion titulo="Ventanas" pantallas="S12, S13, S01">
          <Ficha titulo="Confirmación antes de algo que no se deshace">
            <MarcoVentana>
              {(caja) => (
                <Dialog
                  open
                  container={caja}
                  title="¿Anular la guardia del sábado 12?"
                  description="Se avisa a Elena Ferrer y el turno queda anulado. Esto no se puede deshacer."
                  footer={
                    <>
                      <Button>Volver</Button>
                      <Button variant="danger">Anular guardia</Button>
                    </>
                  }
                />
              )}
            </MarcoVentana>
          </Ficha>
          <Ficha titulo="Persona de más: el turno ya tiene la gente prevista">
            <MarcoVentana alto={600}>
              {(caja) => (
                <Dialog open container={caja} title={tituloAvisoCobertura(1)}>
                  <AvisoCobertura persona="Carlos Prueba" turno="día 12 h" fecha="martes 2 de noviembre" previstas={1} presentes={[{ nombre: 'Bea Prueba' }]} />
                </Dialog>
              )}
            </MarcoVentana>
          </Ficha>
          <Ficha titulo="Persona de más, cuando quien está tiene el turno por cambiar">
            <MarcoVentana alto={800}>
              {(caja) => (
                <Dialog open container={caja} title={tituloAvisoCobertura(1)}>
                  <AvisoCobertura
                    persona="Carlos Prueba"
                    turno="día 12 h"
                    fecha="jueves 4 de noviembre"
                    previstas={1}
                    presentes={[{ nombre: 'Bea Prueba', porCambiar: true }]}
                    onPasar={() => undefined}
                  />
                </Dialog>
              )}
            </MarcoVentana>
          </Ficha>
          <Ficha titulo="Hoja de acciones de un turno (móvil)">
            <MarcoVentana alto={500}>
              {(caja) => (
                <Dialog open kind="sheet" container={caja} title="Mañana del lunes 7" description="08:00–15:00 · UCI">
                  <ActionList label="Qué hacer con este turno">
                    <ActionItem icon={<ArrowLeftRight aria-hidden="true" />} label="Proponer permuta" hint="Lo cambias por un turno de un compañero." />
                    <ActionItem icon={<Send aria-hidden="true" />} label="Ceder a alguien" hint="Se lo das a una persona concreta." />
                    <ActionItem icon={<Split aria-hidden="true" />} label="Repartir por tramos" hint="Cada parte la cubre alguien." />
                    <ActionItem icon={<Hand aria-hidden="true" />} label="Dejarlo disponible" hint="Cualquiera del equipo puede pedirlo." />
                  </ActionList>
                </Dialog>
              )}
            </MarcoVentana>
          </Ficha>
        </Seccion>

        <Seccion titulo="Confirmación breve" pantallas="todas">
          <Ficha titulo="Éxito con deshacer, y error que se queda hasta cerrarlo">
            <ToastsDemo />
          </Ficha>
        </Seccion>

        <Seccion titulo="Avisos en la página y estados" pantallas="todas">
          <Ficha titulo="Avisos: informativo, éxito, aviso y error">
            <div className={g.col}>
              <Banner tone="info" title="El cuadrante de enero aún es un borrador">
                Puede cambiar hasta que Carmen Vidal lo publique.
              </Banner>
              <Banner tone="success" title="Cuadrante publicado">
                Se avisó a las 6 personas de la unidad.
              </Banner>
              <Banner tone="warning" title="2 guardias sin cubrir en enero" actions={<Button size="sm">Dejarlas disponibles</Button>}>
                Sábado 9 y domingo 24.
              </Banner>
              <Banner tone="danger" title="No se pudo guardar el turno">
                Ana Ruiz ya tiene otro turno que se cruza con este (08:00–15:00).
              </Banner>
            </div>
          </Ficha>
          <Ficha titulo="Vacío">
            <EmptyState icon={<Inbox />} title="No tienes cambios pendientes" action={<Button>Ver turnos disponibles</Button>}>
              Cuando un compañero te proponga un cambio, aparecerá aquí.
            </EmptyState>
          </Ficha>
          <Ficha titulo="Cargando y sin conexión">
            <div className={g.col}>
              <SkeletonList rows={3} label="Cargando tus turnos" />
              <OfflineBanner>Sin conexión. Ves los datos de las 07:42.</OfflineBanner>
              <div className={g.fila}>
                <Badge>Borrador</Badge>
                <Badge tone="accent">Te toca responder</Badge>
                <Badge tone="success">Aprobada</Badge>
                <Badge tone="warning">Se puede forzar</Badge>
                <Badge tone="danger">Rechazada</Badge>
              </div>
            </div>
          </Ficha>
        </Seccion>
      </main>
    </div>
  );
}
