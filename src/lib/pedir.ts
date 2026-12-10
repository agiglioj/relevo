// Llamar desde el navegador a una ruta de la app que contesta en JSON. Si algo falla, el error
// lleva un mensaje para la persona: el que da la ruta o, si la ruta no llegó a contestar (sin
// conexión, tiempo agotado, un error del servidor sin cuerpo), uno en castellano en lugar del
// texto técnico del navegador.

export async function pedirJson<T>(url: string, init: RequestInit, siFalla: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new Error(`${siFalla} No hay conexión: prueba otra vez.`);
  }
  const cuerpo: unknown = await res.json().catch(() => null);
  if (res.ok && cuerpo !== null) return cuerpo as T;
  const propio = cuerpo !== null && typeof cuerpo === 'object' && 'error' in cuerpo && typeof cuerpo.error === 'string' ? cuerpo.error : null;
  if (propio) throw new Error(propio);
  throw new Error(res.status === 504 ? `${siFalla} Tardó demasiado: prueba otra vez.` : `${siFalla} Prueba otra vez en un momento.`);
}
