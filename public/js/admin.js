// public/js/admin.js
import { auth, storage, db } from "../firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { ref, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js";
import { collection, getDocs } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

let isRestoringFromUrl = false;


const STORAGE_PATH = "vehicules_final.json";

// Pagination
const PAGE_SIZE = 60;
let currentPage = 1;

// UI
const statusText = document.getElementById("statusText");
const countText  = document.getElementById("countText");
const cardsEl    = document.getElementById("cards");
const pagerEl    = document.getElementById("pager");

const qEl         = document.getElementById("q");
const sortEl      = document.getElementById("sort");
const resetBtn    = document.getElementById("resetBtn");

const sourceEl    = document.getElementById("source");
const marqueEl    = document.getElementById("marque");
const modeleEl    = document.getElementById("modele");
const energieEl   = document.getElementById("energie");
const boiteEl     = document.getElementById("boite");
const carrosEl    = document.getElementById("carrosserie");

const priceMinEl  = document.getElementById("priceMin");
const priceMaxEl  = document.getElementById("priceMax");
const kmMaxEl     = document.getElementById("kmMax");
const yearMinEl   = document.getElementById("yearMin");
const yearMaxEl   = document.getElementById("yearMax");

// Buttons
document.getElementById("logoutBtn").onclick = async () => {
  await signOut(auth);
  window.location.href = "index.html";
};

document.getElementById("refreshBtn").onclick = async () => {
  await loadVehicules(); // recharge JSON + marges
};

// 🔒 protection
onAuthStateChanged(auth, (user) => {
  if (!user) window.location.href = "index.html";
});

// Data cache
let ALL = [];
let INDEX = null;

// Marges cache Firestore (clé normalisée)
let MARGES_BY_TYPE = new Map(); 
// ✅ Marges manuelles par véhicule (Firestore)
let MARGES_BY_VEHICULE = new Map();
// key = vehicule.id
// value = { valeur, type }

// key = carrosserie.toLowerCase().trim()
// value = { occasion: {type,value} | null, neuf: {type,value} | null }

async function loadMargesVehiculesFromFirestore(){
  MARGES_BY_VEHICULE.clear();

  const snap = await getDocs(collection(db, "vehicules"));
  snap.forEach(docSnap => {
    const id = docSnap.id;
    const data = docSnap.data();
    if (data?.marge_manuelle?.valeur){
      MARGES_BY_VEHICULE.set(id, data.marge_manuelle);
    }
  });
}


// ------------------ utils ------------------
function normStr(s){ return String(s ?? "").trim(); }
function lower(s){ return normStr(s).toLowerCase(); }

// ✅ NORMALISATION CARROSSERIE (clé unique)
function getCarrosserieKey(v){
  const raw = normStr(v?.carrosserie);
  return raw ? raw.toLowerCase() : "sans carrosserie";
}


function toNum(v){
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const x = Number(String(v).replace(/\s/g,"").replace(",",".")); 
  return Number.isFinite(x) ? x : null;
}

function safeNumber(val){
  const n = toNum(val);
  if (n === null) return "";
  return n.toLocaleString("fr-FR");
}

function parseYear(date_mec){
  const s = normStr(date_mec);
  const m = s.match(/(19|20)\d{2}/);
  return m ? Number(m[0]) : null;
}

function pickPhoto(v){
  const photos = v?.photos;
  if (Array.isArray(photos) && photos.length) return photos[0];
  return "";
}

// ✅ NEW: référence multi-flux (comme côté client)
function getVehiculeRef(v){
  return (
    normStr(v?.reference) ||
    normStr(v?.ref) ||
    normStr(v?.code) ||
    normStr(v?.stock_id) ||
    normStr(v?.vehicle_id) ||
    normStr(v?.id) ||
    ""
  );
}

// ✅ prix de base : on prend prix_final si dispo
function getBasePrice(v){
  return (v?.prix_final ?? v?.prix_original ?? v?.prix ?? null);
}

// ✅ prix effectif : si marge calculée, on affiche le prix avec marge
function getEffectivePrice(v){
  if (v?._price_with_margin !== null && v?._price_with_margin !== undefined) return v._price_with_margin;
  return getBasePrice(v);
}

// ------------------ fournisseur / source helpers (Auto-Gestion first) ------------------
function normalizeKey(s){
  return normStr(s).toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

function getRawSource(v){
  return (
    v?.source ??
    v?.provider ??
    v?.fournisseur ??
    v?.vendor ??
    v?.feed ??
    v?.flux ??
    v?.stock_source ??
    v?.import_source ??
    ""
  );
}

// ✅ source normalisée pour tri "Auto-Gestion" en premier
function getSourceKey(v){
  if (v && v._sourceKey) return v._sourceKey;
  const k = normalizeKey(getRawSource(v));
  if (k.includes("autogestion") || (k.includes("auto") && k.includes("gestion"))) return "autogestion";
  return k;
}

function isAutoGestion(v){
  return getSourceKey(v) === "autogestion";
}

// ✅ 0km : tolérance <= 50 km (souvent 0/10/20/30km)
function isZeroKm(v){
  const km = toNum(v?.kilometrage);
  if (km === null) return false;
  return km <= 50;
}

// ------------------ marges helpers ------------------
function normalizeMargeDoc(data){
  if (!data) return { occasion: null, neuf: null };

  // nouveau format
  if (data.occasion || data.neuf){
    const occ = data.occasion && data.occasion.type ? { type: data.occasion.type, value: toNum(data.occasion.value) } : null;
    const neuf = data.neuf && data.neuf.type ? { type: data.neuf.type, value: toNum(data.neuf.value) } : null;

    return {
      occasion: (occ && occ.value !== null) ? occ : null,
      neuf: (neuf && neuf.value !== null) ? neuf : null
    };
  }

  // ancien format (fallback)
  if (data.type && data.value !== undefined){
    const val = toNum(data.value);
    return { occasion: (val !== null ? { type: data.type, value: val } : null), neuf: null };
  }

  return { occasion: null, neuf: null };
}

// ✅ applique marge sur UN véhicule (sans async)
// Règles :
// - Auto-Gestion => aucune marge
// - sinon : si 0km => marge "neuf", sinon "occasion"
// - si la marge ciblée est vide mais l’autre existe => fallback sur l’autre (pratique)
function applyMarginToVehicule(v){
  const base = toNum(getBasePrice(v));
  if (base === null){
    v._margin_applied = false;
    v._price_base = null;
    v._price_with_margin = null;
    return;
  }

  v._price_base = base;

  // -------------------------------------------------
  // 🔒 Auto-Gestion : jamais de marge
  // -------------------------------------------------
  if (isAutoGestion(v)){
    v._margin_applied = false;
    v._price_with_margin = base;
    v._margin_label = "";
    v._margin_type = "";
    v._margin_value = null;
    return;
  }

  // -------------------------------------------------
  // 🟠 PRIORITÉ ABSOLUE : marge manuelle véhicule
  // (Firestore → collection vehicules)
  // -------------------------------------------------
  const manual = MARGES_BY_VEHICULE.get(String(v?.id));
  if (manual?.valeur !== undefined){
    const val = toNum(manual.valeur);
    const type = manual.type;

    if (val !== null && type){
      let out = base;
      if (type === "percent") out = Math.round(base * (1 + val / 100));
      if (type === "fixe" || type === "fixed") out = Math.round(base + val);

      v._margin_applied = true;
      v._price_with_margin = out;
      v._margin_type = type;
      v._margin_value = val;
      v._margin_label = "Spécifique"; // badge clair en UI

      return; // ⛔ STOP : aucune marge carrosserie ne s’applique
    }
  }

  // -------------------------------------------------
  // 🟡 Marge globale par carrosserie
  // -------------------------------------------------
  const carKey = getCarrosserieKey(v);
  const mDoc = MARGES_BY_TYPE.get(carKey);


  if (!mDoc){
    v._margin_applied = false;
    v._price_with_margin = base;
    v._margin_label = "";
    return;
  }

  const target = isZeroKm(v) ? "neuf" : "occasion";
  const other  = target === "neuf" ? "occasion" : "neuf";

  let m = mDoc?.[target] || null;
  let usedLabel = (target === "neuf") ? "0 km" : "Occasion";

  // fallback si vide
  if (!m && mDoc?.[other]){
    m = mDoc[other];
    usedLabel = (other === "neuf") ? "0 km" : "Occasion";
  }

  if (!m || !m.type || toNum(m.value) === null){
    v._margin_applied = false;
    v._price_with_margin = base;
    v._margin_label = "";
    return;
  }

  const type = m.type;
  const value = toNum(m.value);

  let out = base;
  if (type === "percent") out = Math.round(base * (1 + value / 100));
  if (type === "fixed") out = Math.round(base + value);

  v._margin_applied = true;
  v._price_with_margin = out;
  v._margin_type = type;
  v._margin_value = value;
  v._margin_label = usedLabel; // "Occasion" ou "0 km"
}


// applique marges à tous les véhicules
function applyMarginsToAll(){
  for (const v of ALL) applyMarginToVehicule(v);
}

// ------------------ index / filters ------------------
// ------------------ index / filters ------------------
function buildIndex(list){
  const sources = new Set();
  const marques = new Set();
  const energies= new Set();
  const boites  = new Set();
  const carros  = new Set();
  const marqueToModeles = new Map();

  for (const v of list){
    const source = normStr(v.source);
    const marque = normStr(v.marque);
    const modele = normStr(v.modele);
    const energie= normStr(v.energie);
    const boite  = normStr(v.boite_de_vitesse);

    // ✅ NORMALISATION CARROSSERIE
    const car = normStr(v.carrosserie) || "sans carrosserie";

    if (source) sources.add(source);
    if (marque) marques.add(marque);
    if (energie) energies.add(energie);
    if (boite) boites.add(boite);
    if (car) carros.add(car);

    if (marque && modele){
      if (!marqueToModeles.has(marque)) {
        marqueToModeles.set(marque, new Set());
      }
      marqueToModeles.get(marque).add(modele);
    }
  }

  const sortAlpha = (a,b) =>
    a.localeCompare(b, "fr", { sensitivity:"base" });

  return {
    sources: Array.from(sources).sort(sortAlpha),
    marques: Array.from(marques).sort(sortAlpha),
    energies:Array.from(energies).sort(sortAlpha),
    boites:  Array.from(boites).sort(sortAlpha),
    carros:  Array.from(carros).sort(sortAlpha),
    marqueToModeles
  };
}


function fillSelect(selectEl, values, placeholder="Tous"){
  selectEl.innerHTML = "";
  const opt0 = document.createElement("option");
  opt0.value = "";
  opt0.textContent = placeholder;
  selectEl.appendChild(opt0);

  for (const v of values){
    const opt = document.createElement("option");
    opt.value = v;
    opt.textContent = v;
    selectEl.appendChild(opt);
  }
}

function readStateFromUrl(){
  const p = new URLSearchParams(window.location.search);
  const get = (k) => p.get(k) ?? "";

  qEl.value        = get("q");
  sortEl.value     = get("sort") || "newest";
  sourceEl.value   = get("source");
  marqueEl.value   = get("marque");
  energieEl.value  = get("energie");
  boiteEl.value    = get("boite");
  carrosEl.value   = get("carrosserie");

  priceMinEl.value = get("pmin");
  priceMaxEl.value = get("pmax");
  kmMaxEl.value    = get("kmmax");
  yearMinEl.value  = get("ymin");
  yearMaxEl.value  = get("ymax");

  const pageUrl = toNum(get("page"));
  currentPage = pageUrl && pageUrl > 0 ? Math.floor(pageUrl) : 1;

  // modele après fillModelesByMarque()
  modeleEl.value   = get("modele");
}

function pushStateToUrl(){
  const p = new URLSearchParams();
  const put = (k,v) => { if (v !== null && v !== undefined && String(v).trim() !== "") p.set(k, v); };

  put("q", qEl.value.trim());
  put("sort", sortEl.value);

  put("source", sourceEl.value);
  put("marque", marqueEl.value);
  put("modele", modeleEl.value);
  put("energie", energieEl.value);
  put("boite", boiteEl.value);
  put("carrosserie", carrosEl.value);

  put("pmin", priceMinEl.value);
  put("pmax", priceMaxEl.value);
  put("kmmax", kmMaxEl.value);
  put("ymin", yearMinEl.value);
  put("ymax", yearMaxEl.value);

  put("page", String(currentPage));

  const newUrl = `${window.location.pathname}?${p.toString()}`;
  window.history.replaceState({}, "", newUrl);
}

function fillModelesByMarque(){
  const marque = marqueEl.value;
  let modeles = [];
  if (marque && INDEX?.marqueToModeles?.has(marque)){
    modeles = Array.from(INDEX.marqueToModeles.get(marque))
      .sort((a,b)=>a.localeCompare(b,"fr",{sensitivity:"base"}));
  } else {
    modeles = [];
  }
  fillSelect(modeleEl, modeles, marque ? "Tous (modèles)" : "Choisir une marque");
  if (modeleEl.value && !modeles.includes(modeleEl.value)) modeleEl.value = "";
}

// ------------------ rendering ------------------
function createCard(v){
  const card = document.createElement("div");
  card.className = "card";

  const photo = pickPhoto(v);
  const marque = v?.marque ?? "";
  const modele = v?.modele ?? "";
  const energie = v?.energie ?? "";
  const km = v?.kilometrage ?? "";
  const source = v?.source ?? "";

  const refTxt = getVehiculeRef(v);

  const base = v?._price_base ?? toNum(getBasePrice(v));
  const final = v?._price_with_margin ?? base;

  const baseTxt = base !== null ? `${safeNumber(base)} €` : "";
  const finalTxt = final !== null ? `${safeNumber(final)} €` : "";

  const marginBadge = isAutoGestion(v)
    ? `<span class="badge">Auto-Gestion : pas de marge</span>`
    : (v?._margin_applied
        ? `<span class="badge">Marge ${v._margin_label ? `(${v._margin_label}) ` : ""}${v._margin_type === "percent" ? `+${v._margin_value}%` : `+${safeNumber(v._margin_value)}€`}</span>`
        : `<span class="badge">Aucune marge</span>`
      );

  // ✅ NEW: badge source + label Auto-Gestion
  const sourceBadge = source ? `<span class="badge">${source}</span>` : (isAutoGestion(v) ? `<span class="badge">Auto-Gestion</span>` : "");

  card.innerHTML = `
    <div class="card-photo">
      <img src="${photo}" alt="">
    </div>

    <div class="content">
      <h3>${marque} ${modele}</h3>

      ${refTxt ? `<div style="font-size:12px;color:#666;margin:-2px 0 8px 0;">Réf : <strong>${refTxt}</strong></div>` : ""}

      <div class="meta">
        <span>${safeNumber(km)} km</span>
        <span>${energie}</span>
      </div>

      <div class="badges">
        ${sourceBadge}
        ${v?.carrosserie ? `<span class="badge">${v.carrosserie}</span>` : ""}
        ${v?.boite_de_vitesse ? `<span class="badge">${v.boite_de_vitesse}</span>` : ""}
        ${marginBadge}
      </div>

      <div class="price">${finalTxt}</div>
      ${(!isAutoGestion(v) && v?._margin_applied) ? `<div style="font-size:12px;color:#666;margin-top:6px">Base: ${baseTxt}</div>` : ""}
    </div>
  `;

  card.onclick = () => {
    const id = encodeURIComponent(v?.id ?? "");
    window.location.href = `vehicule.html?id=${id}&back=${encodeURIComponent(window.location.href)}`;
  };

  return card;
}

function matches(v){
  const q = lower(qEl.value);
  if (q){
    const hay = [
      v.marque, v.modele, v.modele_version, v.finition,
      v.reference, v.ref, v.code, v.stock_id, v.vehicle_id,
      v.vin, v.immat, v.source
    ].map(lower).join(" | ");
    if (!hay.includes(q)) return false;
  }

  if (sourceEl.value && normStr(v.source) !== sourceEl.value) return false;
  if (marqueEl.value && normStr(v.marque) !== marqueEl.value) return false;
  if (modeleEl.value && normStr(v.modele) !== modeleEl.value) return false;
  if (energieEl.value && normStr(v.energie) !== energieEl.value) return false;
  if (boiteEl.value && normStr(v.boite_de_vitesse) !== boiteEl.value) return false;
  if (carrosEl.value && getCarrosserieKey(v) !== carrosEl.value.toLowerCase()) return false;


  const pmin = toNum(priceMinEl.value);
  const pmax = toNum(priceMaxEl.value);
  const kmmax= toNum(kmMaxEl.value);
  const ymin = toNum(yearMinEl.value);
  const ymax = toNum(yearMaxEl.value);

  const price = toNum(getEffectivePrice(v));
  if (pmin !== null && (price === null || price < pmin)) return false;
  if (pmax !== null && (price === null || price > pmax)) return false;

  const km = toNum(v.kilometrage);
  if (kmmax !== null && (km === null || km > kmmax)) return false;

  const year = parseYear(v.date_mec);
  if (ymin !== null && (year === null || year < ymin)) return false;
  if (ymax !== null && (year === null || year > ymax)) return false;

  return true;
}

function sortList(list){
  const mode = sortEl.value;

  // ✅ NEW: priorité Auto-Gestion, quel que soit le tri choisi
  const byAutoGestionFirst = (a,b) => {
    const aIs = getSourceKey(a) === "autogestion";
    const bIs = getSourceKey(b) === "autogestion";
    if (aIs && !bIs) return -1;
    if (!aIs && bIs) return 1;
    return 0;
  };

  const byNewest = (a,b) => {
    const ay = parseYear(a.date_mec) ?? -1;
    const by = parseYear(b.date_mec) ?? -1;
    return (by - ay);
  };

  const byPriceAsc  = (a,b) => (toNum(getEffectivePrice(a)) ?? 1e18) - (toNum(getEffectivePrice(b)) ?? 1e18);
  const byPriceDesc = (a,b) => (toNum(getEffectivePrice(b)) ?? -1) - (toNum(getEffectivePrice(a)) ?? -1);

  const byKmAsc  = (a,b) => (toNum(a.kilometrage) ?? 1e18) - (toNum(b.kilometrage) ?? 1e18);
  const byKmDesc = (a,b) => (toNum(b.kilometrage) ?? -1) - (toNum(a.kilometrage) ?? -1);

  list.sort((a,b) => {
    const p = byAutoGestionFirst(a,b);
    if (p !== 0) return p;

    if (mode === "price_asc")  return byPriceAsc(a,b);
    if (mode === "price_desc") return byPriceDesc(a,b);
    if (mode === "km_asc")     return byKmAsc(a,b);
    if (mode === "km_desc")    return byKmDesc(a,b);
    return byNewest(a,b);
  });

  return list;
}

// ------------------ pagination ------------------
function makeBtn(label, onClick, opts={}){
  const b = document.createElement("button");
  b.textContent = label;
  if (opts.active) b.classList.add("active");
  if (opts.disabled) b.disabled = true;
  b.onclick = onClick;
  return b;
}

function renderPager(totalItems){
  pagerEl.innerHTML = "";
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));

  if (currentPage > totalPages) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;

  const prev = makeBtn("←", () => { currentPage--; scrollTop(); render(); }, { disabled: currentPage === 1 });
  const next = makeBtn("→", () => { currentPage++; scrollTop(); render(); }, { disabled: currentPage === totalPages });

  pagerEl.appendChild(prev);

  const addDots = () => {
    const span = document.createElement("span");
    span.className = "dots";
    span.textContent = "…";
    pagerEl.appendChild(span);
  };

  const windowSize = 2;
  const pages = [];
  pages.push(1);
  pages.push(totalPages);
  for (let p = currentPage - windowSize; p <= currentPage + windowSize; p++){
    if (p >= 1 && p <= totalPages) pages.push(p);
  }

  const uniq = Array.from(new Set(pages)).sort((a,b)=>a-b);

  let last = 0;
  for (const p of uniq){
    if (p - last > 1) addDots();
    pagerEl.appendChild(
      makeBtn(String(p), () => { currentPage = p; scrollTop(); render(); }, { active: p === currentPage })
    );
    last = p;
  }

  pagerEl.appendChild(next);
}

function scrollTop(){
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resetToFirstPage(){
  currentPage = 1;
}

function render(){
  scrollTop();

  const filtered = ALL.filter(matches);
  sortList(filtered);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (currentPage > totalPages) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;

  const start = (currentPage - 1) * PAGE_SIZE;
  const end = start + PAGE_SIZE;
  const pageItems = filtered.slice(start, end);

  countText.textContent =
    `${filtered.length} affiché(s) / ${ALL.length} total • Page ${currentPage}/${totalPages}`;

  cardsEl.innerHTML = "";
  const frag = document.createDocumentFragment();
  for (const v of pageItems){
    frag.appendChild(createCard(v));
  }
  cardsEl.appendChild(frag);

  renderPager(filtered.length);

  // ✅ IMPORTANT : ne pas écraser l’URL lors du 1er render
  if (!isRestoringFromUrl){
    pushStateToUrl();
  }

  // ⛔ Après le 1er render, on autorise les mises à jour URL
  isRestoringFromUrl = false;
}


function wireEvents(){
  const debounced = (() => {
    let t;
    return () => {
      clearTimeout(t);
      t = setTimeout(() => { resetToFirstPage(); render(); }, 150);
    };
  })();

  qEl.addEventListener("input", debounced);
  sortEl.addEventListener("change", () => { resetToFirstPage(); render(); });

  sourceEl.addEventListener("change", () => { resetToFirstPage(); render(); });

  marqueEl.addEventListener("change", () => {
    fillModelesByMarque();
    resetToFirstPage();
    render();
  });

  modeleEl.addEventListener("change", () => { resetToFirstPage(); render(); });
  energieEl.addEventListener("change", () => { resetToFirstPage(); render(); });
  boiteEl.addEventListener("change", () => { resetToFirstPage(); render(); });
  carrosEl.addEventListener("change", () => { resetToFirstPage(); render(); });

  priceMinEl.addEventListener("input", debounced);
  priceMaxEl.addEventListener("input", debounced);
  kmMaxEl.addEventListener("input", debounced);
  yearMinEl.addEventListener("input", debounced);
  yearMaxEl.addEventListener("input", debounced);

  resetBtn.addEventListener("click", () => {
    qEl.value = "";
    sortEl.value = "newest";

    sourceEl.value = "";
    marqueEl.value = "";
    energieEl.value = "";
    boiteEl.value = "";
    carrosEl.value = "";

    priceMinEl.value = "";
    priceMaxEl.value = "";
    kmMaxEl.value = "";
    yearMinEl.value = "";
    yearMaxEl.value = "";

    fillModelesByMarque();
    modeleEl.value = "";

    currentPage = 1;
    window.history.replaceState({}, "", window.location.pathname);

    render();
  });
}

// ------------------ Firestore marges ------------------
async function loadMargesFromFirestore(){
  MARGES_BY_TYPE.clear();

  const snap = await getDocs(collection(db, "marges_types"));
  snap.forEach(docSnap => {
    const key = (docSnap.id || "").trim().toLowerCase(); // ✅ normalisé
    const data = normalizeMargeDoc(docSnap.data());
    if (!key) return;
    MARGES_BY_TYPE.set(key, data);
  });
}

// ------------------ main loader ------------------
async function loadVehicules(){
  statusText.textContent = "Chargement JSON + marges…";
  countText.textContent = "";

  try{
    // 1) JSON
    const fileRef = ref(storage, STORAGE_PATH);
    const url = await getDownloadURL(fileRef);

    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const data = await res.json();
    ALL = Array.isArray(data?.vehicules) ? data.vehicules : [];

    // ✅ NEW: calcule sourceKey une fois (tri Auto-Gestion + marge)
    ALL.forEach(v => { v._sourceKey = getSourceKey(v); });

    await loadMargesFromFirestore();
    await loadMargesVehiculesFromFirestore(); // 🆕
    applyMarginsToAll();


    // 4) index filtres
    INDEX = buildIndex(ALL);

    fillSelect(sourceEl, INDEX.sources, "Toutes");
    fillSelect(marqueEl, INDEX.marques, "Toutes");
    fillSelect(energieEl, INDEX.energies, "Toutes");
    fillSelect(boiteEl, INDEX.boites, "Toutes");
    fillSelect(carrosEl, INDEX.carros, "Toutes");

    isRestoringFromUrl = true; // 👈 AJOUT ICI

    readStateFromUrl();
    fillModelesByMarque();

    const p = new URLSearchParams(window.location.search);
    const modeleFromUrl = p.get("modele");
    if (modeleFromUrl) modeleEl.value = modeleFromUrl;

    statusText.textContent = `OK ✅ Données + marges chargées (${MARGES_BY_TYPE.size} carrosseries)`;
    render();

  } catch(err){
    console.error(err);
    statusText.textContent = "Erreur ❌ (voir console)";
  }
}

// init
wireEvents();
loadVehicules();
