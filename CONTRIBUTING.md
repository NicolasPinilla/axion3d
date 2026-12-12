# Cómo contribuir a AXION3D

Gracias por querer aportar. Este proyecto es público y se construye por fases pequeñas.

## Regla número uno

**No subas archivos del juego** (`*.scs`, modelos, texturas, packs) ni capturas de ellos extraídos, ni en commits, issues o pull requests. Son de SCS Software. Si necesitas compartir un caso, describe las rutas internas y los resultados.

## Preparar el entorno

```bash
git clone https://github.com/NicolasPinilla/axion3d.git
cd axion3d
npm install
npm run dev
```

Node 22 o superior. Para las pruebas con archivos reales, define `AXION3D_GAME_DIR` con tu carpeta de instalación del juego.

## Antes de abrir un pull request

```bash
npm run lint && npm run format:check && npm run typecheck && npm test && npm run build
```

## Ramas y commits

- Trabaja en una rama corta que salga de `main`: `<tipo>/<alcance>-<descripcion-corta>` en minúsculas con guiones, por ejemplo `feat/hashfs-reader` o `fix/sii-include`.
- Una funcionalidad por rama y por pull request.
- Commits pequeños, uno por cambio lógico, en **inglés** y con [Conventional Commits](https://www.conventionalcommits.org/): `<tipo>(<alcance>): <resumen en imperativo, minúsculas, sin punto, máx. 72 caracteres>`.
- Tipos: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `chore`, `security`, `revert`.
- Un cambio incompatible lleva `!` tras el alcance y `BREAKING CHANGE:` en el pie.

## Estilo

- JavaScript con tipos JSDoc; el comprobador (`npm run typecheck`) debe pasar sin errores.
- Prettier da formato (`npm run format`). Documentación y textos de interfaz en español; código y mensajes de commit en inglés.
- Todo trabajo que toque archivos del juego va en el Worker y lee con `File.slice`, nunca el `.scs` completo.

## Pruebas

Cada cambio de comportamiento lleva su prueba. Las que dependen del juego deben omitirse si `AXION3D_GAME_DIR` no existe.

## Reportar problemas

Usa las plantillas de issues. Indica navegador, sistema operativo y versión del juego; no adjuntes archivos del juego.
