# Licencias de Relevo

Relevo no copia código de otros proyectos. Usa estas bibliotecas abiertas como dependencias, sin cambios: npm las instala desde su registro en `node_modules`, que no se guarda con el proyecto. Revisado el 6 de diciembre de 2026, con las versiones instaladas.

| parte | para qué | versión | licencia | qué se cambió |
| --- | --- | --- | --- | --- |
| Next.js (Vercel) | armazón de la app, rutas y servidor | 16.5.0 | MIT | nada |
| React y React DOM (Meta) | componentes de la interfaz | 19.3.1 | MIT | nada |
| Radix UI (WorkOS) | primitivas accesibles: ventana, hoja, pestañas, confirmación breve, menú, casilla, interruptor y control segmentado | 1.8.2 | MIT | nada |
| Lucide | íconos | 1.88.0 | ISC; los íconos que vienen de Feather, MIT | nada |
| date-holidays (commenthol) | festivos del calendario público por país y región; corre solo en el servidor | 3.40.1 | código ISC; datos de los festivos CC BY-SA 4.0 | nada |
| ExcelJS (Guyon Roche y colaboradores) | leer la planilla que sube la unidad y sacar el calendario del mes en Excel; corre solo en el servidor | 4.4.0 | MIT | nada |
| Inter (The Inter Project Authors), en el paquete de Fontsource | letra de la app, servida desde la propia app | 5.3.0 | SIL Open Font License 1.1 | nada |
| TypeScript (Microsoft) | comprobación de tipos al construir; no viaja con la app | 5.9.3 | Apache 2.0 | nada |
| Tipos de Node, React y React DOM (DefinitelyTyped) | comprobación de tipos; no viajan con la app | 26.6.11, 19.3.3, 19.3.0 | MIT | nada |

## Dependencias indirectas

- sharp y libvips: Next.js los instala como opcionales para optimizar imágenes en el servidor. sharp va con Apache 2.0; libvips, con LGPL 3.0 o posterior. Se usan como biblioteca, sin cambios, y no viajan al navegador. Sus licencias están en `node_modules/sharp/LICENSE` y, las de libvips y las bibliotecas que trae, en el apartado Licensing del README de cada paquete `node_modules/@img/sharp-libvips-*`.
- date-holidays trae date-holidays-parser (ISC), moment y moment-timezone (MIT), js-yaml (MIT) con argparse (PSF 2.0), prepin (Unlicense) y otros calendarios auxiliares con MIT o ISC. Todo corre en el servidor.
- Los datos de date-holidays (las reglas de cada país, sacadas de Wikipedia) son CC BY-SA 4.0: hay que nombrar la fuente, y la pantalla de festivos lo hace. Si algún día se publicara una lista de festivos adaptada, iría con la misma licencia. Los festivos que guarda cada centro, revisados y con los locales añadidos, son datos de trabajo del centro y no se publican. La lista de páginas de Wikipedia de las que salen está al final de su licencia, abajo.
- ExcelJS trae, para abrir y escribir el .xlsx, JSZip 3.10.2 (licencia doble, MIT o GPL 3.0 o posterior: se usa con MIT) y pako (MIT y Zlib); saxes (ISC) para su XML, dayjs y fast-csv (MIT). Para leer y escribir por partes, que Relevo no usa, trae unzipper (MIT) con binary (MIT), chainsaw (MIT/X11) y buffers 0.1.1, de James Halliday, que no declara licencia en su paquete; y archiver (MIT) con glob (ISC), graceful-fs (Blue Oak 1.0.0), uuid y tmp (MIT). npm audit da avisos moderados en archiver, glob y uuid, que no tocan la lectura en memoria. Todo corre en el servidor.
- caniuse-lite: datos de compatibilidad de navegadores que Next.js usa al construir, con licencia CC BY 4.0 (Ben Briggs, a partir de los datos de caniuse.com). No viaja con la app. Texto en `node_modules/caniuse-lite/LICENSE`.
- El árbol instalado tiene 304 paquetes. Con GPL, LGPL o AGPL: @img/sharp-libvips-linux-x64@1.3.5, @img/sharp-libvips-linuxmusl-x64@1.3.5, @img/sharp-wasm32@0.35.6, que son los de libvips de arriba, y jszip@3.10.2, que se usa con su opción MIT. El resto declara MIT, ISC, BSD, 0BSD, Apache 2.0, OFL 1.1, PSF 2.0, Unlicense, Zlib, Blue Oak 1.0.0 o CC BY 4.0, salvo los datos de date-holidays, que van con CC BY-SA 4.0, y buffers 0.1.1, que no declara ninguna.

## Textos de las licencias

### MIT: Next.js

```text
The MIT License (MIT)

Copyright (c) 2025 Vercel, Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### MIT: React y React DOM

```text
MIT License

Copyright (c) Meta Platforms, Inc. and affiliates.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### MIT: Radix UI

```text
MIT License

Copyright (c) 2022 WorkOS

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### ISC y MIT: Lucide

```text
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The following Lucide icons are derived from the Feather project:

airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out

The MIT License (MIT) (for the icons listed above)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### SIL Open Font License 1.1: Inter

```text
Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter) Inter-Italic[opsz,wght].ttf: Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter)

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
http://scripts.sil.org/OFL


-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```

### ISC y CC BY-SA 4.0: date-holidays

```text
The data contained in `holidays.yaml` is available under CC BY-SA 4.0
<http://creativecommons.org/licenses/by-sa/4.0/> as the data obtained
relies on wikipedia articles.
The required attribution can be found inside the file.

All other code is Copyright (c) 2015 commenthol and available under
ISC <http://opensource.org/licenses/ISC>

----

ISC License (ISC)

Copyright (c) 2015-present, commenthol

Permission to use, copy, modify, and/or distribute this software for
any purpose with or without fee is hereby granted, provided that the
above copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL
WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR
BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES
OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS,
WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION,
ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS
SOFTWARE.

----

CC BY-SA 3.0 Attributions

<attribution>

https://da.wikipedia.org/wiki/Danske_helligdage
https://de.wikipedia.org/wiki/Feiertage_in_%C3%96sterreich
https://de.wikipedia.org/wiki/Feiertage_in_Deutschland
https://de.wikipedia.org/wiki/Feiertage_in_Island
https://de.wikipedia.org/wiki/Feiertage_in_Italien
https://de.wikipedia.org/wiki/Feiertage_in_Liechtenstein#Gesetzliche_Feiertage
https://de.wikipedia.org/wiki/Feiertage_in_Polen
https://de.wikipedia.org/wiki/Feiertage_in_Rum%C3%A4nien
https://de.wikipedia.org/wiki/Feiertage_in_Schweden
https://de.wikipedia.org/wiki/Feiertage_in_der_Schweiz
https://de.wikipedia.org/wiki/Kanada#Feiertage
https://de.wikipedia.org/wiki/Portugal#Feiertage
https://el.wikipedia.org/wiki/Επίσημες_αργίες_στην_Ελλάδα
https://en.wikipedia.org/wiki/2023_Singaporean_presidential_election
https://en.wikipedia.org/wiki/Bengali_calendars
https://en.wikipedia.org/wiki/Culture_of_Tonga#Public_holidays
https://en.wikipedia.org/wiki/Family_Day_(Canada)
https://en.wikipedia.org/wiki/Faroe_Islands#Public_holidays
https://en.wikipedia.org/wiki/List_of_public_holidays_in_South_Korea
https://en.wikipedia.org/wiki/Nyepi
https://en.wikipedia.org/wiki/People_Power_Revolution#Commemoration
https://en.wikipedia.org/wiki/Public_holidays_in_Albania
https://en.wikipedia.org/wiki/Public_holidays_in_Algeria
https://en.wikipedia.org/wiki/Public_holidays_in_Andorra
https://en.wikipedia.org/wiki/Public_holidays_in_Australia
https://en.wikipedia.org/wiki/Public_holidays_in_Bahrain
https://en.wikipedia.org/wiki/Public_holidays_in_Bangladesh
https://en.wikipedia.org/wiki/Public_holidays_in_Belarus
https://en.wikipedia.org/wiki/Public_holidays_in_Belgium
https://en.wikipedia.org/wiki/Public_holidays_in_Belize
https://en.wikipedia.org/wiki/Public_holidays_in_Bermuda
https://en.wikipedia.org/wiki/Public_holidays_in_Bolivia
https://en.wikipedia.org/wiki/Public_holidays_in_Bosnia_and_Herzegovina
https://en.wikipedia.org/wiki/Public_holidays_in_Brazil
https://en.wikipedia.org/wiki/Public_holidays_in_Brunei
https://en.wikipedia.org/wiki/Public_holidays_in_Bulgaria
https://en.wikipedia.org/wiki/Public_holidays_in_Canada
https://en.wikipedia.org/wiki/Public_holidays_in_Chile
https://en.wikipedia.org/wiki/Public_holidays_in_China
https://en.wikipedia.org/wiki/Public_holidays_in_Christmas_Island
https://en.wikipedia.org/wiki/Public_holidays_in_Costa_Rica
https://en.wikipedia.org/wiki/Public_holidays_in_Croatia
https://en.wikipedia.org/wiki/Public_holidays_in_Cuba
https://en.wikipedia.org/wiki/Public_holidays_in_Cyprus
https://en.wikipedia.org/wiki/Public_holidays_in_Denmark
https://en.wikipedia.org/wiki/Public_holidays_in_Djibouti
https://en.wikipedia.org/wiki/Public_holidays_in_Ecuador
https://en.wikipedia.org/wiki/Public_holidays_in_Egypt
https://en.wikipedia.org/wiki/Public_holidays_in_Equatorial_Guinea
https://en.wikipedia.org/wiki/Public_holidays_in_Eritrea
https://en.wikipedia.org/wiki/Public_holidays_in_Estonia
https://en.wikipedia.org/wiki/Public_holidays_in_Eswatini
https://en.wikipedia.org/wiki/Public_holidays_in_Ethiopia
https://en.wikipedia.org/wiki/Public_holidays_in_Finland
https://en.wikipedia.org/wiki/Public_holidays_in_French_Polynesia
https://en.wikipedia.org/wiki/Public_holidays_in_Gabon
https://en.wikipedia.org/wiki/Public_holidays_in_Georgia_(country)
https://en.wikipedia.org/wiki/Public_holidays_in_Ghana
https://en.wikipedia.org/wiki/Public_holidays_in_Greenland
https://en.wikipedia.org/wiki/Public_holidays_in_Guam
https://en.wikipedia.org/wiki/Public_holidays_in_Guinea-Bissau
https://en.wikipedia.org/wiki/Public_holidays_in_Haiti
https://en.wikipedia.org/wiki/Public_holidays_in_Hungary
https://en.wikipedia.org/wiki/Public_holidays_in_India
https://en.wikipedia.org/wiki/Public_holidays_in_Indonesia
https://en.wikipedia.org/wiki/Public_holidays_in_Iran
https://en.wikipedia.org/wiki/Public_holidays_in_Israel
https://en.wikipedia.org/wiki/Public_holidays_in_Ivory_Coast
https://en.wikipedia.org/wiki/Public_holidays_in_Jamaica
https://en.wikipedia.org/wiki/Public_holidays_in_Kazakhstan
https://en.wikipedia.org/wiki/Public_holidays_in_Latvia
https://en.wikipedia.org/wiki/Public_holidays_in_Liberia
https://en.wikipedia.org/wiki/Public_holidays_in_Libya
https://en.wikipedia.org/wiki/Public_holidays_in_Lithuania
https://en.wikipedia.org/wiki/Public_holidays_in_Malaysia
https://en.wikipedia.org/wiki/Public_holidays_in_Malta
https://en.wikipedia.org/wiki/Public_holidays_in_Mauritania
https://en.wikipedia.org/wiki/Public_holidays_in_Mauritius
https://en.wikipedia.org/wiki/Public_holidays_in_Mexico
https://en.wikipedia.org/wiki/Public_holidays_in_Monaco
https://en.wikipedia.org/wiki/Public_holidays_in_Montenegro
https://en.wikipedia.org/wiki/Public_holidays_in_Montserrat
https://en.wikipedia.org/wiki/Public_holidays_in_Namibia
https://en.wikipedia.org/wiki/Public_holidays_in_New_Zealand
https://en.wikipedia.org/wiki/Public_holidays_in_Nigeria
https://en.wikipedia.org/wiki/Public_holidays_in_Norway
https://en.wikipedia.org/wiki/Public_holidays_in_Pakistan
https://en.wikipedia.org/wiki/Public_holidays_in_Panama
https://en.wikipedia.org/wiki/Public_holidays_in_Paraguay
https://en.wikipedia.org/wiki/Public_holidays_in_Peru
https://en.wikipedia.org/wiki/Public_holidays_in_Poland
https://en.wikipedia.org/wiki/Public_holidays_in_Puerto_Rico
https://en.wikipedia.org/wiki/Public_holidays_in_Romania
https://en.wikipedia.org/wiki/Public_holidays_in_Russia
https://en.wikipedia.org/wiki/Public_holidays_in_S%C3%A3o_Tom%C3%A9_and_Pr%C3%ADncipe
https://en.wikipedia.org/wiki/Public_holidays_in_Saint_Kitts_and_Nevis
https://en.wikipedia.org/wiki/Public_holidays_in_Saint_Lucia
https://en.wikipedia.org/wiki/Public_holidays_in_Saint_Vincent_and_the_Grenadines
https://en.wikipedia.org/wiki/Public_holidays_in_Serbia
https://en.wikipedia.org/wiki/Public_holidays_in_Sierra_Leone
https://en.wikipedia.org/wiki/Public_holidays_in_Singapore
https://en.wikipedia.org/wiki/Public_holidays_in_Sint_Maarten
https://en.wikipedia.org/wiki/Public_holidays_in_Slovenia
https://en.wikipedia.org/wiki/Public_holidays_in_Somalia
https://en.wikipedia.org/wiki/Public_holidays_in_South_Africa
https://en.wikipedia.org/wiki/Public_holidays_in_South_Sudan
https://en.wikipedia.org/wiki/Public_holidays_in_Sri_Lanka
https://en.wikipedia.org/wiki/Public_holidays_in_Sudan
https://en.wikipedia.org/wiki/Public_holidays_in_Taiwan
https://en.wikipedia.org/wiki/Public_holidays_in_Tanzania
https://en.wikipedia.org/wiki/Public_holidays_in_Thailand
https://en.wikipedia.org/wiki/Public_holidays_in_Togo
https://en.wikipedia.org/wiki/Public_holidays_in_Trinidad_and_Tobago
https://en.wikipedia.org/wiki/Public_holidays_in_Turkey
https://en.wikipedia.org/wiki/Public_holidays_in_Uganda
https://en.wikipedia.org/wiki/Public_holidays_in_Ukraine
https://en.wikipedia.org/wiki/Public_holidays_in_Uzbekistan
https://en.wikipedia.org/wiki/Public_holidays_in_Vatican_City
https://en.wikipedia.org/wiki/Public_holidays_in_Venezuela
https://en.wikipedia.org/wiki/Public_holidays_in_Vietnam
https://en.wikipedia.org/wiki/Public_holidays_in_Wallis_and_Futuna
https://en.wikipedia.org/wiki/Public_holidays_in_Zambia
https://en.wikipedia.org/wiki/Public_holidays_in_the_Bahamas
https://en.wikipedia.org/wiki/Public_holidays_in_the_Central_African_Republic
https://en.wikipedia.org/wiki/Public_holidays_in_the_Cook_Islands
https://en.wikipedia.org/wiki/Public_holidays_in_the_Czech_Republic
https://en.wikipedia.org/wiki/Public_holidays_in_the_Dominican_Republic
https://en.wikipedia.org/wiki/Public_holidays_in_the_Gambia
https://en.wikipedia.org/wiki/Public_holidays_in_the_Netherlands
https://en.wikipedia.org/wiki/Public_holidays_in_the_Philippines
https://en.wikipedia.org/wiki/Public_holidays_in_the_Republic_of_Ireland
https://en.wikipedia.org/wiki/Public_holidays_in_the_Turks_and_Caicos_Islands
https://en.wikipedia.org/wiki/Public_holidays_in_the_United_Arab_Emirates
https://en.wikipedia.org/wiki/Public_holidays_in_the_United_Kingdom
https://en.wikipedia.org/wiki/Public_holidays_in_the_United_States
https://en.wikipedia.org/wiki/Public_holidays_in_the_United_States#Guam
https://en.wikipedia.org/wiki/Public_holidays_in_the_United_States_Virgin_Islands
https://en.wikipedia.org/wiki/Saint_Barth%C3%A9lemy#Festivals_and_holidays
https://en.wikipedia.org/wiki/Saudi_Founding_Day
https://en.wikipedia.org/wiki/Saudi_National_Day
https://en.wikipedia.org/wiki/Suriname#National_holidays
https://en.wikipedia.org/wiki/Vesak
https://en.wikipedia.org/wiki/Vesak#Dates_of_observance
https://en.wikipedia.org/wiki/Washington%27s_Birthday
https://es.wikipedia.org/wiki/Anexo:Dís_festivos_en_Colombia
https://es.wikipedia.org/wiki/Anexo:Festividades_y_celebraciones#Panam.C3.A1
https://es.wikipedia.org/wiki/Calendario_laboral
https://es.wikipedia.org/wiki/Guinea_Ecuatorial
https://fr.wikipedia.org/wiki/B%C3%A9nin#F%C3%AAtes_et_jours_f%C3%A9ri%C3%A9s
https://fr.wikipedia.org/wiki/Burkina_Faso#F%C3%AAtes_et_jours_f%C3%A9ri%C3%A9s
https://fr.wikipedia.org/wiki/Burundi
https://fr.wikipedia.org/wiki/Cameroun
https://fr.wikipedia.org/wiki/F%C3%AAtes_et_jours_f%C3%A9ri%C3%A9s_au_Maroc
https://fr.wikipedia.org/wiki/F%C3%AAtes_et_jours_f%C3%A9ri%C3%A9s_en_Tunisie
https://fr.wikipedia.org/wiki/Guadeloupe#C%C3%A9l%C3%A9brations,_festivit%C3%A9s_et_jours_f%C3%A9ri%C3%A9s
https://fr.wikipedia.org/wiki/Guin%C3%A9e#Jours_f%C3%A9ri%C3%A9s
https://fr.wikipedia.org/wiki/Jour_f%C3%A9ri%C3%A9#France
https://fr.wikipedia.org/wiki/Jour_f%C3%A9ri%C3%A9#Mali
https://fr.wikipedia.org/wiki/Jours_f%C3%A9ri%C3%A9s_au_Rwanda
https://fr.wikipedia.org/wiki/Jours_f%C3%A9ri%C3%A9s_en_Suisse
https://fr.wikipedia.org/wiki/Madagascar
https://fr.wikipedia.org/wiki/Niger
https://fr.wikipedia.org/wiki/R%C3%A9publique_centrafricaine#F.C3.AAtes_et_jours_f.C3.A9ri.C3.A9s
https://fr.wikipedia.org/wiki/R%C3%A9publique_du_Congo
https://fr.wikipedia.org/wiki/Seychelles
https://id.wikipedia.org/wiki/Hari_libur_nasional_di_Indonesia
https://ja.wikipedia.org/wiki/%E5%9B%BD%E6%B0%91%E3%81%AE%E7%A5%9D%E6%97%A5
https://lb.wikipedia.org/wiki/Gesetzlech_Feierdeeg_zu_L%C3%ABtzebuerg
https://nl.wikipedia.org/wiki/Alkmaars_Ontzet
https://nl.wikipedia.org/wiki/Allerheiligen
https://nl.wikipedia.org/wiki/Allerzielen
https://nl.wikipedia.org/wiki/Aswoensdag
https://nl.wikipedia.org/wiki/Bevrijdingsdag
https://nl.wikipedia.org/wiki/Carnaval
https://nl.wikipedia.org/wiki/Dag_van_de_Arbeid
https://nl.wikipedia.org/wiki/Dierendag
https://nl.wikipedia.org/wiki/Driekoningen
https://nl.wikipedia.org/wiki/Feestdagen_in_Belgi%C3%AB
https://nl.wikipedia.org/wiki/Feestdagen_in_Nederland
https://nl.wikipedia.org/wiki/Gronings_Ontzet
https://nl.wikipedia.org/wiki/Halloween
https://nl.wikipedia.org/wiki/Hemelvaartsdag
https://nl.wikipedia.org/wiki/Inname_van_Den_Briel
https://nl.wikipedia.org/wiki/Internationale_Vrouwendag
https://nl.wikipedia.org/wiki/Ketikoti
https://nl.wikipedia.org/wiki/Koninginnedag
https://nl.wikipedia.org/wiki/Koningsdag_(Nederland)
https://nl.wikipedia.org/wiki/Koninkrijksdag
https://nl.wikipedia.org/wiki/Leids_Ontzet
https://nl.wikipedia.org/wiki/Moederdag
https://nl.wikipedia.org/wiki/Nationale_Dodenherdenking
https://nl.wikipedia.org/wiki/Naturalisatiedag
https://nl.wikipedia.org/wiki/Nederlandse_Veteranendag
https://nl.wikipedia.org/wiki/Prinsessedag
https://nl.wikipedia.org/wiki/Prinsjesdag
https://nl.wikipedia.org/wiki/Sinterklaasfeest
https://nl.wikipedia.org/wiki/Tweede_Pinksterdag
https://nl.wikipedia.org/wiki/Vaderdag
https://nl.wikipedia.org/wiki/Valentijnsdag
https://nl.wikipedia.org/wiki/Witte_Donderdag
https://no.wikipedia.org/wiki/Advent
https://no.wikipedia.org/wiki/Allehelgensaften
https://no.wikipedia.org/wiki/Norges_offisielle_flaggdager
https://pt.wikipedia.org/wiki/Cabo_Verde#Feriados
https://pt.wikipedia.org/wiki/Feriados_em_Angola
https://pt.wikipedia.org/wiki/Feriados_no_Brasil
https://pt.wikipedia.org/wiki/Mo%C3%A7ambique#Feriados
https://ro.wikipedia.org/wiki/Republica_Moldova
https://ro.wikipedia.org/wiki/S%C4%83rb%C4%83tori_publice_%C3%AEn_Rom%C3%A2nia
https://ro.wikipedia.org/wiki/Ziua_vinului_(Republica_Moldova)
https://ru.wikipedia.org/wiki/%D0%9F%D1%80%D0%B0%D0%B7%D0%B4%D0%BD%D0%B8%D0%BA%D0%B8_%D0%A0%D0%BE%D1%81%D1%81%D0%B8%D0%B8
https://sk.wikipedia.org/wiki/Zoznam_sviatkov_na_Slovensku
https://sv.wikipedia.org/wiki/Flaggdagar_i_Finland
https://sv.wikipedia.org/wiki/Helgdagar_i_Sverige
https://sv.wikipedia.org/wiki/Sveriges_nationaldag#Svenska_flaggans_dag
https://ur.wikipedia.org/wiki/%D8%AA%D8%B9%D8%B7%DB%8C%D9%84%D8%A7%D8%AA_%D9%BE%D8%A7%DA%A9%D8%B3%D8%AA%D8%A7%D9%86

</attribution>
```

### MIT: ExcelJS

```text
The MIT License (MIT)

Copyright (c) 2014-2019 Guyon Roche

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Apache 2.0: TypeScript

```text
Apache License

Version 2.0, January 2004

http://www.apache.org/licenses/ 

TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

1. Definitions.

"License" shall mean the terms and conditions for use, reproduction, and distribution as defined by Sections 1 through 9 of this document.

"Licensor" shall mean the copyright owner or entity authorized by the copyright owner that is granting the License.

"Legal Entity" shall mean the union of the acting entity and all other entities that control, are controlled by, or are under common control with that entity. For the purposes of this definition, "control" means (i) the power, direct or indirect, to cause the direction or management of such entity, whether by contract or otherwise, or (ii) ownership of fifty percent (50%) or more of the outstanding shares, or (iii) beneficial ownership of such entity.

"You" (or "Your") shall mean an individual or Legal Entity exercising permissions granted by this License.

"Source" form shall mean the preferred form for making modifications, including but not limited to software source code, documentation source, and configuration files.

"Object" form shall mean any form resulting from mechanical transformation or translation of a Source form, including but not limited to compiled object code, generated documentation, and conversions to other media types.

"Work" shall mean the work of authorship, whether in Source or Object form, made available under the License, as indicated by a copyright notice that is included in or attached to the work (an example is provided in the Appendix below).

"Derivative Works" shall mean any work, whether in Source or Object form, that is based on (or derived from) the Work and for which the editorial revisions, annotations, elaborations, or other modifications represent, as a whole, an original work of authorship. For the purposes of this License, Derivative Works shall not include works that remain separable from, or merely link (or bind by name) to the interfaces of, the Work and Derivative Works thereof.

"Contribution" shall mean any work of authorship, including the original version of the Work and any modifications or additions to that Work or Derivative Works thereof, that is intentionally submitted to Licensor for inclusion in the Work by the copyright owner or by an individual or Legal Entity authorized to submit on behalf of the copyright owner. For the purposes of this definition, "submitted" means any form of electronic, verbal, or written communication sent to the Licensor or its representatives, including but not limited to communication on electronic mailing lists, source code control systems, and issue tracking systems that are managed by, or on behalf of, the Licensor for the purpose of discussing and improving the Work, but excluding communication that is conspicuously marked or otherwise designated in writing by the copyright owner as "Not a Contribution."

"Contributor" shall mean Licensor and any individual or Legal Entity on behalf of whom a Contribution has been received by Licensor and subsequently incorporated within the Work.

2. Grant of Copyright License. Subject to the terms and conditions of this License, each Contributor hereby grants to You a perpetual, worldwide, non-exclusive, no-charge, royalty-free, irrevocable copyright license to reproduce, prepare Derivative Works of, publicly display, publicly perform, sublicense, and distribute the Work and such Derivative Works in Source or Object form.

3. Grant of Patent License. Subject to the terms and conditions of this License, each Contributor hereby grants to You a perpetual, worldwide, non-exclusive, no-charge, royalty-free, irrevocable (except as stated in this section) patent license to make, have made, use, offer to sell, sell, import, and otherwise transfer the Work, where such license applies only to those patent claims licensable by such Contributor that are necessarily infringed by their Contribution(s) alone or by combination of their Contribution(s) with the Work to which such Contribution(s) was submitted. If You institute patent litigation against any entity (including a cross-claim or counterclaim in a lawsuit) alleging that the Work or a Contribution incorporated within the Work constitutes direct or contributory patent infringement, then any patent licenses granted to You under this License for that Work shall terminate as of the date such litigation is filed.

4. Redistribution. You may reproduce and distribute copies of the Work or Derivative Works thereof in any medium, with or without modifications, and in Source or Object form, provided that You meet the following conditions:

You must give any other recipients of the Work or Derivative Works a copy of this License; and

You must cause any modified files to carry prominent notices stating that You changed the files; and

You must retain, in the Source form of any Derivative Works that You distribute, all copyright, patent, trademark, and attribution notices from the Source form of the Work, excluding those notices that do not pertain to any part of the Derivative Works; and

If the Work includes a "NOTICE" text file as part of its distribution, then any Derivative Works that You distribute must include a readable copy of the attribution notices contained within such NOTICE file, excluding those notices that do not pertain to any part of the Derivative Works, in at least one of the following places: within a NOTICE text file distributed as part of the Derivative Works; within the Source form or documentation, if provided along with the Derivative Works; or, within a display generated by the Derivative Works, if and wherever such third-party notices normally appear. The contents of the NOTICE file are for informational purposes only and do not modify the License. You may add Your own attribution notices within Derivative Works that You distribute, alongside or as an addendum to the NOTICE text from the Work, provided that such additional attribution notices cannot be construed as modifying the License. You may add Your own copyright statement to Your modifications and may provide additional or different license terms and conditions for use, reproduction, or distribution of Your modifications, or for any such Derivative Works as a whole, provided Your use, reproduction, and distribution of the Work otherwise complies with the conditions stated in this License.

5. Submission of Contributions. Unless You explicitly state otherwise, any Contribution intentionally submitted for inclusion in the Work by You to the Licensor shall be under the terms and conditions of this License, without any additional terms or conditions. Notwithstanding the above, nothing herein shall supersede or modify the terms of any separate license agreement you may have executed with Licensor regarding such Contributions.

6. Trademarks. This License does not grant permission to use the trade names, trademarks, service marks, or product names of the Licensor, except as required for reasonable and customary use in describing the origin of the Work and reproducing the content of the NOTICE file.

7. Disclaimer of Warranty. Unless required by applicable law or agreed to in writing, Licensor provides the Work (and each Contributor provides its Contributions) on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied, including, without limitation, any warranties or conditions of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A PARTICULAR PURPOSE. You are solely responsible for determining the appropriateness of using or redistributing the Work and assume any risks associated with Your exercise of permissions under this License.

8. Limitation of Liability. In no event and under no legal theory, whether in tort (including negligence), contract, or otherwise, unless required by applicable law (such as deliberate and grossly negligent acts) or agreed to in writing, shall any Contributor be liable to You for damages, including any direct, indirect, special, incidental, or consequential damages of any character arising as a result of this License or out of the use or inability to use the Work (including but not limited to damages for loss of goodwill, work stoppage, computer failure or malfunction, or any and all other commercial damages or losses), even if such Contributor has been advised of the possibility of such damages.

9. Accepting Warranty or Additional Liability. While redistributing the Work or Derivative Works thereof, You may choose to offer, and charge a fee for, acceptance of support, warranty, indemnity, or other liability obligations and/or rights consistent with this License. However, in accepting such obligations, You may act only on Your own behalf and on Your sole responsibility, not on behalf of any other Contributor, and only if You agree to indemnify, defend, and hold each Contributor harmless for any liability incurred by, or claims asserted against, such Contributor by reason of your accepting any such warranty or additional liability.

END OF TERMS AND CONDITIONS
```

### MIT: tipos de DefinitelyTyped (los tres paquetes llevan el mismo texto)

```text
    MIT License

    Copyright (c) Microsoft Corporation.

    Permission is hereby granted, free of charge, to any person obtaining a copy
    of this software and associated documentation files (the "Software"), to deal
    in the Software without restriction, including without limitation the rights
    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
    copies of the Software, and to permit persons to whom the Software is
    furnished to do so, subject to the following conditions:

    The above copyright notice and this permission notice shall be included in all
    copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
    SOFTWARE
```
