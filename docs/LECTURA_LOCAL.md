# Lectura local de los archivos del juego

## Flujo del usuario

1. Pulsa **"Elegir carpeta del juego"** → `showDirectoryPicker({ id: 'ets2', mode: 'read' })` y elige `…\steamapps\common\Euro Truck Simulator 2`.
2. El _handle_ se guarda en IndexedDB para no pedir la carpeta cada vez; en la siguiente visita basta confirmar el permiso (`queryPermission` / `requestPermission`).
3. El Worker lee solo cabeceras y tablas de los `.scs`, no su contenido.
4. Bajo demanda extrae los `.sii`, `.pmd`, `.pmg` y `.mat` del camión elegido y construye la geometría.

## Compatibilidad

| Navegador                  | Carpeta               | Respaldo                              |
| -------------------------- | --------------------- | ------------------------------------- |
| Chrome, Edge, Brave, Opera | `showDirectoryPicker` | —                                     |
| Firefox, Safari            | no soportado          | `<input type="file" webkitdirectory>` |

Requiere contexto seguro (HTTPS o `localhost`). El acceso a bytes es siempre `File.slice(a, b).arrayBuffer()`.

## Lectura por rebanadas

1. `slice(0, 44)`: cabecera HashFS v2. Luego las tablas de entradas y de metadatos (zlib).
2. Para un archivo: hash CityHash64 de la ruta → entrada → metadatos → `slice(offset * 16, tamaño comprimido)` → inflar si corresponde.
3. Descompresión: `new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')))`. El formato `'deflate'` de la API web es zlib, el de HashFS v2.

Medido sobre una instalación real de ETS2: 115 archivos `.scs`, 670 000 entradas, 28 MB de tablas, indexadas en unos 0,2 s.

## Memoria

- Extraer solo lo necesario (unas decenas de archivos pequeños por camión).
- El índice combinado usa arrays tipados, no un `Map` de `BigInt`.
- Botón **"Olvidar carpeta"**: borra el handle y las cachés.

## Texturas del juego

El lector abre las entradas de textura (incluidas las comprimidas con GDeflate) y decodifica los formatos BCn en el navegador: máscaras de pintura, materiales de las piezas no pintables, el taller y los reflejos del estudio. Si una textura no se puede leer, la pieza se muestra con un color aproximado (ver `FORMATOS_ETS2.md §4`).

## Carpeta de texturas del usuario

En Chrome, Edge y Brave se puede vigilar una carpeta (solo lectura): cada segundo se revisa y las imágenes PNG, JPG o WebP que cambiaron se ponen en el camión. Cada archivo se asigna por su nombre (`general.png`, `cab_uv_4096x4096.png`) o a mano. Nada sale del navegador.
