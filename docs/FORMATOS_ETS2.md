# Formatos de ETS2 (lo que se descubrió y se verificó)

Todo se leyó con ingeniería inversa propia, apoyada en la especificación pública del repo `mwl4/ConverterPIX` (formato PMG/PMD) y probada contra `dlc_volvo_fh_2024.scs` (171 MB).

## 1. Archivo `.scs` (HashFS v2)

Cabecera de **44 bytes** (little endian):

```
'SCS#'  u16 version=2  u16 salt  'CITY'  u32 entry_count  u32 entry_table_length
u32 metadata_count  u32 metadata_table_length  u64 entry_table_start  u64 metadata_table_start
```

- **Cuidado:** al leer, usar `h[:44]` (no 48) con `struct '<4sHH4sIIIIQQ'`.
- La tabla de entradas y la de metadatos están comprimidas con **zlib**.
- Entrada = 16 bytes `<QIHH`: `hash, metadata_index, metadata_count, flags`.
- Metadatos: en `metadata_index*4` hay `metadata_count` cabeceras u32 `index:24 | type:8`. `type 0x80` = archivo plano, `0x81` = directorio.
- Carga útil del primer chunk en `(cabecera & 0xffffff)*4`: 4 u32 `cs|flags<<28, size, unk, offset`. Datos en `offset*16`. Si el nibble de flags ≠ 0 y `cs != size` → zlib.
- Directorio: `u32 n`, `n` bytes de longitudes, luego los nombres concatenados. Los subdirectorios empiezan con `/`.
- La raíz es la ruta vacía `''`. Rutas con hash: sin `/` inicial (`def/vehicle/truck/...`).

## 2. CityHash (resuelto)

El hash de ruta es **CityHash64** de la ruta en UTF-8, sin `/` inicial; la raíz es `''`. SCS usa una **mezcla** de dos versiones del algoritmo:

- Rutas de **hasta 64 bytes**: ramas cortas de **CityHash 1.0.3** (`HashLen0to16`, `HashLen17to32`, `HashLen33to64`).
- Rutas de **más de 64 bytes**: bucle largo de **CityHash 1.1.x** (inicialización con `HashLen16` y bucle de 64 bytes con la mezcla de la 1.1).

Verificado con la copia real de `dlc_volvo_fh_2024.scs`: se encuentran los **3438 de 3438** archivos del recorrido completo (1331 con ruta larga). Vectores de prueba (ruta → hash):

```
''                                                                          9ae16a3b2f90404f
'vehicle'                                                                   e497caf834292cb1
'vehicle/truck'                                                             3f51b27a18c19a45
'def/vehicle/truck/volvo.fh_2024/paint_job'                                 0cda76d6e794a03b
'vehicle/truck/volvo_fh_2024/cabin/globe_xxl_aero_2024.pmg'                 5590d185b0e57baf
'vehicle/truck/volvo_fh_2024/accessory/sideskirt/x4_aero_radar_fh6.pmg'     30d7060c9062e139   (> 64 bytes)
```

La implementación en JavaScript usa `BigInt` y vive en `src/hashfs/` (Fase 1).

## 3. Modelos `.pmg` (geometría, versión 0x15)

Cabecera 112 bytes: `0x15 'gmP'`, `piece_count, part_count, bone_count, weight_width, locator_count`, hash de esqueleto, caja, y desde el offset **72** diez `i32`: `skeleton, parts, locators, pieces, string_pool(off,size), vertex_pool(off,size), index_pool(off,size)`.

- **Parte** = 24 bytes `<Qiiii` (token, nº piezas, índice de piezas, nº locators, índice de locators).
- **Locator** = 44 bytes `<Q4f4fi`: token u64, posición `xyz`, escala, cuaternión **`w,x,y,z`**, offset de hookup.
- **Pieza** = 100 bytes: `edges(i32) verts(i32) texcoord_mask(u32) texcoord_width(i32) material(i32) bbox…`; en `+60` diez `i32` con el orden **real** (los comentarios del repo de referencia están mal rotulados): `skeleton, pos, nrm, tex, col, fac, tan, bone_idx, bone_weight, index`.
- Vértices intercalados: se ordenan los atributos presentes por su offset y el _stride_ es la suma de tamaños. Atributos: `pos 3f`, `nrm 3f`, `tan 4f`, `col 4×u8`, `tex 2*tw floats`. Índices: `u16` en tríos (`edges` = nº de índices).
- **Tokens**: base 38, alfabeto `\0 0-9 a-z _`.
- Ejemplo: `cabin/globe_xxl_aero_2024.pmg` → 14 piezas; la pieza 1 es la carrocería pintable (21 898 vértices).

## 4. Materiales `.pmd` y `.mat`

- PMD v4: cabecera de 16 `u32`: `version, material_count, look_count, piece_count, variant_count, part_count, attribute_count, attr_value_size, material_block_size, look_offset, variant_offset, part_attr_offset, variant_attr_offset, attr_offset, material_offset, material_desc_offset`. Los materiales son rutas `/automat/xx/<hash>.mat` (offsets en `material_offset`).
- El `.mat` es texto: `effect : "…"` y `texture_*` con `source : "…tobj"`.
- **Pieza pintable** = su efecto contiene `truckpaint` (p. ej. `eut2.truckpaint.tsnmapuv.rfx`).
- Colores aproximados para visor (heurística): `glass`→azulado translúcido, `rubber`→casi negro, `plastic`→gris oscuro, `alu/metal`→gris claro, resto gris medio. Piezas con `shadowonly`, `fakeshadow` u overlays se omiten.

## 5. UV de pintura (regla verificada)

- Si `texcoord_width (tw) ≥ 3` → el UV de pintura es el **set 1**.
- Si `tw == 2` (p. ej. deflector lateral) → **set 0**.
- Los UV se usan **tal cual** (v sin invertir) y la textura se carga con `flipY = false`.
- Verificado dibujando el set 1 de la carrocería: coincide con la plantilla oficial (dos islas laterales, panel frontal, trasero y techo).
- Validación recomendada por slot: dibujar las islas UV del modelo sobre la plantilla oficial del slot; deben coincidir.

- La mayoría de piezas usa la misma textura que la cabina, en las zonas libres de su mapa. Se unen en la textura `general` las que pisan como máximo un 8 % de la cabina (`src/ets2/general.js`); el resto conserva la suya.

## 6. Coordenadas y ganchos

- `x` derecha (lado izquierdo del camión = x negativo), `y` arriba, **adelante = −z**.
- Los accesorios están modelados en espacio local alrededor de un _hookup locator_ de la cabina o del chasis. Posición en el mundo = `pos_locator + R(quat_wxyz) · v_local`.
- Locators de la cabina `globe_xxl_aero_2024`: `mirror (0,2.526,−2.62)`, `s_deflector (0,2.57,−0.452)` con giro de 180° en Y, `r_deflector (0,3.93,−1.189)`, `sunshld (0,3.04,−2.987)`, `f_intake_cab (0,1.435,−3.118)`, `f_intake_bar (0,1.912,−3.166)`, `f_wnd_frame (0,2.156,−3.142)`, `cor_def (0,1.924,−3.179)`, `windowtrim (0,2.664,−1.777)`.
- Locators del chasis `chs_4x2_xxl`: `f_bumper (0,0.45,−3.135)`, `sideskirt (0,0.63,−0.396)`, `f_intake_chs`, `f_inlay_chs (0,0.78,−3.244)`, `f_light_chs (0,0.805,−3.16)`, `doorsteps`, `r_fendr_top`.
- En el prototipo la cabina y el chasis se dibujan con transformación identidad; basta para el aspecto general. Si algo queda desplazado, el locator `cabin (0,1.246,−2.323)` del chasis es el primer sospechoso.
- Espejo y faldones son un único modelo con ambos lados.

## 7. Qué modelo corresponde a qué nombre de accesorio (cabina Aero XXL, `l3h3_aero.volvo.fh_2024.cabin`)

El nombre dentro del `.sii` no coincide con el nombre de archivo. Se obtuvo parseando `def/vehicle/truck/volvo.fh_2024/accessory/**/*.sii` (`accessory_addon_data : <nombre>.volvo.fh_2024.<slot>`, `exterior_model`, `suitable_for`).

| Accesorio (nombre en el mod)           | Modelo `.pmd/.pmg`                                                            |
| -------------------------------------- | ----------------------------------------------------------------------------- |
| `mirror.cam_digi`, `mirror.cam_digi_a` | `mirror/digital`                                                              |
| `s_deflector.stock_gtxxl`              | `s_deflector/stock_xxl` ⚠ (no `aero`: ese es de cabinas L2)                   |
| `r_deflector.stock_gtxxl`              | `r_deflector/stock_xxl`                                                       |
| `sideskirt.stock_4x_a` / `stock_6x_a`  | `sideskirt/x4_aero_radar_fh6` / `x6_aero_radar_fh6`                           |
| `f_bumper.stock_aero`                  | `f_bumper/stock_aero`                                                         |
| `f_intake_cab.stock_a`, `paint_a`      | `f_intake_cab/paint_aero` ⚠ (el archivo `stock_aero.sii` apunta a ese modelo) |
| `f_intake_chs.paint_aero`              | `f_intake_chs/paint_aero`                                                     |
| `f_inlay_chs.paint_a`                  | `f_inlay_chs/painted`                                                         |
| `f_light_chs.stock_aero`               | `f_light_chs/stock_aero`                                                      |

La skin solo es válida en la cabina **Aero Globetrotter XXL**; en cualquier otra, el juego muestra la pintura por defecto (camión **rosa**), que fue la causa de un falso "no carga".

## 8. Qué NO está resuelto

- **Visera** (`sunshld.shape1/shape2/dual/quatro/triangle`): sus modelos no están en `dlc_volvo_fh_2024.scs`.
- **Faldones cromados** (`sideskirt.chrome_4x/6x/s4x/s6x`) y **guardabarros** (`r_fendr_top.paint_*`, `chrome_p_*`): modelos/UV sin extraer.
- Materiales base (`base_vehicle` y otros `.scs` de ~3.8 GB): fuera de v1.
