import type { Metadata } from 'next';
import Link from 'next/link';
import { Calculator, CalendarHeart, CalendarOff, CalendarPlus, CalendarRange, ChevronRight, FileUp, Hand, IdCard, LogOut, Palette, Repeat, Scale, Users } from 'lucide-react';
import { exigirUnidad, leerTipos } from '@/lib/datos';
import { clienteServidor } from '@/lib/supabase/servidor';
import s from '../app.module.css';
import { Barra } from '../Barra';

export const metadata: Metadata = { title: 'Más · Relevo' };

export default async function Mas() {
  const ctx = await exigirUnidad();
  const p = ctx.persona;
  // Una unidad que reparte las guardias según lo que pide cada uno, y lleva la jornada por días.
  const tipos = await leerTipos(await clienteServidor(), ctx.unidad);
  const pideGuardias = tipos.some((t) => t.guardia && t.activo);
  const llevaCuenta = tipos.some((t) => t.ordinario && t.activo);
  return (
    <>
      <Barra title="Más" />
      <main className={s.contenido}>
        <div className={s.tarjeta}>
          <p className={s.texto}>
            <strong>
              {p.nombre} {p.apellidos}
            </strong>
          </p>
          <p className={s.suave}>
            {ctx.correo} · {ctx.unidad.estamento} · {ctx.perfil.escalon}
          </p>
        </div>
        <ul className={s.menu}>
          {ctx.perfiles.length > 1 ? (
            <li>
              <a className={s.menuItem} href="/perfil">
                <IdCard aria-hidden="true" />
                <span className={s.menuTexto}>
                  <span>Cambiar de perfil</span>
                  <span>Ahora: {ctx.perfil.escalon}</span>
                </span>
                <ChevronRight aria-hidden="true" />
              </a>
            </li>
          ) : null}
          {pideGuardias ? (
            <li>
              <Link className={s.menuItem} href="/guardias">
                <CalendarRange aria-hidden="true" />
                <span className={s.menuTexto}>
                  <span>Guardias del mes</span>
                  <span>{ctx.gestiona ? 'Cuántas guardias pide cada uno, y la reducción de jornada' : 'Cuántas guardias pides cada mes, y tu reducción de jornada'}</span>
                </span>
                <ChevronRight aria-hidden="true" />
              </Link>
            </li>
          ) : null}
          <li>
            <Link className={s.menuItem} href="/ofertas">
              <Hand aria-hidden="true" />
              <span className={s.menuTexto}>
                <span>Turnos libres</span>
                <span>{ctx.gestiona ? 'Quién se apunta a cada turno libre, y a quién se lo das' : 'Turnos sin nadie a los que puedes apuntarte'}</span>
              </span>
              <ChevronRight aria-hidden="true" />
            </Link>
          </li>
          <li>
            <Link className={s.menuItem} href="/ausencias">
              <CalendarOff aria-hidden="true" />
              <span className={s.menuTexto}>
                <span>Ausencias</span>
                <span>Bajas, cursos y congresos; vacaciones y permisos{ctx.gestiona ? ', y las del equipo para aprobar' : ''}</span>
              </span>
              <ChevronRight aria-hidden="true" />
            </Link>
          </li>
          <li>
            <Link className={s.menuItem} href="/calendario">
              <CalendarPlus aria-hidden="true" />
              <span className={s.menuTexto}>
                <span>Tus turnos en el calendario del móvil</span>
                <span>Google, Apple u Outlook, con un enlace que se actualiza solo</span>
              </span>
              <ChevronRight aria-hidden="true" />
            </Link>
          </li>
          <li>
            <Link className={s.menuItem} href="/festivos">
              <CalendarHeart aria-hidden="true" />
              <span className={s.menuTexto}>
                <span>Festivos</span>
                <span>Los que cuentan en la unidad este año</span>
              </span>
              <ChevronRight aria-hidden="true" />
            </Link>
          </li>
          {ctx.gestiona ? (
            <li>
              <Link className={s.menuItem} href="/equipo">
                <Users aria-hidden="true" />
                <span className={s.menuTexto}>
                  <span>Equipo y horas</span>
                  <span>La ficha de cada persona: jornada, horas del año, apuntes y pagos</span>
                </span>
                <ChevronRight aria-hidden="true" />
              </Link>
            </li>
          ) : null}
          {ctx.gestiona && llevaCuenta ? (
            <li>
              <Link className={s.menuItem} href="/cuenta">
                <Calculator aria-hidden="true" />
                <span className={s.menuTexto}>
                  <span>Cuenta del mes</span>
                  <span>Mañanas, descansos, reducción y guardias de cada uno, y el reparto del año</span>
                </span>
                <ChevronRight aria-hidden="true" />
              </Link>
            </li>
          ) : null}
          {ctx.gestiona ? (
            <li>
              <Link className={s.menuItem} href="/secuencias">
                <Repeat aria-hidden="true" />
                <span className={s.menuTexto}>
                  <span>Secuencias de guardia</span>
                  <span>Rotativas, diagonales sin fin de semana, días fijos y el año en borrador</span>
                </span>
                <ChevronRight aria-hidden="true" />
              </Link>
            </li>
          ) : null}
          <li>
            <Link className={s.menuItem} href="/reglas">
              <Scale aria-hidden="true" />
              <span className={s.menuTexto}>
                <span>Reglas</span>
                <span>Descansos y horas seguidas que se revisan en cada cambio</span>
              </span>
              <ChevronRight aria-hidden="true" />
            </Link>
          </li>
          {ctx.gestiona ? (
            <li>
              <Link className={s.menuItem} href="/cuadrante/importar">
                <FileUp aria-hidden="true" />
                <span className={s.menuTexto}>
                  <span>Importar la planilla</span>
                  <span>El Excel de la unidad entra como borrador</span>
                </span>
                <ChevronRight aria-hidden="true" />
              </Link>
            </li>
          ) : null}
          {ctx.administra ? (
            <li>
              <Link className={s.menuItem} href="/componentes">
                <Palette aria-hidden="true" />
                <span className={s.menuTexto}>
                  <span>Piezas del diseño</span>
                  <span>Para revisar el sistema de diseño</span>
                </span>
                <ChevronRight aria-hidden="true" />
              </Link>
            </li>
          ) : null}
          <li>
            <form action="/salir" method="post">
              <button type="submit" className={s.menuItem}>
                <LogOut aria-hidden="true" />
                <span className={s.menuTexto}>
                  <span>Salir</span>
                </span>
              </button>
            </form>
          </li>
        </ul>
      </main>
    </>
  );
}
