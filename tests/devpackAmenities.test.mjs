// Project amenities follow the language switch (owner 2026-12-06) — lib/devpack/amenities.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { amenityLabel, amenityLabels } from '../lib/devpack/amenities.js';

test('common amenities in English and Portuguese; Spanish stays as typed', () => {
  assert.equal(amenityLabel('Piscina', 'en'), 'Swimming pool');
  assert.equal(amenityLabel('Sala de fumadores', 'en'), 'Smoking room');
  assert.equal(amenityLabel('Conserjería', 'en'), 'Concierge');
  assert.equal(amenityLabel('conserjeria', 'en'), 'Concierge');      // no accent, lower case
  assert.equal(amenityLabel('Seguridad 24h', 'en'), '24-hour security'); // spacing
  assert.equal(amenityLabel('Gimnasio', 'pt'), 'Academia');
  assert.equal(amenityLabel('Gimnasio', 'es'), 'Gimnasio');
  assert.equal(amenityLabel('Helipuerto', 'en'), 'Helipuerto');      // unknown → as typed
});

test('the list drops duplicates that only differ in case', () => {
  assert.deepEqual(amenityLabels(['Gimnasio', 'gimnasio', 'Cava'], 'en'), ['Gym', 'Wine cellar']);
  assert.deepEqual(amenityLabels(null, 'en'), []);
});

test('every amenity in the sandbox projects (2026-12-06) has an English name', () => {
  const seen = ['Piscina', 'Gimnasio', 'Quincho', 'Terraza en la azotea', 'Cowork', 'Estacionamiento', 'Sauna', 'Parque infantil', 'Seguridad 24 h', 'Áreas verdes', 'Salón multiuso', 'Ascensor', 'Estacionamiento cubierto', 'Spa', 'Generador', 'Sala multimedia', 'Cancha deportiva', 'Área para mascotas', 'Conserjería', 'Salón de fiestas', 'Lavandería', 'Lobby', 'Supermercado', 'Restaurante', 'Sala de fumadores', 'Cava', 'Jacuzzi', 'Bar', 'Cine', 'Centro comercial', 'Solárium', 'Sala de juegos'];
  const same = new Set(['Sauna', 'Spa', 'Lobby', 'Bar']);   // the same word in English
  for (const a of seen) if (!same.has(a)) assert.notEqual(amenityLabel(a, 'en'), a, a);
});

test('the project page uses it, and its description has the Translate button', () => {
  const s = fs.readFileSync(new URL('../components/devpack/ProjectDetail.js', import.meta.url), 'utf8');
  assert.match(s, /amenityLabels\(p\.amenities, lang\)/);
  assert.match(s, /<ListingDescription projectId=\{p\.id\}/);
  const r = fs.readFileSync(new URL('../app/api/translate/route.js', import.meta.url), 'utf8');
  assert.match(r, /getLiveProjectById\(project\)/);
});
