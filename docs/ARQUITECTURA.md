# Arquitectura (100 % cliente)

```
 Disco del usuario                      Navegador (Chrome/Edge/Brave; respaldo Firefox/Safari)
 ┌───────────────────────┐  File System  ┌───────────────────────────────────────────────┐
 │ Euro Truck Simulator 2│ ──Access API─►│ Hilo principal: UI + three.js + biblioteca    │
 │  base*.scs dlc_*.scs  │  File.slice() │      ▲ ArrayBuffers transferibles             │
 └───────────────────────┘               │ Web Worker: HashFS + CityHash + VFS + .sii +  │
                                         │             catálogo + PMD/PMG/MAT            │
 Imágenes del usuario: archivo | arrastrar└───────────────────────────────────────────────┘
```

Vercel sirve solo archivos estáticos. No hay funciones serverless ni backend.

## Capas del Worker

| Módulo    | Responsabilidad                                                        |
| --------- | ---------------------------------------------------------------------- |
| `gamefs`  | abre la carpeta del juego y lista los `.scs`; orden de montaje         |
| `hashfs`  | lector HashFS v2 por rebanadas y CityHash64 híbrido (`BigInt`)         |
| `vfs`     | índice combinado de todos los `.scs` (los DLC se superponen a la base) |
| `sii`     | parser de `SiiNunit` con `@include`                                    |
| `catalog` | camiones → cabinas, chasis, accesorios, pinturas y slots               |
| `models`  | PMD v4, PMG v0x15, `.mat`, ganchos y regla de UV de pintura            |
| `locale`  | nombres visibles (`@@clave@@`) desde `locale.scs`                      |

Todo parser recibe un lector de bytes `{ size, read(offset, length) → Promise<ArrayBuffer> }`. En el navegador lo implementa `File.slice`; en las pruebas, un archivo de Node. Así el mismo código corre en ambos sitios.

## Decisiones

- JavaScript con tipos JSDoc (`checkJs`) y Vite; three.js por npm; sin framework de UI.
- Nunca `arrayBuffer()` de un `.scs` completo: siempre `slice`. El trabajo pesado va en un Worker.
- Zlib con `DecompressionStream('deflate')`; sin `pako`. Zstandard solo si aparece un `.scs` que lo use.
- Los camiones se descubren leyendo los `.sii` del propio juego; un archivo `overrides` recoge las excepciones.
- Biblioteca personal local: OPFS para imágenes e IndexedDB para metadatos.
