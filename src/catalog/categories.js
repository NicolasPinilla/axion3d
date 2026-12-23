/**
 * Groups the mount points of a truck into tabs a person can understand, and gives each a name.
 * Mount point names come from the game (`f_bumper`, `s_deflector`…); anything unknown lands in
 * "Otros" with its raw name so nothing is hidden.
 */

/** @typedef {{ id: string, label: string }} Category */

/** @type {Category[]} */
export const CATEGORIES = [
  { id: 'front', label: 'Frente' },
  { id: 'mirrors', label: 'Espejos' },
  { id: 'sides', label: 'Laterales y puertas' },
  { id: 'roof', label: 'Techo y deflectores' },
  { id: 'rear', label: 'Trasera y chasis' },
  { id: 'other', label: 'Otros' },
];

/** Readable names for the mount points the game uses. */
const LABELS = new Map(
  Object.entries({
    general: 'General',
    body: 'Carrocería',
    chs_f_l: 'Lateral del chasis izquierdo',
    chs_f_r: 'Lateral del chasis derecho',
    chs_r_l: 'Chasis trasero izquierdo',
    chs_r_r: 'Chasis trasero derecho',
    f_body: 'Frontal de carrocería',
    l_body: 'Lado izquierdo de carrocería',
    r_body: 'Lado derecho de carrocería',
    rear_body: 'Puertas traseras',
    r_banner: 'Rótulo trasero',
    markers: 'Luces de gálibo',
    wheels: 'Ruedas',
    cab: 'Cabina',
    chassis: 'Chasis',
    f_bumper: 'Parachoques delantero',
    f_grill: 'Parrilla',
    b_grill: 'Parrilla inferior',
    r_grill: 'Parrilla trasera',
    c_grill: 'Parrilla de cabina',
    f_intake_cab: 'Entrada de aire (cabina)',
    f_intake_chs: 'Entrada de aire (chasis)',
    f_intake_bar: 'Barra de entrada de aire',
    f_intk_b_cab: 'Entrada de aire inferior (cabina)',
    f_intk_b_chs: 'Entrada de aire inferior (chasis)',
    f_inlay_cab: 'Moldura frontal (cabina)',
    f_inlay_chs: 'Moldura frontal (chasis)',
    f_light_chs: 'Faros (chasis)',
    f_light_top: 'Luces superiores',
    f_light_mid: 'Luces centrales',
    f_light_bmp: 'Luces del parachoques',
    f_turn_light: 'Intermitentes delanteros',
    hl_guard: 'Protector de faros',
    f_logo: 'Logo frontal',
    f_chs_logo: 'Logo frontal (chasis)',
    f_badge: 'Emblema frontal',
    f_fender: 'Guardabarros delantero',
    f_fender_cab: 'Guardabarros delantero (cabina)',
    f_fender_chs: 'Guardabarros delantero (chasis)',
    f_fendr_chs: 'Guardabarros delantero (chasis)',
    f_mudflap: 'Faldón delantero',
    f_wnd_frame: 'Marco del parabrisas',
    f_cab_trim: 'Moldura de cabina',
    f_equip: 'Equipamiento frontal',
    frntglss_mid: 'Cristal frontal',
    mirror: 'Espejos',
    f_mirror: 'Espejo frontal',
    s_mirror: 'Espejo lateral',
    mir_guard: 'Protector de espejos',
    sideskirt: 'Faldones laterales',
    sideskrt_bar: 'Barras de faldones',
    s_panel: 'Panel lateral',
    s_strip: 'Franja lateral',
    s_badge: 'Emblema lateral',
    s_guard: 'Protector lateral',
    s_equip: 'Equipamiento lateral',
    s_reflector: 'Reflectores laterales',
    s_deflector: 'Deflectores laterales',
    doorhndl: 'Manijas de puerta',
    doorstep: 'Estribo',
    cab_doorstep: 'Estribo de cabina',
    cab_door: 'Puerta',
    flag_l: 'Bandera izquierda',
    flag_r: 'Bandera derecha',
    r_deflector: 'Deflector de techo',
    cor_def: 'Deflector de esquina',
    beacon: 'Baliza',
    sunshld: 'Visera',
    sunshield: 'Visera',
    r_light: 'Luces de techo',
    l_horn: 'Bocina izquierda',
    r_horn: 'Bocina derecha',
    c_badge: 'Emblema de cabina',
    r_bumper: 'Parachoques trasero',
    r_fender: 'Guardabarros trasero',
    r_fendr_top: 'Guardabarros trasero (superior)',
    r_mudflap: 'Faldón trasero',
    r_chs_cover: 'Cubierta trasera de chasis',
    trlr_cables: 'Cables de remolque',
    exhaust_l: 'Escape izquierdo',
    exhaust_r: 'Escape derecho',
    exhaust_m: 'Escape',
    tank: 'Depósito',
    air_tank: 'Depósito de aire',
    filter: 'Filtro',
    badge: 'Emblema',
    badge_a: 'Emblema A',
    badge_b: 'Emblema B',
    badge_c: 'Emblema C',
    decals: 'Calcomanías',
    p_decal: 'Calcomanía',
    b_detector: 'Detector',
    drv_plate: 'Placa del conductor',
    codrv_plate: 'Placa del copiloto',
    codrv_seat: 'Asiento del copiloto',
    l_pillow: 'Almohada',
    set_lglass: 'Cristal lateral',
    rear_window: 'Ventana trasera',
    windowtrim: 'Moldura de ventana',
    doortrim: 'Moldura de puerta',
    intlight_bck: 'Luz interior trasera',
    intlight_bgr: 'Luz interior',
  }),
);

/** @type {[RegExp, string][]} */
const RULES = [
  [/^(f_mirror|s_mirror|mirror|mir_)/, 'mirrors'],
  [/^(f_|b_grill|hl_guard|frntglss|b_detector)/, 'front'],
  [
    /^(s_|sideskirt|sideskrt|door|cab_door|flag_|windowtrim|set_lglass|cab_doorstep|doorstep)/,
    'sides',
  ],
  [/^(r_deflector|cor_def|beacon|sunshld|sunshield|r_light|l_horn|r_horn|c_)/, 'roof'],
  [/^(r_|trlr_|exhaust|tank|air_tank|filter|badge|decals|p_decal|rear_window)/, 'rear'],
];

/** @param {string} slot @returns {string} */
export function categoryOf(slot) {
  for (const [re, id] of RULES) if (re.test(slot)) return id;
  return 'other';
}

/** @param {string} slot @returns {string} */
export function slotLabel(slot) {
  const towed = /^trailer_(?:(\d+)_)?/.exec(slot);
  if (towed) {
    const which = towed[1] ? `Remolque ${towed[1]}` : 'Remolque';
    return `${which} · ${slotLabel(slot.slice(towed[0].length))}`;
  }
  return LABELS.get(slot) ?? slot.replace(/_/g, ' ');
}

/**
 * Mount points split into non-empty tabs, in tab order, each with its mount points sorted by name.
 * @param {string[]} slots
 * @returns {{ category: Category, slots: string[] }[]}
 */
export function groupSlots(slots) {
  return CATEGORIES.map((category) => ({
    category,
    slots: slots
      .filter((s) => categoryOf(s) === category.id)
      .sort((a, b) => slotLabel(a).localeCompare(slotLabel(b), 'es')),
  })).filter((g) => g.slots.length);
}
