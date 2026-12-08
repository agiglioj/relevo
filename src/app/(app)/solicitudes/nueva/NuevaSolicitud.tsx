'use client';

// Los tres caminos de un cambio pedido por quien tiene el turno: permutarlo con el de un compañero,
// cederlo entero o ceder solo un tramo (por ejemplo, la noche de una guardia).

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeftRight } from 'lucide-react';
import { Banner, EmptyState } from '@/componentes/Banner';
import { Button } from '@/componentes/Button';
import { SegmentedControl } from '@/componentes/Controls';
import { SelectField, TextArea } from '@/componentes/Field';
import { FormPermuta, type OpcionTurno } from '@/componentes/Formularios';
import { corteMitad, EditorTramos, tramosDe } from '@/componentes/Tramos';
import { useFocoEnError } from '@/lib/foco';
import { clienteNavegador } from '@/lib/supabase/navegador';
import s from '../../app.module.css';

export interface MiTurno extends OpcionTurno {
  inicioIso: string;
  finIso: string;
  /** Día local del turno. */
  fecha: string;
}

type Modo = 'permuta' | 'ceder' | 'tramo';

export function NuevaSolicitud({
  yo,
  zona,
  misTurnos,
  susTurnos,
  companeros,
  turnoInicial,
  modoInicial,
}: {
  yo: string;
  zona: string;
  misTurnos: MiTurno[];
  susTurnos: Array<{ persona: string; turnos: OpcionTurno[] }>;
  companeros: Array<{ id: string; nombre: string }>;
  turnoInicial: string;
  modoInicial: Modo;
}) {
  const router = useRouter();
  const [modo, setModo] = useState<Modo>(modoInicial);
  const [mio, setMio] = useState(turnoInicial);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const sb = clienteNavegador();

  if (!misTurnos.length)
    return (
      <EmptyState icon={<ArrowLeftRight />} title="No tienes turnos publicados por delante">
        Los cambios se piden sobre turnos ya publicados.
      </EmptyState>
    );

  async function enviar(llamada: PromiseLike<{ error: { message: string } | null }>) {
    setEnviando(true);
    setError('');
    const { error: err } = await llamada;
    setEnviando(false);
    if (err) {
      setError(err.message);
      return;
    }
    router.push('/solicitudes?enviada=1');
  }

  return (
    <>
      <SegmentedControl
        label="Qué cambio"
        items={[
          { value: 'permuta', label: 'Permutar' },
          { value: 'ceder', label: 'Ceder entero' },
          { value: 'tramo', label: 'Ceder un tramo' },
        ]}
        value={modo}
        onValueChange={(v) => {
          setModo(v as Modo);
          setError('');
        }}
      />
      {modo === 'permuta' ? (
        <FormPermuta
          misTurnos={misTurnos}
          susTurnos={susTurnos}
          mioInicial={mio}
          enviando={enviando}
          errorServidor={error || undefined}
          onCancelar={() => router.back()}
          onEnviar={({ mio: m, suyo, mensaje }) => enviar(sb.rpc('proponer_permuta', { p_mi_turno: m, p_su_turno: suyo, p_mensaje: mensaje || undefined }))}
        />
      ) : modo === 'ceder' ? (
        <FormCeder
          misTurnos={misTurnos}
          companeros={companeros}
          mio={mio}
          onMio={setMio}
          enviando={enviando}
          error={error}
          onEnviar={(turno, persona, mensaje) => enviar(sb.rpc('proponer_traspaso', { p_turno: turno, p_persona: persona, p_mensaje: mensaje || undefined }))}
        />
      ) : (
        <FormTramo
          yo={yo}
          zona={zona}
          misTurnos={misTurnos}
          companeros={companeros}
          mio={mio}
          onMio={setMio}
          enviando={enviando}
          error={error}
          onEnviar={(turno, tramos, mensaje) =>
            enviar(
              sb.rpc('proponer_fraccionamiento', {
                p_turno: turno,
                p_tramos: tramos.map((t) => ({ inicio: t.inicio, fin: t.fin, persona_id: t.personaId })),
                p_mensaje: mensaje || undefined,
              }),
            )
          }
        />
      )}
    </>
  );
}

function FormCeder({
  misTurnos,
  companeros,
  mio,
  onMio,
  enviando,
  error,
  onEnviar,
}: {
  misTurnos: MiTurno[];
  companeros: Array<{ id: string; nombre: string }>;
  mio: string;
  onMio: (v: string) => void;
  enviando: boolean;
  error: string;
  onEnviar: (turno: string, persona: string, mensaje: string) => void;
}) {
  const [persona, setPersona] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [intentado, setIntentado] = useState(false);
  const [fallos, setFallos] = useState(0);
  const formRef = useFocoEnError(fallos);
  return (
    <form
      ref={formRef}
      className={s.seccion}
      noValidate
      aria-label="Ceder un turno"
      onSubmit={(e) => {
        e.preventDefault();
        setIntentado(true);
        if (!mio || !persona) {
          setFallos((n) => n + 1);
          return;
        }
        onEnviar(mio, persona, mensaje.trim());
      }}
    >
      {error ? (
        <Banner tone="danger" live>
          {error}
        </Banner>
      ) : null}
      <SelectField label="Tu turno" required value={mio} onChange={(e) => onMio(e.target.value)} error={intentado && !mio ? 'Elige el turno que cedes.' : undefined}>
        <option value="">Elige un turno tuyo</option>
        {misTurnos.map((t) => (
          <option key={t.id} value={t.id}>
            {t.etiqueta}
          </option>
        ))}
      </SelectField>
      <SelectField
        label="Se lo cedes a"
        required
        value={persona}
        onChange={(e) => setPersona(e.target.value)}
        error={intentado && !persona ? 'Elige a quién.' : undefined}
        hint="Hace el turno entero en tu lugar. No te da otro a cambio."
      >
        <option value="">Elige a un compañero</option>
        {companeros.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nombre}
          </option>
        ))}
      </SelectField>
      <TextArea label="Mensaje (opcional)" rows={2} value={mensaje} onChange={(e) => setMensaje(e.target.value)} placeholder="Tengo una boda ese día." />
      <div className={s.acciones}>
        <Button type="submit" variant="primary" loading={enviando}>
          Proponer
        </Button>
      </div>
    </form>
  );
}

function FormTramo({
  yo,
  zona,
  misTurnos,
  companeros,
  mio,
  onMio,
  enviando,
  error,
  onEnviar,
}: {
  yo: string;
  zona: string;
  misTurnos: MiTurno[];
  companeros: Array<{ id: string; nombre: string }>;
  mio: string;
  onMio: (v: string) => void;
  enviando: boolean;
  error: string;
  onEnviar: (turno: string, tramos: ReturnType<typeof tramosDe>, mensaje: string) => void;
}) {
  const turno = misTurnos.find((t) => t.id === mio);
  const [cortes, setCortes] = useState<string[]>(() => (turno ? [corteMitad(turno.inicioIso, turno.finIso)] : []));
  const [personas, setPersonas] = useState<Array<string | null | ''>>([yo, '']);
  const [mensaje, setMensaje] = useState('');
  const [intentado, setIntentado] = useState(false);
  const [fallos, setFallos] = useState(0);
  const formRef = useFocoEnError(fallos);
  const tramos = turno ? tramosDe(turno.inicioIso, turno.finIso, cortes, personas) : [];
  const errores = tramos.map((t) => (intentado && !t.personaId ? 'Elige quién hace este tramo.' : undefined));
  const ningunoCedido = tramos.length > 0 && tramos.every((t) => t.personaId === yo);
  return (
    <form
      ref={formRef}
      className={s.seccion}
      noValidate
      aria-label="Ceder un tramo"
      onSubmit={(e) => {
        e.preventDefault();
        setIntentado(true);
        if (!turno || tramos.some((t) => !t.personaId) || ningunoCedido) {
          setFallos((n) => n + 1);
          return;
        }
        onEnviar(turno.id, tramos, mensaje.trim());
      }}
    >
      {error ? (
        <Banner tone="danger" live>
          {error}
        </Banner>
      ) : null}
      <SelectField
        label="Tu turno"
        required
        value={mio}
        onChange={(e) => {
          onMio(e.target.value);
          const t = misTurnos.find((x) => x.id === e.target.value);
          setCortes(t ? [corteMitad(t.inicioIso, t.finIso)] : []);
          setPersonas([yo, '']);
        }}
        error={intentado && !mio ? 'Elige el turno que repartes.' : undefined}
      >
        <option value="">Elige un turno tuyo</option>
        {misTurnos.map((t) => (
          <option key={t.id} value={t.id}>
            {t.etiqueta}
          </option>
        ))}
      </SelectField>
      {turno ? (
        <EditorTramos
          inicioIso={turno.inicioIso}
          finIso={turno.finIso}
          zona={zona}
          fechaTurno={turno.fecha}
          cortes={cortes}
          personas={personas}
          opciones={[{ id: yo, nombre: 'Yo' }, ...companeros]}
          errores={errores}
          onCambio={(c, p) => {
            setCortes(c);
            setPersonas(p);
          }}
        />
      ) : null}
      {intentado && ningunoCedido ? (
        <Banner tone="warning" live>
          Cede al menos un tramo a un compañero.
        </Banner>
      ) : null}
      <TextArea label="Mensaje (opcional)" rows={2} value={mensaje} onChange={(e) => setMensaje(e.target.value)} placeholder="Me quedo el día; ¿te haces la noche?" />
      <div className={s.acciones}>
        <Button type="submit" variant="primary" loading={enviando}>
          Proponer
        </Button>
      </div>
    </form>
  );
}
