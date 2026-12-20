// Text of the landing page, in Spanish. Written for someone who has never heard of skins or UVs.
export const L = {
  nav: {
    how: 'Cómo funciona',
    live: 'En vivo',
    tutorial: 'Tutorial',
    faq: 'Preguntas',
    open: 'Elegir carpeta',
  },
  headline: 'Pinta tu camión y míralo en 3D antes de entrar al juego.',
  lead: 'Para quienes juegan Euro Truck Simulator 2: diseña la pintura de tu camión (la «skin») y mírala puesta al momento, sin instalar nada.',
  perks: ['Gratis', 'Sin instalar', 'Sin cuenta', 'Código abierto'],
  learn: 'Ver cómo se usa',
  scroll: 'Desliza',
  steps: [
    {
      title: 'Abre tu juego',
      text: 'Señalas la carpeta donde tienes instalado el juego. De ahí salen tus camiones y sus piezas. No se sube nada.',
    },
    {
      title: 'Arma tu camión',
      text: 'Eliges marca, cabina, chasis y accesorios, como en el concesionario del juego.',
    },
    {
      title: 'Píntalo y míralo',
      text: 'Pones tu dibujo sobre el camión y lo giras para verlo por todos lados, con remolque si quieres.',
    },
  ],
  liveTitle: 'Pintas a la izquierda. El camión cambia a la derecha.',
  liveText:
    'Abre el editor dentro de la página y dibuja: cada pocos segundos tu trabajo aparece sobre el camión en 3D. No hay que exportar, copiar ni reiniciar el juego.',
  liveAlt:
    'Animación: en el editor se añaden franjas naranjas y amarillas, y el camión en 3D se va pintando igual',
  livePause: 'Pausar animación',
  livePlay: 'Ver animación',
  ways: [
    ['Editor en vivo', 'Dibuja en Photopea sin salir de la página.'],
    ['Tu propio programa', 'Guarda en una carpeta y el camión se actualiza solo.'],
    ['Clic y pinta', 'Toca una parte del camión y se abre su dibujo.'],
    ['Con remolque', 'Engancha uno del juego y pinta el conjunto.'],
  ],
  tutorialTitle: 'Tu primera skin, paso a paso',
  tutorialText: 'No hace falta saber de modelado 3D. Si sabes poner una imagen, ya puedes.',
  tutorial: [
    {
      title: 'Elige la carpeta del juego',
      text: 'Pulsa «Elegir carpeta del juego» y busca Euro Truck Simulator 2. En Steam suele estar en …\\steamapps\\common\\Euro Truck Simulator 2. La primera lectura tarda unos segundos.',
      image: 'guide-build',
      alt: 'El visor recién abierto con un camión y sus listas de piezas',
    },
    {
      title: 'Arma el camión',
      text: 'Arriba eliges camión, cabina, chasis y remolque. En «Accesorios» cambias parachoques, faros, espejos y demás, viendo la miniatura de cada pieza.',
      image: 'guide-build',
      alt: 'La pestaña Accesorios con una miniatura por pieza junto al camión',
    },
    {
      title: 'Toca lo que quieras pintar',
      text: 'Haz clic sobre el camión. A la derecha se abre la imagen plana que envuelve esa parte (la «plantilla UV») con el punto que tocaste marcado.',
      image: 'desk',
      alt: 'Camión con remolque y, a la derecha, la plantilla con el punto marcado',
    },
    {
      title: 'Pinta',
      text: 'Tienes tres caminos: «Editar» abre el editor al lado; «Cargar imagen» pone un dibujo que ya tengas; «Elegir carpeta» recarga lo que guardes desde tu programa favorito.',
      image: 'live-still',
      alt: 'El editor de imágenes junto al camión ya pintado',
    },
    {
      title: 'Guarda y enséñalo',
      text: 'En «Guardados» conservas el camión con tus imágenes. «Captura» descarga una foto en 3D para compartirla.',
      image: 'guide-save',
      alt: 'La pestaña Guardados con un camión guardado',
    },
  ],
  featuresTitle: 'Y además',
  features: [
    [
      'Plantillas UV',
      'Descarga la imagen plana de cada parte, con cuadrícula, para dibujar encima.',
    ],
    ['Puntos de referencia', 'Marcas un sitio en el 3D y aparece numerado en la plantilla.'],
    ['Pinturas del juego', 'Compara con las de fábrica y las de los DLC que tienes.'],
    ['Taller del juego', 'Mira tu camión en el taller del juego, con la luz de su estudio.'],
    ['Respaldo', 'Exporta tus camiones a un archivo y ábrelos en otro navegador.'],
  ],
  faqTitle: 'Preguntas frecuentes',
  faq: [
    [
      '¿Qué es una skin?',
      'Es la pintura de un camión dentro del juego: una imagen plana que envuelve la carrocería, como un vinilo.',
    ],
    [
      '¿Necesito tener el juego?',
      'Sí. AXION 3D no incluye ningún camión: los lee de tu copia de Euro Truck Simulator 2.',
    ],
    [
      '¿Cuánto cuesta?',
      'Nada. Es un proyecto de la comunidad con el código abierto (licencia MIT).',
    ],
    [
      '¿Mi diseño queda instalado en el juego?',
      'No. Aquí diseñas y pruebas, y te llevas tu imagen en PNG. Convertirla en un mod para el juego se hace aparte.',
    ],
    [
      '¿En qué navegador funciona?',
      'Mejor en Chrome, Edge o Brave. En Firefox y Safari puedes elegir la carpeta, pero sin recarga automática desde una carpeta de texturas.',
    ],
  ],
  privacyTitle: 'Tus archivos no salen de tu computador.',
  privacy:
    'El juego se lee directamente desde tu disco y tus diseños se guardan en este navegador. No hay cuentas ni servidor propio. El editor opcional es Photopea, un servicio de terceros con anuncios: solo se carga si pulsas «Editar» y, según su política, la imagen no sale de tu equipo.',
  facts: [
    [0, 'archivos subidos'],
    [4096, 'píxeles por plantilla'],
  ],
  closing: 'Abre tu juego y pinta tu próximo camión.',
};
