# Arma una migración a partir de los cambios de db/esquema.sql.
#
# Uso: python3 db/herramientas/migracion.py <esquema_antes.sql> <cabecera.sql> <salida.sql> [extra.sql]
#
# esquema_antes.sql es el esquema como estaba (por ejemplo: git show HEAD:db/esquema.sql > /tmp/antes.sql).
# La salida lleva la cabecera, cada función nueva o cambiada (con su comentario de encima) y, al
# final, el extra: lo que no es una función, como un alter table, un drop o los permisos.
# Después, db/herramientas/comprobar.sh dice si la historia completa deja lo mismo que el esquema.
import re
import sys
from pathlib import Path

ESQUEMA = Path(__file__).resolve().parent.parent / 'esquema.sql'


def bloques(texto):
    res = []
    patron = re.compile(r'^create or replace function (public\.[a-z_0-9]+)\(', re.M)
    for m in patron.finditer(texto):
        ini = m.start()
        a = texto.index('$$', ini)
        b = texto.index('$$', a + 2)
        fin = texto.index(';', b) + 1
        cab = texto[ini:a]
        par = cab[cab.index('(') + 1:]
        prof, j = 1, 0
        while prof:
            prof += {'(': 1, ')': -1}.get(par[j], 0)
            j += 1
        firma = m.group(1) + '(' + ' '.join(par[:j - 1].split()) + ')'
        previo = texto[:ini].rstrip('\n').split('\n')
        com = []
        while previo and previo[-1].startswith('--'):
            com.insert(0, previo.pop())
        res.append((firma, texto[ini:fin], '\n'.join(com)))
    return res


if len(sys.argv) < 4:
    sys.exit(__doc__ if __doc__ else 'Uso: migracion.py <esquema_antes.sql> <cabecera.sql> <salida.sql> [extra.sql]')
viejo = {f: c for f, c, _ in bloques(Path(sys.argv[1]).read_text(encoding='utf-8'))}
nuevo = bloques(ESQUEMA.read_text(encoding='utf-8'))
salida, nuevas, cambiadas = [Path(sys.argv[2]).read_text(encoding='utf-8')], [], []
for firma, cuerpo, com in nuevo:
    if firma in viejo and viejo[firma] == cuerpo:
        continue
    (cambiadas if firma in viejo else nuevas).append(firma)
    salida.append((com + '\n' if com else '') + cuerpo + '\n')
if len(sys.argv) > 4:
    salida.append(Path(sys.argv[4]).read_text(encoding='utf-8'))
Path(sys.argv[3]).write_text('\n'.join(salida), encoding='utf-8')
print('cambiadas:', cambiadas)
print('nuevas:', nuevas)
quitadas = sorted(set(viejo) - {f for f, _, _ in nuevo})
if quitadas:
    print('quitadas (van con drop function en el extra):', quitadas)
