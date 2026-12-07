'use client';
// The project wizard's location step — the same address picker as the sell wizard
// (components/SellFlow.js step 2): one address field with Google Places (AddressAutocomplete) that
// fills the city, the neighbourhood and the map position; the neighbourhood and city stay editable
// (Google often has no barrio for a street address: the developer types it, and the pin is looked
// up again for what they typed — lib/pinLocate.js / components/pinGeocode.js); the pin is always
// adjustable on the map (PinPickerModal, with the "far from the city" check). No lat/lng boxes.
// f fields: addressText, street, city, zone (= neighbourhood), lat, lng, pinSource.
// kind='zone': the same picker for the plan's sponsored zone (owner 2026-12-07: same as the project's).
import { useRef, useState } from 'react';
import { tr } from '@/lib/i18n';
import { COUNTRY } from '@/lib/country';
import AddressAutocomplete from '@/components/AddressAutocomplete';
import PinPickerModal from '@/components/PinPickerModal';
import { locatePin } from '@/components/pinGeocode';
import { changedFromGoogle, zoomFor } from '@/lib/pinLocate';
import { input, label } from '@/components/developer/DevUi';

// The words PinPickerModal shows (same as the sell wizard).
export const pinText = (lang, kind = 'project') => (kind === 'zone' ? {
  ...pinText(lang),
  pinHelp: tr(lang, 'Buscá el barrio o un lugar dentro de él, después mové el pin al centro de tu zona.', 'Search the neighbourhood or a place in it, then drag the pin to the middle of your zone.', 'Busque o bairro ou um local dentro dele, depois arraste o pin para o centro da sua zona.'),
  pinDragHint: tr(lang, 'Arrastrá el pin rojo a tu zona', 'Drag the red pin to your zone', 'Arraste o pin vermelho até sua zona'),
  pinFar: (city) => tr(lang, `El pin quedó lejos de ${city || 'la ciudad'}. ¿Seguro que tu zona está ahí?`, `The pin is far from ${city || 'the city'}. Are you sure your zone is there?`, `O pin está longe de ${city || 'a cidade'}. Tem certeza de que sua zona está aí?`),
} : {
  pinTitle: tr(lang, 'Confirmá la ubicación', 'Confirm the location', 'Confirme a localização'),
  pinHelp: tr(lang, 'Buscá la dirección o un lugar cercano, después mové el pin hasta el proyecto o tocá el mapa donde está.', 'Search the address or a place nearby, then drag the pin to the project or tap the map where it is.', 'Busque o endereço ou um local próximo, depois arraste o pin até o projeto ou toque no mapa onde ele está.'),
  pinSearchPh: tr(lang, 'Buscá una dirección o un lugar', 'Search an address or place', 'Buscar endereço ou local'),
  pinDragHint: tr(lang, 'Arrastrá el pin rojo hasta el proyecto', 'Drag the red pin onto the project', 'Arraste o pin vermelho até o projeto'),
  pinConfirm: tr(lang, 'Confirmar ubicación', 'Confirm location', 'Confirmar localização'),
  pinCancel: tr(lang, 'Cancelar', 'Cancel', 'Cancelar'),
  pinMapError: tr(lang, 'No pudimos cargar el mapa. Probá de nuevo en un momento.', "We couldn't load the map. Try again in a moment.", 'Não foi possível carregar o mapa. Tente novamente em instantes.'),
  pinFar: (city) => tr(lang, `El pin quedó lejos de ${city || 'la ciudad'}. ¿Seguro que el proyecto está ahí?`, `The pin is far from ${city || 'the city'}. Are you sure the project is there?`, `O pin está longe de ${city || 'a cidade'}. Tem certeza de que o projeto está aí?`),
});

export default function LocationStep({ lang, f, setF, errors = [], kind = 'project' }) {
  const t = pinText(lang, kind);
  const Z = kind === 'zone';
  const w = {
    addr: Z ? tr(lang, 'Buscá el barrio o una dirección dentro de tu zona', 'Search the neighbourhood or an address in your zone', 'Busque o bairro ou um endereço na sua zona') : tr(lang, 'Dirección del proyecto', 'Project address', 'Endereço do projeto'),
    ph: Z ? tr(lang, 'Ej.: Villa Morra, Asunción', 'e.g. Villa Morra, Asunción', 'ex.: Villa Morra, Asunción') : tr(lang, 'Ej.: Mcal. López 1234, Asunción', 'e.g. Mcal. López 1234, Asunción', 'ex.: Mcal. López 1234, Asunción'),
    hint: Z ? tr(lang, 'Elegí una opción de la lista de Google. Después revisá el barrio y la ciudad: el barrio es tu zona patrocinada.', 'Pick an option from the Google list. Then check the neighbourhood and city: the neighbourhood is your sponsored zone.', 'Escolha uma opção da lista do Google. Depois confira o bairro e a cidade: o bairro é sua zona patrocinada.') : tr(lang, 'Escribí la calle y el número (o el nombre del lugar) y elegí la dirección de la lista.', 'Type the street and number (or the name of the place) and pick the address from the list.', 'Digite a rua e o número (ou o nome do local) e escolha o endereço na lista.'),
    approx: Z ? tr(lang, 'No encontramos ese barrio en esa ciudad. Marcá tu zona en el mapa.', "We couldn't find that neighbourhood in that city. Mark your zone on the map.", 'Não encontramos esse bairro nessa cidade. Marque sua zona no mapa.') : tr(lang, 'No encontramos la dirección exacta en esa ciudad. Marcá el proyecto en el mapa.', "We couldn't find the exact address in that city. Mark the project on the map.", 'Não encontramos o endereço exato nessa cidade. Marque o projeto no mapa.'),
    check: Z ? tr(lang, 'Revisá que el pin quede en tu zona.', 'Check that the pin is in your zone.', 'Verifique se o pin está na sua zona.') : tr(lang, 'Revisá que el pin quede justo en el proyecto.', 'Check that the pin is right on the project.', 'Verifique se o pin está exatamente no projeto.'),
    needPin: Z ? tr(lang, 'Marcá tu zona en el mapa (dentro del país).', 'Mark your zone on the map (inside the country).', 'Marque sua zona no mapa (dentro do país).') : tr(lang, 'Marcá el proyecto en el mapa (dentro del país).', 'Mark the project on the map (inside the country).', 'Marque o projeto no mapa (dentro do país).'),
  };
  // geo = what Google gave for the picked address (or the saved project): changing the
  // neighbourhood / city back to it puts its pin back without asking Google again
  const [geo, setGeo] = useState(() => (f.lat !== '' && f.lat != null ? { neighborhood: f.zone, city: f.city, lat: f.lat, lng: f.lng, source: f.pinSource || 'google' } : null));
  const [pinBusy, setPinBusy] = useState(false);
  const [picker, setPicker] = useState(null);   // { start, zoom, expected } while the map is open
  const locDirty = useRef(false);
  const fallbackCenter = () => ({ lat: (COUNTRY.bounds.latMin + COUNTRY.bounds.latMax) / 2, lng: (COUNTRY.bounds.lngMin + COUNTRY.bounds.lngMax) / 2 });
  const openPicker = (start, level) => setPicker({ start, zoom: zoomFor(level), expected: level === 'area' || level === 'city' ? start : null });

  // The neighbourhood or city was changed by hand → find the pin again (exact street in that
  // city → used; else the map opens at the best guess and the developer places it).
  const relocate = async () => {
    if (!locDirty.current) return;
    locDirty.current = false;
    const vals = f;
    if (!vals.city) return;
    if (geo && geo.lat !== '' && geo.lat != null && !changedFromGoogle(geo, { neighborhood: vals.zone, city: vals.city })) { setF((x) => ({ ...x, lat: geo.lat, lng: geo.lng, pinSource: geo.source || 'google' })); return; }
    setPinBusy(true);
    const hit = await locatePin({ street: vals.street, neighborhood: vals.zone, city: vals.city }).catch(() => null);
    setPinBusy(false);
    if (hit?.exact) { setF((x) => ({ ...x, lat: hit.lat, lng: hit.lng, pinSource: 'google' })); return; }
    const start = hit ? { lat: hit.lat, lng: hit.lng } : (vals.lat !== '' ? { lat: Number(vals.lat), lng: Number(vals.lng) } : fallbackCenter());
    setF((x) => ({ ...x, lat: start.lat, lng: start.lng, pinSource: 'approx' }));
    openPicker(start, hit ? hit.level : vals.lat !== '' ? 'area' : 'country');
  };
  const setLoc = (k) => (e) => { locDirty.current = true; const v = e.target.value; setF((s) => ({ ...s, [k]: v })); };
  const bad = (k) => errors.includes(k);

  return (
    <div>
      <label className={label}>{w.addr}</label>
      <AddressAutocomplete value={f.addressText}
        onChange={(v) => setF((s) => ({ ...s, addressText: v, lat: '', lng: '' }))}
        onSelect={({ neighborhood, city, street, lat, lng }) => { locDirty.current = false; setPicker(null); setGeo({ neighborhood, city, lat: lat ?? '', lng: lng ?? '', source: 'google' }); setF((s) => ({ ...s, zone: neighborhood, city, street: street || '', lat: lat ?? '', lng: lng ?? '', pinSource: lat != null ? 'google' : '' })); }}
        placeholder={w.ph}
        className={`${input} ${bad('address') ? 'border-[#8a2c22]' : ''}`} />
      <p className="text-[12px] text-ink/50 mt-1.5">{w.hint}</p>
      {bad('address') && <p className="mt-1.5 text-[13px] font-medium text-[#8a2c22]">{tr(lang, 'Elegí una dirección de la lista.', 'Pick an address from the list.', 'Escolha um endereço da lista.')}</p>}

      {(f.city || f.zone) ? (
        <>
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label className={label}>{tr(lang, 'Barrio', 'Neighbourhood', 'Bairro')}</label>
              <input value={f.zone} onChange={setLoc('zone')} onBlur={relocate} placeholder={tr(lang, 'Ej.: Villa Morra', 'e.g. Villa Morra', 'ex.: Villa Morra')} className={`${input} ${bad('zone') ? 'border-[#8a2c22]' : ''}`} data-testid="project-zone" />
              {bad('zone') && <p className="mt-1 text-[12px] font-medium text-[#8a2c22]">{tr(lang, 'Google no encontró el barrio: escribilo.', "Google didn't find the neighbourhood: type it.", 'O Google não encontrou o bairro: digite-o.')}</p>}
            </div>
            <div><label className={label}>{tr(lang, 'Ciudad', 'City', 'Cidade')}</label>
              <input value={f.city} onChange={setLoc('city')} onBlur={relocate} className={input} data-testid="project-city" />
            </div>
          </div>
          <div className="mt-3 text-[13px]" data-testid="project-pin-status">
            {pinBusy ? <span className="text-ink/55">{tr(lang, 'Buscando la ubicación…', 'Finding the location…', 'Localizando…')}</span>
              : f.pinSource === 'approx' ? (
                <div className="rounded-input border border-[#e7cf9f] bg-[#f6ead2] px-4 py-3">
                  <p className="font-medium text-[#7a5413]">{w.approx}</p>
                  <button type="button" onClick={() => openPicker({ lat: Number(f.lat), lng: Number(f.lng) }, 'area')} className="mt-2 font-bold underline">{tr(lang, 'Marcar en el mapa', 'Mark on the map', 'Marcar no mapa')}</button>
                </div>
              ) : f.lat !== '' && f.lat != null ? (
                <div className="rounded-input border border-ink/15 bg-card px-4 py-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                  <p className="text-ink/70">{f.pinSource === 'owner' ? tr(lang, 'Ubicación marcada en el mapa.', 'Location marked on the map.', 'Localização marcada no mapa.') : w.check}</p>
                  <button type="button" onClick={() => openPicker({ lat: Number(f.lat), lng: Number(f.lng) }, 'street')} className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-pill border border-ink font-semibold text-ink hover:bg-ink/5">
                    <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="#E53935"><path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" /></svg>
                    {tr(lang, 'Ajustar en el mapa', 'Adjust on the map', 'Ajustar no mapa')}
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => { const s = fallbackCenter(); openPicker(s, 'country'); }} className="font-bold underline">{tr(lang, 'Marcar en el mapa', 'Mark on the map', 'Marcar no mapa')}</button>
              )}
            {bad('location') && !pinBusy && <p className="mt-1.5 font-medium text-[#8a2c22]">{w.needPin}</p>}
          </div>
          <PinPickerModal open={!!picker} start={picker?.start} zoom={picker?.zoom} expected={picker?.expected} city={f.city} t={t}
            onClose={() => setPicker(null)}
            onConfirm={(p) => { setPicker(null); if (p) setF((x) => ({ ...x, lat: p.lat, lng: p.lng, pinSource: 'owner' })); }} />
        </>
      ) : null}
    </div>
  );
}
