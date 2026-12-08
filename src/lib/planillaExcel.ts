// Leer y generar la planilla en Excel (.xlsx) con ExcelJS (MIT). Solo en el servidor: lo usan
// la ruta que importa (POST /api/importar) y la que descarga la planilla del mes
// (GET /api/planilla). El archivo subido se lee en memoria y no se guarda.
//
// Disposición que se reconoce hoy: semanas de lunes a domingo, con una cabecera de días
// (L M X J V S D, cada uno sobre dos columnas: número y nombres), el nombre del mes y el año
// cerca de la cabecera, y una fila por franja con su etiqueta en la primera columna. Es la de
// la planilla de Miramar (una hoja de Google que se descarga como .xlsx).

import ExcelJS from 'exceljs';
import { MESES } from './fechas.ts';
import {
  canonizarNombres,
  rangoCorto,
  diaSemanaIso,
  esMayusculas,
  familiaDeColor,
  fechaDe,
  leerDias,
  normalizar,
  type AvisoLectura,
  type CoberturaPlanilla,
  type DiaCrudo,
  type FamiliaColor,
  type FormatoPlanilla,
  type LecturaPlanilla,
  type LineaPlanilla,
  type MesCalendario,
  type TipoCalendario,
} from './planilla.ts';

export const LIMITES = { bytes: 2 * 1024 * 1024, hojas: 30, celdas: 200_000 };

export interface CeldaCruda {
  dir: string;
  lineas: LineaPlanilla[];
  numero: number | null;
  relleno: string | null;
  /** Si es parte de una celda combinada y no la primera: la dirección de la primera. */
  maestra: string | null;
}

export interface HojaCruda {
  nombre: string;
  filas: number;
  columnas: number;
  celdas: Map<string, CeldaCruda>;
  /** Si no se leyó entera, por qué. */
  motivo?: string;
}

const TEMA: Record<number, FamiliaColor> = { 0: 'gris', 1: 'negro', 2: 'gris', 3: 'negro', 4: 'azul', 5: 'naranja', 6: 'gris', 7: 'amarillo', 8: 'azul', 9: 'verde' };

interface ColorExcel {
  argb?: string;
  theme?: number;
}

function familiaDeFuente(fuente?: Partial<ExcelJS.Font>): FamiliaColor {
  const c = fuente?.color as ColorExcel | undefined;
  if (c?.argb) return familiaDeColor(c.argb);
  if (typeof c?.theme === 'number') return TEMA[c.theme] ?? 'negro';
  return 'negro';
}

type Trozo = { texto: string; color: FamiliaColor };

function trozosDe(valor: ExcelJS.CellValue, fuente?: Partial<ExcelJS.Font>): { trozos: Trozo[]; numero: number | null } {
  if (valor === null || valor === undefined) return { trozos: [], numero: null };
  if (typeof valor === 'number') return { trozos: [{ texto: String(valor), color: familiaDeFuente(fuente) }], numero: valor };
  if (typeof valor === 'string') return { trozos: [{ texto: valor, color: familiaDeFuente(fuente) }], numero: null };
  if (typeof valor === 'boolean' || valor instanceof Date) return { trozos: [], numero: null };
  if ('richText' in valor) return { trozos: valor.richText.map((r) => ({ texto: r.text, color: familiaDeFuente(r.font ?? fuente) })), numero: null };
  if ('result' in valor) return trozosDe((valor as ExcelJS.CellFormulaValue).result as ExcelJS.CellValue, fuente);
  if ('text' in valor) return { trozos: [{ texto: String((valor as ExcelJS.CellHyperlinkValue).text), color: familiaDeFuente(fuente) }], numero: null };
  return { trozos: [], numero: null };
}

/** Las líneas de una celda: una por nombre, con su color (el del primer carácter) y si va en mayúsculas. */
export function lineasDeTrozos(trozos: Trozo[]): LineaPlanilla[] {
  const lineas: LineaPlanilla[] = [];
  let actual = '';
  let color: FamiliaColor | null = null;
  const cerrar = () => {
    const t = actual.replace(/\s+/g, ' ').replace(/[.,;]+$/, '').trim();
    if (t) lineas.push({ texto: t, mayusculas: esMayusculas(t), color: color ?? 'negro' });
    actual = '';
    color = null;
  };
  for (const tr of trozos) {
    tr.texto.split(/\r?\n/).forEach((parte, i) => {
      if (i > 0) cerrar();
      if (color === null && parte.trim()) color = tr.color;
      actual += parte;
    });
  }
  cerrar();
  return lineas;
}

function rellenoDe(celda: ExcelJS.Cell): string | null {
  const f = celda.fill as ExcelJS.FillPattern | undefined;
  if (!f || f.type !== 'pattern' || f.pattern === 'none') return null;
  const c = f.fgColor as ColorExcel | undefined;
  if (c?.argb) return c.argb.toUpperCase();
  if (typeof c?.theme === 'number') return `tema${c.theme}`;
  return null;
}

/** Abre el libro y deja cada hoja como texto con marcas, números, rellenos y celdas combinadas. */
export async function leerLibro(datos: ArrayBuffer | Uint8Array): Promise<HojaCruda[]> {
  if (datos.byteLength > LIMITES.bytes) throw new Error('El archivo pesa más de 2 MB. Sube solo la planilla de turnos.');
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(datos as unknown as ArrayBuffer);
  } catch {
    throw new Error('No se pudo abrir el archivo. Tiene que ser un Excel (.xlsx); desde Google Sheets: Archivo, Descargar, Microsoft Excel.');
  }
  const hojas: HojaCruda[] = [];
  for (const ws of wb.worksheets.slice(0, LIMITES.hojas)) {
    const filas = ws.rowCount;
    const columnas = ws.columnCount;
    const hoja: HojaCruda = { nombre: ws.name, filas, columnas, celdas: new Map() };
    if (filas * columnas > LIMITES.celdas) {
      hoja.motivo = 'Es demasiado grande para ser una planilla de turnos.';
      hojas.push(hoja);
      continue;
    }
    for (let f = 1; f <= filas; f++) {
      for (let c = 1; c <= columnas; c++) {
        const celda = ws.getCell(f, c);
        const { trozos, numero } = trozosDe(celda.value, celda.font);
        const relleno = rellenoDe(celda);
        const maestra = celda.isMerged && celda.master.address !== celda.address ? celda.master.address : null;
        if (!trozos.length && !relleno && !maestra) continue;
        const lineas = lineasDeTrozos(trozos);
        const num = numero ?? (lineas.length === 1 && /^\d{1,2}$/.test(lineas[0].texto) ? Number(lineas[0].texto) : null);
        hoja.celdas.set(`${f},${c}`, { dir: celda.address, lineas, numero: num, relleno, maestra });
      }
    }
    hojas.push(hoja);
  }
  return hojas;
}

const DIA_DE: Record<string, number> = {
  l: 1, lu: 1, lun: 1, lunes: 1,
  m: 2, ma: 2, mar: 2, martes: 2,
  x: 3, mi: 3, mie: 3, miercoles: 3,
  j: 4, ju: 4, jue: 4, jueves: 4,
  v: 5, vi: 5, vie: 5, viernes: 5,
  s: 6, sa: 6, sab: 6, sabado: 6,
  d: 7, do: 7, dom: 7, domingo: 7,
};
const NOMBRE_DIA = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

interface Columnas {
  numero: number;
  nombres: number;
}

function texto(c: CeldaCruda | undefined): string {
  return c ? c.lineas.map((l) => l.texto).join(' ') : '';
}

/** Una cabecera con los siete días en orden: dónde va el número y dónde los nombres de cada uno. */
function cabecera(hoja: HojaCruda, f: number): Columnas[] | null {
  let dias: Columnas[] = [];
  for (let c = 1; c <= hoja.columnas; c++) {
    const celda = hoja.celdas.get(`${f},${c}`);
    if (!celda || celda.maestra) continue;
    const d = DIA_DE[normalizar(texto(celda)).replace(/[^a-z]/g, '')];
    if (d === undefined) continue;
    if (d !== dias.length + 1) {
      if (d !== 1) continue;
      dias = [];
    }
    let fin = c;
    while (hoja.celdas.get(`${f},${fin + 1}`)?.maestra === celda.dir) fin++;
    if (fin === c) return null;
    dias.push({ numero: c, nombres: fin });
    if (dias.length === 7) return dias;
  }
  return null;
}

export interface Deteccion {
  dias: DiaCrudo[];
  avisos: AvisoLectura[];
  /** Franjas que la hoja combina con la anterior en algún día (en Miramar, la noche con la tarde). */
  combinadas: string[];
}

/** Busca en una hoja los bloques de mes con sus semanas y devuelve cada día tal como está escrito. */
export function detectarSemanas(hoja: HojaCruda, formato: FormatoPlanilla): Deteccion {
  const avisos: AvisoLectura[] = [];
  const combinadas = new Set<string>();
  const cabeceras: Array<{ fila: number; cols: Columnas[] }> = [];
  for (let f = 1; f <= hoja.filas; f++) {
    const cols = cabecera(hoja, f);
    if (cols) cabeceras.push({ fila: f, cols });
  }
  const dias: Array<DiaCrudo & { relleno: string | null; finde: boolean }> = [];
  const etiquetas = formato.franjas.map((x) => normalizar(x.etiqueta));

  cabeceras.forEach((cab, i) => {
    const hasta = i + 1 < cabeceras.length ? cabeceras[i + 1].fila - 1 : hoja.filas;
    // El mes y el año, en la cabecera o en las filas de al lado.
    let mes0 = -1;
    let anio = 0;
    for (let f = Math.max(1, cab.fila - 1); f <= Math.min(hasta, cab.fila + 2); f++) {
      for (let c = 1; c <= hoja.columnas; c++) {
        const celda = hoja.celdas.get(`${f},${c}`);
        if (!celda || celda.maestra) continue;
        const t = normalizar(texto(celda));
        if (mes0 < 0) {
          const m = MESES.findIndex((x) => t.split(/[^a-z]+/).includes(x));
          if (m >= 0) mes0 = m;
        }
        const a = t.match(/\b(19|20)\d{2}\b/) ?? (celda.numero && celda.numero >= 1900 && celda.numero <= 2100 ? [String(celda.numero)] : null);
        if (!anio && a) anio = Number(a[0]);
      }
    }
    if (mes0 < 0 || !anio) {
      avisos.push({ tipo: 'hoja', texto: `En la hoja «${hoja.nombre}», la cabecera de la fila ${cab.fila} no dice de qué mes o año es; ese bloque no se leyó.` });
      return;
    }
    const colEtiqueta = cab.cols[0].numero - 1;
    let primero = true;
    let offset = 0;
    let anterior = 0;
    for (let f = cab.fila + 1; f + etiquetas.length - 1 <= hasta; f++) {
      const esSemana = colEtiqueta >= 1 && etiquetas.every((e, k) => normalizar(texto(hoja.celdas.get(`${f + k},${colEtiqueta}`))) === e);
      if (!esSemana) continue;
      cab.cols.forEach((col, j) => {
        const num = hoja.celdas.get(`${f},${col.numero}`);
        const n = num?.numero;
        if (!n || n < 1 || n > 31) return;
        if (primero) {
          offset = n > 7 ? -1 : 0;
          primero = false;
        } else if (n < anterior) {
          offset++;
        }
        anterior = n;
        const fecha = fechaDe(anio, mes0 + offset, n);
        if (diaSemanaIso(fecha) !== j + 1) {
          avisos.push({
            tipo: 'fecha',
            fecha,
            texto: `En la hoja «${hoja.nombre}», el día ${n} está en la columna del ${NOMBRE_DIA[j + 1]} y en ${MESES[(mes0 + offset + 12) % 12]} cae en ${NOMBRE_DIA[diaSemanaIso(fecha)]}. No se leyó; revisa la planilla.`,
          });
          return;
        }
        const franjas: Record<string, LineaPlanilla[]> = {};
        formato.franjas.forEach((fr, k) => {
          const celda = hoja.celdas.get(`${f + k},${col.nombres}`);
          franjas[fr.etiqueta] = celda?.lineas ?? [];
          const arriba = hoja.celdas.get(`${f + k - 1},${col.nombres}`);
          if (k > 0 && celda?.maestra && (celda.maestra === arriba?.dir || celda.maestra === arriba?.maestra)) combinadas.add(fr.etiqueta);
        });
        const maestra = num?.maestra ? [...hoja.celdas.values()].find((x) => x.dir === num.maestra) : num;
        dias.push({
          fecha,
          hoja: hoja.nombre,
          celda: maestra?.dir ?? num?.dir ?? '',
          mesDeLaHoja: fechaDe(anio, mes0, 1).slice(0, 7),
          sombreado: false,
          franjas,
          relleno: maestra?.relleno ?? null,
          finde: j >= 5,
        });
      });
      f += etiquetas.length - 1;
    }
  });

  // El relleno de los fines de semana es el que marca un día como festivo.
  const cuenta = new Map<string, number>();
  for (const d of dias) if (d.finde && d.relleno) cuenta.set(d.relleno, (cuenta.get(d.relleno) ?? 0) + 1);
  const rellenoFinde = [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return {
    dias: dias.map(({ relleno, finde: _finde, ...d }) => ({ ...d, sombreado: rellenoFinde !== null && relleno === rellenoFinde })),
    avisos,
    combinadas: [...combinadas],
  };
}

export interface ResultadoLectura {
  hojas: Array<{ nombre: string; leida: boolean; motivo?: string }>;
  crudos: DiaCrudo[];
  combinadas: string[];
  lectura: LecturaPlanilla;
}

/** Lee el archivo entero con el formato de la unidad: hojas, días y turnos deducidos. */
export async function leerPlanilla(
  datos: ArrayBuffer | Uint8Array,
  formato: FormatoPlanilla,
  opciones: { festivos?: Set<string>; cobertura?: CoberturaPlanilla } = {},
): Promise<ResultadoLectura> {
  const libro = await leerLibro(datos);
  const hojas: ResultadoLectura['hojas'] = [];
  const crudos: DiaCrudo[] = [];
  const avisos: AvisoLectura[] = [];
  const combinadas = new Set<string>();
  for (const h of libro) {
    if (h.motivo) {
      hojas.push({ nombre: h.nombre, leida: false, motivo: h.motivo });
      continue;
    }
    const d = detectarSemanas(h, formato);
    if (d.dias.length) {
      hojas.push({ nombre: h.nombre, leida: true });
      crudos.push(...d.dias);
      d.combinadas.forEach((x) => combinadas.add(x));
    } else {
      hojas.push({ nombre: h.nombre, leida: false, motivo: 'No tiene semanas con la cabecera L M X J V S D.' });
    }
    avisos.push(...d.avisos);
  }
  const lectura = leerDias(crudos, formato, opciones);
  lectura.avisos.unshift(...avisos);
  return { hojas, crudos: canonizarNombres(crudos), combinadas: [...combinadas], lectura };
}

// ---------- el calendario del mes en Excel ----------

// Los colores del tema claro y de la paleta de turnos (replica/tokens.json): el Excel se ve
// como la hoja para imprimir.
const C = {
  texto: 'FF131A29',
  suave: 'FF535E70',
  acento: 'FF2B4A80',
  borde: 'FFDDE2EA',
  fondo: 'FFF4F6FA',
  festivo: 'FFFBF0DA',
  festivoTexto: 'FF8A5300',
  blanco: 'FFFFFFFF',
  peligro: 'FFB42318',
  validado: 'FF1D7445',
};
const PALETA: Record<string, { bg: string; texto: string }> = {
  ambar: { bg: 'FFFBEBC8', texto: 'FF6E4400' },
  naranja: { bg: 'FFFCE3D3', texto: 'FF8A3B0E' },
  rosa: { bg: 'FFF8E0EC', texto: 'FF86214F' },
  violeta: { bg: 'FFE9E2F6', texto: 'FF46307E' },
  azul: { bg: 'FFDCE6F7', texto: 'FF23457E' },
  cian: { bg: 'FFD6EEF2', texto: 'FF0E5560' },
  verde: { bg: 'FFDCEFE2', texto: 'FF1F5A36' },
  oliva: { bg: 'FFE8EDCF', texto: 'FF4A5414' },
  gris: { bg: 'FFE8EAEE', texto: 'FF3C4452' },
};
const LETRA = 'Arial';
const DIAS_SEMANA = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

const lleno = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const linea = (argb: string, style: ExcelJS.BorderStyle = 'thin'): Partial<ExcelJS.Border> => ({ style, color: { argb } });

interface FilaDia {
  sigla?: string;
  color?: string;
  texto: string;
  hora?: string;
  negrita: boolean;
  sinCubrir: boolean;
}

/** Las filas que ocupa un día: una por turno y, si va partido, una más por cada relevo. */
function filasDelDia(lineas: MesCalendario['semanas'][number][number]['lineas']): FilaDia[] {
  const filas: FilaDia[] = [];
  for (const l of lineas) {
    const [primero, ...resto] = l.tramos;
    filas.push({
      sigla: l.tipo.sigla,
      color: l.tipo.color,
      texto: primero.persona ?? 'Sin cubrir',
      hora: l.tramos.length > 1 ? rangoCorto(primero.inicio, primero.fin) : undefined,
      negrita: !!l.tipo.destacado,
      sinCubrir: !primero.persona,
    });
    for (const t of resto) filas.push({ texto: t.persona ?? 'Sin cubrir', hora: rangoCorto(t.inicio, t.fin), negrita: !!l.tipo.destacado, sinCubrir: !t.persona });
  }
  return filas;
}

/**
 * El calendario de uno o varios meses en Excel, una hoja por mes, con el mismo aspecto que la
 * hoja para imprimir: título, leyenda con el horario de cada turno y, en cada día, la etiqueta
 * de color del turno y quién lo hace. Cada hoja cabe en un A4 apaisado.
 */
export async function escribirCalendario(meses: MesCalendario[], tipos: TipoCalendario[], opciones: { unidad: string; generado?: string }): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Relevo';
  for (const m of meses) {
    const nombre = `${MESES[m.mes - 1].charAt(0).toLocaleUpperCase('es-ES')}${MESES[m.mes - 1].slice(1)} ${m.anio}`;
    const ws = wb.addWorksheet(nombre, {
      views: [{ showGridLines: false }],
      pageSetup: {
        paperSize: 9,
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 1,
        horizontalCentered: true,
        margins: { left: 0.3, right: 0.3, top: 0.35, bottom: 0.35, header: 0.2, footer: 0.2 },
      },
    });
    for (let j = 0; j < 7; j++) {
      ws.getColumn(1 + 2 * j).width = 6.5;
      ws.getColumn(2 + 2 * j).width = 17;
    }
    const ultima = 14;

    // Cabecera: la unidad, el mes con su estado (tentativo hasta que lo valida el jefe) y la leyenda.
    ws.mergeCells(1, 1, 1, 8);
    const u = ws.getCell(1, 1);
    u.value = opciones.unidad;
    u.font = { name: LETRA, size: 10, color: { argb: C.suave } };
    ws.mergeCells(1, 9, 1, ultima);
    const e = ws.getCell(1, 9);
    const est = m.estado;
    e.value = {
      richText:
        est.tipo === 'validado'
          ? [
              { text: 'VALIDADO', font: { name: LETRA, size: 10, bold: true, color: { argb: C.validado } } },
              { text: ` por ${est.por} el ${est.el}`, font: { name: LETRA, size: 9, color: { argb: C.suave } } },
            ]
          : est.tipo === 'borrador'
            ? [{ text: 'BORRADOR', font: { name: LETRA, size: 10, bold: true, color: { argb: C.suave } } }]
            : [
                { text: 'TENTATIVO', font: { name: LETRA, size: 10, bold: true, color: { argb: C.festivoTexto } } },
                { text: ': puede cambiar hasta que lo valide el jefe', font: { name: LETRA, size: 9, color: { argb: C.suave } } },
              ],
    };
    e.alignment = { horizontal: 'right', vertical: 'middle' };
    ws.mergeCells(2, 1, 2, 8);
    const t = ws.getCell(2, 1);
    t.value = {
      richText: [
        { text: nombre.split(' ')[0], font: { name: LETRA, size: 22, bold: true, color: { argb: C.texto } } },
        { text: ` ${m.anio}`, font: { name: LETRA, size: 22, color: { argb: C.acento } } },
      ],
    };
    ws.getRow(2).height = 32;
    t.alignment = { vertical: 'middle' };
    if (opciones.generado) {
      ws.mergeCells(2, 9, 2, ultima);
      const g = ws.getCell(2, 9);
      g.value = `Sacada el ${opciones.generado}`;
      g.font = { name: LETRA, size: 9, color: { argb: C.suave } };
      g.alignment = { horizontal: 'right', vertical: 'bottom' };
    }
    // Leyenda: tres tipos por fila, cada uno con la etiqueta y su nombre con el horario.
    const filasLeyenda = Math.max(1, Math.ceil(tipos.length / 3));
    tipos.forEach((tipo, k) => {
      const fl = 3 + Math.floor(k / 3);
      const col = 1 + 4 * (k % 3);
      const c = ws.getCell(fl, col);
      const p = PALETA[tipo.color] ?? PALETA.gris;
      c.value = tipo.sigla;
      c.fill = lleno(p.bg);
      c.font = { name: LETRA, size: 9, bold: true, color: { argb: p.texto } };
      c.alignment = { horizontal: 'center', vertical: 'middle' };
      ws.mergeCells(fl, col + 1, fl, col + 3);
      const n = ws.getCell(fl, col + 1);
      n.value = { richText: [
        { text: `${tipo.nombre} `, font: { name: LETRA, size: 9, color: { argb: C.texto } } },
        { text: `${tipo.inicio} a ${tipo.fin}`, font: { name: LETRA, size: 9, color: { argb: C.suave } } },
      ] };
      n.alignment = { vertical: 'middle', indent: 1 };
    });
    for (let r = 0; r < filasLeyenda; r++) ws.getRow(3 + r).height = 18;
    const filaDias = 3 + filasLeyenda + 1;
    ws.getRow(filaDias - 1).height = 8;

    // Días de la semana.
    DIAS_SEMANA.forEach((d, j) => {
      ws.mergeCells(filaDias, 1 + 2 * j, filaDias, 2 + 2 * j);
      const c = ws.getCell(filaDias, 1 + 2 * j);
      c.value = d.toLocaleUpperCase('es-ES');
      c.font = { name: LETRA, size: 8, bold: true, color: { argb: C.suave } };
      c.alignment = { vertical: 'middle', indent: 1 };
    });
    ws.getRow(filaDias).height = 16;

    // Semanas: una fila con el número del día y debajo los turnos.
    let fila = filaDias + 1;
    for (const semana of m.semanas) {
      const filas = semana.map((d) => filasDelDia(d.lineas));
      const alto = Math.max(3, ...filas.map((f) => f.length));
      ws.getRow(fila).height = 20;
      for (let r = 1; r <= alto; r++) ws.getRow(fila + r).height = 17;
      ws.getRow(fila + alto + 1).height = 6;
      semana.forEach((dia, j) => {
        const c1 = 1 + 2 * j;
        const c2 = 2 + 2 * j;
        const fondo = dia.fueraDeMes ? C.blanco : dia.festivo ? C.festivo : dia.finDeSemana ? C.fondo : C.blanco;
        const bordeColor = dia.festivo && !dia.fueraDeMes ? 'FFE7CF9E' : C.borde;
        // número y festivo
        ws.mergeCells(fila, c1, fila, c2);
        const n = ws.getCell(fila, c1);
        n.value = {
          richText: [
            { text: String(dia.dia), font: { name: LETRA, size: 11, bold: !dia.fueraDeMes, color: { argb: dia.fueraDeMes ? C.suave : C.texto } } },
            ...(dia.festivo ? [{ text: `   ${dia.festivo}`, font: { name: LETRA, size: 8, bold: true, color: { argb: C.festivoTexto } } }] : []),
          ],
        };
        n.alignment = { vertical: 'middle', indent: 1 };
        // turnos
        filas[j].forEach((f, r) => {
          const ch = ws.getCell(fila + 1 + r, c1);
          if (f.sigla) {
            // Los días de otro mes van en gris: están para seguir la semana, no para leerlos aquí.
            const p = dia.fueraDeMes ? PALETA.gris : (PALETA[f.color ?? 'gris'] ?? PALETA.gris);
            ch.value = f.sigla;
            ch.fill = lleno(p.bg);
            ch.font = { name: LETRA, size: 8.5, bold: true, color: { argb: p.texto } };
            ch.alignment = { horizontal: 'center', vertical: 'middle' };
          }
          const nm = ws.getCell(fila + 1 + r, c2);
          nm.value = {
            richText: [
              {
                text: f.texto,
                font: { name: LETRA, size: 10, bold: f.negrita, italic: f.sinCubrir, color: { argb: f.sinCubrir ? C.peligro : dia.fueraDeMes ? C.suave : C.texto } },
              },
              ...(f.hora ? [{ text: ` ${f.hora}`, font: { name: LETRA, size: 8, color: { argb: C.suave } } }] : []),
            ],
          };
          nm.alignment = { vertical: 'middle', indent: f.sigla ? 0 : 1 };
        });
        // fondo y borde del bloque del día
        for (let r = 0; r <= alto; r++) {
          for (const c of [c1, c2]) {
            const celda = ws.getCell(fila + r, c);
            const esEtiqueta = c === c1 && r > 0 && !!filas[j][r - 1]?.sigla;
            if (!esEtiqueta) celda.fill = lleno(fondo);
            celda.border = {
              top: r === 0 ? linea(bordeColor) : undefined,
              bottom: r === alto ? linea(bordeColor) : undefined,
              left: c === c1 ? linea(bordeColor) : undefined,
              right: c === c2 ? linea(bordeColor) : undefined,
            };
          }
        }
      });
      fila += alto + 2;
    }

    // Pie.
    ws.mergeCells(fila, 1, fila, ultima);
    const pie = ws.getCell(fila, 1);
    pie.value = 'Relevo · turnos y guardias';
    pie.font = { name: LETRA, size: 8, color: { argb: C.suave } };
    ws.pageSetup.printArea = `A1:N${fila}`;
  }
  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}
