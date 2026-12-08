'use client';

// La agenda personal en Mi horario (S01): lo que la persona hace fuera de la unidad, con sus tipos
// propios. Solo la ve su dueño y sale también en su calendario suscrito. Al apuntar algo que choca
// con sus turnos de la unidad, avisa y deja guardar igual.

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Briefcase, Pencil, Plus } from 'lucide-react';
import { FormActividad, FormTipoExterno, type ActividadGuardada, type ActividadInicial, type TipoExternoEditado } from '@/componentes/Agenda';
import { Banner, EmptyState } from '@/componentes/Banner';
import { Button } from '@/componentes/Button';
import { Dialog } from '@/componentes/Dialog';
import { EtiquetaTurno } from '@/componentes/EtiquetaTurno';
import { duracionTexto, finDe, textoAviso, textoImporte, type AvisoAgenda, type TipoExterno } from '@/lib/agenda';
import { instante } from '@/lib/fechas';
import { clienteNavegador } from '@/lib/supabase/navegador';
import s from '../app.module.css';

export interface ActividadVista extends ActividadInicial {
  id: string;
  /** «mar 8 dic · 15:00–22:00» o «Del lun 5 abr, 09:00, al vie 9 abr, 18:00» */
  etiqueta: string;
}

export function AgendaPersonal({ actividades, tipos, hoy, zona }: { actividades: ActividadVista[]; tipos: TipoExterno[]; hoy: string; zona: string }) {
  const router = useRouter();
  const [abierta, setAbierta] = useState<ActividadVista | 'nueva' | null>(null);
  const [tipoAbierto, setTipoAbierto] = useState<TipoExterno | 'nuevo' | null>(null);
  const [avisos, setAvisos] = useState<string[] | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [hecho, setHecho] = useState('');
  const sb = clienteNavegador();
  const tipoDe = (id: string) => tipos.find((t) => t.id === id);

  function abrir(a: ActividadVista | 'nueva') {
    setError('');
    setHecho('');
    setAvisos(null);
    setAbierta(a);
  }

  function abrirTipo(t: TipoExterno | 'nuevo') {
    setError('');
    setHecho('');
    setTipoAbierto(t);
  }

  async function guardar(v: ActividadGuardada) {
    setEnviando(true);
    setError('');
    const inicio = instante(v.inicio.fecha, v.inicio.hora, zona);
    const fin = instante(v.fin.fecha, v.fin.hora, zona);
    const id = abierta && abierta !== 'nueva' ? abierta.id : null;
    // Primero se mira con qué choca; si choca, se avisa y la segunda vez se guarda igual.
    if (!avisos) {
      const { data, error: err } = await sb.rpc('avisos_agenda', { p_inicio: inicio, p_fin: fin, p_trabajo: v.trabajo, p_excluir: id ?? undefined });
      if (err) {
        setEnviando(false);
        setError(err.message);
        return;
      }
      const textos = ((data ?? []) as AvisoAgenda[]).map((a) => textoAviso(a, inicio, zona));
      if (textos.length) {
        setEnviando(false);
        setAvisos(textos);
        return;
      }
    }
    const fila = { lugar: v.lugar, inicio, fin, nota: v.nota || null, importe: v.importe, moneda: v.moneda, tipo_externo_id: v.tipoId };
    const { error: err } = id ? await sb.from('turnos_externos').update(fila).eq('id', id) : await sb.from('turnos_externos').insert(fila);
    setEnviando(false);
    if (err) {
      setError(err.message);
      return;
    }
    setAbierta(null);
    setAvisos(null);
    setHecho('Guardado en tu agenda.');
    router.refresh();
  }

  async function borrar() {
    if (!abierta || abierta === 'nueva') return;
    setEnviando(true);
    const { error: err } = await sb.from('turnos_externos').delete().eq('id', abierta.id);
    setEnviando(false);
    if (err) {
      setError(err.message);
      return;
    }
    setAbierta(null);
    setHecho('Borrado de tu agenda.');
    router.refresh();
  }

  async function guardarTipo(t: TipoExternoEditado) {
    setEnviando(true);
    setError('');
    const fila = {
      nombre: t.nombre,
      sigla: t.sigla,
      color: t.color,
      lugar: t.lugar || null,
      inicio_local: t.inicio,
      minutos: t.minutos,
      trabajo: t.trabajo,
      importe: t.importe,
      moneda: t.moneda,
    };
    const { error: err } =
      tipoAbierto && tipoAbierto !== 'nuevo' ? await sb.from('tipos_externos').update(fila).eq('id', tipoAbierto.id) : await sb.from('tipos_externos').insert(fila);
    setEnviando(false);
    if (err) {
      setError(/tipos_externos_usuario_id_nombre_key|duplicate key/.test(err.message) ? 'Ya tienes un tipo con ese nombre.' : err.message);
      return;
    }
    setTipoAbierto(null);
    setHecho(`Tipo «${t.nombre}» guardado. Elígelo al apuntar algo y sale con su sigla y su color.`);
    router.refresh();
  }

  async function borrarTipo() {
    if (!tipoAbierto || tipoAbierto === 'nuevo') return;
    setEnviando(true);
    const { error: err } = await sb.from('tipos_externos').delete().eq('id', tipoAbierto.id);
    setEnviando(false);
    if (err) {
      setError(err.message);
      return;
    }
    setHecho(`Tipo «${tipoAbierto.nombre}» borrado. Lo que tenías apuntado con él se queda, como «Fuera».`);
    setTipoAbierto(null);
    router.refresh();
  }

  const nueva: ActividadInicial = (() => {
    const t = tipos.length === 1 ? tipos[0] : undefined;
    const hora = t?.inicio ?? '09:00';
    const f = finDe(hoy, hora, t?.minutos ?? 360, zona);
    return {
      tipoId: t?.id ?? '',
      lugar: t?.lugar ?? '',
      fecha: hoy,
      hora,
      fechaFin: f.fecha,
      horaFin: f.hora,
      nota: '',
      importe: t ? textoImporte(t.importe, t.moneda) : '',
      moneda: t?.moneda ?? 'EUR',
    };
  })();

  return (
    <section className={s.seccion} aria-labelledby="agenda">
      <div className={s.navMes}>
        <h2 id="agenda" className={s.tituloSeccion}>
          Tu agenda fuera de la unidad
        </h2>
        <Button size="sm" variant="secondary" icon={<Plus aria-hidden="true" />} onClick={() => abrir('nueva')}>
          Añadir
        </Button>
      </div>
      {hecho ? (
        <Banner tone="success" live>
          {hecho}
        </Banner>
      ) : null}
      {error && !abierta && !tipoAbierto ? (
        <Banner tone="danger" live>
          {error}
        </Banner>
      ) : null}
      {actividades.length ? (
        <ul className={s.menu}>
          {actividades.map((a) => {
            const t = tipoDe(a.tipoId);
            return (
              <li key={a.id}>
                <button type="button" className={s.menuItem} onClick={() => abrir(a)} aria-label={`${t ? `${t.nombre}, ` : ''}${a.lugar}, ${a.etiqueta}. Cambiar`}>
                  {t ? <EtiquetaTurno sigla={t.sigla} color={t.color} nombre={t.nombre} size="sm" /> : <Briefcase aria-hidden="true" />}
                  <span className={s.menuTexto}>
                    <span>{t ? `${t.nombre} · ${a.lugar}` : a.lugar}</span>
                    <span className="num">{a.etiqueta}</span>
                  </span>
                  <Pencil aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={<Briefcase />} title="Nada apuntado fuera de la unidad">
          Apunta aquí tus turnos en otros sitios o lo que quieras ver junto a tu horario. Solo lo ves tú, y sale en tu calendario suscrito.
        </EmptyState>
      )}

      <div className={s.navMes}>
        <h3 className={s.subtitulo}>Tus tipos</h3>
        <Button size="sm" variant="ghost" icon={<Plus aria-hidden="true" />} onClick={() => abrirTipo('nuevo')}>
          Añadir un tipo
        </Button>
      </div>
      {tipos.length ? (
        <ul className={s.menu} aria-label="Tus tipos">
          {tipos.map((t) => (
            <li key={t.id}>
              <button type="button" className={s.menuItem} onClick={() => abrirTipo(t)} aria-label={`Tipo ${t.nombre}. Cambiar`}>
                <EtiquetaTurno sigla={t.sigla} color={t.color} nombre={t.nombre} size="sm" />
                <span className={s.menuTexto}>
                  <span>{t.nombre}</span>
                  <span className="num">
                    Desde las {t.inicio}, {duracionTexto(t.minutos)}
                    {t.lugar ? ` · ${t.lugar}` : ''}
                    {t.trabajo ? '' : ' · no cuenta como trabajo'}
                  </span>
                </span>
                <Pencil aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={s.suave}>
          Crea un tipo para lo que haces a menudo, como una guardia en otro hospital: le pones sigla, color y horario, y al apuntarla solo eliges el día.
        </p>
      )}

      <Dialog open={abierta != null} onOpenChange={(v) => !v && setAbierta(null)} title={abierta === 'nueva' ? 'Añadir a tu agenda' : 'Tu agenda'} kind="sheet">
        {abierta ? (
          <FormActividad
            key={abierta === 'nueva' ? 'nueva' : abierta.id}
            inicial={abierta === 'nueva' ? nueva : abierta}
            tipos={tipos}
            zona={zona}
            avisos={avisos ?? undefined}
            enviando={enviando}
            errorServidor={error || undefined}
            onCambio={() => avisos && setAvisos(null)}
            onGuardar={guardar}
            onBorrar={abierta === 'nueva' ? undefined : borrar}
          />
        ) : null}
      </Dialog>
      <Dialog
        open={tipoAbierto != null}
        onOpenChange={(v) => !v && setTipoAbierto(null)}
        title={tipoAbierto === 'nuevo' ? 'Nuevo tipo' : 'Cambiar el tipo'}
        kind="sheet"
      >
        {tipoAbierto ? (
          <FormTipoExterno
            key={tipoAbierto === 'nuevo' ? 'nuevo' : tipoAbierto.id}
            inicial={tipoAbierto === 'nuevo' ? undefined : tipoAbierto}
            enviando={enviando}
            errorServidor={error || undefined}
            onGuardar={guardarTipo}
            onBorrar={tipoAbierto === 'nuevo' ? undefined : borrarTipo}
          />
        ) : null}
      </Dialog>
    </section>
  );
}
