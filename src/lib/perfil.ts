// El perfil con que se trabaja: la administración de Relevo, un lugar donde se trabaja o un lugar
// donde se tiene un cargo. Se elige en /perfil y queda en una cookie de este dispositivo; las
// peticiones del servidor a la base lo llevan en la cabecera x-relevo-perfil, y la base solo lo
// usa para quitar permisos (nunca da uno que la persona no tenga).

export const COOKIE_PERFIL = 'relevo-perfil';
export const CABECERA_PERFIL = 'x-relevo-perfil';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const CLAVE = new RegExp(`^(admin|u:${UUID}:${UUID}|c:${UUID})$`);

/** Lo que se guarda en la cookie: el perfil y la unidad que se mira con él. */
export function valorPerfil(p: { clave: string; nodoId: string; estamentoId: string }): string {
  return `${p.clave}|${p.nodoId}|${p.estamentoId}`;
}

/** La clave del perfil que va a la base, o null si el valor no trae una con forma válida. */
export function clavePerfil(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const clave = valor.split('|')[0]?.trim().toLowerCase() ?? '';
  return CLAVE.test(clave) ? clave : null;
}

/** Adónde se entra con cada tipo de perfil: con uno de trabajo, a los turnos propios. */
export function inicioDePerfil(tipo: string): string {
  return tipo === 'trabajo' ? '/mi-horario' : '/cuadrante';
}
