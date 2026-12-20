# AXION3D

Visor 3D de **Euro Truck Simulator 2** (y más adelante **American Truck Simulator**) para probar skins sin abrir el juego.

Eliges la carpeta de tu juego, seleccionas tu camión, cargas tu imagen y la ves en 3D sobre el modelo real. Todo ocurre en tu navegador: **ningún archivo del juego sale de tu equipo** y este repositorio no contiene ningún asset de SCS Software.

> Proyecto de la comunidad, no afiliado a SCS Software. Los modelos y texturas del juego no se incluyen: se leen localmente desde tu propia copia del juego.

## Estado

En construcción. Funciona: lectura del juego, catálogo de camiones, modelo 3D con accesorios y pinturas del juego, texturas propias con recarga desde una carpeta, plantillas UV, camiones guardados, mesa de pintura, remolques sencillos del concesionario, editor de texturas (Photopea) junto al visor y portada. Sigue: regrabar las imágenes de la portada. Alcance y capas en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Qué hará

- Descubrir automáticamente los camiones oficiales (base y DLC) que tengas instalados.
- Elegir camión, cabina, chasis y accesorios, cada accesorio con su propia textura.
- Cargar imágenes PNG, JPG o WebP por archivo o arrastrando, con cuadrícula UV A1–H8 y lectura del píxel donde haces clic.
- Mesa de pintura: la textura en 2D junto al camión, con la UV encima y marcado el punto donde hiciste clic; el panel se puede recoger.
- Vigilar una carpeta de texturas (Chrome, Edge y Brave): guardas en tu editor y el camión se actualiza.
- Guardar tus skins en una biblioteca personal local (no se sube nada).
- Guardar camiones armados en el navegador (con sus imágenes), abrir los del concesionario y exportar un respaldo.
- Marcar puntos de referencia sobre el camión en 3D: salen numerados en la plantilla descargada.
- Descargar plantillas UV planas (PNG o todas en un ZIP): una general con la cabina y las piezas que comparten su lienzo, y una por cada pieza aparte.

## Notas y problemas conocidos

- **Landing:** los camiones de la vista previa (fotogramas y videos de `public/landing/`) se grabaron desde el juego y algunos salen mal: cargaron texturas incorrectas o no cargaron modelos 3D completos. Hay que volver a grabarlos antes de darlos por buenos.
- **Renault T:** el panel lateral (`lowcab`) puede verse gris sin la pintura de la cabina.

## Navegadores

Chrome, Edge y Brave leen la carpeta del juego directamente. Firefox y Safari usan un respaldo con selector de carpeta.

## Desarrollo

Requiere Node 22 o superior.

```bash
npm install
npm run dev          # servidor de desarrollo
npm test             # pruebas
npm run lint         # ESLint
npm run typecheck    # tipos JSDoc con tsc
npm run build        # genera dist/
```

Las pruebas que necesitan archivos reales del juego se activan al definir la variable de entorno `AXION3D_GAME_DIR` con la carpeta de instalación del juego; sin ella se omiten.

## Documentación

- [Arquitectura](docs/ARQUITECTURA.md)
- [Lectura local del juego](docs/LECTURA_LOCAL.md)
- [Catálogo de camiones](docs/CATALOGO.md)
- [Formatos de ETS2](docs/FORMATOS_ETS2.md)
- [Aspectos legales](docs/LEGAL.md)

## Contribuir

Lee [CONTRIBUTING.md](CONTRIBUTING.md). Nunca subas archivos del juego a issues ni a pull requests.

## Licencia

[MIT](LICENSE) para el código de este repositorio. No cubre los assets de SCS Software.
