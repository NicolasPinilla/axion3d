# AXION3D

**Pinta tu camión de Euro Truck Simulator 2 y míralo en 3D antes de entrar al juego.**

### [Probarlo en axion3d.vercel.app](https://axion3d.vercel.app)

Diseñas la pintura (la _skin_), y aparece puesta sobre tu camión, con sus accesorios y su remolque. Se usa en el navegador, es gratis, no pide cuenta y **tus archivos no salen de tu computador**.

![En el editor se añaden franjas de color y el camión en 3D se va pintando igual](public/landing/live.webp)

_Pintas a la izquierda y el camión cambia a la derecha, cada pocos segundos._

> Proyecto de la comunidad, no afiliado a SCS Software. Necesitas tu propia copia del juego: los modelos y texturas no se incluyen en este repositorio.

## Por qué usarlo

Probar una skin suele ser: exportar la imagen, armar el mod, abrir el juego, ir al concesionario, mirar y volver a empezar. Con AXION3D miras el resultado mientras pintas.

|                               |                                                                                                          |
| ----------------------------- | -------------------------------------------------------------------------------------------------------- |
| **Editor en vivo**            | Dibujas en [Photopea](https://www.photopea.com) dentro de la misma página y el camión se actualiza solo. |
| **Tu propio programa**        | Vigila una carpeta: guardas en Photoshop, GIMP o el que uses y el camión cambia.                         |
| **Clic y pinta**              | Tocas una parte del camión y se abre su imagen, con el punto marcado.                                    |
| **Camiones como en el juego** | Cabina, chasis, accesorios, pinturas de fábrica y de tus DLC, y el taller.                               |
| **Con remolque**              | Enganchas uno de los que vende el concesionario y lo pintas también.                                     |
| **Plantillas UV**             | Descargas la imagen plana de cada parte, con cuadrícula A1–H8.                                           |

## Cómo se usa

No hace falta saber de modelado 3D. Si sabes poner una imagen, ya puedes.

### 1. Elige la carpeta de tu juego

Pulsa **Elegir carpeta del juego** y busca _Euro Truck Simulator 2_ (en Steam suele estar en `…\steamapps\common\Euro Truck Simulator 2`). La primera lectura tarda unos segundos.

### 2. Arma tu camión

Arriba eliges camión, cabina, chasis y remolque. En **Accesorios** cambias parachoques, faros, espejos y demás, viendo la miniatura de cada pieza.

![Lista de accesorios con miniaturas junto al camión](public/landing/guide-build.webp)

### 3. Toca lo que quieras pintar

Haz clic sobre el camión: a la derecha se abre la imagen plana que envuelve esa parte, con el punto marcado.

![Camión con remolque y su plantilla a la derecha](public/landing/desk.webp)

### 4. Pinta

- **Editar** abre el editor al lado, en vivo.
- **Cargar imagen** pone un PNG, JPG o WebP que ya tengas (también arrastrándolo).
- **Elegir carpeta** recarga lo que guardes; nombra el archivo como la textura, por ejemplo `general.png`.

### 5. Guarda y enséñalo

En **Guardados** conservas el camión con tus imágenes y puedes exportar un respaldo. **Captura** descarga una foto en 3D para compartirla.

![Pestaña Guardados con un camión guardado](public/landing/guide-save.webp)

## Preguntas frecuentes

**¿Qué es una skin?** La pintura de un camión dentro del juego: una imagen plana que envuelve la carrocería, como un vinilo.

**¿Necesito el juego?** Sí. Los camiones se leen de tu copia.

**¿Cuánto cuesta?** Nada. El código es abierto, con licencia MIT.

**¿Mi diseño queda instalado en el juego?** No. Aquí diseñas y pruebas, y te llevas tu imagen en PNG; convertirla en un mod se hace aparte.

**¿Se sube algo?** El juego se lee desde tu disco y tus diseños se guardan en tu navegador. El editor es Photopea, un servicio de terceros con anuncios, que solo se carga al pulsar **Editar**; según su [política de privacidad](https://www.photopea.com/privacy.html), los archivos no salen de tu equipo.

## Navegadores

Chrome, Edge y Brave leen la carpeta del juego directamente y pueden vigilar una carpeta de texturas. Firefox y Safari usan un selector de carpeta, sin recarga automática.

## Estado

En construcción. Funciona: lectura del juego, catálogo de camiones, modelo 3D con accesorios y pinturas del juego, texturas propias con recarga desde una carpeta, plantillas UV, camiones guardados, mesa de pintura, remolques sencillos del concesionario, editor de texturas (Photopea) junto al visor y portada. Alcance y capas en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Notas y problemas conocidos

- **Renault T:** el panel lateral (`lowcab`) puede verse gris sin la pintura de la cabina.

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
