// Project amenities in the visitor's language (owner 2026-12-06). Developers type amenities in
// Spanish (free text); the common ones get English + Portuguese here (instant, no AI call). Matching
// ignores case, accents and spacing ("gimnasio" = "Gimnasio", "Seguridad 24h" = "Seguridad 24 h").
// Anything not in the list stays as typed.
const RAW = [
  // [Spanish, English, Portuguese]
  ['Piscina', 'Swimming pool', 'Piscina'],
  ['Piscina climatizada', 'Heated pool', 'Piscina aquecida'],
  ['Piscina infantil', "Children's pool", 'Piscina infantil'],
  ['Gimnasio', 'Gym', 'Academia'],
  ['Quincho', 'Barbecue area (quincho)', 'Área de churrasco (quincho)'],
  ['Parrilla', 'Barbecue grill', 'Churrasqueira'],
  ['Parrillero', 'Barbecue area', 'Área de churrasco'],
  ['Terraza en la azotea', 'Rooftop terrace', 'Terraço na cobertura'],
  ['Terraza', 'Terrace', 'Terraço'],
  ['Rooftop', 'Rooftop', 'Rooftop'],
  ['Cowork', 'Coworking space', 'Coworking'],
  ['Coworking', 'Coworking space', 'Coworking'],
  ['Estacionamiento', 'Parking', 'Estacionamento'],
  ['Estacionamiento cubierto', 'Covered parking', 'Estacionamento coberto'],
  ['Estacionamiento para visitas', 'Visitor parking', 'Estacionamento para visitantes'],
  ['Cochera', 'Garage', 'Garagem'],
  ['Sauna', 'Sauna', 'Sauna'],
  ['Parque infantil', "Children's playground", 'Parquinho'],
  ['Área de juegos infantiles', "Children's playground", 'Parquinho'],
  ['Seguridad 24 h', '24-hour security', 'Segurança 24 h'],
  ['Seguridad', 'Security', 'Segurança'],
  ['Vigilancia 24 h', '24-hour security', 'Vigilância 24 h'],
  ['Circuito cerrado', 'CCTV', 'Circuito fechado de TV'],
  ['Áreas verdes', 'Green areas', 'Áreas verdes'],
  ['Jardín', 'Garden', 'Jardim'],
  ['Salón multiuso', 'Multipurpose room', 'Salão multiuso'],
  ['Salón de usos múltiples', 'Multipurpose room', 'Salão multiuso'],
  ['Salón de fiestas', 'Party room', 'Salão de festas'],
  ['Salón de eventos', 'Event room', 'Salão de eventos'],
  ['Ascensor', 'Elevator', 'Elevador'],
  ['Spa', 'Spa', 'Spa'],
  ['Generador', 'Backup generator', 'Gerador'],
  ['Grupo electrógeno', 'Backup generator', 'Gerador'],
  ['Sala multimedia', 'Media room', 'Sala multimídia'],
  ['Cine', 'Cinema room', 'Cinema'],
  ['Sala de cine', 'Cinema room', 'Sala de cinema'],
  ['Cancha deportiva', 'Sports court', 'Quadra esportiva'],
  ['Cancha de tenis', 'Tennis court', 'Quadra de tênis'],
  ['Cancha de pádel', 'Padel court', 'Quadra de padel'],
  ['Cancha de fútbol', 'Football pitch', 'Campo de futebol'],
  ['Área para mascotas', 'Pet area', 'Área pet'],
  ['Pet friendly', 'Pet friendly', 'Pet friendly'],
  ['Conserjería', 'Concierge', 'Portaria'],
  ['Portería', 'Front desk', 'Portaria'],
  ['Lavandería', 'Laundry room', 'Lavanderia'],
  ['Lobby', 'Lobby', 'Lobby'],
  ['Recepción', 'Reception', 'Recepção'],
  ['Supermercado', 'Supermarket', 'Supermercado'],
  ['Restaurante', 'Restaurant', 'Restaurante'],
  ['Centro comercial', 'Shopping centre', 'Shopping'],
  ['Locales comerciales', 'Shops', 'Lojas'],
  ['Sala de fumadores', 'Smoking room', 'Sala de fumantes'],
  ['Cava', 'Wine cellar', 'Adega'],
  ['Bodega', 'Storage room', 'Depósito'],
  ['Baulera', 'Storage unit', 'Depósito'],
  ['Jacuzzi', 'Hot tub', 'Jacuzzi'],
  ['Hidromasaje', 'Hot tub', 'Hidromassagem'],
  ['Bar', 'Bar', 'Bar'],
  ['Solárium', 'Sun deck', 'Solário'],
  ['Deck', 'Deck', 'Deck'],
  ['Sala de juegos', 'Games room', 'Sala de jogos'],
  ['Sala de reuniones', 'Meeting room', 'Sala de reuniões'],
  ['Business center', 'Business centre', 'Business center'],
  ['Bicicletero', 'Bike storage', 'Bicicletário'],
  ['Estacionamiento de bicicletas', 'Bike parking', 'Bicicletário'],
  ['Carga para autos eléctricos', 'EV charging', 'Carregador para carros elétricos'],
  ['Paneles solares', 'Solar panels', 'Painéis solares'],
  ['Aire acondicionado', 'Air conditioning', 'Ar-condicionado'],
  ['Calefacción', 'Heating', 'Aquecimento'],
  ['Balcón', 'Balcony', 'Varanda'],
  ['Amoblado', 'Furnished', 'Mobiliado'],
  ['Amueblado', 'Furnished', 'Mobiliado'],
  ['Pista de running', 'Running track', 'Pista de corrida'],
  ['Pista de trote', 'Jogging track', 'Pista de corrida'],
  ['Yoga', 'Yoga room', 'Sala de yoga'],
  ['Sala de yoga', 'Yoga room', 'Sala de yoga'],
  ['Kids club', "Kids' club", 'Espaço kids'],
  ['Club house', 'Clubhouse', 'Clubhouse'],
  ['Laguna', 'Lagoon', 'Lagoa'],
  ['Muelle', 'Pier', 'Píer'],
  ['Vista al río', 'River view', 'Vista para o rio'],
  ['Vista al mar', 'Sea view', 'Vista para o mar'],
  ['Wifi en áreas comunes', 'Wi-Fi in common areas', 'Wi-Fi nas áreas comuns'],
  ['Acceso controlado', 'Controlled access', 'Acesso controlado'],
  ['Accesibilidad', 'Wheelchair access', 'Acessibilidade'],
];

const key = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, '').replace(/[.\-_]/g, '');
const MAP = new Map(RAW.map(([es, en, pt]) => [key(es), { es, en, pt }]));

// One amenity in `lang` ('es' | 'en' | 'pt'); unknown ones come back as typed.
export function amenityLabel(a, lang = 'es') {
  const hit = MAP.get(key(a));
  if (!hit) return String(a || '').trim();
  return lang === 'en' ? hit.en : lang === 'pt' ? hit.pt : String(a).trim();
}

// The list in `lang`, without duplicates ("Gimnasio" + "gimnasio" → one "Gym").
export function amenityLabels(list, lang = 'es') {
  const seen = new Set();
  const out = [];
  for (const a of Array.isArray(list) ? list : []) {
    const label = amenityLabel(a, lang);
    const k = key(label);
    if (!label || seen.has(k)) continue;
    seen.add(k);
    out.push(label);
  }
  return out;
}

export const AMENITY_COUNT = MAP.size;
