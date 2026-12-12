# Catálogo de camiones

El catálogo se construye en el navegador leyendo las definiciones `.sii` del propio juego. No hay un archivo por camión mantenido a mano.

## Flujo

1. `listTrucks` recorre `def/vehicle/truck/*/data.sii` en el sistema de archivos combinado (base y DLC) y devuelve cada camión con nombre legible y origen (`base` o `dlc`).
2. `loadTruckConfig` lee un camión: cabinas (`cabin/*.sii`), chasis (`chassis/*.sii`) y todos los accesorios (`accessory/<punto de montaje>/*.sii`).
3. `cabinsFor`, `optionsBySlot` y `defaultSetup` aplican las reglas de compatibilidad y devuelven el montaje de fábrica.

## Nombres

Los textos `@@clave@@` se resuelven con `locale/<idioma>/local.sii` de `locale.scs`. Si el idioma no está instalado se usa `en_us`. La serie de cada camión sale de `info[4]` de `data.sii` cuando existe (nombre corto) y, si no, de `info[1]`.

## Reglas de compatibilidad

- `suitable_for[]` es una lista **O** de nombres de unidad (`l3h3_aero.volvo.fh_2024.cabin`, `4x2.volvo.fh_2024.chassis` u otro accesorio). Vacía significa "encaja con todo".
- Un accesorio que solo encaja con otro accesorio aparece cuando ese otro está montado.
- Montaje de fábrica: `defaults[]` del camión, luego del chasis y luego de la cabina (gana el más específico). Cada accesorio puede traer sus propios `defaults[]` y `overrides[]`, que se aplican en cadena.

## Cifras medidas (instalación de referencia)

- 26 camiones oficiales: 17 del juego base y 9 de DLC.
- Un camión carga en 0,2 a 0,8 s: entre 600 y 1650 accesorios, entre 38 y 75 puntos de montaje.
- Ningún archivo `.sii` de los 26 camiones falla al leerse.

## Fuera del catálogo (todavía)

- Texturas pintables por pieza (Fase 3, necesita leer `.pmd` y `.mat`).
- Pinturas del juego (`paint_job/`): sus máscaras son de 2048×2048 y no representan el tamaño de una skin; el tamaño de plantilla por defecto será 4096×4096.
