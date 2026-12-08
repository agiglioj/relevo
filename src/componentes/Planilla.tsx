'use client';

// La planilla del mes como calendario: semanas de lunes a domingo y, en cada día, quién hace cada
// turno, con la etiqueta de color de su tipo. Es la hoja que se imprime o se guarda en PDF, y la
// misma que sale en Excel (las dos salen de calendarioMes). Va siempre en claro, como un papel,
// también si la app está en oscuro.

import { CircleCheck, Download, PencilLine, Printer, ShieldCheck } from 'lucide-react';
import { Badge } from './Badge';
import { Banner } from './Banner';
import { Button } from './Button';
import { EtiquetaTurno } from './EtiquetaTurno';
import { cx } from '@/lib/cx';
import { MESES } from '@/lib/fechas';
import { rangoCorto, textoTramos, type DiaCalendario, type EstadoMes, type LineaCalendario, type MesCalendario, type TipoCalendario } from '@/lib/planilla';
import s from './Planilla.module.css';

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

function nombreMes(m: { mes: number; anio: number }): string {
  return `${MESES[m.mes - 1]} de ${m.anio}`;
}

/** La marca del estado del mes en la cabecera de la hoja: así nadie toma por definitivo lo que aún puede cambiar. */
function EstadoHoja({ estado }: { estado: EstadoMes }) {
  if (estado.tipo === 'validado') {
    return (
      <p className={s.estado}>
        <Badge tone="success" icon={<CircleCheck aria-hidden="true" />}>
          Validado
        </Badge>
        <span>
          por {estado.por} el {estado.el}
        </span>
      </p>
    );
  }
  if (estado.tipo === 'borrador') {
    return (
      <p className={s.estado}>
        <Badge icon={<PencilLine aria-hidden="true" />}>Borrador</Badge>
        <span>Solo lo ven quienes gestionan el cuadrante.</span>
      </p>
    );
  }
  return (
    <p className={s.estado}>
      <Badge tone="warning">Tentativo</Badge>
      <span>Puede cambiar hasta que lo valide el jefe.</span>
    </p>
  );
}

function Linea({ linea, dia, onElegir }: { linea: LineaCalendario; dia: string; onElegir?: (id: string) => void }) {
  const { tipo, tramos } = linea;
  const partido = tramos.length > 1;
  const [primero, ...resto] = tramos;
  const contenido = (
    <>
      <EtiquetaTurno sigla={tipo.sigla} color={tipo.color} nombre={tipo.nombre} size="sm" />
      <span className={cx(s.quien, tipo.destacado && s.destacado, !primero.persona && s.sinCubrir)} aria-hidden="true">
        {primero.persona ?? 'Sin cubrir'}
        {partido ? <span className={s.hora}> {rangoCorto(primero.inicio, primero.fin)}</span> : null}
      </span>
      <span className="sr-only">{textoTramos(tramos)}</span>
      {resto.map((t, i) => (
        <span key={i} className={cx(s.quien, s.relevo, tipo.destacado && s.destacado, !t.persona && s.sinCubrir)} aria-hidden="true">
          {t.persona ?? 'Sin cubrir'} <span className={s.hora}>{rangoCorto(t.inicio, t.fin)}</span>
        </span>
      ))}
    </>
  );
  if (onElegir && linea.id) {
    const id = linea.id;
    return (
      <li>
        <button type="button" className={cx(s.linea, s.lineaBoton)} onClick={() => onElegir(id)} aria-label={`${tipo.nombre} del ${dia}: ${textoTramos(tramos)}. Abrir`}>
          {contenido}
        </button>
      </li>
    );
  }
  return <li className={s.linea}>{contenido}</li>;
}

function Dia({ dia, mes, onElegir }: { dia: DiaCalendario; mes: MesCalendario; onElegir?: (id: string) => void }) {
  const mesDelDia = Number(dia.fecha.slice(5, 7));
  const diaTexto = `${DIAS[dia.diaSemana - 1].toLocaleLowerCase('es-ES')} ${dia.dia} de ${MESES[mesDelDia - 1]}`;
  return (
    <td className={cx(s.dia, dia.finDeSemana && s.finde, dia.festivo && s.festivo, dia.fueraDeMes && s.fuera)}>
      <div className={s.diaCab}>
        <span className={s.num} aria-hidden="true">
          {dia.dia}
        </span>
        {dia.festivo ? (
          <span className={s.festivoNombre} aria-hidden="true">
            {dia.festivo}
          </span>
        ) : null}
        <span className="sr-only">
          {DIAS[dia.diaSemana - 1].toLocaleLowerCase('es-ES')} {dia.dia} de {MESES[mesDelDia - 1]}
          {dia.festivo ? `, festivo: ${dia.festivo}` : ''}
          {dia.fueraDeMes && mesDelDia !== mes.mes ? ', de otro mes' : ''}
          {dia.lineas.length ? '' : ', sin turnos'}
        </span>
      </div>
      {dia.lineas.length ? (
        <ul className={s.lineas}>
          {dia.lineas.map((l, i) => (
            <Linea key={i} linea={l} dia={diaTexto} onElegir={onElegir} />
          ))}
        </ul>
      ) : null}
    </td>
  );
}

/** Qué es cada etiqueta y su horario, en la cabecera de la hoja. */
export function LeyendaCalendario({ tipos }: { tipos: TipoCalendario[] }) {
  return (
    <ul className={s.leyenda} aria-label="Tipos de turno">
      {tipos.map((t) => (
        <li key={t.tipo} className={s.leyendaItem}>
          <EtiquetaTurno sigla={t.sigla} color={t.color} size="sm" />
          <span>
            {t.nombre}
            <span className={s.leyendaHora}>
              {' '}
              {t.inicio} a {t.fin}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function PlanillaMes({
  mes,
  tipos,
  unidad,
  generado,
  onDescargar,
  onImprimir,
  onElegirTurno,
  descargando = false,
}: {
  mes: MesCalendario;
  tipos: TipoCalendario[];
  unidad: string;
  /** «6 de diciembre de 2026»: cuándo se sacó, al pie de la hoja. */
  generado?: string;
  onDescargar?: () => void;
  onImprimir?: () => void;
  /** Para quien gestiona: cada turno del calendario se abre (con su id) para cambiarlo. */
  onElegirTurno?: (id: string) => void;
  descargando?: boolean;
}) {
  const titulo = nombreMes(mes);
  return (
    <section className={s.planilla} aria-label={`Planilla de ${titulo}`}>
      <div className={cx(s.barra, s.noImprimir)}>
        <p className={s.barraTexto}>Cabe en una hoja A4 apaisada, a color.</p>
        <div className={s.acciones}>
          <Button icon={<Download aria-hidden="true" />} onClick={onDescargar} loading={descargando}>
            Descargar Excel
          </Button>
          <Button icon={<Printer aria-hidden="true" />} onClick={onImprimir ?? (() => window.print())}>
            Imprimir o guardar en PDF
          </Button>
        </div>
      </div>
      <div className={s.marco} tabIndex={0} role="region" aria-label={`Hoja de ${titulo}; se desplaza a los lados`}>
        <article className={s.hoja} data-tema="claro">
          <header className={s.cab}>
            <div className={s.cabTitulo}>
              <p className={s.unidad}>{unidad}</p>
              <h3 className={s.mes}>
                <span className={s.mesNombre}>{MESES[mes.mes - 1]}</span> <span className={s.anio}>{mes.anio}</span>
              </h3>
              <EstadoHoja estado={mes.estado} />
            </div>
            <LeyendaCalendario tipos={tipos} />
          </header>
          <table className={s.tabla}>
            <caption className="sr-only">
              Turnos de {titulo}, {unidad}, por semanas de lunes a domingo.
            </caption>
            <thead>
              <tr>
                {DIAS.map((d) => (
                  <th key={d} scope="col" className={s.diaSemana}>
                    {d}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {mes.semanas.map((semana, w) => (
                <tr key={w}>
                  {semana.map((dia) => (
                    <Dia key={dia.fecha} dia={dia} mes={mes} onElegir={onElegirTurno} />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {generado ? (
            <footer className={s.pie}>
              <span>Relevo · turnos y guardias</span>
              <span>Sacada el {generado}</span>
            </footer>
          ) : null}
        </article>
      </div>
    </section>
  );
}

/**
 * Para el jefe, en el cuadrante: el mes publicado sale como tentativo hasta que él lo valida.
 * Con turnos en borrador no se puede; validado, se puede cerrar cuando termine.
 */
export function ValidarMes({
  mes,
  anio,
  estado,
  borradores = 0,
  validando = false,
  onValidar,
  onQuitar,
  onVerBorradores,
}: {
  mes: number;
  anio: number;
  estado: EstadoMes;
  borradores?: number;
  validando?: boolean;
  onValidar?: () => void;
  onQuitar?: () => void;
  onVerBorradores?: () => void;
}) {
  const nombre = MESES[mes - 1];
  const Nombre = nombre.charAt(0).toLocaleUpperCase('es-ES') + nombre.slice(1);
  if (estado.tipo === 'validado') {
    return (
      <Banner
        tone="success"
        title={`${Nombre} está validado`}
        actions={
          <Button size="sm" variant="ghost" onClick={onQuitar}>
            Quitar la validación
          </Button>
        }
      >
        Lo validó {estado.por} el {estado.el}. Cuando termine el mes, ya se puede cerrar.
      </Banner>
    );
  }
  if (borradores > 0) {
    return (
      <Banner
        tone="warning"
        title={`${borradores === 1 ? 'Queda 1 turno' : `Quedan ${borradores} turnos`} en borrador en ${nombre}`}
        actions={
          <Button size="sm" onClick={onVerBorradores}>
            Ver los borradores
          </Button>
        }
      >
        Publícalos antes de validar el mes. Mientras tanto, lo publicado sale como tentativo.
      </Banner>
    );
  }
  return (
    <Banner
      tone="info"
      title={`${Nombre} de ${anio} está publicado como tentativo`}
      actions={
        <Button size="sm" variant="primary" icon={<ShieldCheck aria-hidden="true" />} loading={validando} onClick={onValidar}>
          Validar {nombre}
        </Button>
      }
    >
      El equipo lo ve con la etiqueta «Tentativo». Cuando esté bien, valídalo: deja de serlo y, cuando termine el mes, se podrá cerrar.
    </Banner>
  );
}
