'use client';

// Cambios directos de quien gestiona (S14): sin pasar por una solicitud, darle un turno a otra
// persona, permutar dos turnos, repartir uno por tramos o liberarlo para que alguien se apunte. En lo
// publicado se revisan las reglas y se avisa a quien cambia; una regla relativa pide motivo.

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeftRight, Hand, Scissors, UserRound } from 'lucide-react';
import { Badge } from '@/componentes/Badge';
import { Banner } from '@/componentes/Banner';
import { Button } from '@/componentes/Button';
import { ActionItem, ActionList, Dialog } from '@/componentes/Dialog';
import { EtiquetaTurno } from '@/componentes/EtiquetaTurno';
import { SelectField, TextArea, TextField } from '@/componentes/Field';
import { corteMitad, EditorTramos, tramosDe } from '@/componentes/Tramos';
import { fechaCorta, fechaLargaMayuscula } from '@/lib/fechas';
import { clienteNavegador } from '@/lib/supabase/navegador';
import type { ColorTurno } from '@/lib/turnos';
import s from '../app.module.css';

export interface TramoCambio {
  id: string;
  personaId: string | null;
  inicioIso: string;
  finIso: string;
  inicio: string;
  fin: string;
  diaSiguiente: boolean;
  estado: 'borrador' | 'publicado' | 'realizado' | 'fraccionado' | 'anulado';
}

export interface TurnoCambio {
  puesto: string;
  fecha: string;
  sigla: string;
  color: ColorTurno;
  nombre: string;
  partido: boolean;
  tramos: TramoCambio[];
}

type Accion = '' | 'menu' | 'reasignar' | 'permutar' | 'tramos' | 'liberar';

export function CambiosDirectos({
  turnos,
  personas,
  zona,
  diaInicial,
  desde,
  hasta,
}: {
  turnos: TurnoCambio[];
  personas: Array<{ id: string; nombre: string }>;
  zona: string;
  diaInicial: string;
  desde: string;
  hasta: string;
}) {
  const router = useRouter();
  const [dia, setDia] = useState(diaInicial);
  const [turno, setTurno] = useState<TurnoCambio | null>(null);
  const [tramo, setTramo] = useState<TramoCambio | null>(null);
  const [accion, setAccion] = useState<Accion>('');
  const [destino, setDestino] = useState('');
  const [otro, setOtro] = useState('');
  const [cortes, setCortes] = useState<string[]>([]);
  const [quien, setQuien] = useState<Array<string | null | ''>>([]);
  const [regla, setRegla] = useState('');
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [hecho, setHecho] = useState('');
  const [enviando, setEnviando] = useState(false);
  const sb = clienteNavegador();
  const nombre = (id: string | null) => (id ? (personas.find((p) => p.id === id)?.nombre ?? 'Alguien') : 'Sin cubrir');
  const delDia = turnos.filter((t) => t.fecha === dia);
  const vivo = (e: TramoCambio['estado']) => e === 'borrador' || e === 'publicado';

  function abrir(t: TurnoCambio, tr: TramoCambio) {
    setTurno(t);
    setTramo(tr);
    setAccion('menu');
    setDestino('');
    setOtro('');
    setCortes([corteMitad(tr.inicioIso, tr.finIso)]);
    setQuien([tr.personaId ?? '', '']);
    setRegla('');
    setMotivo('');
    setError('');
    setHecho('');
  }

  async function ejecutar(llamada: (forzar: boolean, motivo: string | null) => PromiseLike<{ error: { message: string; code?: string } | null }>, listo: string) {
    setEnviando(true);
    setError('');
    const forzar = Boolean(regla);
    const { error: err } = await llamada(forzar, forzar ? motivo.trim() : null);
    setEnviando(false);
    if (err) {
      if (err.code === 'RG002' && !forzar) {
        setRegla(err.message);
        return;
      }
      setError(err.message);
      return;
    }
    setAccion('');
    setHecho(listo);
    router.refresh();
  }

  const otrosTurnos = turnos.flatMap((t) =>
    t.tramos
      .filter((x) => x.id !== tramo?.id && x.personaId && x.personaId !== tramo?.personaId && vivo(x.estado))
      .map((x) => ({ id: x.id, etiqueta: `${fechaCorta(t.fecha)} · ${t.sigla} ${x.inicio}–${x.fin}${x.diaSiguiente ? ' (+1)' : ''} · ${nombre(x.personaId)}` })),
  );
  const tramosNuevos = tramo ? tramosDe(tramo.inicioIso, tramo.finIso, cortes, quien) : [];
  const titulo = turno && tramo ? `${turno.sigla} · ${fechaCorta(turno.fecha)} ${tramo.inicio}–${tramo.fin}${tramo.diaSiguiente ? ' (+1)' : ''} · ${nombre(tramo.personaId)}` : '';
  const pideMotivo = regla ? (
    <>
      <Banner tone="warning" title="Se incumple una regla relativa" live>
        {regla.replace(/^Se incumple una regla: /, '')}
      </Banner>
      <TextArea label="Motivo para hacerlo igualmente" rows={2} required value={motivo} onChange={(e) => setMotivo(e.target.value)} hint="Queda registrado junto al incumplimiento." />
    </>
  ) : null;
  const sinMotivo = Boolean(regla) && motivo.trim().length < 3;

  return (
    <section className={s.seccion} aria-labelledby="cambios-directos">
      <h2 id="cambios-directos" className={s.tituloSeccion}>
        Cambiar un turno
      </h2>
      <p className={s.suave}>Sin solicitud de por medio: das un turno a otra persona, permutas dos, lo repartes por tramos o lo liberas para que alguien se apunte. Quien cambia recibe el aviso.</p>
      {hecho ? (
        <Banner tone="success" live>
          {hecho}
        </Banner>
      ) : null}
      <TextField label="Día" type="date" min={desde} max={hasta} value={dia} onChange={(e) => setDia(e.target.value)} />
      {delDia.length ? (
        <ul className={s.lista}>
          {delDia.map((t) => (
            <li key={t.puesto} className={s.tarjeta}>
              <div className={s.acciones}>
                <EtiquetaTurno sigla={t.sigla} color={t.color} nombre={t.nombre} />
                <strong>{t.nombre}</strong>
                {t.partido ? <Badge tone="neutral">Por tramos</Badge> : null}
              </div>
              <ul className={s.lista}>
                {t.tramos.map((tr) => (
                  <li key={tr.id} className={s.acciones}>
                    <span className="num">
                      {tr.inicio}–{tr.fin}
                      {tr.diaSiguiente ? ' (+1)' : ''}
                    </span>
                    <span>{nombre(tr.personaId)}</span>
                    {tr.estado === 'borrador' ? <Badge tone="neutral">Borrador</Badge> : null}
                    {vivo(tr.estado) ? (
                      <Button size="sm" variant="secondary" onClick={() => abrir(t, tr)}>
                        Cambiar
                      </Button>
                    ) : (
                      <Badge tone="neutral">Hecho</Badge>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : (
        <p className={s.suave}>No hay turnos ese día.</p>
      )}

      <Dialog open={accion !== ''} onOpenChange={(v) => !v && setAccion('')} title={accion === 'menu' ? 'Cambiar el turno' : titulo} description={accion === 'menu' ? fechaLargaMayuscula(turno?.fecha ?? dia) : undefined} kind="sheet">
        {error ? (
          <Banner tone="danger" live>
            {error}
          </Banner>
        ) : null}
        {accion === 'menu' && tramo ? (
          <>
            <p className={s.texto}>{titulo}</p>
            <ActionList label="Qué hacer con el turno">
              <ActionItem icon={<UserRound aria-hidden="true" />} label="Darlo a otra persona" hint="O dejarlo sin cubrir." onSelect={() => setAccion('reasignar')} />
              <ActionItem icon={<ArrowLeftRight aria-hidden="true" />} label="Permutarlo con otro turno" hint="Cada persona se queda con el turno de la otra." onSelect={() => setAccion('permutar')} />
              {!turno?.partido ? (
                <ActionItem icon={<Scissors aria-hidden="true" />} label="Repartirlo por tramos" hint="Por ejemplo, el día para una persona y la noche para otra." onSelect={() => setAccion('tramos')} />
              ) : null}
              {tramo.estado === 'publicado' && Date.parse(tramo.finIso) > Date.now() ? (
                <ActionItem icon={<Hand aria-hidden="true" />} label="Liberarlo para que alguien se apunte" hint="Queda sin nadie y le llega el aviso al equipo." onSelect={() => setAccion('liberar')} />
              ) : null}
            </ActionList>
          </>
        ) : null}

        {accion === 'reasignar' && tramo ? (
          <form
            className={s.seccion}
            onSubmit={(e) => {
              e.preventDefault();
              if (!destino || sinMotivo) return;
              const persona = destino === '__sin__' ? null : destino;
              void ejecutar(
                (forzar, m) => sb.rpc('reasignar_turno', { p_turno: tramo.id, p_persona: persona, p_forzar: forzar, p_motivo: m }),
                persona ? `El turno pasa a ${nombre(persona)}.` : 'El turno queda sin cubrir.',
              );
            }}
          >
            <SelectField label="Para quién" required value={destino} onChange={(e) => setDestino(e.target.value)}>
              <option value="">Elige a quién</option>
              {personas
                .filter((p) => p.id !== tramo.personaId)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              {tramo.personaId ? <option value="__sin__">Dejarlo sin cubrir</option> : null}
            </SelectField>
            {pideMotivo}
            <div className={s.acciones}>
              <Button variant="secondary" onClick={() => setAccion('menu')}>
                Atrás
              </Button>
              <Button type="submit" variant="primary" loading={enviando} disabled={!destino || sinMotivo}>
                {regla ? 'Hacerlo igualmente' : 'Guardar'}
              </Button>
            </div>
          </form>
        ) : null}

        {accion === 'permutar' && tramo ? (
          <form
            className={s.seccion}
            onSubmit={(e) => {
              e.preventDefault();
              if (!otro || sinMotivo) return;
              void ejecutar((forzar, m) => sb.rpc('permutar_turnos', { p_a: tramo.id, p_b: otro, p_forzar: forzar, p_motivo: m }), 'Permuta hecha. Las dos personas reciben el aviso.');
            }}
          >
            {!tramo.personaId ? <Banner tone="info">Este turno no tiene a nadie: para darlo, usa «Darlo a otra persona».</Banner> : null}
            <SelectField label="Por cuál" required value={otro} onChange={(e) => setOtro(e.target.value)} hint="Turnos del mes de otras personas.">
              <option value="">Elige el otro turno</option>
              {otrosTurnos.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.etiqueta}
                </option>
              ))}
            </SelectField>
            {pideMotivo}
            <div className={s.acciones}>
              <Button variant="secondary" onClick={() => setAccion('menu')}>
                Atrás
              </Button>
              <Button type="submit" variant="primary" loading={enviando} disabled={!otro || !tramo.personaId || sinMotivo}>
                {regla ? 'Hacerlo igualmente' : 'Permutar'}
              </Button>
            </div>
          </form>
        ) : null}

        {accion === 'tramos' && tramo && turno ? (
          <form
            className={s.seccion}
            onSubmit={(e) => {
              e.preventDefault();
              if (tramosNuevos.some((x) => x.personaId === '') || sinMotivo) return;
              void ejecutar(
                (forzar, m) =>
                  sb.rpc('fraccionar_turno', {
                    p_turno: tramo.id,
                    p_tramos: tramosNuevos.map((x) => ({ inicio: x.inicio, fin: x.fin, persona_id: x.personaId || null })),
                    p_forzar: forzar,
                    p_motivo: m,
                  }),
                'Turno repartido por tramos. Cada persona recibe el aviso.',
              );
            }}
          >
            <EditorTramos
              inicioIso={tramo.inicioIso}
              finIso={tramo.finIso}
              zona={zona}
              fechaTurno={turno.fecha}
              cortes={cortes}
              personas={quien}
              opciones={personas}
              sinCubrir
              onCambio={(c, p) => {
                setCortes(c);
                setQuien(p);
              }}
            />
            {pideMotivo}
            <div className={s.acciones}>
              <Button variant="secondary" onClick={() => setAccion('menu')}>
                Atrás
              </Button>
              <Button type="submit" variant="primary" loading={enviando} disabled={tramosNuevos.some((x) => x.personaId === '') || sinMotivo}>
                {regla ? 'Hacerlo igualmente' : 'Repartir'}
              </Button>
            </div>
          </form>
        ) : null}

        {accion === 'liberar' && tramo ? (
          <div className={s.seccion}>
            <p className={s.texto}>
              {tramo.personaId ? `${nombre(tramo.personaId)} deja de tenerlo. ` : ''}Al equipo le llega el aviso de que está libre; en Turnos libres ves quién se apunta y a qué hora, y eliges.
            </p>
            <div className={s.acciones}>
              <Button variant="secondary" onClick={() => setAccion('menu')}>
                Atrás
              </Button>
              <Button
                variant="primary"
                loading={enviando}
                onClick={() => void ejecutar(() => sb.rpc('liberar_turno', { p_turno: tramo.id, p_criterio: 'reparto' }), 'Turno liberado. El equipo ya tiene el aviso.')}
              >
                Liberar
              </Button>
            </div>
            <Link className={s.botonEnlace} href="/ofertas">
              Ver turnos libres
            </Link>
          </div>
        ) : null}
      </Dialog>
    </section>
  );
}
