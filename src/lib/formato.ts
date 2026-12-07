const MENOS = '−';

/** Minutos a «7 h», «7 h 30 min» o «45 min». Con signo, el negativo lleva el signo menos tipográfico. */
export function horas(minutos: number, conSigno = false): string {
  const signo = minutos < 0 ? MENOS : conSigno && minutos > 0 ? '+' : '';
  const total = Math.abs(Math.round(minutos));
  const h = Math.floor(total / 60);
  const m = total % 60;
  const texto = m === 0 ? `${h} h` : h === 0 ? `${m} min` : `${h} h ${m} min`;
  return `${signo}${texto}`;
}

/** Iniciales para un avatar: «Ana Ruiz» da «AR». */
export function iniciales(nombre: string): string {
  return nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toLocaleUpperCase('es-ES') ?? '')
    .join('');
}
