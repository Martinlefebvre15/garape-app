import { auth, storage, db } from "../firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { ref, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js";
import {
  doc, setDoc, getDoc, deleteDoc
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const STORAGE_PATH = "vehicules_final.json";

const rowsEl   = document.getElementById("rows");
const statusEl = document.getElementById("status");
const searchEl = document.getElementById("search");
const reloadBtn = document.getElementById("reloadBtn");
const saveAllBtn = document.getElementById("saveAllBtn");

let TYPES = [];
let UI_ROWS = []; 
// chaque row = { type, tr, occ:{select,input,preview,badge}, neuf:{select,input,preview,badge} }

function norm(s){ return String(s ?? "").trim(); }
function toNum(v){
  if (v === null || v === undefined || v === "") return null;
  const n = Number(String(v).replace(/\s/g,"").replace(",",".")); 
  return Number.isFinite(n) ? n : null;
}

onAuthStateChanged(auth, user => {
  if (!user) window.location.href = "index.html";
});

reloadBtn.onclick = () => init();
saveAllBtn.onclick = () => saveAll();

searchEl.oninput = () => {
  const q = norm(searchEl.value).toLowerCase();
  for (const row of UI_ROWS){
    const show = row.type.toLowerCase().includes(q);
    row.tr.style.display = show ? "" : "none";
  }
};

function updatePreview(block){
  const type = block.select.value;
  const val  = block.input.value;

  if (!type || !val){
    block.preview.textContent = "-";
    block.badge.innerHTML = `<span class="badgeOff">Aucune</span>`;
    return;
  }

  if (type === "percent") block.preview.textContent = `+${val}%`;
  if (type === "fixed")   block.preview.textContent = `+${val} €`;

  block.badge.innerHTML = `<span class="badgeOk">Définie</span>`;
}

async function loadTypesFromJson(){
  const fileRef = ref(storage, STORAGE_PATH);
  const url = await getDownloadURL(fileRef);
  const data = await fetch(url, { cache: "no-store" }).then(r => r.json());

  const vehicules = Array.isArray(data?.vehicules) ? data.vehicules : [];
  const set = new Set();

  let hasEmptyCarrosserie = false;

  for (const v of vehicules){
    const c = norm(v.carrosserie);

    if (c) {
      set.add(c);
    } else {
      hasEmptyCarrosserie = true;
    }
  }

  // 🔥 AJOUT : type spécial pour IMEXSO & flux incomplets
  if (hasEmptyCarrosserie){
    set.add("sans carrosserie");
  }


  TYPES = Array.from(set).sort((a,b)=>a.localeCompare(b,"fr",{sensitivity:"base"}));
}

async function getMargeDoc(type){
  const snap = await getDoc(doc(db, "marges_types", type));
  return snap.exists() ? snap.data() : null;
}

// ✅ compatibilité ancienne structure {type,value}
// -> on la map sur occasion, et neuf vide
function normalizeMargeData(data){
  if (!data) return { occasion: null, neuf: null };

  // nouveau format
  if (data.occasion || data.neuf){
    return {
      occasion: data.occasion || null,
      neuf: data.neuf || null
    };
  }

  // ancien format
  if (data.type && (data.value !== undefined)){
    return {
      occasion: { type: data.type, value: data.value },
      neuf: null
    };
  }

  return { occasion: null, neuf: null };
}

function makeBlockHTML(label){
  return `
    <div class="mblock">
      <div class="mlabel">${label}</div>
      <div class="mrow">
        <select>
          <option value="">Aucune</option>
          <option value="percent">%</option>
          <option value="fixed">€</option>
        </select>
        <input type="number" step="0.01" placeholder="0">
        <div class="preview">-</div>
      </div>
      <div class="mactions">
        <button class="smallBtn">Enregistrer</button>
        <button class="smallBtn gray">Supprimer</button>
        <span class="badgeOff">Aucune</span>
      </div>
    </div>
  `;
}

function bindBlock(tr, selectorPrefix, initial){
  const root = tr.querySelector(selectorPrefix);

  const select  = root.querySelector("select");
  const input   = root.querySelector("input");
  const preview = root.querySelector(".preview");
  const btnSave = root.querySelectorAll("button")[0];
  const btnDel  = root.querySelectorAll("button")[1];
  const badge   = root.querySelectorAll("span")[0];

  if (initial?.type) select.value = initial.type;
  if (initial?.value !== undefined && initial?.value !== null) input.value = initial.value;

  const block = { select, input, preview, badge };

  updatePreview(block);

  select.onchange = () => updatePreview(block);
  input.oninput   = () => updatePreview(block);

  return { block, btnSave, btnDel };
}

function makeRow(type, margeDoc){
  const tr = document.createElement("tr");

  tr.innerHTML = `
    <td><strong>${type}</strong></td>

    <td class="cell">
      <div class="box" data-occ>
        ${makeBlockHTML("Occasion")}
      </div>
    </td>

    <td class="cell">
      <div class="box" data-neuf>
        ${makeBlockHTML("0 km (Neuf)")}
      </div>
    </td>
  `;

  const data = normalizeMargeData(margeDoc);

  // bind OCCASION
  const occWrap = tr.querySelector("[data-occ]");
  const { block: occ, btnSave: occSave, btnDel: occDel } = bindBlock(tr, "[data-occ]", data.occasion);

  // bind NEUF
  const neufWrap = tr.querySelector("[data-neuf]");
  const { block: neuf, btnSave: neufSave, btnDel: neufDel } = bindBlock(tr, "[data-neuf]", data.neuf);

  const row = { type, tr, occ, neuf };

  occSave.onclick = async () => saveOne(row, "occasion");
  neufSave.onclick = async () => saveOne(row, "neuf");

  occDel.onclick = async () => deleteOne(row, "occasion");
  neufDel.onclick = async () => deleteOne(row, "neuf");

  return row;
}

function readBlock(block){
  const type = block.select.value;
  const val = toNum(block.input.value);
  if (!type || val === null) return null;
  return { type, value: val };
}

async function saveOne(row, kind){ // kind = "occasion" | "neuf"
  const t = row.type;

  // on récupère le doc actuel
  const currentSnap = await getDoc(doc(db, "marges_types", t));
  const current = currentSnap.exists() ? currentSnap.data() : {};
  const normalized = normalizeMargeData(current);

  const newOcc = (kind === "occasion") ? readBlock(row.occ) : normalized.occasion;
  const newNeuf= (kind === "neuf")     ? readBlock(row.neuf): normalized.neuf;

  // si les deux sont null => delete doc complet
  if (!newOcc && !newNeuf){
    await deleteDoc(doc(db, "marges_types", t));
    // reset UI
    row.occ.select.value = ""; row.occ.input.value = ""; updatePreview(row.occ);
    row.neuf.select.value = ""; row.neuf.input.value = ""; updatePreview(row.neuf);
    statusEl.textContent = `✅ Marges supprimées : ${t}`;
    return;
  }

  await setDoc(doc(db, "marges_types", t), {
    occasion: newOcc || null,
    neuf: newNeuf || null
  });

  updatePreview(row.occ);
  updatePreview(row.neuf);

  statusEl.textContent = `✅ Enregistré : ${t} (${kind})`;
}

async function deleteOne(row, kind){
  const t = row.type;

  // doc actuel
  const currentSnap = await getDoc(doc(db, "marges_types", t));
  const current = currentSnap.exists() ? currentSnap.data() : {};
  const normalized = normalizeMargeData(current);

  const newOcc = (kind === "occasion") ? null : normalized.occasion;
  const newNeuf= (kind === "neuf")     ? null : normalized.neuf;

  // si les deux sont null => delete doc complet
  if (!newOcc && !newNeuf){
    await deleteDoc(doc(db, "marges_types", t));
  } else {
    await setDoc(doc(db, "marges_types", t), {
      occasion: newOcc || null,
      neuf: newNeuf || null
    });
  }

  if (kind === "occasion"){
    row.occ.select.value = "";
    row.occ.input.value = "";
    updatePreview(row.occ);
  } else {
    row.neuf.select.value = "";
    row.neuf.input.value = "";
    updatePreview(row.neuf);
  }

  statusEl.textContent = `✅ Supprimé : ${t} (${kind})`;
}

async function saveAll(){
  statusEl.textContent = "Enregistrement en cours…";
  for (const row of UI_ROWS){
    // on enregistre les deux d’un coup (même doc)
    const t = row.type;

    const occ = readBlock(row.occ);
    const neuf = readBlock(row.neuf);

    if (!occ && !neuf){
      await deleteDoc(doc(db, "marges_types", t));
      row.occ.select.value = ""; row.occ.input.value = ""; updatePreview(row.occ);
      row.neuf.select.value = ""; row.neuf.input.value = ""; updatePreview(row.neuf);
      continue;
    }

    await setDoc(doc(db, "marges_types", t), {
      occasion: occ || null,
      neuf: neuf || null
    });

    updatePreview(row.occ);
    updatePreview(row.neuf);
  }
  statusEl.textContent = "✅ Tout est enregistré.";
}

async function init(){
  try{
    rowsEl.innerHTML = "";
    UI_ROWS = [];
    statusEl.textContent = "Chargement des carrosseries…";

    await loadTypesFromJson();

    statusEl.textContent = `Carrosseries détectées : ${TYPES.length}. Chargement des marges…`;

    for (const type of TYPES){
      const margeDoc = await getMargeDoc(type);
      const row = makeRow(type, margeDoc);
      UI_ROWS.push(row);
      rowsEl.appendChild(row.tr);
    }

    statusEl.textContent = `✅ Prêt. ${TYPES.length} types affichés.`;

  } catch(e){
    console.error(e);
    statusEl.textContent = "❌ Erreur (voir console).";
  }
}

init();
