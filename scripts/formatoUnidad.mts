// Ayuda de las pruebas: escribe turnos en el formato de la planilla de una unidad (la rejilla de
// Miramar: semanas con mañana, tarde y noche, la guardia en mayúsculas, el turno de 12 h en rojo).
// Sirve para probar el lector con ida y vuelta: lo que se escribe así se tiene que volver a leer
// igual. La app no saca la planilla así: saca el calendario de Relevo (calendarioMes).

import ExcelJS from 'exceljs';
import { MESES } from '../src/lib/fechas.ts';
import { diaSemanaIso, fechaDe, sumarDias, type FamiliaColor, type FormatoPlanilla, type TurnoLeido } from '../src/lib/planilla.ts';

export interface LineaRejilla {
  texto: string;
  mayusculas: boolean;
  color: FamiliaColor;
  /** La persona tal como se escribe sin la marca, y el nombre de su turno: para quien lee la planilla con un lector de pantalla. */
  persona: string;
  tipo: string;
}

export interface FranjaRejilla {
  etiqueta: string;
  lineas: LineaRejilla[];
  /** 2 si combina con la franja siguiente (la tarde y la noche en una celda). */
  filas: number;
  /** Va dentro de la celda de la franja anterior. */
  oculta: boolean;
}

export interface CeldaRejilla {
  fecha: string;
  dia: number;
  /** De otro mes (la planilla de Miramar trae al final los primeros días del siguiente). */
  fueraDeMes: boolean;
  /** Fin de semana o festivo: el número va sombreado. */
  especial: boolean;
  festivo?: string;
  franjas: FranjaRejilla[];
}

export interface MesRejilla {
  anio: number;
  /** 1 a 12. */
  mes: number;
  titulo: string;
  /** Semanas de lunes a domingo; null en los días que no se muestran. */
  semanas: Array<Array<CeldaRejilla | null>>;
}

/**
 * La rejilla de un mes en el formato de la unidad: semanas de lunes a domingo, cada día con sus
 * franjas y cada nombre con la marca de su turno (la guardia en mayúsculas, el de 12 en rojo).
 * La usan el Excel que se descarga y la vista para imprimir, así salen idénticos.
 */
export function rejillaMes(
  anio: number,
  mes: number,
  turnosPorDia: Map<string, TurnoLeido[]>,
  formato: FormatoPlanilla,
  festivos: Map<string, string>,
  opciones: { primerosDelSiguiente?: boolean } = { primerosDelSiguiente: true },
): MesRejilla {
  const primero = fechaDe(anio, mes - 1, 1);
  const ultimo = fechaDe(anio, mes, 0);
  let lunes = sumarDias(primero, 1 - diaSemanaIso(primero));
  const semanas: Array<Array<CeldaRejilla | null>> = [];
  while (lunes <= ultimo) {
    const semana: Array<CeldaRejilla | null> = [];
    for (let j = 0; j < 7; j++) {
      const fecha = sumarDias(lunes, j);
      const fuera = fecha.slice(0, 7) !== primero.slice(0, 7);
      const turnos = turnosPorDia.get(fecha);
      if (fuera && (fecha < primero || !opciones.primerosDelSiguiente || !turnos?.length)) {
        semana.push(null);
        continue;
      }
      semana.push(celdaDia(fecha, turnos ?? [], formato, festivos, fuera));
    }
    semanas.push(semana);
    lunes = sumarDias(lunes, 7);
  }
  return { anio, mes, titulo: MESES[mes - 1].toLocaleUpperCase('es-ES'), semanas };
}

function celdaDia(fecha: string, turnos: TurnoLeido[], formato: FormatoPlanilla, festivos: Map<string, string>, fuera: boolean): CeldaRejilla {
  const franjas: FranjaRejilla[] = formato.franjas.map((f) => ({ etiqueta: f.etiqueta, lineas: [], filas: 1, oculta: false }));
  for (const t of formato.tipos) {
    for (const turno of turnos.filter((x) => x.tipo === t.tipo)) {
      for (const tramo of turno.tramos) {
        if (!tramo.persona) continue;
        const mayus = 'mayusculas' in t.marca;
        const linea: LineaRejilla = {
          texto: mayus ? tramo.persona.toLocaleUpperCase('es-ES') : tramo.persona,
          mayusculas: mayus,
          color: 'color' in t.marca ? t.marca.color : 'negro',
          persona: tramo.persona,
          tipo: t.nombre,
        };
        for (const e of tramo.franjas) franjas.find((x) => x.etiqueta === e)?.lineas.push({ ...linea });
      }
    }
  }
  for (let k = franjas.length - 1; k >= 1; k--) {
    const a = franjas[k - 1];
    const b = franjas[k];
    if (formato.combinar.includes(b.etiqueta) && !a.oculta && mismasLineas(a.lineas, b.lineas) && a.lineas.length) {
      a.filas += b.filas;
      b.oculta = true;
    }
  }
  const festivo = festivos.get(fecha);
  return {
    fecha,
    dia: Number(fecha.slice(8)),
    fueraDeMes: fuera,
    especial: diaSemanaIso(fecha) >= 6 || festivo !== undefined,
    festivo,
    franjas,
  };
}

function mismasLineas(a: LineaRejilla[], b: LineaRejilla[]): boolean {
  return a.length === b.length && a.every((x, i) => x.texto === b[i].texto && x.color === b[i].color && x.mayusculas === b[i].mayusculas);
}


/** Colores del Excel por familia: los de la vista para imprimir (tokens.json, grupo planilla). */
export const COLOR_EXCEL: Record<FamiliaColor, string> = {
  negro: 'FF1A1A1A',
  gris: 'FF595959',
  rojo: 'FFB0392E',
  naranja: 'FFA34F00',
  amarillo: 'FF7A5E00',
  verde: 'FF2E6B30',
  azul: 'FF1F3A93',
  violeta: 'FF6A3D9A',
  rosa: 'FFAD1457',
};
const RELLENO = { cabecera: 'FFD9EAD3', finde: 'FFE5C18F', especial: 'FFEDEDED', vacio: 'FFEDEDED', franjas: ['FFF2F2F2', 'FFD9D9D9', 'FFA6A6A6'] };
const FUENTE = 'Arial';
const LETRAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

function relleno(argb: string): ExcelJS.Fill {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb } };
}
const fino: Partial<ExcelJS.Border> = { style: 'thin', color: { argb: 'FF808080' } };
const borde: Partial<ExcelJS.Borders> = { top: fino, left: fino, bottom: fino, right: fino };

/**
 * La planilla de uno o varios meses en el formato de la unidad, en una hoja y con un salto de
 * página por mes: la misma disposición que la de Miramar, para que se lea igual.
 */
export async function escribirPlanilla(meses: MesRejilla[], formato: FormatoPlanilla, titulo = 'Planilla'): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Relevo';
  const ws = wb.addWorksheet(titulo.slice(0, 31), {
    views: [{ showGridLines: false }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true, paperSize: 9 },
  });
  ws.getColumn(1).width = 5;
  for (let j = 0; j < 7; j++) {
    ws.getColumn(2 + 2 * j).width = 4;
    ws.getColumn(3 + 2 * j).width = 15;
  }
  const centro: Partial<ExcelJS.Alignment> = { horizontal: 'center', vertical: 'middle', wrapText: true };
  let fila = 1;
  meses.forEach((m, im) => {
    const a = ws.getCell(fila, 1);
    a.value = String(m.anio);
    a.font = { name: FUENTE, bold: true, size: 10 };
    a.alignment = centro;
    a.border = borde;
    LETRAS.forEach((letra, j) => {
      ws.mergeCells(fila, 2 + 2 * j, fila, 3 + 2 * j);
      const c = ws.getCell(fila, 2 + 2 * j);
      c.value = letra;
      c.font = { name: FUENTE, bold: true, size: 10 };
      c.alignment = centro;
      c.fill = relleno(RELLENO.cabecera);
      c.border = borde;
      ws.getCell(fila, 3 + 2 * j).border = borde;
    });
    fila++;
    ws.mergeCells(fila, 1, fila, 15);
    const t = ws.getCell(fila, 1);
    t.value = m.titulo;
    t.font = { name: FUENTE, bold: true, size: 12 };
    t.alignment = centro;
    ws.getRow(fila).height = 22;
    fila++;
    for (const semana of m.semanas) {
      formato.franjas.forEach((fr, k) => {
        const c = ws.getCell(fila + k, 1);
        c.value = fr.etiqueta;
        c.font = { name: FUENTE, bold: true, size: 10 };
        c.alignment = centro;
        c.fill = relleno(RELLENO.franjas[k % RELLENO.franjas.length]);
        c.border = borde;
        const lineas = Math.max(1, ...semana.map((d) => (d && !d.franjas[k].oculta ? d.franjas[k].lineas.length : 0)));
        ws.getRow(fila + k).height = Math.max(15, 13 * lineas + 3);
      });
      semana.forEach((dia, j) => {
        const cn = 2 + 2 * j;
        const cx = 3 + 2 * j;
        for (let k = 0; k < formato.franjas.length; k++) {
          ws.getCell(fila + k, cn).border = borde;
          ws.getCell(fila + k, cx).border = borde;
        }
        if (!dia) {
          for (let k = 0; k < formato.franjas.length; k++) {
            ws.getCell(fila + k, cn).fill = relleno(RELLENO.vacio);
            ws.getCell(fila + k, cx).fill = relleno(RELLENO.vacio);
          }
          return;
        }
        ws.mergeCells(fila, cn, fila + formato.franjas.length - 1, cn);
        const num = ws.getCell(fila, cn);
        num.value = dia.dia;
        num.font = { name: FUENTE, size: 10 };
        num.alignment = { horizontal: 'center', vertical: 'top' };
        if (dia.especial) num.fill = relleno(RELLENO.finde);
        dia.franjas.forEach((fr, k) => {
          if (fr.oculta) return;
          if (fr.filas > 1) ws.mergeCells(fila + k, cx, fila + k + fr.filas - 1, cx);
          const c = ws.getCell(fila + k, cx);
          if (fr.lineas.length) {
            c.value = {
              richText: fr.lineas.map((l, i) => ({
                text: l.texto + (i < fr.lineas.length - 1 ? '\n' : ''),
                font: { name: FUENTE, size: 10, color: { argb: COLOR_EXCEL[l.color] } },
              })),
            };
          }
          const ultima = k + fr.filas - 1 === formato.franjas.length - 1 && fr.filas === 1 && k > 0;
          c.alignment = { horizontal: 'left', vertical: ultima ? 'bottom' : 'top', wrapText: true };
          if (dia.especial) for (let r = 0; r < fr.filas; r++) ws.getCell(fila + k + r, cx).fill = relleno(RELLENO.especial);
        });
      });
      fila += formato.franjas.length;
    }
    if (im < meses.length - 1) ws.getRow(fila).addPageBreak();
    fila++;
  });
  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}
