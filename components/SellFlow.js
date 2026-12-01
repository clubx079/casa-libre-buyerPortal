'use client';
// Sell flow — a 5-step popup wizard that a logged-out visitor completes end to end
// WITHOUT leaving the popup:
//   1) Operation (sell / rent)
//   2) Seller (owner/agent) + name + EMAIL + WhatsApp number (shown to buyers)
//   3) Location (address) + property type
//   4) Details (price, area, description, photos)
//   -> we confirm the account (Google, or a code by email or WhatsApp verified inline: the account is
//      created + they're logged in on the spot — no password screen)
//   5) Confirm: a short summary + "I confirm my details are correct and I agree to the Listing Agreement" + optional
//      visibility plan -> Publish (then Stripe, or the saved card, for a plan)
// The listing is posted from step 5; we never route to /publicar. A LOGGED-IN user
// gets the same wizard, minus the parts we already know: their name and email are
// taken from the session and the confirmation step is skipped entirely.
import { typeOptions, normalizeTypeKey, areaRange } from '@/lib/propertyTypeOptions';
import { prepPhotos } from '@/lib/photoPrep';
import { createContext, useContext, useState, useCallback, useRef, useEffect, Fragment } from 'react';
import { useRouter } from 'next/navigation';
import WaDeliveryNote from './WaDeliveryNote';
import { useLang } from '@/lib/useLang';
import { tr, localeFor } from '@/lib/i18n';
import { useAuth } from '@/components/AuthProvider';
import { track } from '@/lib/analytics';
import { hasRooms, cleanStreet } from '@/lib/listingInput';
import { parsePrice, priceShown, nextPriceInput } from '@/lib/priceInput';
import AddressAutocomplete from '@/components/AddressAutocomplete';
import PinPickerModal from '@/components/PinPickerModal';
import { locatePin } from '@/components/pinGeocode';
import { changedFromGoogle, zoomFor } from '@/lib/pinLocate';
import HighlightModal from '@/components/HighlightModal';
import ListingPaymentModal from '@/components/ListingPaymentModal';
import ShareSheet from '@/components/ShareSheet';
import StrikePrice from '@/components/StrikePrice';
import { appendDeviceSignals, deviceId, deviceFingerprint } from '@/lib/deviceSignals';
import RecommendedTag from '@/components/RecommendedTag';
import PlanBox from '@/components/PlanBox';
import { VerifiedIcon } from '@/components/VerifiedTag';
import { savePendingSell, loadPendingSell, clearPendingSell, saveProgressPhotos, loadProgressPhotos, clearProgressPhotos } from '@/lib/pendingSell';
import { cleanDraftData, draftReady } from '@/lib/drafts';
import { isSellLinkClick } from '@/lib/sellLink';
import { COUNTRY } from '@/lib/country';

const SellFlowContext = createContext({ openSell: () => {} });
export const useSellFlow = () => useContext(SellFlowContext);

const DICT = {
  es: {
    steps: ['Operación', 'Vendedor', 'Ubicación', 'Detalles', 'Confirmar'],
    q1: '¿Qué querés hacer?', sell: 'Vender', rent: 'Alquilar',
    q2: '¿Sos el propietario o un agente?', owner: 'Propietario', agent: 'Agente',
    name: 'Tu nombre', namePh: 'Ana Giménez', email: 'Tu correo electrónico', emailPh: 'ana@correo.com',
    termsPre: 'Acepto los ', termsLink: 'Términos y Condiciones', termsMid: ' y la ', privacyLink: 'Política de Privacidad', errTerms: 'Para continuar, aceptá los Términos y Condiciones.',
    q3: '¿Dónde está la propiedad?', addrPh: 'Ej.: Mcal. López 1234, Asunción', addrHint: 'Escribí la calle y el número, y elegí la dirección de la lista.',
    barrio: 'Barrio', ciudad: 'Ciudad',
    barrioPh: 'Ej.: Villa Morra', errBarrio: 'Escribí el barrio',
    errStreet: 'Empezá a escribir con la calle y el número (ej.: Mcal. López 1234) y elegí la dirección de la lista.',
    pinLocating: 'Buscando la ubicación…',
    pinApprox: 'No encontramos la dirección exacta en esa ciudad. Marcá tu propiedad en el mapa.',
    pinOpen: 'Marcar en el mapa', pinAdjust: 'Ajustar en el mapa', pinOk: 'Ubicación marcada en el mapa.',
    pinTitle: 'Confirmá la ubicación', pinHelp: 'Buscá la dirección o un lugar cercano, después mové el pin hasta tu propiedad o tocá el mapa donde está.', pinSearchPh: 'Buscá una dirección o un lugar', pinDragHint: 'Arrastrá el pin rojo hasta tu propiedad', pinCheck: 'Revisá que el pin quede justo en tu propiedad.',
    pinConfirm: 'Confirmar ubicación', pinCancel: 'Cancelar', pinMapError: 'No pudimos cargar el mapa. Probá de nuevo en un momento.',
    pinFar: (city) => `El pin quedó lejos de ${city || 'la ciudad'}. ¿Seguro que la propiedad está ahí?`,
    beds: 'Dormitorios', baths: 'Baños',
    verifyTitle: 'Confirmá tu cuenta', verifySub: (e) => `Para publicar, continuá con Google o te enviamos un código de 6 dígitos a ${e} o por WhatsApp.`, sendCode: 'Enviar código',
    sendByEmail: 'Enviar código por email', sendByWa: 'Enviar código por WhatsApp',
    waOtpSub: (p) => `Ingresá el código que enviamos por WhatsApp al ${p}.`, waTest: (c) => `Modo de prueba (no se envía WhatsApp): el código es ${c}`,
    saveEdit: 'Guardar cambios', savingEdit: 'Guardando…', saveVerified: 'Guardar y verificar por US$5', saveHome: 'Guardar y poner en la portada por US$20',
    activePlan: (home, d) => `${home ? 'En la portada' : 'Verificada'} hasta el ${d}.`, editedTitle: '¡Cambios guardados!',
    editedLive: 'Tu propiedad ya muestra los cambios.', editedChecking: 'Estamos revisando las fotos nuevas. Vuelve a estar visible apenas terminemos, en unos minutos.',
    editedDup: 'Quedó igual a otra de tus publicaciones, así que la revisamos antes de mostrarla. Te avisamos por email.',
    editLock: { checking: 'Todavía estamos revisando sus fotos. Probá de nuevo en unos minutos.', taken_down: 'Esta publicación no está visible por una revisión de nuestro equipo. Escribinos para cambiarla.', held_duplicate: 'Esta publicación está en revisión. Escribinos para cambiarla.', payment_pending: 'Primero completá el pago de esta publicación.', locked: 'Esta publicación no se puede editar.' },
    errEditLoad: 'No pudimos abrir la publicación. Intentá de nuevo.', errPhotosMin: 'Agregá al menos una foto',
    waCheckTitle: 'Confirmá tu WhatsApp', waCheckSub: (p) => `Los compradores te van a escribir al ${p}. Para que les llegue bien, te enviamos un código de 6 dígitos por WhatsApp a ese número.`,
    waCheckSend: 'Enviar código por WhatsApp', waCheckCode: (p) => `Ingresá el código que enviamos por WhatsApp al ${p}.`, waCheckChange: 'Cambiar el número',
    errWaCheck: 'No se pudo enviar el código. Revisá el número e intentá de nuevo.', errWaCode: 'El código no es correcto.', errWaExpired: 'El código venció. Pedí uno nuevo.',
    errWaSend: 'No se pudo enviar el código por WhatsApp. Probá por email.', errWaNotLinked: 'Ese WhatsApp todavía no está vinculado a la cuenta de este email. Usá el código por email.',
    fWa: 'Tu WhatsApp (para compradores)',
    otpTitle: 'Código de confirmación enviado', otpSub: (e) => `Ingresá el código que enviamos a ${e} para verificar tu correo.`,
    codePh: 'Código de 6 dígitos', verify: 'Verificar', verifying: 'Verificando…', resend: 'Reenviar código', resent: 'Código reenviado',
    haveAccount: 'Ya existe una cuenta', existsSub: (e) => `${e} ya tiene una cuenta en Casa Libre. Ingresá con Google o te enviamos un código de 6 dígitos por email o WhatsApp.`, haveAccountSub: (e) => `Te enviamos un código a ${e}. Ingresalo para continuar.`, googleBtn: 'Continuar con Google', orText: 'o', login: 'Ingresar', errGeneric: 'Algo salió mal. Intentá de nuevo.', doneDash: 'Ir a mi panel',
    d4Title: 'Detalles de la propiedad', d4Sub: 'Completá los datos de tu propiedad.',
    cTitle: 'Confirmá los datos', cSub: 'Revisá tu propiedad antes de publicarla.', cCheck: 'Confirmo que mis datos son correctos y acepto el', cAgree: 'Acuerdo de publicación', errConfirm: 'Confirmá que los datos son correctos para publicar.',
    cOp: 'Operación', cAddr: 'Dirección', cPhone: 'WhatsApp', cContact: 'Contacto', cPhotos: (n) => `${n} foto${n === 1 ? '' : 's'}`,
    fType: 'Tipo de propiedad', typePh: 'Seleccioná el tipo', types: typeOptions('es'),
    fPrice: (m) => (m === 'venta' ? 'Precio' : 'Alquiler mensual'), fPricePh: (m) => (m === 'venta' ? '145,000' : '4,500,000'),
    fArea: 'Superficie (m²)', fDesc: 'Descripción', fDescPh: 'Depto luminoso con balcón, a 2 cuadras del Shopping del Sol…',
    fPhone: 'WhatsApp / teléfono (para compradores)', fPhonePh: '0981 123 456',
    fPhotos: 'Arrastrá o elegí tus fotos', fPhotosSub: 'mín. 1 foto · JPG o PNG', photosChosen: (n) => `${n} foto${n === 1 ? '' : 's'} seleccionada${n === 1 ? '' : 's'}`,
    publishBtn: 'Publicar gratis', publishing: 'Publicando…',
    // Paid listings (lib/paidListings.js): past the free ones of the month.
    paidNote: (n) => `Ya usaste tus ${n} publicaciones gratis de este mes. Esta cuesta:`, paidLive: (d) => `publicada ${d} días`, publishPaid: (p, pl) => `Publicar · ${p}${pl === 'home' ? ' + US$20' : pl === 'verified' ? ' + US$5' : ''}`,
    dupTitle: 'En revisión: puede ser una publicación repetida', dupSub: 'Tiene los mismos datos y fotos que otra de tus propiedades, así que no la publicamos. Te enviamos un email.',
    pendTitle: 'Tu publicación está guardada', pendSub: 'Falta el pago para publicarla. Podés pagarla desde Mis publicaciones.', payNow: 'Pagar y publicar',
    backToApp: 'Volver a la app',
    doneTitle: '¡Tu propiedad está publicada!', doneSub: 'Compartila y llegá a más compradores.', scanShare: 'Cuando se publique, compartila desde Mis publicaciones con el botón Compartir: te damos la imagen, el texto y un link para cada red.', doneView: 'Ver mi propiedad', doneBrowse: 'Ver propiedades',
    scanTitle: '¡Listo! Estamos revisando tus fotos', scanSub: 'Se publica en un momento. Seguila en Mis publicaciones.', scanView: 'Mis publicaciones',
    // Promotion plans (optional paid visibility at publish) — two boxes, pick one.
    planTitle: 'Sumá visibilidad',
    v5Title: 'Insignia Verificada en el marketplace', v5Price: 'US$5 · 30 días',
    v20Title: 'Mostrá tu propiedad en la portada con la insignia Verificada', v20Price: 'US$20 · 30 días',
    publishVerified: 'Publicar por US$5', publishHome: 'Publicar por US$20',
    usTitle: 'Sumá visibilidad a tu propiedad', usSub: 'Elegí un plan y destacá tu aviso por 30 días.',
    usVerify: 'Verificar · US$5', usHome: 'En la portada · US$20', payingMsg: 'Procesando pago…',
    hiDoneVerified: '¡Tu propiedad está verificada por 30 días!', hiDoneHome: '¡Tu propiedad está en la portada por 30 días!',
    next: 'Siguiente', back: '← Atrás', close: 'Cerrar', sending: 'Enviando…',
    errSeller: 'Elegí propietario o agente', errName: 'Ingresá tu nombre', errEmail: 'Ingresá un correo válido', errAddr: 'Elegí una dirección',
    errSendOtp: 'No se pudo enviar el código. Intentá de nuevo.', emailTaken: 'Este correo ya tiene una cuenta.', loginInstead: 'Iniciar sesión para continuar',
    errCode: 'Código inválido o vencido', errType: 'Seleccioná el tipo de propiedad', errPrice: 'Ingresá un precio válido',
    errPriceFloorSale: 'El precio de venta debe ser de al menos US$ 5.000', errPriceFloorRent: `El alquiler mensual debe ser de al menos ${COUNTRY.currencySymbol} ${COUNTRY.rentFloorLocal.toLocaleString('es-PY')}`,
    currencyPh: 'Moneda', errCurrency: 'Elegí la moneda', extraNote: 'Se publica en US$, convertido al cambio del día.',
    resumedNote: 'Seguimos donde lo dejaste.', startOver: 'Empezar de nuevo',
    errArea: 'Ingresá la superficie', errAreaRange: (max) => `La superficie debe estar entre 5 y ${max.toLocaleString('es-PY')} m²`, errPhone: 'Ingresá un teléfono válido', errPhotos: 'Agregá al menos una foto',
    errHeic: 'Una foto está en formato HEIC (iPhone) y este navegador no la puede convertir. Elegila como JPG (en el iPhone: Ajustes › Cámara › Formatos › Más compatible) o subila desde el celular.',
    errSubmit: 'No se pudo publicar. Intentá de nuevo.',
  },
  en: {
    steps: ['Operation', 'Seller', 'Location', 'Details', 'Confirm'],
    q1: 'What do you want to do?', sell: 'Sell', rent: 'Rent out',
    q2: 'Are you the owner or an agent?', owner: 'Owner', agent: 'Agent',
    name: 'Your name', namePh: 'Ana Giménez', email: 'Your email', emailPh: 'ana@email.com',
    termsPre: 'I agree to the ', termsLink: 'Terms of Service', termsMid: ' and the ', privacyLink: 'Privacy Policy', errTerms: 'To continue, please accept the Terms of Service.',
    q3: 'Where is the property?', addrPh: 'e.g. Mcal. López 1234, Asunción', addrHint: 'Type the street and number, and pick the address from the list.',
    barrio: 'Neighborhood', ciudad: 'City',
    barrioPh: 'e.g. Villa Morra', errBarrio: 'Enter the neighborhood',
    errStreet: 'Start typing with the street and number (e.g. Mcal. López 1234) and pick the address from the list.',
    pinLocating: 'Finding the location…',
    pinApprox: "We couldn't find the exact address in that city. Mark your property on the map.",
    pinOpen: 'Mark on the map', pinAdjust: 'Adjust on the map', pinOk: 'Location marked on the map.',
    pinTitle: 'Confirm the location', pinHelp: 'Search the address or a place nearby, then drag the pin to your property or tap the map where it is.', pinSearchPh: 'Search an address or place', pinDragHint: 'Drag the red pin onto your property', pinCheck: 'Check that the pin is right on your property.',
    pinConfirm: 'Confirm location', pinCancel: 'Cancel', pinMapError: "We couldn't load the map. Try again in a moment.",
    pinFar: (city) => `The pin is far from ${city || 'the city'}. Are you sure the property is there?`,
    beds: 'Bedrooms', baths: 'Bathrooms',
    verifyTitle: 'Confirm your account', verifySub: (e) => `To publish, continue with Google or we'll send a 6-digit code to ${e} or on WhatsApp.`, sendCode: 'Send code',
    sendByEmail: 'Send code by email', sendByWa: 'Send code on WhatsApp',
    waOtpSub: (p) => `Enter the code we sent on WhatsApp to ${p}.`, waTest: (c) => `Test mode (no WhatsApp is sent): the code is ${c}`,
    saveEdit: 'Save changes', savingEdit: 'Saving…', saveVerified: 'Save and verify for US$5', saveHome: 'Save and show on the home page for US$20',
    activePlan: (home, d) => `${home ? 'On the home page' : 'Verified'} until ${d}.`, editedTitle: 'Changes saved!',
    editedLive: 'Your listing now shows the changes.', editedChecking: "We're checking the new photos. It's visible again as soon as we finish, in a few minutes.",
    editedDup: "It's now the same as another of your listings, so we'll review it before showing it. We'll email you.",
    editLock: { checking: "We're still checking its photos. Try again in a few minutes.", taken_down: "This listing isn't visible because our team is reviewing it. Write to us to change it.", held_duplicate: 'This listing is under review. Write to us to change it.', payment_pending: 'Complete the payment for this listing first.', locked: "This listing can't be edited." },
    errEditLoad: "We couldn't open the listing. Try again.", errPhotosMin: 'Add at least one photo',
    waCheckTitle: 'Confirm your WhatsApp', waCheckSub: (p) => `Buyers will message you at ${p}. To make sure it reaches you, we'll send a 6-digit code on WhatsApp to that number.`,
    waCheckSend: 'Send code on WhatsApp', waCheckCode: (p) => `Enter the code we sent on WhatsApp to ${p}.`, waCheckChange: 'Change the number',
    errWaCheck: "Couldn't send the code. Check the number and try again.", errWaCode: "That code isn't right.", errWaExpired: 'The code expired. Ask for a new one.',
    errWaSend: 'Could not send the WhatsApp code. Try by email.', errWaNotLinked: "That WhatsApp isn't linked to this email's account yet. Use the email code.",
    fWa: 'Your WhatsApp (for buyers)',
    otpTitle: 'Confirmation code sent', otpSub: (e) => `Enter the code we emailed to ${e} to verify your email.`,
    codePh: '6-digit code', verify: 'Verify', verifying: 'Verifying…', resend: 'Resend code', resent: 'Code resent',
    haveAccount: 'Account already exists', existsSub: (e) => `${e} already has a Casa Libre account. Log in with Google or we'll send you a 6-digit code by email or WhatsApp.`, haveAccountSub: (e) => `We sent a code to ${e}. Enter it to continue.`, googleBtn: 'Continue with Google', orText: 'or', login: 'Log in', errGeneric: 'Something went wrong. Try again.', doneDash: 'Go to my dashboard',
    d4Title: 'Property details', d4Sub: 'Fill in your property\'s details.',
    cTitle: 'Confirm the details', cSub: 'Check your property before you publish it.', cCheck: 'I confirm my details are correct and I agree to the', cAgree: 'Listing Agreement', errConfirm: 'Please confirm your details are correct to publish.',
    cOp: 'Operation', cAddr: 'Address', cPhone: 'WhatsApp', cContact: 'Contact', cPhotos: (n) => `${n} photo${n === 1 ? '' : 's'}`,
    fType: 'Property type', typePh: 'Select the type', types: typeOptions('en'),
    fPrice: (m) => (m === 'venta' ? 'Price' : 'Monthly rent'), fPricePh: (m) => (m === 'venta' ? '145,000' : '4,500,000'),
    fArea: 'Area (m²)', fDesc: 'Description', fDescPh: 'Bright apartment with balcony, 2 blocks from Shopping del Sol…',
    fPhone: 'WhatsApp / phone (for buyers)', fPhonePh: '0981 123 456',
    fPhotos: 'Drag or choose your photos', fPhotosSub: 'min. 1 photo · JPG or PNG', photosChosen: (n) => `${n} photo${n === 1 ? '' : 's'} selected`,
    publishBtn: 'Publish for free', publishing: 'Publishing…',
    paidNote: (n) => `You've used your ${n} free listings this month. This one costs:`, paidLive: (d) => `live ${d} days`, publishPaid: (p, pl) => `Publish · ${p}${pl === 'home' ? ' + US$20' : pl === 'verified' ? ' + US$5' : ''}`,
    dupTitle: 'Under review: it might be a duplicate', dupSub: "It has the same details and photos as another of your listings, so we didn't publish it. We've emailed you.",
    pendTitle: 'Your listing is saved', pendSub: 'It needs the payment to go live. You can pay from My listings.', payNow: 'Pay and publish',
    backToApp: 'Back to the app',
    doneTitle: 'Your listing is live!', doneSub: 'Share it and reach more buyers.', scanShare: 'Once it is live, share it from My listings with the Share button: we give you the image, the text and a link for each network.', doneView: 'View my listing', doneBrowse: 'Browse listings',
    scanTitle: "Done! We're checking your photos", scanSub: 'It goes live in a moment. Follow it in My listings.', scanView: 'My listings',
    // Promotion plans (optional paid visibility at publish) — two boxes, pick one.
    planTitle: 'Add visibility',
    v5Title: 'Verified badge on marketplace', v5Price: 'US$5 · 30 days',
    v20Title: 'Display your property on the Home page with the Verified badge', v20Price: 'US$20 · 30 days',
    publishVerified: 'Publish for US$5', publishHome: 'Publish for US$20',
    usTitle: 'Add visibility to your listing', usSub: 'Pick a plan to feature your listing for 30 days.',
    usVerify: 'Verify · US$5', usHome: 'On the home page · US$20', payingMsg: 'Processing payment…',
    hiDoneVerified: 'Your listing is verified for 30 days!', hiDoneHome: 'Your listing is on the home page for 30 days!',
    next: 'Next', back: '← Back', close: 'Close', sending: 'Sending…',
    errSeller: 'Choose owner or agent', errName: 'Enter your name', errEmail: 'Enter a valid email', errAddr: 'Choose an address',
    errSendOtp: 'Could not send the code. Please try again.', emailTaken: 'This email already has an account.', loginInstead: 'Log in to continue',
    errCode: 'Invalid or expired code', errType: 'Select the property type', errPrice: 'Enter a valid price',
    errPriceFloorSale: 'Sale price must be at least US$ 5,000', errPriceFloorRent: `Monthly rent must be at least ${COUNTRY.currencySymbol} ${COUNTRY.rentFloorLocal.toLocaleString('en-US')}`,
    currencyPh: 'Currency', errCurrency: 'Choose the currency', extraNote: "Published in US$, converted at today's rate.",
    resumedNote: 'Picking up where you left off.', startOver: 'Start over',
    errArea: 'Enter the area', errAreaRange: (max) => `Area must be between 5 and ${max.toLocaleString('en-US')} m²`, errPhone: 'Enter a valid phone', errPhotos: 'Add at least one photo',
    errHeic: "A photo is in HEIC format (iPhone) and this browser can't convert it. Choose it as JPG (on iPhone: Settings › Camera › Formats › Most Compatible) or upload it from your phone.",
    errSubmit: 'Could not publish. Please try again.',
  },
  pt: {
    steps: ['Operação', 'Vendedor', 'Localização', 'Detalhes', 'Confirmar'],
    q1: 'O que você quer fazer?', sell: 'Vender', rent: 'Alugar',
    q2: 'Você é o proprietário ou um corretor?', owner: 'Proprietário', agent: 'Corretor',
    name: 'Seu nome', namePh: 'Ana Giménez', email: 'Seu e‑mail', emailPh: 'ana@email.com',
    termsPre: 'Eu concordo com os ', termsLink: 'Termos de Serviço', termsMid: ' e a ', privacyLink: 'Política de Privacidade', errTerms: 'Para continuar, aceite os Termos de Serviço.',
    q3: 'Onde fica o imóvel?', addrPh: 'ex.: Mcal. López 1234, Asunción', addrHint: 'Digite a rua e o número e escolha o endereço na lista.',
    barrio: 'Bairro', ciudad: 'Cidade',
    barrioPh: 'ex.: Villa Morra', errBarrio: 'Informe o bairro',
    errStreet: 'Comece digitando a rua e o número (ex.: Mcal. López 1234) e escolha o endereço na lista.',
    pinLocating: 'Localizando…',
    pinApprox: "Não encontramos o endereço exato nessa cidade. Marque seu imóvel no mapa.",
    pinOpen: 'Marcar no mapa', pinAdjust: 'Ajustar no mapa', pinOk: 'Localização marcada no mapa.',
    pinTitle: 'Confirme a localização', pinHelp: 'Busque o endereço ou um local próximo, depois arraste o pin até seu imóvel ou toque no mapa onde ele está.', pinSearchPh: 'Buscar endereço ou local', pinDragHint: 'Arraste o pin vermelho até seu imóvel', pinCheck: 'Verifique se o pin está exatamente no seu imóvel.',
    pinConfirm: 'Confirmar localização', pinCancel: 'Cancelar', pinMapError: "Não foi possível carregar o mapa. Tente novamente em instantes.",
    pinFar: (city) => `O pin está longe de ${city || 'a cidade'}. Tem certeza de que o imóvel está aí?`,
    beds: 'Quartos', baths: 'Banheiros',
    verifyTitle: 'Confirme sua conta', verifySub: (e) => `Para publicar, continue com o Google ou enviaremos um código de 6 dígitos para ${e} ou pelo WhatsApp.`, sendCode: 'Enviar código',
    sendByEmail: 'Enviar código por e‑mail', sendByWa: 'Enviar código por WhatsApp',
    waOtpSub: (p) => `Digite o código que enviamos por WhatsApp para ${p}.`, waTest: (c) => `Modo teste (nenhum WhatsApp será enviado): o código é ${c}`,
    saveEdit: 'Salvar alterações', savingEdit: 'Salvando…', saveVerified: 'Salvar e verificar por US$5', saveHome: 'Salvar e destacar na página inicial por US$20',
    activePlan: (home, d) => `${home ? 'Na página inicial' : 'Verificado'} até ${d}.`, editedTitle: 'Alterações salvas!',
    editedLive: 'Seu anúncio agora exibe as alterações.', editedChecking: "Estamos revisando as novas fotos. Ele ficará visível novamente assim que terminarmos, em alguns minutos.",
    editedDup: "Ele ficou igual a outro dos seus anúncios, então vamos revisá‑lo antes de exibi‑lo. Enviaremos um e‑mail.",
    editLock: { checking: "Ainda estamos revisando as fotos. Tente novamente em alguns minutos.", taken_down: "Este anúncio não está visível porque nossa equipe está revisando. Fale conosco para alterá‑lo.", held_duplicate: 'Este anúncio está em revisão. Fale conosco para alterá‑lo.', payment_pending: 'Primeiro complete o pagamento deste anúncio.', locked: "Este anúncio não pode ser editado." },
    errEditLoad: "Não foi possível abrir o anúncio. Tente novamente.", errPhotosMin: 'Adicione ao menos uma foto',
    waCheckTitle: 'Confirme seu WhatsApp', waCheckSub: (p) => `Os compradores vão te enviar mensagens no ${p}. Para garantir que chegue, enviaremos um código de 6 dígitos por WhatsApp para esse número.`,
    waCheckSend: 'Enviar código por WhatsApp', waCheckCode: (p) => `Digite o código que enviamos por WhatsApp para ${p}.`, waCheckChange: 'Alterar o número',
    errWaCheck: "Não foi possível enviar o código. Verifique o número e tente novamente.", errWaCode: "Código incorreto.", errWaExpired: 'O código expirou. Solicite um novo.',
    errWaSend: 'Não foi possível enviar o código por WhatsApp. Tente por e‑mail.', errWaNotLinked: "Esse WhatsApp ainda não está vinculado à conta deste e‑mail. Use o código por e‑mail.",
    fWa: 'Seu WhatsApp (para compradores)',
    otpTitle: 'Código de confirmação enviado', otpSub: (e) => `Digite o código que enviamos por e‑mail para ${e} para verificar seu e‑mail.`,
    codePh: 'Código de 6 dígitos', verify: 'Verificar', verifying: 'Verificando…', resend: 'Reenviar código', resent: 'Código reenviado',
    haveAccount: 'Já existe uma conta', existsSub: (e) => `${e} já tem uma conta no Casa Libre. Entre com o Google ou enviaremos um código de 6 dígitos por e‑mail ou WhatsApp.`, haveAccountSub: (e) => `Enviamos um código para ${e}. Digite‑o para continuar.`, googleBtn: 'Continuar com Google', orText: 'ou', login: 'Entrar', errGeneric: 'Algo deu errado. Tente novamente.', doneDash: 'Ir ao meu painel',
    d4Title: 'Detalhes do imóvel', d4Sub: 'Preencha os detalhes do seu imóvel.',
    cTitle: 'Confirme os detalhes', cSub: 'Verifique seu imóvel antes de publicá‑lo.', cCheck: 'Confirmo que meus dados estão corretos e aceito o', cAgree: 'Acordo de publicação', errConfirm: 'Confirme que os detalhes estão corretos para publicar.',
    cOp: 'Operação', cAddr: 'Endereço', cPhone: 'WhatsApp', cContact: 'Contato', cPhotos: (n) => `${n} foto${n === 1 ? '' : 's'}`,
    fType: 'Tipo de imóvel', typePh: 'Selecione o tipo', types: typeOptions('pt'),
    fPrice: (m) => (m === 'venta' ? 'Preço' : 'Aluguel mensal'), fPricePh: (m) => (m === 'venta' ? '145.000' : '4.500.000'),
    fArea: 'Área (m²)', fDesc: 'Descrição', fDescPh: 'Apartamento iluminado com varanda, a 2 quadras do Shopping del Sol…',
    fPhone: 'WhatsApp / telefone (para compradores)', fPhonePh: '0981 123 456',
    fPhotos: 'Arraste ou escolha suas fotos', fPhotosSub: 'mín. 1 foto · JPG ou PNG', photosChosen: (n) => `${n} foto${n === 1 ? '' : 's'} selecionada${n === 1 ? '' : 's'}`,
    publishBtn: 'Publicar grátis', publishing: 'Publicando…',
    paidNote: (n) => `Você já usou suas ${n} publicações grátis este mês. Esta custa:`, paidLive: (d) => `ativa ${d} dias`, publishPaid: (p, pl) => `Publicar · ${p}${pl === 'home' ? ' + US$20' : pl === 'verified' ? ' + US$5' : ''}`,
    dupTitle: 'Em revisão: pode ser um duplicado', dupSub: 'Ele tem os mesmos detalhes e fotos de outro dos seus anúncios, por isso não o publicamos. Enviamos um e‑mail.',
    pendTitle: 'Seu anúncio está salvo', pendSub: 'Precisa do pagamento para ficar ativo. Você pode pagar em Meus anúncios.', payNow: 'Pagar e publicar',
    backToApp: 'Voltar ao app',
    doneTitle: 'Seu anúncio está ativo!', doneSub: 'Compartilhe e alcance mais compradores.', scanShare: 'Quando estiver ativo, compartilhe em Meus anúncios com o botão Compartilhar: damos a imagem, o texto e um link para cada rede.', doneView: 'Ver meu anúncio', doneBrowse: 'Ver anúncios',
    scanTitle: 'Pronto! Estamos revisando suas fotos', scanSub: 'Ele ficará ativo em breve. Acompanhe em Meus anúncios.', scanView: 'Meus anúncios',
    planTitle: 'Adicionar visibilidade',
    v5Title: 'Selo Verificado no marketplace', v5Price: 'US$5 · 30 dias',
    v20Title: 'Exiba seu imóvel na página inicial com o selo Verificado', v20Price: 'US$20 · 30 dias',
    publishVerified: 'Publicar por US$5', publishHome: 'Publicar por US$20',
    usTitle: 'Adicione visibilidade ao seu anúncio', usSub: 'Escolha um plano para destacar seu anúncio por 30 dias.',
    usVerify: 'Verificar · US$5', usHome: 'Na página inicial · US$20', payingMsg: 'Processando pagamento…',
    hiDoneVerified: 'Seu anúncio está verificado por 30 dias!', hiDoneHome: 'Seu anúncio está na página inicial por 30 dias!',
    next: 'Próximo', back: '← Voltar', close: 'Fechar', sending: 'Enviando…',
    errSeller: 'Escolha proprietário ou corretor', errName: 'Informe seu nome', errEmail: 'Informe um e‑mail válido', errAddr: 'Escolha um endereço',
    errSendOtp: 'Não foi possível enviar o código. Tente novamente.', emailTaken: 'Este e‑mail já possui uma conta.', loginInstead: 'Entre para continuar',
    errCode: 'Código inválido ou expirado', errType: 'Selecione o tipo de imóvel', errPrice: 'Informe um preço válido',
    errPriceFloorSale: 'O preço de venda deve ser no mínimo US$ 5.000', errPriceFloorRent: `Aluguel mensal deve ser no mínimo ${COUNTRY.currencySymbol} ${COUNTRY.rentFloorLocal.toLocaleString('pt-BR')}`,
    currencyPh: 'Moeda', errCurrency: 'Selecione a moeda', extraNote: 'Publicado em US$, convertido à taxa do dia.',
    resumedNote: 'Continuando de onde parou.', startOver: 'Começar de novo',
    errArea: 'Informe a área', errAreaRange: (max) => `A área deve estar entre 5 e ${max.toLocaleString('pt-BR')} m²`, errPhone: 'Informe um telefone válido', errPhotos: 'Adicione ao menos uma foto',
    errHeic: 'Uma foto está no formato HEIC (iPhone) e este navegador não consegue convertê‑la. Escolha como JPG (no iPhone: Ajustes › Câmera › Formatos › Mais Compatível) ou envie pelo celular.',
    errSubmit: 'Não foi possível publicar. Tente novamente.',
  },
};

const inputCls = 'w-full px-4 py-[13px] border-[1.5px] border-ink/30 rounded-input bg-card font-medium text-[15px] outline-none focus:border-ink';
const labelCls = 'block text-[13px] font-semibold mb-1.5';
const pickCls = (on) => `flex-1 px-5 py-3.5 rounded-pill border-[1.5px] text-[15px] font-semibold transition-colors ${on ? 'bg-ink text-paper border-ink' : 'bg-card border-ink hover:bg-hatch2'}`;   // round pills — same shape as the Buy / Sell / Rent CTAs
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || ''));
// The seller's WhatsApp (step 1): country code + number. 8+ digits = more than the bare prefix.
const phoneOk = (p) => String(p || '').replace(/\D/g, '').length >= 8;
const BEFORE_CONFIRM = 'before-confirm';   // "Confirmá tu WhatsApp" opened on the way to the confirm screen
const EDIT_SAVE = 'edit-save';             // …opened by saving an edit (a changed number)
const WHATSAPP_LOGIN = process.env.NEXT_PUBLIC_WHATSAPP_LOGIN === '1';
// This country's currency per US$ (offline fallback; the server checks with the live rate).
const APPROX_RATE = COUNTRY.fxFallback || 7300;
const numOf = (v) => Number(String(v).replace(/[^\d.]/g, ''));

// Inline loading spinner — used on the Next / Log in buttons instead of a text label.
const Spinner = () => (
  <svg className="animate-spin" width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
    <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
  </svg>
);

// The wizard's progress, kept in this browser while it's closed — from the first click,
// at every step — so reopening goes straight back to where the person was:
// { owner: account id | 'guest', step, f, draftId, termsOk, at, dismissed }. Photos are
// kept in IndexedDB (lib/pendingSell). Only shown to the same owner, so on a shared
// computer one person's listing never opens for someone else. `dismissed` = drafts they
// chose "Start over" on (not offered again automatically). Fail-soft.
const PROGRESS = 'cl_sell_progress';
const PROGRESS_DAYS = 30;
const readProgress = () => { try { return JSON.parse(localStorage.getItem(PROGRESS) || 'null') || {}; } catch { return {}; } };
const writeProgress = (v) => { try { localStorage.setItem(PROGRESS, JSON.stringify(v)); } catch { /* storage blocked */ } };
// This browser's random key for drafts saved while not signed in (lib/guestDrafts.js).
const GUEST_KEY = 'cl_guest_key';
const guestKey = () => {
  try {
    let key = localStorage.getItem(GUEST_KEY);
    if (!key && typeof crypto !== 'undefined' && crypto.randomUUID) { key = crypto.randomUUID(); localStorage.setItem(GUEST_KEY, key); }
    return key || null;
  } catch { return null; }
};

// Property-type picker: a small list that drops DOWN under the field and floats over
// the form, like the address suggestions (a native <select> opened upward when it sat
// low in the window). Positioned to the field on the screen, so the popup's scroll
// box never cuts it off; it follows the field when the page or popup scrolls.
function TypePicker({ value, onChange, options, placeholder, invalid }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const listRef = useRef(null);
  const place = useCallback(() => {
    const r = btnRef.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 4, left: r.left, width: r.width, maxHeight: Math.max(150, Math.min(280, window.innerHeight - r.bottom - 12)) });
  }, []);
  useEffect(() => {
    if (!open) return undefined;
    place();
    const onDown = (e) => { if (!btnRef.current?.contains(e.target) && !listRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, place]);
  const label = (options.find(([v]) => v === value) || [])[1];
  return (
    <>
      <button ref={btnRef} type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open} data-testid="sell-ptype"
        className={`w-full flex items-center justify-between gap-2 px-4 py-[13px] border-[1.5px] rounded-input bg-card font-medium text-[15px] text-left outline-none ${invalid ? 'border-red-500' : open ? 'border-ink' : 'border-ink/30 focus:border-ink'}`}>
        <span className={label ? 'text-ink' : 'text-ink/45'}>{label || placeholder}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 text-ink/60 transition-transform ${open ? 'rotate-180' : ''}`}><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && pos && (
        <ul ref={listRef} role="listbox" style={{ position: 'fixed', top: pos.top, left: pos.left, width: pos.width, maxHeight: pos.maxHeight, zIndex: 1100 }}
          className="overflow-y-auto cl-scroll bg-white border border-ink/15 rounded-[10px] shadow-[0_6px_20px_rgba(17,17,17,.14)] py-1">
          {options.map(([v, l]) => (
            <li key={v} role="option" aria-selected={v === value}>
              <button type="button" onClick={() => { onChange(v); setOpen(false); }} data-testid={`sell-ptype-${v}`}
                className={`w-full text-left px-4 py-2 text-[14px] ${v === value ? 'font-semibold bg-ink/[.06]' : 'hover:bg-ink/[.04]'}`}>{l}</button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function SellFlowProvider({ children }) {
  const [lang] = useLang();
  const t = DICT[lang];
  const router = useRouter();
  const { user, loading: authLoading, openAuth, refreshUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);          // 0 op · 1 seller · 2 location + type · 3 details · 4 confirm
  const [phase, setPhase] = useState('');        // '' | 'otp' — email-confirm overlay between step 3 and 4
  const [confirmOk, setConfirmOk] = useState(false);   // "I confirm my details are correct" (step 4)
  const [resumed, setResumed] = useState(false);       // reopened where they left off → the "Picking up…" bar
  // The bar is only for the screen they come back to: once they move to another step
  // they're continuing, so it goes away (until the next time the wizard is reopened).
  const resumedAtRef = useRef(null);
  // The confirm step shows whether this listing is free or paid this month.
  useEffect(() => {
    if (!open || step !== 4 || editId) return;
    let alive = true;
    const qs = new URLSearchParams();
    try { const id = deviceId(); const fp = deviceFingerprint(); if (id) qs.set('device_id', id); if (fp) qs.set('fp', fp); } catch {}
    if (f.contact_phone) qs.set('phone', f.contact_phone);   // same number on another account = same person
    fetch(`/api/listing-quota?${qs}`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (alive) setQuota(j); }).catch(() => {});
    return () => { alive = false; };
  }, [open, step]);
  useEffect(() => { resumedAtRef.current = resumed ? step : null; }, [resumed]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (resumed && resumedAtRef.current !== null && step !== resumedAtRef.current) setResumed(false); }, [step, resumed]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // Terms of Service opt-in (step 1). Rule: it ALWAYS starts unticked — every new listing,
  // a resumed one, coming back from Google — the seller ticks it themselves. Never pre-ticked.
  const [termsOk, setTermsOk] = useState(false);
  const [errs, setErrs] = useState({});
  const [code, setCode] = useState('');
  const [verified, setVerified] = useState(false);
  const [emailTaken, setEmailTaken] = useState(false);
  const [channel, setChannel] = useState('email');   // where the confirm code went: email | whatsapp
  const [waPhone, setWaPhone] = useState('');        // E.164 the WhatsApp code went to
  const [waCode, setWaCode] = useState('');
  const [waSentAt, setWaSentAt] = useState(0);     // when the WhatsApp code went out (WaDeliveryNote)
  const [waDev, setWaDev] = useState('');            // test key only: the code itself
  // The listing's WhatsApp must be proven before publishing (lib/listingPhone.js): the account's
  // own verified number, or a code sent to it → phoneProof (sent to /api/publish).
  const [phoneProof, setPhoneProof] = useState({ phone: '', proof: '' });
  const [lp, setLp] = useState({ sent: false, code: '', dev: '', phone: '' });   // phase 'wacheck'
  const pendingPublishRef = useRef(false);   // the publish (with its plan) waiting for the code
  // Editing a published listing (My listings → Editar): its id and the WhatsApp it had —
  // the code is asked only when that number changes. No drafts, no plans, no quota.
  const [editId, setEditId] = useState(null);
  const [editPhone, setEditPhone] = useState('');
  const [editPromo, setEditPromo] = useState(null);   // { plan, until } of the listing being edited
  const [sendingWa, setSendingWa] = useState(false); // spinner on the WhatsApp button, not the email one
  const [loginCode, setLoginCode] = useState('');   // sign-in code for an email that already has an account
  const [codeSent, setCodeSent] = useState(false);  // the visitor clicked "Send code" on the confirm-email screen
  const [photos, setPhotos] = useState([]);      // { file?, url (shown), key? + remote? once uploaded to the draft, failed? }
  const [result, setResult] = useState(null);    // {id, ref}
  const [showHi, setShowHi] = useState(false);    // promotion payment modal (only when a card must be entered / 3DS)
  const [highlighted, setHighlighted] = useState(false);
  const [paying, setPaying] = useState(false);    // silently charging a saved card (no modal)
  const [plan, setPlan] = useState(null);         // selected promo plan: null | 'verified' | 'home'
  const [quota, setQuota] = useState(null);       // free listings left this month (/api/listing-quota)
  const [listingPay, setListingPay] = useState(false);   // the paid-listing pop-up (ListingPaymentModal)
  const fileRef = useRef(null);
  const openedLoggedInRef = useRef(false);        // wizard was opened by a signed-in user
  const [fromApp, setFromApp] = useState(false);  // arrived from the mobile app (?app=1)
  const [appReturn, setAppReturn] = useState('');  // the app's own deep-link URL (?ret=…)
  const BLANK = { mode: '', seller_type: '', neighborhood: '', city: '', addressText: '', street: '', lat: '', lng: '', pinSource: '', bedrooms: '', bathrooms: '', contact_name: '', email: '', ptype: '', price: '', currency: '', area: '', description: '', contact_phone: '' };
  const [f, setF] = useState(BLANK);
  // Draft ("Borrador"): created once a signed-in user has picked the address, then
  // autosaved on every change until the listing is published (the server deletes it).
  const [draftId, setDraftId] = useState(null);
  const creatingDraftRef = useRef(false);

  // "Confirmá tu WhatsApp" comes BEFORE the confirm screen: on reaching step 4 (from the details,
  // or right after signing in), a number that isn't the account's proven WhatsApp opens the step.
  useEffect(() => {
    if (!open || step !== 4 || !user || phase || result) return;
    if (phoneProof.phone === f.contact_phone && phoneProof.proof) return;
    if (editId && f.contact_phone === editPhone) return;   // editing, number unchanged
    let alive = true;
    fetch(`/api/account/listing-phone?phone=${encodeURIComponent(f.contact_phone)}`).then((r) => r.json()).catch(() => ({}))
      .then((st) => { if (alive && st && st.ok && !st.verified) { askWhatsApp(BEFORE_CONFIRM); setStep(3); } });
    return () => { alive = false; };
  }, [open, step, user, phase, f.contact_phone]);   // eslint-disable-line react-hooks/exhaustive-deps
  const reset = () => {
    setStep(0); setPhase(''); setErr(''); setErrs({}); setBusy(false); setCode(''); setVerified(false); setEmailTaken(false); setLoginCode(''); setCodeSent(false); setPhotos([]); setResult(null); setShowHi(false); setHighlighted(false); setPaying(false); setPlan(null); setConfirmOk(false); setTermsOk(false); setResumed(false); setQuota(null); setListingPay(false);
    setF(BLANK); setDraftId(null); creatingDraftRef.current = false; setEditId(null); setEditPhone(''); setEditPromo(null);
  };
  const close = () => { setOpen(false); reset(); };

  // Photos stashed before the Google redirect come back as File objects.
  // Photos back from a stash or a saved draft: Files, or { file?, key?, remote? | url? }
  // (an uploaded photo keeps its storage key; a file not uploaded yet is sent once the
  // draft exists, or with the publish).
  const toPhoto = (x) => {
    if (!x) return null;
    if (typeof Blob !== 'undefined' && x instanceof Blob) return { file: x, url: URL.createObjectURL(x) };
    if (x.key) return { key: x.key, remote: x.remote || x.url || '', url: x.remote || x.url || (x.file ? URL.createObjectURL(x.file) : ''), ...(x.file ? { file: x.file } : {}) };
    if (x.file) return { file: x.file, url: URL.createObjectURL(x.file) };
    return null;
  };
  const restorePhotos = (list) => setPhotos((list || []).map(toPhoto).filter(Boolean).slice(0, 20));
  // What to keep of the photos across a reload / the Google redirect (no blob: URLs).
  const photoStash = () => photos.map((p) => ({ file: p.file || null, key: p.key || null, remote: p.remote || null }));

  // Resume with everything we already have — a saved draft (details step; the type
  // is asked with the address, so a draft without it opens there) or the way back
  // from Google sign-in (toConfirm: the details were filled before signing in).
  const openAtDetails = (fields, id = null, { photos: files = null, toConfirm = false } = {}) => {
    reset();
    openedLoggedInRef.current = true;
    setVerified(true);
    setF({ ...BLANK, ...fields, ptype: normalizeTypeKey(fields.ptype), contact_name: fields.contact_name || user?.full_name || user?.name || '', email: user?.email || '' });
    if (files) restorePhotos(files);
    else if (Array.isArray(fields.photos)) restorePhotos(fields.photos);   // a saved draft's uploaded photos
    if (id) { setDraftId(id); creatingDraftRef.current = true; }
    setStep(!draftReady(fields) ? 0 : !fields.ptype ? 2 : toConfirm ? 4 : 3);
    setOpen(true);
  };

  // Back from Google WITHOUT signing in: same wizard, on the confirm-email screen
  // (Google / Send code), with what they had entered.
  const reopenAtConfirm = async (fields, files = null) => {
    reset();
    openedLoggedInRef.current = false;
    setF({ ...BLANK, ...fields });
    if (files) restorePhotos(files);
    if (!fields.email || !fields.neighborhood) { setStep(fields.seller_type ? 1 : 0); setOpen(true); return; }
    setStep(3);
    setOpen(true);
    setEmailTaken(await emailExists(fields.email));
    setPhase('otp');
  };

  const me = user?.id || 'guest';

  // A fresh wizard (signed in: name/email prefilled, no email-confirm step).
  const freshStart = () => {
    reset();
    openedLoggedInRef.current = !!user;
    if (user) {
      setVerified(true);
      setF((s0) => ({ ...s0, contact_name: user.full_name || user.name || '', email: user.email || '' }));
    }
  };

  // Reopen what this browser was in the middle of — the same step, fields, draft and
  // photos — instantly (no step-1 flash). A guest draft the server no longer has
  // (published, or moved into an account) is checked in the background; the next
  // autosave then starts a fresh one. → true when something was restored.
  const resumeProgress = () => {
    const pr = readProgress();
    if (pr.owner !== me || !pr.f || (!pr.step && !pr.f.mode) || Date.now() - (pr.at || 0) > PROGRESS_DAYS * 86400000) return false;
    setF({ ...BLANK, ...pr.f, ptype: normalizeTypeKey(pr.f.ptype), ...(user ? { email: user.email || pr.f.email, contact_name: pr.f.contact_name || user.full_name || user.name || '' } : {}) });
    setStep(Math.min(pr.step || 0, user ? 4 : 3));
    setDraftId(pr.draftId || null);
    if (user && pr.draftId) creatingDraftRef.current = true;
    setResumed(true);
    loadProgressPhotos().then((x) => { if (x?.owner === me && x.files?.length) restorePhotos(x.files); }).catch(() => {});
    if (!user && pr.draftId && pr.f.email) {
      const key = guestKey();
      if (key) fetch(`/api/drafts/guest?${new URLSearchParams({ email: pr.f.email, key, id: pr.draftId })}`).then((r) => { if (r.status === 404) setDraftId((cur) => (cur === pr.draftId ? null : cur)); }).catch(() => {});
    }
    return true;
  };

  // Signed in with nothing in progress on this browser → their latest draft (saved on
  // another device, or before), unless they chose "Start over" on it.
  const latestDraft = async () => {
    const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), 2500);
    try {
      const r = await fetch('/api/drafts', { signal: ctrl.signal });
      const j = await r.json().catch(() => ({}));
      const dismissed = readProgress().dismissed || [];
      return (j.drafts || []).find((d) => !dismissed.includes(d.id)) || null;
    } catch { return null; } finally { clearTimeout(tm); }
  };

  // "Start over": forget this browser's progress (the draft itself stays in My
  // listings → Drafts) and begin a new listing.
  const startOver = () => {
    const pr = readProgress();
    // fresh: the next opening starts empty too — no draft is reopened automatically until
    // they make progress again (their drafts stay in My listings → Drafts).
    writeProgress({ owner: me, fresh: true, dismissed: [...new Set([...(pr.dismissed || []), draftId].filter(Boolean))].slice(-20) });
    clearProgressPhotos();
    freshStart();
    setOpen(true);
  };

  // Logged in or not, everyone gets the wizard, back where they left it when they
  // closed it. When we already know the person we prefill their name/email and skip
  // the email-verification step.
  // openSell({ draft }) resumes one of the user's drafts at the details step.
  // (Also used directly as an onClick handler, so ignore anything that isn't options.)
  const openSell = useCallback(async (opts) => {
    if (opts && typeof opts === 'object' && opts.edit) {   // My listings → Editar
      const j = await fetch(`/api/account/listings/edit?id=${encodeURIComponent(opts.edit)}`).then((r) => r.json()).catch(() => null);
      if (!j?.ok) { window.alert(t.errEditLoad); return; }
      if (j.lock) { window.alert(t.editLock[j.lock] || t.editLock.locked); return; }
      reset();
      openedLoggedInRef.current = true;
      setVerified(true); setTermsOk(true);
      setF({ ...BLANK, ...j.fields, pinSource: j.fields.pin_source || (j.fields.lat !== '' ? 'google' : ''), email: user?.email || '' });
      setGeo({ neighborhood: j.fields.neighborhood, city: j.fields.city, lat: j.fields.lat, lng: j.fields.lng, source: j.fields.pin_source || 'google' });
      restorePhotos(j.photos.map((x) => ({ key: x.key, url: x.url })));
      setEditId(j.id); setEditPhone(j.fields.contact_phone || ''); setEditPromo(j.promo || null);
      setStep(3); setOpen(true);
      track('listing_edit_opened', { property_id: j.id });
      return;
    }
    const draft = opts && typeof opts === 'object' && opts.draft ? opts.draft : null;
    if (draft && user) {
      openAtDetails(draft.data || {}, draft.id);
      track('sell_draft_resumed', {});
      return;
    }
    freshStart();
    const wantsFresh = (() => { const pr = readProgress(); return pr.owner === me && !!pr.fresh; })();
    const resumedLocal = resumeProgress();
    if (!resumedLocal && user && !wantsFresh) {
      const d = await latestDraft();
      if (d) { openAtDetails(d.data || {}, d.id); setResumed(true); track('sell_draft_resumed', { auto: true }); return; }
    }
    setOpen(true);
    track('sell_wizard_opened', { signed_in: !!user, resumed: resumedLocal });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // Remember the progress on every change while the wizard is open (until published)…
  useEffect(() => {
    if (!open || result || editId || (step === 0 && !f.mode)) return;
    writeProgress({ owner: me, step, f, draftId, termsOk, at: Date.now(), dismissed: readProgress().dismissed || [] });
  }, [open, result, step, f, draftId, termsOk, me]);
  // …and its photos (IndexedDB — files don't fit in localStorage).
  useEffect(() => {
    if (!open || result || editId) return;
    saveProgressPhotos({ owner: me, files: photoStash() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, result, photos, me]);

  // Upload each new photo to the draft as soon as the draft exists, ONE AT A TIME (the
  // server's photo list never gets two writes at once). The draft then shows them on
  // any device, and publishing reuses them. One that fails stays a file and is sent
  // with the publish instead.
  const uploadingRef = useRef(false);
  useEffect(() => {
    if (!open || result || !draftId || uploadingRef.current) return;
    const nextUp = photos.find((p) => p.file && !p.key && !p.failed);
    if (!nextUp) return;
    const key = user ? null : guestKey();
    if (!user && !(emailOk(f.email) && key)) return;
    uploadingRef.current = true;
    (async () => {
      let patch = { failed: true };
      try {
        const fd = new FormData();
        fd.set('photo', nextUp.file); fd.set('draft_id', draftId);
        if (!user) { fd.set('email', f.email); fd.set('key', key); }
        const r = await fetch('/api/drafts/photos', { method: 'POST', body: fd });
        const j = await r.json().catch(() => ({}));
        if (r.ok && j.photo?.key) patch = { key: j.photo.key, remote: j.photo.url };
      } catch { /* offline: sent with the publish */ }
      uploadingRef.current = false;
      setPhotos((list) => list.map((p) => (p === nextUp ? { ...p, ...patch } : p)));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, result, draftId, photos, user, f.email]);

  // The mobile app opens the site at /?sell=1&app=1 — open the wizard straight away
  // so the person never lands on a page that just talks about listing.
  // ?sell=resume = back from Google sign-in mid-wizard: reopen it at the details
  // step with what they had entered (stashed in IndexedDB before the redirect).
  // ?sell=back (browser Back from Google's page) or ?auth_error (Cancel on Google's
  // page) while not signed in: reopen it on the confirm-email screen instead.
  const autoOpenedRef = useRef(false);
  useEffect(() => {
    if (typeof window === 'undefined' || autoOpenedRef.current || authLoading) return;
    const q = new URLSearchParams(window.location.search);
    if (q.get('app') === '1') setFromApp(true);
    if (q.get('ret')) setAppReturn(q.get('ret'));
    const sell = q.get('sell');
    const authErr = q.get('auth_error');
    if (sell === '1' || sell === 'resume' || sell === 'back' || authErr || q.get('publicar') === '1') {
      autoOpenedRef.current = true;
      // drop the params so a refresh doesn't reopen the wizard over the listing
      const url = new URL(window.location.href);
      url.searchParams.delete('sell'); url.searchParams.delete('publicar'); url.searchParams.delete('auth_error');
      window.history.replaceState(window.history.state, '', url.toString());
      if (sell === '1' || q.get('publicar') === '1') { openSell(); return; }
      (async () => {
        const pending = await loadPendingSell();
        // Cancel on Google lands on /?auth_error — only ours if the stash is recent.
        if (authErr && !(pending?.savedAt && Date.now() - pending.savedAt < 60 * 60 * 1000)) return;
        await clearPendingSell();
        if (!user) {                              // sign-in didn't complete → back to the confirm screen
          if (pending?.fields) { if (pending.fromApp) setFromApp(true); if (pending.appReturn) setAppReturn(pending.appReturn); reopenAtConfirm(pending.fields, pending.photos); track('sell_google_abandoned', {}); }
          return;
        }
        if (!pending && sell !== 'resume') return;   // signed in and nothing stashed: leave the page as is
        const x = pending?.fields || {};
        if (pending?.fromApp) setFromApp(true);
        if (pending?.appReturn) setAppReturn(pending.appReturn);
        openAtDetails(x, pending?.draftId || null, { photos: pending?.photos, toConfirm: !!pending });
        track('sell_google_resumed', {});
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openSell, authLoading]);

  // Restored from the back/forward cache (Back from Google's page): the wizard is
  // still open as it was, so just drop the ?sell=back marker.
  useEffect(() => {
    const onShow = (e) => {
      if (!e.persisted) return;
      const u = new URL(window.location.href);
      if (u.searchParams.get('sell') !== 'back') return;
      u.searchParams.delete('sell');
      window.history.replaceState(window.history.state, '', u.toString());
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  // Anyone who clicks a "List for free" / "Sell" / "List a property" link (they all
  // point at /publicar) gets the wizard right here, over the page they're on — signed
  // in or not (e.g. the account dashboard's button). Capture phase on window runs
  // before Next's <Link>, which skips navigating once the click is defaultPrevented.
  useEffect(() => {
    if (authLoading) return undefined;
    const onClick = (e) => {
      const a = e.target?.closest?.('a[href]');
      if (!a || !isSellLinkClick({
        href: a.href, origin: window.location.origin, button: e.button,
        metaKey: e.metaKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey,
        target: a.getAttribute('target'), download: a.hasAttribute('download'), defaultPrevented: e.defaultPrevented,
      })) return;
      e.preventDefault();
      openSell();
    };
    window.addEventListener('click', onClick, true);
    return () => window.removeEventListener('click', onClick, true);
  }, [authLoading, user, openSell]);

  // Create the draft as soon as a signed-in user has chosen the address…
  useEffect(() => {
    if (!open || !user || result || editId || draftId || creatingDraftRef.current || !draftReady(f)) return;
    creatingDraftRef.current = true;
    (async () => {
      try {
        const r = await fetch('/api/drafts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: cleanDraftData(f) }) });
        const j = await r.json().catch(() => ({}));
        if (j.draft?.id) { setDraftId(j.draft.id); window.dispatchEvent(new Event('cl:listings-changed')); } else creatingDraftRef.current = false;
      } catch { creatingDraftRef.current = false; }
    })();
  }, [open, user, result, draftId, f]);

  // …and keep it in sync while they fill the rest (debounced).
  const draftJson = JSON.stringify(cleanDraftData(f));
  useEffect(() => {
    if (!open || !user || !draftId || result) return undefined;
    const id = setTimeout(() => {
      fetch(`/api/drafts/${draftId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: JSON.parse(draftJson) }) })
        .then((r) => { if (r.status === 404) { creatingDraftRef.current = false; setDraftId(null); } })   // deleted / published elsewhere → start a new one
        .catch(() => {});
    }, 700);
    return () => clearTimeout(id);
  }, [open, user, draftId, result, draftJson]);

  // Not signed in: the same draft, saved under their email + this browser's key
  // (lib/guestDrafts.js) once the address is picked — closing the wizard loses
  // nothing, and signing in later puts it in My listings → Drafts. When they confirm
  // their email mid-wizard, the signed-in autosave above carries on with this draft.
  const guestDraftIdRef = useRef(null);
  useEffect(() => { guestDraftIdRef.current = draftId; }, [draftId]);
  useEffect(() => {
    if (!open || user || authLoading || result || !emailOk(f.email) || !draftReady(f)) return undefined;
    const id = setTimeout(async () => {
      const key = guestKey();
      if (!key) return;
      try {
        const r = await fetch('/api/drafts/guest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: f.email, key, id: guestDraftIdRef.current, data: JSON.parse(draftJson) }) });
        const j = await r.json().catch(() => ({}));
        if (!j.draft?.id) return;
        if (j.draft.id !== guestDraftIdRef.current) setDraftId(j.draft.id);
      } catch { /* offline: try again on the next change */ }
    }, 800);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, user, authLoading, result, f.email, draftJson]);

  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  // The map pin (lib/pinLocate.js). geo = what Google gave for the picked address (or the saved
  // listing when editing); the seller can change the Barrio / Ciudad Google filled in. If they do,
  // the pin is looked up again for what they typed: found as a real street in that city → used;
  // else the map opens at our best guess (their barrio / city centre) and they place it.
  const [geo, setGeo] = useState(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [picker, setPicker] = useState(null);   // { start, zoom, expected } while the map is open
  const locDirty = useRef(false);
  const fallbackCenter = () => ({ lat: (COUNTRY.bounds.latMin + COUNTRY.bounds.latMax) / 2, lng: (COUNTRY.bounds.lngMin + COUNTRY.bounds.lngMax) / 2 });
  const openPicker = (start, level) => setPicker({ start, zoom: zoomFor(level), expected: level === 'area' || level === 'city' ? start : null });
  const relocate = async () => {
    if (!locDirty.current) return;
    locDirty.current = false;
    const vals = f;
    if (!vals.city) return;
    // back to what Google gave → its pin again
    if (geo && geo.lat !== '' && geo.lat != null && !changedFromGoogle(geo, vals)) { setF((x) => ({ ...x, lat: geo.lat, lng: geo.lng, pinSource: geo.source || 'google' })); return; }
    setPinBusy(true);
    const hit = await locatePin({ street: vals.street, neighborhood: vals.neighborhood, city: vals.city }).catch(() => null);
    setPinBusy(false);
    if (hit?.exact) { setF((x) => ({ ...x, lat: hit.lat, lng: hit.lng, pinSource: 'google' })); return; }
    const start = hit ? { lat: hit.lat, lng: hit.lng } : (vals.lat !== '' ? { lat: Number(vals.lat), lng: Number(vals.lng) } : fallbackCenter());
    setF((x) => ({ ...x, lat: start.lat, lng: start.lng, pinSource: 'approx' }));
    openPicker(start, hit ? hit.level : vals.lat !== '' ? 'area' : 'country');
    track('sell_pin_needed', { level: hit?.level || 'none', edit: !!editId });
  };
  const setLocField = (k) => (e) => { locDirty.current = true; setField(k)(e); };
  // the street + number only come from the address picked in Google's list (so the map pin is
  // right); a city or neighborhood alone is not enough — the seller picks a street address
  const streetOk = !!cleanStreet(f.street, { neighborhood: f.neighborhood, city: f.city });
  const setField = (k) => (e) => { const v = e.target.value; setF((s) => ({ ...s, [k]: v })); setErrs((er) => (er[k] ? { ...er, [k]: undefined } : er)); };
  // No default: the seller chooses US$ or this country's currency.
  // Venezuela's bolívares are converted to US$ on publish (COUNTRY.storeLocalAsUsd).
  const priceCurrency = f.currency === 'USD' || f.currency === COUNTRY.currencyCode ? f.currency : '';
  const curSymbol = (c) => (c === 'USD' ? 'US$' : COUNTRY.currencySymbol);

  // If a returning user logs in via the fallback auth modal while the wizard is
  // open (e.g. their email was already registered), jump them straight to confirm.
  // Not when the wizard was opened by someone already signed in — they still have
  // to choose the operation, say whether they're the owner, and fill everything in.
  const advancedRef = useRef(false);
  useEffect(() => {
    if (openedLoggedInRef.current) return;
    const cameFromLoginOverlay = phase === 'otp' || emailTaken;
    if (user && open && cameFromLoginOverlay && step < 4 && !advancedRef.current) { advancedRef.current = true; setPhase(''); setStep(4); }
    if (!user) advancedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, open, phase, emailTaken]);

  // ---- step navigation ----
  const collectValid = () => {
    if (step === 1) return !!f.seller_type && (!!user || (f.contact_name.trim() && emailOk(f.email))) && phoneOk(f.contact_phone) && termsOk;
    if (step === 2) return !!f.neighborhood && streetOk && !!f.ptype;   // a real street, not just the city / neighborhood
    return true;
  };
  const collectErr = () => (step === 1
    ? (!f.seller_type ? t.errSeller : !user && !f.contact_name.trim() ? t.errName : !user && !emailOk(f.email) ? t.errEmail : !phoneOk(f.contact_phone) ? t.errPhone : t.errTerms)
    : !f.neighborhood ? (f.city ? t.errBarrio : t.errAddr) : !streetOk ? '' : t.errType);   // no street: the message already shows under the address
  // A signed-in visitor never sees the email-confirm step: their email is already verified.
  const next = async () => {
    if (step === 2 && pinBusy) return;
    // after the details → confirm the email (Google / code), then the confirm screen
    if (step === 3) {
      const e = validateDetails();
      if (e.ptype) { setErrs({ ptype: e.ptype }); setErr(''); setStep(2); return; }   // the type is asked with the address
      if (Object.keys(e).length) { setErrs(e); setErr(''); return; }
      setErrs({}); setErr('');
      if (verified) { setStep(4); return; }
      setCodeSent(false); setCode(''); setLoginCode(''); setWaCode(''); setWaDev(''); setChannel('email');
      setBusy(true); const exists = await emailExists(); setBusy(false);
      setEmailTaken(exists); setPhase('otp'); return;
    }
    if (!collectValid()) {
      // Only the type missing → the message goes under the type field, not twice.
      if (step === 2 && f.neighborhood && streetOk && !f.ptype) { setErr(''); setErrs((er) => ({ ...er, ptype: t.errType })); return; }
      setErr(collectErr());
      return;
    }
    setErr('');
    setStep((s) => s + 1);
  };
  const back = () => { setErr(''); setEmailTaken(false); setCodeSent(false); setChannel('email'); if (phase === 'otp') { setPhase(''); return; } if (phase === 'wacheck') { setPhase(''); if (pendingPublishRef.current === BEFORE_CONFIRM) setStep(3); return; } setStep((s) => Math.max(s - 1, 0)); };

  // Does the email already have an account? Only decides what the confirm screen says
  // (nothing is sent). Unknown / slow → treated as new; Send code still finds out.
  const emailExists = async (email = f.email) => {
    const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), 4000);
    try {
      const res = await fetch('/api/auth/email-status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }), signal: ctrl.signal });
      const j = await res.json().catch(() => ({}));
      return !!j.exists;
    } catch { return false; } finally { clearTimeout(tm); }
  };
  // "Send code" for an email we already know has an account → the login code.
  const sendExistingCode = async () => {
    setBusy(true);
    try { if (await sendLoginCode()) { setLoginCode(''); setCodeSent(true); } } finally { setBusy(false); }
  };

  // ---- email OTP (inline, no password screen) ----
  // Runs only when the visitor clicks "Send code" (or "Resend code").
  const sendOtp = async () => {
    setBusy(true); setErr(''); setEmailTaken(false);
    try {
      const res = await fetch('/api/auth/send-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: f.email, fullName: f.contact_name, mode: f.mode, seller_type: f.seller_type, neighborhood: f.neighborhood, city: f.city, address: f.addressText }) });
      const j = await res.json().catch(() => ({}));
      if (res.status === 409 || j.error === 'email_taken') { setEmailTaken(true); setLoginCode(''); setPhase('otp'); if (await sendLoginCode()) setCodeSent(true); return; }
      if (!res.ok || !j.ok) { setErr(t.errSendOtp); return; }
      setPhase('otp'); setCode(''); setCodeSent(true);
      track('sell_otp_sent', {});
    } catch { setErr(t.errSendOtp); } finally { setBusy(false); }
  };
  const verifyOtp = async () => {
    if (String(code).replace(/\D/g, '').length < 4) { setErr(t.errCode); return; }
    setBusy(true); setErr('');
    try {
      const res = await fetch('/api/auth/verify-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: f.email, code: String(code).trim(), fullName: f.contact_name }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.ok) { setErr(t.errCode); return; }
      track('sell_otp_verified', {});
      setVerified(true); setPhase(''); setStep(4);   // account created + logged in → confirm screen
      refreshUser?.();                                // reflect the new session in the header/app immediately (was showing "not logged in")
    } catch { setErr(t.errCode); } finally { setBusy(false); }
  };

  // ---- WhatsApp code (Relay) — the second button on the confirm screen ----
  // Sent to the number from step 1. If that number is already proven on an account it
  // signs in to it; otherwise the account is created with the name + email of step 1.
  const sendWaCode = async () => {
    setBusy(true); setSendingWa(true); setErr('');
    try {
      const res = await fetch('/api/auth/whatsapp/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: f.contact_phone }) });
      const j = await res.json().catch(() => ({}));
      if (res.status === 429) { setErr(t.errSendOtp); return; }
      if (j.error === 'invalid_phone') { setErr(t.errPhone); return; }
      if (!res.ok || !j.ok) { setErr(t.errWaSend); return; }
      setWaPhone(j.phone); setWaDev(j.devCode || ''); setWaCode(''); setChannel('whatsapp'); setCodeSent(true); setWaSentAt(Date.now());
      track('sell_otp_sent', { channel: 'whatsapp' });
    } catch { setErr(t.errWaSend); } finally { setBusy(false); setSendingWa(false); }
  };
  const verifyWaCode = async () => {
    if (String(waCode).length !== 6) { setErr(t.errCode); return; }
    setBusy(true); setErr('');
    try {
      const res = await fetch('/api/auth/whatsapp/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: waPhone, code: waCode, fullName: f.contact_name, email: f.email, signupSource: 'sell' }) });   // signupSource: the account is a seller (lib/userType.js)
      const j = await res.json().catch(() => ({}));
      if (j.error === 'email_taken') { setErr(t.errWaNotLinked); return; }
      if (!res.ok || !j.ok) { setErr(t.errCode); return; }
      track(j.mode === 'signup' ? 'user_signed_up' : 'user_logged_in', { method: 'whatsapp_otp' });
      setVerified(true); setEmailTaken(false); setPhase(''); setStep(4);
      refreshUser?.();
    } catch { setErr(t.errCode); } finally { setBusy(false); }
  };

  // ---- returning user (email already registered): inline Google / code login ----
  // Instead of showing "email taken" and opening the full auth modal, we keep the
  // user in the wizard: we email them a sign-in code (their email is known from
  // step 1) or they use Google. On success we jump straight to confirm (step 4).
  const googleSignIn = async () => {
    setErr('');
    try {
      // Stash what the guest entered (details + photo files), then come back to THIS
      // page with ?sell=resume: the wizard reopens at confirm, signed in — same as the
      // code path.
      await savePendingSell({ fields: { mode: f.mode, seller_type: f.seller_type, contact_name: f.contact_name, email: f.email, neighborhood: f.neighborhood, city: f.city, addressText: f.addressText, street: f.street, lat: f.lat, lng: f.lng, pinSource: f.pinSource, ptype: f.ptype, price: f.price, currency: f.currency, area: f.area, bedrooms: f.bedrooms, bathrooms: f.bathrooms, description: f.description, contact_phone: f.contact_phone }, photos: photoStash(), fromApp, appReturn, savedAt: Date.now() });
      const here = /^\/[A-Za-z0-9/_-]*$/.test(window.location.pathname) ? window.location.pathname : '/';
      const r = await fetch('/api/auth/google', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ next: `${here}?sell=resume` }) });
      const j = await r.json().catch(() => ({}));
      if (!j.url) { setErr(t.errGeneric); return; }
      // If they press Back on Google's page, this page reloads with ?sell=back and the
      // wizard reopens where they were.
      try { const back = new URL(window.location.href); back.searchParams.set('sell', 'back'); window.history.replaceState(window.history.state, '', back.toString()); } catch {}
      window.location.href = j.url;
    } catch { setErr(t.errGeneric); }
  };
  // Email a sign-in code to the registered address (same endpoint as the app).
  // true = a code is on its way (429 = one was sent a moment ago, still valid).
  const sendLoginCode = async () => {
    setErr('');
    try {
      const res = await fetch('/api/auth/code/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: f.email }) });
      const j = await res.json().catch(() => ({}));
      if (res.status === 429) return true;
      if (!res.ok || !j.ok) { setErr(t.errSendOtp); return false; }
      return true;
    } catch { setErr(t.errSendOtp); return false; }
  };
  const doLogin = async () => {
    if (String(loginCode).length !== 6) { setErr(t.errCode); return; }
    setBusy(true); setErr('');
    try {
      const res = await fetch('/api/auth/code/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: f.email, code: loginCode, signupSource: 'sell' }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.ok) { setErr(t.errCode); return; }
      track('user_logged_in', { method: 'email_otp' });
      setVerified(true); setEmailTaken(false); setPhase(''); setStep(4);   // logged in → confirm screen
      refreshUser?.();                                                      // update header/user app-wide
    } catch { setErr(t.errCode); } finally { setBusy(false); }
  };

  // ---- details + publish (step 3) ----
  // iPhone HEIC photos are converted to JPEG first (lib/photoPrep.js); ones this browser can't convert are left out with a message
  const addPhotos = async (list) => {
    const { files, heic } = await prepPhotos(list);
    if (files.length) setPhotos((p) => [...p, ...files.map((file) => ({ file, url: URL.createObjectURL(file) }))].slice(0, 20));
    setErrs((er) => (heic.length ? { ...er, photos: t.errHeic } : er.photos ? { ...er, photos: undefined } : er));
  };
  const removePhoto = (i) => {
    const gone = photos[i];
    setPhotos((p) => p.filter((_, idx) => idx !== i));
    if (gone?.key && draftId) {   // already in the draft → take it out there too (the file is deleted)
      const q = new URLSearchParams({ draft_id: draftId, photo: gone.key, ...(user ? {} : { email: f.email, key: guestKey() || '' }) });
      fetch(`/api/drafts/photos?${q}`, { method: 'DELETE' }).catch(() => {});
    }
  };
  const validateDetails = () => {
    const e = {};
    if (!f.ptype) e.ptype = t.errType;
    const p = parsePrice(f.price);   // whole number: dots / commas are thousands marks (lib/priceInput.js)
    if (!priceCurrency) e.currency = t.errCurrency;   // no default: the seller picks US$ or the local currency
    if (!Number.isFinite(p) || p <= 0) e.price = t.errPrice;
    else if (!priceCurrency) { /* floors need the currency */ }
    else if (f.mode === 'venta') { const usd = priceCurrency === 'USD' ? p : p / APPROX_RATE; if (usd < 5000) e.price = t.errPriceFloorSale; }
    else { const local = priceCurrency === COUNTRY.currencyCode ? p : p * APPROX_RATE; if (local < COUNTRY.rentFloorLocal) e.price = t.errPriceFloorRent; }
    const a = numOf(f.area); const range = areaRange(f.ptype);   // land: any size
    if (!Number.isFinite(a) || a <= 0) e.area = t.errArea; else if (range && (a < range[0] || a > range[1])) e.area = t.errAreaRange(range[1]);
    if (photos.length < 1) e.photos = t.errPhotos;
    return e;
  };
  // Pay for a promotion. If the user already has a saved card, charge it silently
  // (NO modal). Only open the payment modal when there's no card yet, or a 3DS/decline
  // needs finishing — this kills the ugly open/close flash for returning users.
  const payWithPlan = async (pl, propertyId) => {
    setPlan(pl);
    let hasCard = false;
    try { const pr = await fetch('/api/account/payments'); const pj = await pr.json(); hasCard = !!(pj?.card?.last4); } catch {}
    if (!hasCard) { setShowHi(true); return; }        // first-time → enter a card in the modal
    setPaying(true);
    try {
      const r = await fetch('/api/highlight/create-intent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ propertyId, plan: pl, useSavedCard: true }) });
      const j = await r.json().catch(() => ({}));
      if (j.status === 'succeeded') { setHighlighted(true); setPaying(false); return; }
      setPaying(false); setShowHi(true);              // 3DS / declined → finish in the modal
    } catch { setPaying(false); setShowHi(true); }
  };

  // Open the "Confirmá tu WhatsApp" step; the publish carries on once the code is right.
  const askWhatsApp = (openHighlightAfter) => {
    pendingPublishRef.current = openHighlightAfter;   // BEFORE_CONFIRM: on the way to the confirm screen
    setLp({ sent: false, code: '', dev: '', phone: '' }); setErr(''); setPhase('wacheck');
  };
  // number confirmed → show the confirm screen (normal path) or carry on publishing (safety net)
  const afterWhatsApp = (proof) => {
    setPhase('');
    if (pendingPublishRef.current === BEFORE_CONFIRM) { setStep(4); return; }
    if (pendingPublishRef.current === EDIT_SAVE) { saveEdit(proof); return; }
    publish(pendingPublishRef.current, proof);
  };
  const sendLpCode = async () => {
    setBusy(true); setErr('');
    try {
      const res = await fetch('/api/account/listing-phone', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: f.contact_phone }) });
      const j = await res.json().catch(() => ({}));
      if (j.proof) { setPhoneProof({ phone: f.contact_phone, proof: j.proof }); afterWhatsApp(j.proof); return; }   // already the account's own number
      if (!res.ok || !j.sent) { setErr(t.errWaCheck); return; }
      setLp({ sent: true, code: '', dev: j.devCode || '', phone: j.phone, at: Date.now() });
      track('sell_wa_check_sent', {});
    } catch { setErr(t.errWaCheck); } finally { setBusy(false); }
  };
  const verifyLpCode = async () => {
    if (lp.code.length < 4) { setErr(t.errCode); return; }
    setBusy(true); setErr('');
    try {
      const res = await fetch('/api/account/listing-phone', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: f.contact_phone, code: lp.code }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.proof) { setErr(j.error === 'expired' || j.error === 'too_many_attempts' ? t.errWaExpired : t.errWaCode); return; }
      track('sell_wa_check_verified', { linked: !!j.linked });
      if (j.linked) refreshUser?.();
      setPhoneProof({ phone: f.contact_phone, proof: j.proof });
      setBusy(false);
      afterWhatsApp(j.proof);
    } catch { setErr(t.errWaCode); } finally { setBusy(false); }
  };

  const saveEdit = async (proofNow = '') => {
    const e = validateDetails();
    if (Object.keys(e).length) { setErrs(e); setErr(''); setStep(e.ptype ? 2 : 3); return; }
    if (!phoneOk(f.contact_phone)) { setErr(t.errPhone); setStep(1); return; }
    if (!photos.length) { setErr(t.errPhotosMin); setStep(3); return; }
    if (!confirmOk) { setErr(t.errConfirm); return; }
    const proof = proofNow || (phoneProof.phone === f.contact_phone ? phoneProof.proof : '');
    setErrs({}); setBusy(true); setErr('');
    try {
      const fd = new FormData();
      fd.set('id', editId);
      fd.set('agreement', '1');   // the Listing Agreement box is ticked (required above) → saved on the listing
      fd.set('mode', f.mode); fd.set('ptype', f.ptype); fd.set('neighborhood', f.neighborhood); fd.set('city', f.city);
      fd.set('price', String(parsePrice(f.price))); fd.set('currency', priceCurrency); fd.set('area', f.area); fd.set('description', f.description);
      fd.set('contact_name', f.contact_name); fd.set('contact_phone', f.contact_phone); fd.set('seller_type', f.seller_type);
      if (proof) fd.set('phone_proof', proof);
      if (f.street) fd.set('address', f.street);
      if (f.lat !== '' && f.lng !== '') { fd.set('latitude', String(f.lat)); fd.set('longitude', String(f.lng)); fd.set('pin_source', f.pinSource || 'google'); }
      if (hasRooms(f.ptype)) { fd.set('bedrooms', f.bedrooms); fd.set('bathrooms', f.bathrooms); }
      // photos it keeps (by key) and new files, in the seller's order
      const order = []; let nFiles = 0;
      photos.forEach((ph) => { if (ph.key) order.push({ k: ph.key }); else if (ph.file) { order.push({ f: nFiles++ }); fd.append('photos', ph.file); } });
      fd.set('photo_order', JSON.stringify(order));
      const res = await fetch('/api/account/listings/edit', { method: 'POST', body: fd });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.ok) throw new Error(j.error || 'failed');
      window.dispatchEvent(new Event('cl:listings-changed'));   // My listings refreshes
      track('listing_edited', { property_id: j.id, outcome: j.outcome, new_photos: j.newPhotos });
      setResult({ id: j.id, edited: j.outcome });
      if (plan) await payWithPlan(plan, j.id);
    } catch (er) {
      const code = er?.message;
      if (code === 'missing_street') { setStep(2); setErr(t.errStreet); }
      else if (code === 'phone_unverified') askWhatsApp(EDIT_SAVE);
      else if (t.editLock[code]) setErr(t.editLock[code]);
      else setErr(t.errSubmit);
    } finally { setBusy(false); }
  };

  const publish = async (openHighlightAfter = false, proofNow = '') => {
    const e = validateDetails();
    if (Object.keys(e).length) { setErrs(e); setErr(''); setStep(e.ptype ? 2 : 3); return; }
    if (!phoneOk(f.contact_phone)) { setErr(t.errPhone); setStep(1); return; }
    if (!confirmOk) { setErr(t.errConfirm); return; }
    // the WhatsApp number buyers will use must be proven (a code to it) unless it is the account's own
    const proof = proofNow || (phoneProof.phone === f.contact_phone ? phoneProof.proof : '');
    if (!proof) {
      setBusy(true); setErr('');
      const st = await fetch(`/api/account/listing-phone?phone=${encodeURIComponent(f.contact_phone)}`).then((r) => r.json()).catch(() => ({}));
      setBusy(false);
      if (!st.verified) { askWhatsApp(openHighlightAfter); return; }
    }
    setErrs({}); setBusy(true); setErr('');
    try {
      const fd = new FormData();
      fd.set('mode', f.mode); fd.set('ptype', f.ptype); fd.set('neighborhood', f.neighborhood); fd.set('city', f.city);
      fd.set('price', String(parsePrice(f.price))); fd.set('currency', priceCurrency); fd.set('area', f.area); fd.set('description', f.description);
      fd.set('contact_name', f.contact_name); fd.set('contact_phone', f.contact_phone); fd.set('seller_type', f.seller_type);
      fd.set('agreement', '1');   // the Listing Agreement box is ticked (required above) → saved on the listing
      fd.set('wa_check', '1'); if (proof) fd.set('phone_proof', proof);   // the WhatsApp number is proven (lib/listingPhone.js)
      // the street + number and the map position of the address picked from the list
      if (f.street) fd.set('address', f.street);
      if (f.lat !== '' && f.lng !== '') { fd.set('latitude', String(f.lat)); fd.set('longitude', String(f.lng)); fd.set('pin_source', f.pinSource || 'google'); }
      if (hasRooms(f.ptype)) { fd.set('bedrooms', f.bedrooms); fd.set('bathrooms', f.bathrooms); }
      // In order: photos already in the draft by their key (reused, not sent again),
      // the rest as files.
      const order = []; let nFiles = 0;
      photos.forEach((p) => { if (p.key) order.push({ k: p.key }); else if (p.file) { order.push({ f: nFiles++ }); fd.append('photos', p.file); } });
      fd.set('photo_order', JSON.stringify(order));
      if (draftId) fd.set('draft_id', draftId);   // the server removes the draft once published
      appendDeviceSignals(fd);   // one person with several emails shares one free quota (lib/samePerson.js)
      const res = await fetch('/api/publish', { method: 'POST', body: fd });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.ok) throw new Error(j.error || 'failed');
      setDraftId(null);
      writeProgress({ owner: me, fresh: true, dismissed: readProgress().dismissed || [] }); clearProgressPhotos();   // published: the next listing starts empty
      window.dispatchEvent(new Event('cl:listings-changed'));   // My listings refreshes its tabs
      track('listing_created', { property_id: j.id, slug: j.slug, ref: j.ref, operation: f.mode, property_type: f.ptype, city: f.city, neighborhood: f.neighborhood, price: Number.isFinite(parsePrice(f.price)) ? parsePrice(f.price) : null, currency: priceCurrency, photos: photos.length });
      setResult({ id: j.id, ref: j.ref, scanning: !!j.scanning, payment: j.payment || null, duplicate: !!j.duplicate });   // scanning: the AI photo check publishes it (lib/listingScan.js)
      if (j.duplicate) return;   // held as a possible duplicate — nothing to pay or promote
      if (j.payment) { setListingPay(true); return; }   // over the free listings of the month → pay to publish (a picked plan follows the payment)
      if (openHighlightAfter) await payWithPlan(openHighlightAfter, j.id);
    } catch (e) {
      // a page opened before the street became required: back to the address step
      if (e?.message === 'missing_street') { setStep(2); setErr(t.errStreet); }
      else if (e?.message === 'phone_unverified') askWhatsApp(openHighlightAfter);
      else setErr(t.errSubmit);
    } finally { setBusy(false); }
  };

  const fieldCls = (k) => `w-full px-4 py-[13px] border-[1.5px] rounded-input bg-card font-medium text-[15px] outline-none ${errs[k] ? 'border-red-500 focus:border-red-600' : 'border-ink/30 focus:border-ink'}`;
  const FErr = ({ k }) => (errs[k] ? <span className="block mt-1 text-[12.5px] font-medium text-red-600">{errs[k]}</span> : null);

  return (
    <SellFlowContext.Provider value={{ openSell }}>
      {children}
      {open && (
        <div className="fixed inset-0 z-[999] flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-ink/40 backdrop-blur-sm" onClick={close} />
          <div className="relative w-full max-w-[480px] bg-paper border-[1.5px] border-ink rounded-[20px] sm:rounded-[24px] shadow-hard p-5 sm:p-6 md:p-7 max-h-[92vh] overflow-y-auto cl-scroll">
            <button onClick={close} aria-label={t.close} className="absolute top-4 right-4 w-8 h-8 rounded-pill border border-ink/25 flex items-center justify-center text-ink/60 hover:text-ink">×</button>

            {/* 5-step stepper */}
            <div className="flex items-center gap-1.5 mb-5 mt-1 pr-9">
              {t.steps.map((_, i) => (
                <span key={i} className={`h-1.5 flex-1 rounded-pill ${i <= step ? 'bg-ink' : 'bg-ink/15'}`} />
              ))}
            </div>

            {resumed && !result && phase !== 'otp' && (
              <div className="mb-4 flex items-center justify-between gap-3 rounded-[12px] bg-card border border-ink/15 px-3.5 py-2.5 text-[12.5px]" data-testid="sell-resumed">
                <span className="text-ink/70">{t.resumedNote}</span>
                <button type="button" onClick={startOver} className="font-semibold underline shrink-0">{t.startOver}</button>
              </div>
            )}

            {/* ---- SUCCESS ---- */}
            {result?.edited ? (
              <div className="text-center py-4" data-testid="sell-edited">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/mascot.png" alt="" className="w-[120px] object-contain mx-auto mb-2" />
                <h2 className="text-[24px] font-bold tracking-head mb-1.5">{t.editedTitle}</h2>
                <p className="text-[14px] text-ink/60 mb-5">{result.edited === 'checking' ? t.editedChecking : result.edited === 'duplicate' ? t.editedDup : t.editedLive}</p>
                {highlighted ? (
                  <div className="mb-5 rounded-[16px] border-[1.5px] border-ink bg-card px-4 py-3 text-[13px] font-bold text-ink">{plan === 'home' ? t.hiDoneHome : t.hiDoneVerified}</div>
                ) : paying ? (
                  <div className="mb-5 rounded-[16px] border-[1.5px] border-ink bg-card px-4 py-3 text-[13px] font-bold text-ink flex items-center justify-center gap-2"><Spinner />{t.payingMsg}</div>
                ) : null}
                <button onClick={close} className="px-7 py-3 bg-ink text-paper rounded-pill font-bold text-[14px] shadow-hard-soft">{t.close}</button>
                {showHi && result?.id && (
                  <HighlightModal
                    propertyId={result.id}
                    plan={plan || 'verified'}
                    lang={lang}
                    propertyLabel={[(t.types.find(([v]) => v === f.ptype) || [])[1], f.neighborhood].filter(Boolean).join(' · ')}
                    onClose={() => setShowHi(false)}
                    onSuccess={() => { setHighlighted(true); setShowHi(false); window.dispatchEvent(new Event('cl:listings-changed')); }}
                  />
                )}
              </div>
            ) : result ? (
              <div className="text-center py-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/mascot.png" alt="" className="w-[120px] object-contain mx-auto mb-2" />
                <h2 className="text-[24px] font-bold tracking-head mb-1.5">{result.duplicate ? t.dupTitle : result.payment ? t.pendTitle : result.scanning ? t.scanTitle : t.doneTitle}</h2>
                <p className="text-[14px] text-ink/55 mb-1">{result.duplicate ? t.dupSub : result.payment ? t.pendSub : result.scanning ? t.scanSub : t.doneSub}</p>
                <div className="font-mono text-[11px] text-ink/45 mb-5">REF: {result.ref}</div>

                {/* The share kit, right after publishing (live listings only: one still being
                    checked has no public page yet → a pointer to Mis publicaciones instead). */}
                {!result.duplicate && !result.payment && (result.scanning ? (
                  <p className="mb-5 text-[12.5px] text-ink/60 leading-snug" data-testid="sell-share-later">{t.scanShare}</p>
                ) : result.id ? (
                  <div className="mb-5 rounded-[16px] border-[1.5px] border-ink bg-card p-4 shadow-hard-sm" data-testid="sell-share-kit">
                    <ShareSheet listingId={result.id} inline source="sell_success" />
                  </div>
                ) : null)}

                {/* Promotion upsell — publish is already done (free); this is optional.
                    Waiting for the paid-listing payment → the pay button instead. */}
                {result.duplicate ? null : result.payment ? (
                  <button onClick={() => setListingPay(true)} data-testid="sell-pay-now" className="mb-5 w-full py-3.5 rounded-pill bg-ink text-paper font-bold text-[15px] shadow-hard-soft">{t.payNow} · {result.payment.price}</button>
                ) : highlighted ? (
                  <div className="mb-5 rounded-[16px] border-[1.5px] border-ink bg-card px-4 py-3 text-[13px] font-bold text-ink">{plan === 'home' ? t.hiDoneHome : t.hiDoneVerified}</div>
                ) : paying ? (
                  <div className="mb-5 rounded-[16px] border-[1.5px] border-ink bg-card px-4 py-3 text-[13px] font-bold text-ink flex items-center justify-center gap-2"><Spinner />{t.payingMsg}</div>
                ) : (
                  <div className="mb-5 rounded-[16px] border-[1.5px] border-ink bg-card px-4 py-4 text-left shadow-hard-sm">
                    <div className="text-[15px] font-bold tracking-head mb-1">{t.usTitle}</div>
                    <p className="text-[12.5px] text-ink/60 mb-3">{t.usSub}</p>
                    {/* Same size, same border; stacked full-width on phones, side by side from sm up. */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button onClick={() => payWithPlan('verified', result.id)} className="min-h-[46px] px-4 flex items-center justify-center text-center leading-tight rounded-pill border-[1.5px] border-ink font-bold text-[13px] hover:bg-ink hover:text-paper transition-colors">{t.usVerify}</button>
                      <button onClick={() => payWithPlan('home', result.id)} className="min-h-[46px] px-4 flex items-center justify-center text-center leading-tight rounded-pill border-[1.5px] border-ink bg-ink text-paper font-bold text-[13px] hover:bg-ink/90">{t.usHome}</button>
                    </div>
                  </div>
                )}

                <div className="flex gap-2.5 justify-center flex-wrap">
                  <button onClick={() => { close(); router.push('/cuenta'); }} className="px-6 py-3 bg-ink text-paper rounded-pill font-bold text-[14px] shadow-hard-soft">{t.doneDash}</button>
                  <button onClick={() => { const id = result.id; const scanning = result.scanning; close(); router.push(scanning || result.payment || result.duplicate ? '/cuenta/publicaciones' : `/propiedad/${id}`); }} className="px-6 py-3 border-2 border-ink rounded-pill font-semibold text-[14px]">{result.scanning || result.payment || result.duplicate ? t.scanView : t.doneView}</button>
                </div>

                {listingPay && result?.id && (
                  <ListingPaymentModal
                    propertyId={result.id}
                    kind="publish"
                    lang={lang}
                    propertyLabel={[(t.types.find(([v]) => v === f.ptype) || [])[1], f.neighborhood].filter(Boolean).join(' · ')}
                    onClose={() => setListingPay(false)}
                    onSuccess={() => { setResult((r) => ({ ...r, payment: null, scanning: true })); window.dispatchEvent(new Event('cl:listings-changed')); if (plan) { setListingPay(false); payWithPlan(plan, result.id); } }}
                  />
                )}
                {showHi && result?.id && (
                  <HighlightModal
                    propertyId={result.id}
                    plan={plan || 'verified'}
                    lang={lang}
                    propertyLabel={[(t.types.find(([v]) => v === f.ptype) || [])[1], f.neighborhood].filter(Boolean).join(' · ')}
                    onClose={() => setShowHi(false)}
                    onSuccess={() => { setHighlighted(true); setShowHi(false); }}
                  />
                )}
              </div>
            ) : phase === 'wacheck' ? (
              /* ---- CONFIRM THE LISTING'S WHATSAPP (a code to the number buyers will use) ---- */
              <div data-testid="sell-wa-check">
                <h2 className="text-[22px] font-bold tracking-head mb-1">{t.waCheckTitle}</h2>
                {!lp.sent ? (
                  <>
                    <p className="text-[14px] text-ink/55 mb-4">{t.waCheckSub(f.contact_phone)}</p>
                    <button onClick={sendLpCode} disabled={busy} className="w-full px-7 py-3.5 bg-ink text-paper rounded-pill font-bold text-[14px] shadow-hard-soft disabled:opacity-60 inline-flex items-center justify-center gap-2 min-h-[48px]" data-testid="sell-wa-check-send">
                      {busy ? <Spinner /> : t.waCheckSend}
                    </button>
                  </>
                ) : (
                  <>
                    <p className="text-[14px] text-ink/55 mb-4">{t.waCheckCode(lp.phone)}</p>
                    {lp.dev && <div className="mb-3 text-[12.5px] font-medium bg-amber-50 border border-amber-200 rounded-[12px] px-3.5 py-2.5">{t.waTest(lp.dev)}</div>}
                    <WaDeliveryNote phone={lp.phone} sentAt={lp.at} lang={lang} className="mb-3" />
                    <input value={lp.code} onChange={(e) => setLp((x) => ({ ...x, code: e.target.value.replace(/\D/g, '').slice(0, 6) }))} placeholder={t.codePh} inputMode="numeric" autoComplete="one-time-code" className={`${inputCls} text-center tracking-[0.3em] text-[18px] font-semibold`} onKeyDown={(e) => { if (e.key === 'Enter') verifyLpCode(); }} data-testid="sell-wa-check-code" autoFocus />
                    <button onClick={verifyLpCode} disabled={busy} className="w-full mt-4 px-7 py-3.5 bg-ink text-paper rounded-pill font-bold text-[14px] shadow-hard-soft disabled:opacity-60 inline-flex items-center justify-center min-h-[48px]" data-testid="sell-wa-check-verify">{busy ? <Spinner /> : t.verify}</button>
                    <button type="button" onClick={sendLpCode} disabled={busy} className="w-full mt-2 text-[13px] font-medium text-ink/55 hover:text-ink">{t.resend}</button>
                  </>
                )}
                {err && <div className="mt-4 text-[13px] font-medium text-red-700 bg-red-50 border border-red-200 rounded-[12px] px-3.5 py-2.5">{err}</div>}
                <div className="mt-5 flex items-center justify-between">
                  <button type="button" onClick={back} className="text-[13px] font-medium text-ink/55 hover:text-ink">{t.back}</button>
                  <button type="button" onClick={() => { setPhase(''); setErr(''); setStep(1); }} className="text-[13px] font-semibold underline">{t.waCheckChange}</button>
                </div>
              </div>
            ) : phase === 'otp' ? (
              /* ---- OTP VERIFY overlay ---- */
              <div>
                {!codeSent ? (
                  <>
                    <h2 className="text-[22px] font-bold tracking-head mb-1" data-testid="sell-verify-title">{emailTaken ? t.haveAccount : t.verifyTitle}</h2>
                    <p className="text-[14px] text-ink/55 mb-4">{emailTaken ? t.existsSub(f.email) : t.verifySub(f.email)}</p>
                    <button type="button" onClick={googleSignIn} className="w-full flex items-center justify-center gap-2.5 py-3 border-[1.5px] border-ink/25 rounded-pill font-semibold text-[14px] bg-card hover:border-ink transition-colors">
                      <svg width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.4 5.4 2.5 13.2l7.9 6.1C12.2 13.2 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.5 3-2.2 5.5-4.7 7.2l7.3 5.7c4.3-4 6.9-9.9 6.9-17.4z"/><path fill="#FBBC05" d="M10.4 28.3c-.5-1.4-.8-2.9-.8-4.3s.3-3 .8-4.3l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.5 10.6l7.9-6.3z"/><path fill="#34A853" d="M24 48c6.2 0 11.5-2 15.3-5.6l-7.3-5.7c-2 1.4-4.6 2.3-8 2.3-6.4 0-11.8-3.7-13.6-9.1l-7.9 6.3C6.4 42.6 14.6 48 24 48z"/></svg>
                      {t.googleBtn}
                    </button>
                    <div className="flex items-center gap-3 my-4">
                      <span className="flex-1 h-px bg-ink/12" /><span className="text-[12px] text-ink/40 font-mono">{t.orText}</span><span className="flex-1 h-px bg-ink/12" />
                    </div>
                    <div className="grid grid-cols-1 gap-2.5">
                      <button onClick={emailTaken ? sendExistingCode : sendOtp} disabled={busy} className="w-full px-7 py-3.5 bg-ink text-paper rounded-pill font-bold text-[14px] shadow-hard-soft disabled:opacity-60 inline-flex items-center justify-center min-h-[48px]" data-testid="sell-send-code">{busy && !sendingWa ? <Spinner /> : t.sendByEmail}</button>
                      {WHATSAPP_LOGIN && (
                        <button onClick={sendWaCode} disabled={busy} className="w-full px-7 py-3.5 bg-card text-ink border-[1.5px] border-ink rounded-pill font-bold text-[14px] disabled:opacity-60 inline-flex items-center justify-center gap-2 min-h-[48px]" data-testid="sell-send-wa">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="#25D366" aria-hidden="true"><path d="M.06 24l1.69-6.16A11.87 11.87 0 0 1 .16 11.9C.16 5.34 5.5 0 12.06 0a11.82 11.82 0 0 1 8.41 3.49 11.82 11.82 0 0 1 3.48 8.42c0 6.56-5.34 11.9-11.9 11.9a11.9 11.9 0 0 1-5.69-1.45L.06 24zm6.6-3.8c1.68.99 3.28 1.59 5.39 1.59 5.45 0 9.89-4.43 9.89-9.88A9.87 9.87 0 0 0 12.07 2c-5.46 0-9.89 4.43-9.9 9.88 0 2.23.65 3.9 1.75 5.65l-1 3.65 3.74-.98zm11.39-5.46c-.07-.12-.27-.2-.57-.35-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.39-1.47-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.08 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41z"/></svg>
                          {sendingWa ? <Spinner /> : t.sendByWa}
                        </button>
                      )}
                    </div>
                    {err && <div className="mt-4 text-[13px] font-medium text-red-700 bg-red-50 border border-red-200 rounded-[12px] px-3.5 py-2.5">{err}</div>}
                  </>
                ) : channel === 'whatsapp' ? (
                  <>
                    <h2 className="text-[22px] font-bold tracking-head mb-1">{t.otpTitle}</h2>
                    <p className="text-[14px] text-ink/55 mb-4">{t.waOtpSub(waPhone)}</p>
                    {waDev && <div className="mb-3 text-[12.5px] font-medium bg-amber-50 border border-amber-200 rounded-[12px] px-3.5 py-2.5">{t.waTest(waDev)}</div>}
                    <WaDeliveryNote phone={waPhone} sentAt={waSentAt} lang={lang} className="mb-3" />
                    <input value={waCode} onChange={(e) => setWaCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder={t.codePh} inputMode="numeric" autoComplete="one-time-code" className={`${inputCls} text-center tracking-[0.3em] text-[18px] font-semibold`} onKeyDown={(e) => { if (e.key === 'Enter') verifyWaCode(); }} data-testid="sell-wa-code" autoFocus />
                    <button onClick={verifyWaCode} disabled={busy} className="w-full mt-4 px-7 py-3.5 bg-ink text-paper rounded-pill font-bold text-[14px] shadow-hard-soft disabled:opacity-60 inline-flex items-center justify-center min-h-[48px]">{busy ? <Spinner /> : t.verify}</button>
                    <button type="button" onClick={sendWaCode} disabled={busy} className="w-full mt-2 text-[13px] font-medium text-ink/55 hover:text-ink">{t.resend}</button>
                    {err && <div className="mt-4 text-[13px] font-medium text-red-700 bg-red-50 border border-red-200 rounded-[12px] px-3.5 py-2.5">{err}</div>}
                  </>
                ) : emailTaken ? (
                  <>
                    <h2 className="text-[22px] font-bold tracking-head mb-1">{t.haveAccount}</h2>
                    <p className="text-[14px] text-ink/55 mb-4">{t.haveAccountSub(f.email)}</p>
                    <input value={loginCode} onChange={(e) => setLoginCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder={t.codePh} inputMode="numeric" autoComplete="one-time-code" className={`${inputCls} text-center tracking-[0.3em] text-[18px] font-semibold`} onKeyDown={(e) => { if (e.key === 'Enter') doLogin(); }} data-testid="sell-login-code" autoFocus />
                    <button onClick={doLogin} disabled={busy} className="w-full mt-4 px-7 py-3.5 bg-ink text-paper rounded-pill font-bold text-[14px] shadow-hard-soft disabled:opacity-60 inline-flex items-center justify-center min-h-[48px]">{busy ? <Spinner /> : t.login}</button>
                    <button type="button" onClick={sendLoginCode} disabled={busy} className="w-full mt-2 text-[13px] font-medium text-ink/55 hover:text-ink">{t.resend}</button>
                    {err && <div className="mt-4 text-[13px] font-medium text-red-700 bg-red-50 border border-red-200 rounded-[12px] px-3.5 py-2.5">{err}</div>}
                  </>
                ) : (
                  <>
                    <h2 className="text-[22px] font-bold tracking-head mb-2">{t.otpTitle}</h2>
                    <p className="text-[14px] text-ink/55 mb-4">{t.otpSub(f.email)}</p>
                    <input value={code} onChange={(e) => setCode(e.target.value)} placeholder={t.codePh} inputMode="numeric" autoComplete="one-time-code" className={`${inputCls} text-center tracking-[0.3em] text-[18px] font-semibold`} onKeyDown={(e) => { if (e.key === 'Enter') verifyOtp(); }} data-testid="sell-otp-code" autoFocus />
                    <button onClick={verifyOtp} disabled={busy} className="w-full mt-4 px-7 py-3.5 bg-ink text-paper rounded-pill font-bold text-[14px] shadow-hard-soft disabled:opacity-60">{busy ? t.verifying : t.verify}</button>
                    <button onClick={sendOtp} disabled={busy} className="w-full mt-2 text-[13px] font-medium text-ink/55 hover:text-ink">{t.resend}</button>
                  </>
                )}
                <button type="button" onClick={back} className="mt-5 text-[13px] font-medium text-ink/55 hover:text-ink" data-testid="sell-otp-back">{t.back}</button>
              </div>
            ) : (
              <>
                {/* ---- STEP 0 · Operation ---- */}
                {step === 0 && (
                  <div>
                    <h2 className="text-[22px] font-bold tracking-head mb-4">{t.q1}</h2>
                    <div className="flex gap-3">
                      <button onClick={() => { set('mode', 'venta'); setStep(1); }} className={pickCls(f.mode === 'venta')}>{t.sell}</button>
                      <button onClick={() => { set('mode', 'alquiler'); setStep(1); }} className={pickCls(f.mode === 'alquiler')}>{t.rent}</button>
                    </div>
                  </div>
                )}

                {/* ---- STEP 1 · Seller + name + EMAIL ---- */}
                {step === 1 && (
                  <div>
                    <h2 className="text-[22px] font-bold tracking-head mb-4">{t.q2}</h2>
                    <div className="flex gap-3">
                      <button onClick={() => set('seller_type', 'owner')} className={pickCls(f.seller_type === 'owner')}>{t.owner}</button>
                      <button onClick={() => set('seller_type', 'agent')} className={pickCls(f.seller_type === 'agent')}>{t.agent}</button>
                    </div>
                    {f.seller_type && !user && (
                      <div className="mt-5">
                        <label className={labelCls}>{t.name}</label>
                        <input value={f.contact_name} onChange={(e) => set('contact_name', e.target.value)} placeholder={t.namePh} className={`${inputCls} mb-3`} autoComplete="name" />
                        <label className={labelCls}>{t.email}</label>
                        <input value={f.email} onChange={(e) => set('email', e.target.value)} placeholder={t.emailPh} className={inputCls} autoComplete="email" inputMode="email" type="email" />
                      </div>
                    )}
                    {f.seller_type && (
                      <div className={user ? 'mt-5' : 'mt-3'}>
                        <label className={labelCls}>{t.fWa}</label>
                        <input value={f.contact_phone} onChange={(e) => set('contact_phone', e.target.value)}
                          placeholder={`+${COUNTRY.phonePrefix} ${(COUNTRY.phonePlaceholder || '').replace(/^0/, '')}`} className={inputCls} inputMode="tel" autoComplete="tel" type="tel" data-testid="sell-phone" />
                      </div>
                    )}
                    {/* Terms of Service opt-in — required to continue (consent before we store anything). */}
                    {f.seller_type && (
                      <label className="mt-4 flex items-start gap-2.5 text-[13px] leading-snug text-ink/75 cursor-pointer select-none">
                        <input type="checkbox" checked={termsOk} onChange={(e) => { setTermsOk(e.target.checked); if (e.target.checked && err === t.errTerms) setErr(''); }} className="mt-[2px] w-4 h-4 accent-ink shrink-0 cursor-pointer" data-testid="sell-terms" />
                        <span>{t.termsPre}<a href="/terminos" target="_blank" rel="noopener" className="underline font-semibold text-ink">{t.termsLink}</a>{t.termsMid}<a href="/privacidad" target="_blank" rel="noopener" className="underline font-semibold text-ink">{t.privacyLink}</a></span>
                      </label>
                    )}
                  </div>
                )}

                {/* ---- STEP 2 · Location ---- */}
                {step === 2 && (
                  <div>
                    <h2 className="text-[22px] font-bold tracking-head mb-1">{t.q3}</h2>
                    <p className="text-[13px] text-ink/50 mb-4">{t.addrHint}</p>
                    <AddressAutocomplete value={f.addressText} onChange={(v) => setF((s) => ({ ...s, addressText: v, lat: '', lng: '' }))} onSelect={({ neighborhood, city, street, lat, lng }) => { locDirty.current = false; setPicker(null); setGeo({ neighborhood, city, lat: lat ?? '', lng: lng ?? '', source: 'google' }); setF((s) => ({ ...s, neighborhood, city, street: street || '', lat: lat ?? '', lng: lng ?? '', pinSource: lat != null ? 'google' : '' })); }} placeholder={t.addrPh} className={inputCls} />
                    {/* after an address is picked: the Barrio and Ciudad Google found, both editable.
                        Changing one looks the pin up again (relocate); not found exactly in that
                        city → the map opens to place it (PinPickerModal) */}
                    {(f.city || f.neighborhood) && !streetOk ? (
                      <p className="mt-2 text-[13px] font-medium text-red-600" data-testid="sell-street-error">{t.errStreet}</p>
                    ) : null}
                    {f.city || f.neighborhood ? (
                      <>
                        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <label className="block"><span className={labelCls}>{t.barrio}</span>
                            <input value={f.neighborhood} onChange={setLocField('neighborhood')} onBlur={relocate} placeholder={t.barrioPh} className={inputCls} data-testid="sell-barrio" />
                          </label>
                          <label className="block"><span className={labelCls}>{t.ciudad}</span>
                            <input value={f.city} onChange={setLocField('city')} onBlur={relocate} className={inputCls} data-testid="sell-city" />
                          </label>
                        </div>
                        <div className="mt-2 text-[13px]" data-testid="sell-pin-status">
                          {pinBusy ? <span className="text-ink/55">{t.pinLocating}</span>
                            : f.pinSource === 'approx' ? (
                              <div className="rounded-[14px] border-[1.5px] border-amber-500/60 bg-amber-50 px-4 py-3">
                                <p className="font-medium text-ink/80">{t.pinApprox}</p>
                                <button type="button" onClick={() => openPicker({ lat: Number(f.lat), lng: Number(f.lng) }, 'area')} className="mt-2 font-bold underline" data-testid="sell-pin-open">{t.pinOpen}</button>
                              </div>
                            ) : f.lat !== '' ? (
                              // always offered once there's an address — even when Google found it exactly,
                              // the seller checks the pin is on their property and can move it
                              <div className="rounded-[14px] border-[1.5px] border-ink/15 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                                <p className="text-ink/70">{f.pinSource === 'owner' ? t.pinOk : t.pinCheck}</p>
                                <button type="button" onClick={() => openPicker({ lat: Number(f.lat), lng: Number(f.lng) }, 'street')} className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-pill border-[1.5px] border-ink font-semibold text-ink hover:bg-ink/5" data-testid="sell-pin-adjust">
                                  <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="#E53935"><path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" /></svg>
                                  {t.pinAdjust}
                                </button>
                              </div>
                            ) : null}
                        </div>
                        <PinPickerModal open={!!picker} start={picker?.start} zoom={picker?.zoom} expected={picker?.expected} city={f.city} t={t}
                          onClose={() => setPicker(null)}
                          onConfirm={(p) => { setPicker(null); if (p) { setF((x) => ({ ...x, lat: p.lat, lng: p.lng, pinSource: 'owner' })); track('sell_pin_placed', { edit: !!editId }); } }} />
                      </>
                    ) : null}
                    <div className="mt-4"><span className={labelCls}>{t.fType}</span>
                      <TypePicker value={f.ptype} options={t.types} placeholder={t.typePh} invalid={!!errs.ptype}
                        onChange={(v) => { set('ptype', v); setErrs((er) => (er.ptype ? { ...er, ptype: undefined } : er)); if (err === t.errType) setErr(''); }} />
                      <FErr k="ptype" />
                    </div>
                  </div>
                )}

                {/* ---- STEP 3 · Details ---- */}
                {step === 3 && (
                  <div>
                    <h2 className="text-[22px] font-bold tracking-head mb-1">{t.d4Title}</h2>
                    <p className="text-[13px] text-ink/50 mb-4">{t.d4Sub}</p>
                    <div className="grid grid-cols-1 gap-3">
                      {/* price (long) + area (small) on one row — price is fluid so it
                          gets the width; area + currency stay compact. Fits down to ~360px. */}
                      <div className="flex gap-3">
                        <label className="flex-1 min-w-0"><span className={labelCls}>{t.fPrice(f.mode)}</span>
                          <div className="flex gap-2">
                            <input value={priceShown(f.price)} onChange={(e) => { const v = e.target.value; setF((s) => ({ ...s, price: nextPriceInput(priceShown(s.price), v) })); setErrs((er) => (er.price ? { ...er, price: undefined } : er)); }} inputMode="numeric" data-testid="sell-price" placeholder={t.fPricePh(f.mode)} className={`${fieldCls('price')} flex-1 min-w-0`} />
                            <select value={priceCurrency} onChange={setField('currency')} data-testid="sell-currency"
                              className={`px-2.5 py-[13px] border-[1.5px] rounded-input bg-card font-medium text-[15px] outline-none cursor-pointer w-[96px] sm:w-[104px] shrink-0 ${errs.currency ? 'border-red-500 focus:border-red-600' : 'border-ink/30 focus:border-ink'} ${priceCurrency ? '' : 'text-ink/45'}`}>
                              <option value="" disabled>{t.currencyPh}</option>
                              <option value="USD" className="text-ink">US$</option>
                              {COUNTRY.currencyCode !== 'USD' && <option value={COUNTRY.currencyCode} className="text-ink">{COUNTRY.currencySymbol}</option>}
                            </select>
                          </div>
                          <FErr k="price" />
                          <FErr k="currency" />
                          {COUNTRY.storeLocalAsUsd && priceCurrency === COUNTRY.currencyCode && <span className="block mt-1 text-[12px] text-ink/55">{t.extraNote}</span>}
                        </label>
                        <label className="w-[86px] sm:w-[116px] shrink-0"><span className={labelCls}>{t.fArea}</span>
                          <input value={f.area} onChange={setField('area')} inputMode="numeric" placeholder="120" className={fieldCls('area')} /><FErr k="area" />
                        </label>
                      </div>
                      {hasRooms(f.ptype) ? (
                        <div className="flex gap-3">
                          <label className="flex-1"><span className={labelCls}>{t.beds}</span>
                            <input value={f.bedrooms} onChange={setField('bedrooms')} inputMode="numeric" maxLength={2} placeholder="3" className={inputCls} data-testid="sell-bedrooms" />
                          </label>
                          <label className="flex-1"><span className={labelCls}>{t.baths}</span>
                            <input value={f.bathrooms} onChange={setField('bathrooms')} inputMode="numeric" maxLength={2} placeholder="2" className={inputCls} data-testid="sell-bathrooms" />
                          </label>
                        </div>
                      ) : null}
                      <label className="col-span-full"><span className={labelCls}>{t.fDesc}</span>
                        <textarea value={f.description} onChange={setField('description')} rows={3} placeholder={t.fDescPh} className={`${inputCls} resize-y`} />
                      </label>
                    </div>
                    <div onClick={() => fileRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addPhotos(e.dataTransfer.files); }}
                      className={`mt-3 border-[1.5px] border-dashed rounded-[16px] p-6 text-center bg-card cursor-pointer ${errs.photos ? 'border-red-500' : 'border-ink/35 hover:border-ink'}`}>
                      <div className="text-[14px] font-semibold mb-0.5">{t.fPhotos}</div>
                      <div className="font-mono text-[11px] text-ink/45">{photos.length ? t.photosChosen(photos.length) : t.fPhotosSub}</div>
                      <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => addPhotos(e.target.files)} />
                    </div>
                    <FErr k="photos" />
                    {photos.length > 0 && (
                      <div className="grid grid-cols-4 sm:grid-cols-5 gap-2 mt-3">
                        {photos.map((p, i) => (
                          <div key={i} className="relative aspect-square rounded-[10px] overflow-hidden border border-ink/15">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={p.url} alt="" className="w-full h-full object-cover" />
                            <button onClick={(e) => { e.stopPropagation(); removePhoto(i); }} className="absolute top-1 right-1 w-5 h-5 rounded-pill bg-ink text-paper text-[11px] leading-none flex items-center justify-center">×</button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ---- STEP 4 · Confirm + visibility + publish ---- */}
                {step === 4 && (
                  <div>
                    <h2 className="text-[22px] font-bold tracking-head mb-1">{t.cTitle}</h2>
                    <p className="text-[13px] text-ink/50 mb-4">{t.cSub}</p>
                    <div className="rounded-[16px] border-[1.5px] border-ink/15 bg-card p-4" data-testid="sell-summary">
                      {photos.length > 0 && (
                        <div className="flex items-center gap-1.5 mb-3">
                          {photos.slice(0, 5).map((p, i) => (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img key={i} src={p.url} alt="" className="w-12 h-12 rounded-[8px] object-cover border border-ink/10 shrink-0" />
                          ))}
                          <span className="ml-1 font-mono text-[11px] text-ink/50">{t.cPhotos(photos.length)}</span>
                        </div>
                      )}
                      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[13px]">
                        {[
                          [t.cOp, `${f.mode === 'venta' ? t.sell : t.rent} · ${(t.types.find(([v]) => v === f.ptype) || [])[1] || ''}`],
                          [t.cAddr, [f.street, f.neighborhood, f.city].filter(Boolean).join(' · ')],
                          [t.fPrice(f.mode), `${curSymbol(priceCurrency)} ${priceShown(f.price)}${f.area ? ` · ${f.area} m²` : ''}`],
                          [t.cPhone, f.contact_phone],
                          [t.cContact, [f.seller_type === 'agent' ? t.agent : t.owner, f.contact_name, f.email].filter(Boolean).join(' · ')],
                          ...(f.description.trim() ? [[t.fDesc, f.description.trim().length > 110 ? `${f.description.trim().slice(0, 110)}…` : f.description.trim()]] : []),
                        ].map(([k, v]) => (
                          <Fragment key={k}><dt className="text-ink/50 whitespace-nowrap">{k}</dt><dd className="font-semibold text-ink break-words min-w-0">{v}</dd></Fragment>
                        ))}
                      </dl>
                    </div>
                    <label className="mt-4 flex items-start gap-2.5 text-[14px] font-semibold leading-snug cursor-pointer select-none">
                      <input type="checkbox" checked={confirmOk} onChange={(e) => { setConfirmOk(e.target.checked); if (e.target.checked && err === t.errConfirm) setErr(''); }} className="mt-[2px] w-4 h-4 accent-ink shrink-0 cursor-pointer" data-testid="sell-confirm" />
                      {/* Listing Agreement (Terms §4) in a new tab. A link inside a <label> doesn't toggle the box (HTML spec). */}
                      <span>{t.cCheck}{' '}<a href="/terminos#acuerdo-de-publicacion" target="_blank" rel="noopener" className="underline decoration-ink/40 hover:decoration-ink" data-testid="sell-agreement-link">{t.cAgree}</a></span>
                    </label>

                    {/* Free listings per month (lib/paidListings.js): the price, before publishing. */}
                    {!editId && quota?.enabled && quota.paymentRequired && (
                      <div className="mt-4 rounded-[16px] border-[1.5px] border-ink bg-card px-4 py-3.5" data-testid="sell-paid-note">
                        <div className="text-[13px] font-semibold mb-1.5">{t.paidNote(quota.freePerMonth)}</div>
                        <div className="flex items-center gap-2 flex-wrap">
                          {quota.discountPct > 0 && <StrikePrice className="text-[21px] leading-none" data-testid="sell-list-price">{quota.listPrice}</StrikePrice>}
                          {quota.discountPct > 0 && <span className="text-[10.5px] font-bold bg-ink text-paper px-2 py-0.5 rounded-pill">{quota.discountPct}% OFF</span>}
                          <span className="text-[22px] font-bold tracking-head leading-none">{quota.price}</span>
                          {quota.local?.price && <span className="text-[12px] font-semibold text-ink/55">{quota.local.price}</span>}
                        </div>
                        <div className="mt-1.5 text-[12px] font-semibold text-ink/55">{t.paidLive(quota.days)}</div>
                      </div>
                    )}

                    {/* Promotion plans — two prominent, mutually-exclusive boxes. On a paid
                        listing the plan is charged right after the listing's own payment. */}
                    {editId && editPromo && (
                      <div className="mt-4 rounded-[14px] border-[1.5px] border-ink/30 bg-card px-4 py-3 text-[13px] font-semibold flex items-center gap-2"><VerifiedIcon className="w-4 h-4" />{t.activePlan(editPromo.plan === 'home', new Date(editPromo.until).toLocaleDateString(localeFor(lang, 'es-PY'), { day: 'numeric', month: 'long' }))}</div>
                    )}
                    {(!editId || editPromo?.plan !== 'home') && <div className="mt-4">
                      <div className="text-[13px] font-semibold mb-2">{t.planTitle}</div>
                      <div className="grid gap-2.5">
                        {!(editId && editPromo?.plan === 'verified') && <PlanBox on={plan === 'verified'} onClick={() => setPlan((p) => (p === 'verified' ? null : 'verified'))} title={t.v5Title} price={t.v5Price} benefits={[]} icon={<VerifiedIcon className="w-4 h-4" />} />}
                        <PlanBox on={plan === 'home'} onClick={() => setPlan((p) => (p === 'home' ? null : 'home'))} title={t.v20Title} price={t.v20Price} benefits={[]} icon={<VerifiedIcon className="w-4 h-4" />} badge={<RecommendedTag lang={lang} className="text-[8px] px-1.5 py-0.5" />} />
                      </div>
                    </div>}
                  </div>
                )}

                {err && <div className="mt-4 text-[13px] font-medium text-red-700 bg-red-50 border border-red-200 rounded-[12px] px-3.5 py-2.5">{err}</div>}

                {/* nav */}
                {step > 0 && (
                  <div className="flex items-center justify-between gap-2 mt-6">
                    <button onClick={back} className="text-[13px] font-medium text-ink/55 hover:text-ink shrink-0">{t.back}</button>
                    {step < 4 ? (
                      <button onClick={next} disabled={busy} className="px-7 py-3 bg-ink text-paper rounded-pill font-bold text-[14px] shadow-hard-soft disabled:opacity-60 inline-flex items-center justify-center min-w-[108px]">{busy ? <Spinner /> : t.next}</button>
                    ) : (
                      editId ? (
                        <button onClick={() => saveEdit()} disabled={busy} data-testid="sell-save-edit" className="px-7 py-3 bg-ink text-paper rounded-pill font-bold text-[14px] shadow-hard-soft disabled:opacity-60">{busy ? t.savingEdit : plan === 'home' ? t.saveHome : plan === 'verified' ? t.saveVerified : t.saveEdit}</button>
                      ) : <button onClick={() => publish(plan)} disabled={busy} data-testid="sell-publish" className="px-7 py-3 bg-ink text-paper rounded-pill font-bold text-[14px] shadow-hard-soft disabled:opacity-60">{busy ? t.publishing : quota?.enabled && quota.paymentRequired ? t.publishPaid(quota.price, plan) : (plan === 'home' ? t.publishHome : plan === 'verified' ? t.publishVerified : t.publishBtn)}</button>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </SellFlowContext.Provider>
  );
}
