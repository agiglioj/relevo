import s from '../entrar/entrar.module.css';

/** Quien entra con un correo que no está dado de alta en ninguna unidad. */
export function SinUnidad({ correo, conFicha }: { correo: string | null; conFicha: boolean }) {
  return (
    <main className={s.pagina}>
      <div className={s.caja}>
        <h1 className={s.marca}>Relevo</h1>
        <p className={s.texto}>
          {conFicha
            ? 'Tu ficha existe, pero no tienes un contrato vigente en ninguna unidad.'
            : `El correo ${correo ?? ''} no está dado de alta en ninguna unidad.`}
        </p>
        <p className={s.pie}>Pide a quien gestiona tu unidad que te dé de alta con este correo, o entra con el que usaste allí.</p>
        <form action="/salir" method="post">
          <button type="submit" className={s.enlace}>
            Salir y entrar con otro correo
          </button>
        </form>
      </div>
    </main>
  );
}
