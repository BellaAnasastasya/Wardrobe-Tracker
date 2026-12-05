'use strict';
const CATS=['CD / Pakaian dalam','Kaos kaki','Kaos dalam','Kaos','Polo','Kemeja','Celana pendek','Celana panjang','Jeans','Baju tidur','Celana tidur','Jaket / Outer','Lainnya'];
const DEFAULT_LIMITS={'CD / Pakaian dalam':1,'Kaos kaki':1,'Kaos dalam':1,'Kaos':3,'Polo':3,'Kemeja':3,'Celana pendek':2,'Celana panjang':3,'Jeans':4,'Baju tidur':2,'Celana tidur':2,'Jaket / Outer':5,'Lainnya':2};
const STATUSES={ready:'Siap pakai',dirty:'Ember kotor',laundry:'Di laundry',missing:'Hilang / belum ketemu'};
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():`${Date.now()}-${Math.random().toString(36).slice(2)}`;
const localDate=()=>{let d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const niceDate=d=>{if(!d)return '-';let parts=d.split('-');return new Date(+parts[0],+parts[1]-1,+parts[2]).toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'})};
let state={version:1,items:[],wears:[],audits:[],outfitCompletedDate:null,settings:{limits:{...DEFAULT_LIMITS}}};
let tab='home',filter={search:'',category:'all',status:'all'}, outfitDate=localDate(), outfitSelected=new Set(), auditSelected=new Set(), auditActive=false, laundrySelected=new Set();
let recommendationSelected=new Set(), recommendationPositions=new Map(), renderedDay=localDate(), renderedNight=isNight();
function isNight(){return new Date().getHours()>=19}
const SLEEP_CATS=new Set(['Baju tidur','Celana tidur']);
const TOP_CATS=new Set(['Kaos','Polo','Kemeja']);
const BOTTOM_CATS=new Set(['Celana pendek','Celana panjang','Jeans']);
const el=$('#app');let toastTimeout;
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>t.classList.remove('show'),2700)}
function transact(mode,fn){return new Promise((resolve,reject)=>{const r=indexedDB.open('lemari-db',1);r.onupgradeneeded=()=>r.result.createObjectStore('data');r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result;const tx=db.transaction('data',mode);let req=fn(tx.objectStore('data'));req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);tx.oncomplete=()=>db.close();tx.onerror=()=>reject(tx.error)}})}
let saveChain=Promise.resolve();
function save(){const snapshot=structuredClone(state);$('#save-indicator').textContent='Menyimpan…';saveChain=saveChain.catch(()=>{}).then(()=>transact('readwrite',o=>o.put(snapshot,'wardrobe'))).then(()=>{$('#save-indicator').textContent='Tersimpan lokal'}).catch(e=>{console.error(e);toast('Gagal menyimpan. Cek penyimpanan perangkat.');$('#save-indicator').textContent='Gagal simpan'});return saveChain}
function commit(msg){
  if(msg==='Outfit hari ini selesai. Rekomendasi kembali besok.'){
    sessionStorage.setItem('lemari-outfit-notice-until',String(Date.now()+5000));
    document.documentElement.classList.remove('outfit-message-hidden');
    setTimeout(()=>{
      document.documentElement.classList.add('outfit-message-hidden');
    },5000);
  }
  save();
  render();
  if(msg)toast(msg);
}
function statusBadge(s){return `<span class="pill ${esc(s)}">${STATUSES[s]||'-'}</span>`}
function limit(i){return Number(i.limit)||Number(state.settings.limits[i.category])||2}
function count(i){return Number(i.wearsSinceWash)||0}
function left(i){return Math.max(0,limit(i)-count(i))}
function thumb(i,cls='item-thumb'){return i.photo?`<img class="${cls}" src="${i.photo}" alt="Foto ${esc(i.name)}">`:`<div class="${cls} item-placeholder">▤</div>`}
function catsOptions(selected){return CATS.map(c=>`<option value="${esc(c)}" ${selected===c?'selected':''}>${esc(c)}</option>`).join('')}
function openModal(title,body){$('#modal-root').innerHTML=`<div class="modal-wrap" role="presentation"><section class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="modal-head"><h2>${esc(title)}</h2><button class="close" type="button" data-close aria-label="Tutup">×</button></div>${body}</section></div>`;$('#modal-root .modal-wrap').addEventListener('click',e=>{if(e.target.classList.contains('modal-wrap'))closeModal()});$('#modal-root').querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',closeModal));if(title==='Catat pakaian dipakai')decorateWearModal()}
function closeModal(){$('#modal-root').innerHTML=''}
function empty(title,description){return `<div class="empty-state"><strong>${esc(title)}</strong>${esc(description)}</div>`}
function stat(label,num){return `<div class="stat"><strong>${num}</strong><small>${esc(label)}</small></div>`}
function icon(name){const paths={shirt:'<path d="m16 4 3 2 3 5-4 2-2-2v9H8v-9l-2 2-4-2 3-5 3-2a4 4 0 0 0 8 0Z"/>',plus:'<path d="M12 5v14M5 12h14"/>',check:'<path d="M20 6 9 17l-5-5"/>',box:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 3v18"/>',arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>',archive:'<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v12h14V8M10 12h4"/>'};return `<svg class="ui-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]||paths.check}</svg>`}
function section(name,action=''){return `<div class="section-head"><h2>${name}</h2>${action}</div>`}
// Pilihan rekomendasi adalah draft, baru dicatat saat outfit diselesaikan.
function recommendationCandidates(category){
  return state.items.filter(i=>i.category===category&&i.status==='ready'&&count(i)<limit(i)&&!state.wears.some(w=>w.date===localDate()&&w.itemId===i.id)&&lastWorn(i)!==yesterday()).sort((a,b)=>count(a)-count(b)||(lastWorn(a)||'').localeCompare(lastWorn(b)||'')||a.name.localeCompare(b.name,'id'));
}
function recommendationPosition(category,candidates){
  if(!candidates.length)return 0;
  const selected=candidates.findIndex(i=>recommendationSelected.has(i.id));
  if(selected!==-1)return selected;
  return (recommendationPositions.get(category)||0)%candidates.length;
}
function recommendationNote(i,candidates){
  const best=candidates[0];
  if(count(i)>count(best))return `<small class="recommend-note less">⚠ Kurang direkomendasikan: ada pilihan yang baru dipakai ${count(best)}x.</small>`;
  if((lastWorn(i)||'')>(lastWorn(best)||''))return `<small class="recommend-note less">⚠ Kurang direkomendasikan: ada pilihan yang lebih lama tidak dipakai atau belum pernah dipakai.</small>`;
  return `<small class="recommend-note best">✓ Paling direkomendasikan</small>`;
}
function recommendationVisible(){
  if(state.outfitCompletedDate===localDate()){
    const until=Number(sessionStorage.getItem('lemari-outfit-notice-until')||0);
    document.documentElement.classList.toggle('outfit-message-hidden',Date.now()>=until);
    return false;
  }
  document.documentElement.classList.remove('outfit-message-hidden');
  return true;
}
function selectRecommendation(id){
  const i=state.items.find(x=>x.id===id);
  if(!i||!recommendationCandidates(i.category).some(x=>x.id===id))return toast('Pakaian ini sudah tidak tersedia.');
  recommendationPositions.set(i.category,recommendationCandidates(i.category).findIndex(x=>x.id===id));
  if(recommendationSelected.has(id))recommendationSelected.delete(id);
  else{
    for(const selectedId of [...recommendationSelected])if(state.items.find(x=>x.id===selectedId)?.category===i.category)recommendationSelected.delete(selectedId);
    recommendationSelected.add(id);
  }
  render();
}
function finishRecommendedOutfit(){const today=localDate();if(!recommendationVisible())return toast('Outfit hari ini sudah selesai.');const usedToday=state.wears.filter(w=>w.date===today).map(w=>w.category);const selected=[...recommendationSelected].map(id=>state.items.find(i=>i.id===id)).filter(Boolean);const available=state.items.filter(i=>i.status==='ready'&&count(i)<limit(i));const combined=[...usedToday,...selected.map(i=>i.category)];const required=[['CD / Pakaian dalam',c=>c==='CD / Pakaian dalam'],['baju (Kaos/Polo/Kemeja)',c=>TOP_CATS.has(c)],['celana (pendek/panjang/Jeans)',c=>BOTTOM_CATS.has(c)]];for(const [label,check] of required){if(available.some(i=>check(i.category))||usedToday.some(check)){if(!combined.some(check))return toast('Lengkapi pilihan '+label+' dulu.')}}if(!selected.length&&!usedToday.length)return toast('Pilih pakaian untuk outfit hari ini terlebih dahulu.');for(const i of selected){if(!recommendationCandidates(i.category).some(x=>x.id===i.id))return toast('Pilihan sudah berubah. Pilih ulang outfit.')}for(const i of selected){state.wears.push({id:uid(),itemId:i.id,itemName:i.name,category:i.category,date:today,createdAt:Date.now()});i.wearsSinceWash=count(i)+1}state.outfitCompletedDate=today;recommendationSelected.clear();commit('Outfit hari ini selesai. Rekomendasi kembali besok.')}
document.addEventListener('click',e=>{
  const arrow=e.target.closest('[data-recommend-step]');
  if(arrow){
    const category=arrow.dataset.recommendCategory;
    const candidates=recommendationCandidates(category);
    if(candidates.length>1){
      const position=recommendationPosition(category,candidates);
      for(const id of [...recommendationSelected])if(state.items.find(i=>i.id===id)?.category===category)recommendationSelected.delete(id);
      recommendationPositions.set(category,(position+Number(arrow.dataset.recommendStep)+candidates.length)%candidates.length);
      render();
    }
    return;
  }
  const pick=e.target.closest('[data-recommend-pick]');
  if(pick){selectRecommendation(pick.dataset.recommendPick);return;}
  if(e.target.closest('[data-finish-outfit]'))finishRecommendedOutfit();
});
function lastWorn(i){return state.wears.filter(w=>w.itemId===i.id).map(w=>w.date).sort().at(-1)||null}
function yesterday(){const d=new Date();d.setDate(d.getDate()-1);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}

// ===== PLAN OUTFIT / PRESET =====

function tomorrow(){
  const d=new Date();
  d.setDate(d.getDate()+1);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function presetPreviousDate(date){
  const [y,m,d]=date.split('-').map(Number);
  const prev=new Date(y,m-1,d-1);
  return `${prev.getFullYear()}-${String(prev.getMonth()+1).padStart(2,'0')}-${String(prev.getDate()).padStart(2,'0')}`;
}

function presetIds(date){
  const ids=state.outfitPresets?.[date];
  return Array.isArray(ids)?[...new Set(ids)]:[];
}

function presetAvailable(i,date){
  return !!i&&
    i.status==='ready'&&
    count(i)<limit(i)&&
    !state.wears.some(w=>w.itemId===i.id&&(w.date===date||w.date===presetPreviousDate(date)));
}

function presetUnavailableReason(i,date){
  if(!i)return 'Pakaian sudah dihapus';
  if(i.status!=='ready')return STATUSES[i.status]||'Tidak tersedia';
  if(count(i)>=limit(i))return 'Sudah mencapai batas pakai';
  if(state.wears.some(w=>w.itemId===i.id&&w.date===date))return 'Sudah dipakai pada tanggal ini';
  if(state.wears.some(w=>w.itemId===i.id&&w.date===presetPreviousDate(date)))return 'Dipakai sehari sebelumnya';
  return '';
}

function presetCandidates(date){
  return state.items.filter(i=>presetAvailable(i,date)).sort((a,b)=>
    CATS.indexOf(a.category)-CATS.indexOf(b.category)||
    count(a)-count(b)||
    (lastWorn(a)||'').localeCompare(lastWorn(b)||'')||
    a.name.localeCompare(b.name,'id')
  );
}

function presetCard(date){
  const today=date===localDate();
  const ids=presetIds(date);
  if(today&&(!ids.length||state.outfitCompletedDate===date))return '';

  const available=presetCandidates(date);
  const unavailable=ids.filter(id=>!presetAvailable(state.items.find(i=>i.id===id),date));
  const rows=ids.map(id=>{
    const i=state.items.find(x=>x.id===id);
    if(!i)return `<div class="recommendation-empty"><span>Item terhapus</span><small>Tidak tersedia</small></div>`;
    const valid=presetAvailable(i,date);
    return `<div class="recommendation-row">
      ${thumb(i,'recommend-thumb')}
      <div class="recommend-info">
        <strong>${esc(i.name)}</strong>
        <small>${esc(i.category)} · ${count(i)}/${limit(i)}x</small>
        <small>${valid?'Siap digunakan':esc(presetUnavailableReason(i,date))}</small>
      </div>
      <span class="pill ${valid?'good':'warning'}">${valid?'Siap':'Cek ulang'}</span>
    </div>`;
  }).join('');

  return `<div class="card outfit-preset">
    <div class="section-head" style="margin:0 0 8px">
      <h2>${today?'Outfit hari ini (Preset)':'Plan outfit besok'}</h2>
      <span class="pill ${ids.length&&!unavailable.length?'good':unavailable.length?'warning':''}">${unavailable.length?'Perlu dicek':ids.length?'Tersimpan':'Belum diatur'}</span>
    </div>
    <p class="hint">${niceDate(date)} · ${available.length} pakaian tersedia</p>
    ${ids.length?rows:`<p class="hint">Siapkan pakaian untuk besok tanpa mencatatnya sebagai pemakaian hari ini.</p>`}
    ${unavailable.length?`<div class="alert">${unavailable.length} pilihan tidak tersedia. Edit preset sebelum digunakan.</div>`:''}
    ${ids.length?`<p class="hint">${ids.length} pakaian dalam preset. Belum otomatis dihitung sebagai pemakaian.</p>`:''}
    ${today?`<button type="button" class="button primary fill" data-preset-use="${date}" ${unavailable.length?'disabled':''}>${icon('check')}<span>Pakai preset hari ini</span></button>`:''}
    <div class="button-row" style="margin-top:10px">
      <button type="button" class="button ${today?'soft':'primary'}" data-preset-edit="${date}">
        ${icon('shirt')}<span>${ids.length?'Edit preset':'Buat preset besok'}</span>
      </button>
      ${ids.length?`<button type="button" class="button danger" data-preset-delete="${date}">Hapus preset</button>`:''}
    </div>
  </div>`;
}

function outfitPresetCards(){
  return presetCard(localDate())+presetCard(tomorrow());
}

function openPresetModal(date){
  if(date!==localDate()&&date!==tomorrow())return toast('Tanggal preset sudah berubah.');
  if(date===localDate()&&state.outfitCompletedDate===date)return toast('Outfit hari ini sudah selesai.');

  const candidates=presetCandidates(date);
  const selected=new Set(presetIds(date));
  const categories=CATS.filter(c=>candidates.some(i=>i.category===c));

  openModal(date===localDate()?'Edit preset hari ini':'Plan outfit besok',`
    <div class="notice">
      <strong>${niceDate(date)}</strong><br>
      ${candidates.length} pakaian tersedia untuk dipilih.
    </div>
    <p class="hint">Pilih pakaian yang ingin disiapkan. Preset tidak menambah jumlah pemakaian atau riwayat.</p>
    <div id="preset-items">
      ${categories.length?categories.map(c=>{
        const items=candidates.filter(i=>i.category===c);
        return `<div class="group-title">${esc(c)} · ${items.length} tersedia</div>
          ${items.map(i=>`<label class="checkbox-row">
            <input type="checkbox" data-preset-item="${esc(i.id)}" ${selected.has(i.id)?'checked':''}>
            ${thumb(i,'mini-thumb')}
            <span class="content">
              <strong>${esc(i.name)}</strong>
              <small>${count(i)}/${limit(i)}x · Sisa ${left(i)}x pakai</small>
              <small>${lastWorn(i)?'Terakhir: '+niceDate(lastWorn(i)):'Belum pernah dipakai'}</small>
            </span>
            ${items[0].id===i.id?'<span class="pill good side">Pilihan</span>':''}
          </label>`).join('')}`;
      }).join(''):empty('Belum ada pakaian tersedia','Cek stok, batas pemakaian, dan status laundry.')}
    </div>
    <div class="form-footer">
      <button type="button" class="button primary" id="save-preset" ${candidates.length?'':'disabled'}>Simpan preset</button>
      <button type="button" class="button" data-close>Tutup</button>
    </div>
  `);

  document.querySelectorAll('[data-preset-item]').forEach(input=>{
    input.addEventListener('change',()=>{
      if(input.checked){
        const item=state.items.find(i=>i.id===input.dataset.presetItem);
        if(!item)return;
        document.querySelectorAll('[data-preset-item]').forEach(other=>{
          if(other===input)return;
          const otherItem=state.items.find(i=>i.id===other.dataset.presetItem);
          if(otherItem?.category===item.category)other.checked=false;
        });
      }
      const total=document.querySelectorAll('[data-preset-item]:checked').length;
      $('#save-preset').textContent=total?`Simpan preset (${total})`:'Simpan preset';
    });
  });

  $('#save-preset').addEventListener('click',()=>{
    if(date!==localDate()&&date!==tomorrow()){
      closeModal();
      render();
      return toast('Tanggal sudah berubah. Buka kembali menu preset.');
    }

    if(date===localDate()&&state.outfitCompletedDate===date){
      closeModal();
      render();
      return toast('Outfit hari ini sudah selesai.');
    }

    const ids=[...document.querySelectorAll('[data-preset-item]:checked')].map(x=>x.dataset.presetItem);
    if(!ids.length)return toast('Pilih minimal satu pakaian.');

    if(ids.some(id=>!presetAvailable(state.items.find(i=>i.id===id),date))){
      return toast('Stok berubah. Buka kembali preset untuk memilih ulang.');
    }

    state.outfitPresets=state.outfitPresets||{};

    for(const oldDate of Object.keys(state.outfitPresets)){
      if(oldDate<localDate())delete state.outfitPresets[oldDate];
    }

    state.outfitPresets[date]=ids;
    closeModal();
    commit(`Preset ${niceDate(date)} disimpan (${ids.length} pakaian)`);
  });
}

function deleteOutfitPreset(date){
  if(!presetIds(date).length)return;
  if(!confirm(`Hapus preset outfit untuk ${niceDate(date)}?`))return;
  delete state.outfitPresets[date];
  commit('Preset outfit dihapus');
}

function useOutfitPreset(date){
  if(date!==localDate())return toast('Preset hanya bisa digunakan pada tanggal yang direncanakan.');
  if(state.outfitCompletedDate===date)return toast('Outfit hari ini sudah selesai.');

  const ids=presetIds(date);
  if(!ids.length)return toast('Belum ada preset outfit.');

  if(ids.some(id=>!presetAvailable(state.items.find(i=>i.id===id),date))){
    render();
    return toast('Ada pakaian yang tidak tersedia. Edit preset terlebih dahulu.');
  }

  if(!confirm(`Catat ${ids.length} pakaian dari preset sebagai outfit hari ini?`))return;

  const previousSelection=new Set(recommendationSelected);
  recommendationSelected=new Set(ids);

  finishRecommendedOutfit();

  if(state.outfitCompletedDate!==date){
    recommendationSelected=previousSelection;
    return;
  }

  delete state.outfitPresets[date];
  save();
  render();
}

document.addEventListener('click',e=>{
  const edit=e.target.closest('[data-preset-edit]');
  if(edit){
    openPresetModal(edit.dataset.presetEdit);
    return;
  }

  const remove=e.target.closest('[data-preset-delete]');
  if(remove){
    deleteOutfitPreset(remove.dataset.presetDelete);
    return;
  }

  const use=e.target.closest('[data-preset-use]');
  if(use){
    useOutfitPreset(use.dataset.presetUse);
  }
});

// ===== END PLAN OUTFIT / PRESET =====
function recommend(category){return recommendationCandidates(category)[0]||null}
function decorateWearModal(){const root=$('#wear-items');if(!root)return;const picks=new Set(CATS.map(c=>recommend(c)?.id).filter(Boolean));const rows=[...root.querySelectorAll('.checkbox-row')];rows.sort((a,b)=>{const ia=state.items.find(i=>i.id===a.querySelector('[data-wear]')?.dataset.wear),ib=state.items.find(i=>i.id===b.querySelector('[data-wear]')?.dataset.wear);if(!ia||!ib)return 0;return CATS.indexOf(ia.category)-CATS.indexOf(ib.category)||Number(picks.has(ib.id))-Number(picks.has(ia.id))||(lastWorn(ia)||'').localeCompare(lastWorn(ib)||'')});rows.forEach(row=>{const i=state.items.find(x=>x.id===row.querySelector('[data-wear]')?.dataset.wear);if(!i)return;const small=row.querySelector('small');if(small)small.textContent+=` · Terakhir: ${lastWorn(i)?niceDate(lastWorn(i)):'belum pernah'}`;if(picks.has(i.id)){const mark=document.createElement('span');mark.className='pill good side';mark.textContent='Pilihan';row.append(mark)}else if(count(i)>=limit(i)){const mark=document.createElement('span');mark.className='pill warning side';mark.textContent='Cuci';row.append(mark)}root.append(row)})}
function getGroupNames(){return [...new Set(state.items.map(x=>x.group?.trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'id'))}
function itemCard(i){let warn=i.status==='ready'&&count(i)>=limit(i);return `<article class="item-card">${thumb(i)}<div class="item-info"><strong>${esc(i.name)}</strong><span class="muted">${esc(i.category)}${i.group?' · '+esc(i.group):''}</span><div class="button-row">${statusBadge(i.status)}<span class="pill ${warn?'warning':''}">${count(i)}/${limit(i)}x</span></div><div class="actions"><button type="button" class="button small" data-action="edit" data-id="${i.id}">${icon('box')}<span>Detail</span></button><button type="button" class="button small" data-action="status" data-id="${i.id}">${icon('arrow')}<span>Status</span></button>${i.status==='ready'?`<button type="button" class="button small" data-action="dirty" data-id="${i.id}">${icon('archive')}<span>Ember</span></button>`:''}${i.status==='dirty'?`<button type="button" class="button small" data-laundry-action="send-one" data-id="${i.id}">${icon('check')}<span>Laundry</span></button>`:''}</div></div></article>`}
function dueGrid(warn){const rows=[];for(let j=0;j<warn.length;j+=4){const chunk=warn.slice(j,j+4);rows.push(`<div class="due-line" style="--due-cols:${chunk.length}" data-cols="${chunk.length}">${chunk.map(i=>`<div class="due-row">${thumb(i,'due-thumb')}<div class="due-info"><strong>${esc(i.name)}</strong><small>${esc(i.category)} · ${count(i)}/${limit(i)}x</small></div><button type="button" class="button small due-button" data-action="dirty" data-id="${esc(i.id)}" aria-label="Masukkan ${esc(i.name)} ke ember">${icon('archive')}<span>Ember</span></button></div>`).join('')}</div>`)}return `<div class="due-list">${rows.join('')}</div>`}
function recommendations(){if(!recommendationVisible())return `<div class="notice outfit-done">✓ Outfit hari ini sudah selesai. Rekomendasi baru muncul besok.</div>`;const cats=CATS.filter(c=>(!SLEEP_CATS.has(c)||isNight())&&state.items.some(i=>i.category===c&&i.status==='ready'));if(!cats.length)return '';const rows=cats.map(c=>{const candidates=recommendationCandidates(c);const position=recommendationPosition(c,candidates);const i=candidates[position];if(!i)return `<div class="recommendation-empty"><span>${esc(c)}</span><small>Belum ada kandidat tersedia</small></div>`;const chosen=recommendationSelected.has(i.id);const controls=candidates.length>1?`<div class="cd-picker"><button type="button" class="cd-arrow" data-recommend-step="-1" data-recommend-category="${esc(c)}" aria-label="${esc(c)} sebelumnya">‹</button><small>${position+1} / ${candidates.length}</small><button type="button" class="cd-arrow" data-recommend-step="1" data-recommend-category="${esc(c)}" aria-label="${esc(c)} berikutnya">›</button></div>`:'';return `<div class="recommendation-row">${thumb(i,'recommend-thumb')}<div class="recommend-info"><strong>${esc(i.name)}</strong><small>${esc(c)} · ${count(i)}/${limit(i)}x</small><small>${lastWorn(i)?'Terakhir '+niceDate(lastWorn(i)):'Belum pernah dipakai'}</small>${recommendationNote(i,candidates)}${controls}</div><button type="button" class="button small ${chosen?'soft':'primary'} recommend-button" data-recommend-pick="${esc(i.id)}" aria-pressed="${chosen}" aria-label="${chosen?'Batalkan pilihan':'Pilih'} ${esc(i.name)}">${icon(chosen?'check':'shirt')}<span>${chosen?'Terpilih':'Pilih'}</span></button></div>`}).join('');return `<div class="card"><div class="section-head" style="margin:0 0 8px"><h2>Rekomendasi berikutnya</h2><button type="button" class="button small soft" data-action="outfit">${icon('shirt')}<span>Catat manual</span></button></div><p class="hint">Pilih CD, baju, dan celana, lalu selesaikan outfit. Pakaian baru dicatat saat selesai.</p>${rows}<button type="button" class="button primary fill finish-outfit" data-finish-outfit>${icon('check')}<span>Selesaikan outfit</span></button></div>`}
function home(){const items=state.items,ready=items.filter(i=>i.status==='ready'),dirty=items.filter(i=>i.status==='dirty'),laundry=items.filter(i=>i.status==='laundry'),missing=items.filter(i=>i.status==='missing'),warn=ready.filter(i=>count(i)>=limit(i));const usedToday=new Set(state.wears.filter(w=>w.date===localDate()).map(w=>w.itemId));const groups=getGroupNames().filter(g=>/tidur|sleep/i.test(g));return `
<div class="page-head"><div><div class="kicker">Inventaris pribadi</div><h1>Ringkasan lemari</h1><p>${niceDate(localDate())} · ${items.length} item terdata</p></div><button type="button" class="button primary small" data-action="outfit">${icon('shirt')}<span>Pakai</span></button></div>
<div class="stats">${stat('Siap',ready.length)}${stat('Ember',dirty.length)}${stat('Laundry',laundry.length)}${stat('Hilang',missing.length)}</div>
${outfitPresetCards()}
${warn.length?`<div class="alert"><strong>${warn.length} pakaian sudah mencapai batas pakai.</strong>${dueGrid(warn)}</div>`:''}
${state.items.some(i=>i.status==='ready')||state.outfitCompletedDate===localDate()?recommendations():''}
${section('Dipakai hari ini',`<button class="text-btn" data-action="outfit">+ Catat outfit</button>`)}
${usedToday.size?`<div class="card">${[...usedToday].map(id=>state.items.find(i=>i.id===id)).filter(Boolean).map(i=>`<div class="list-entry"><div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1">${thumb(i,'mini-thumb')}<div style="min-width:0;flex:1"><strong>${esc(i.name)}</strong><small>${esc(i.category)} · ${count(i)}x sejak dicuci</small></div></div>${statusBadge(i.status)}</div>`).join('')}</div>`:empty('Belum ada outfit hari ini','Pilih pakaian yang kamu pakai, lalu catat sekali.')}
${groups.length?`${section('Set tidur',`<span class="subtle">Pilih satu set cepat</span>`)}<div class="button-row">${groups.map(g=>`<button class="button soft" data-action="wear-group" data-group="${esc(g)}">☾ ${esc(g)}</button>`).join('')}</div>`:''}
${section('Kondisi lemari',`<button class="text-btn" data-tab-go="items">Lihat semua</button>`)}<div class="card">${CATS.filter(c=>items.some(i=>i.category===c)).map(c=>{const arr=items.filter(i=>i.category===c);return `<div class="category-summary"><span>${esc(c)}</span><span class="muted">${arr.filter(i=>i.status==='ready').length} siap / ${arr.length} total</span></div>`}).join('')||'<p class="hint">Tambahkan pakaian pertama untuk mulai.</p>'}</div>
${section('Aksi cepat')}<div class="button-row"><button class="button" data-action="add">+ Tambah item</button><button class="button" data-tab-go="audit">☑ Cek inventaris</button><button class="button" data-action="export">↓ Backup</button></div>`}
function itemsPage(){let arr=state.items.filter(i=>(filter.category==='all'||i.category===filter.category)&&(filter.status==='all'||i.status===filter.status)&&(`${i.name} ${i.group||''} ${i.notes||''} ${i.code||''}`).toLowerCase().includes(filter.search.toLowerCase())).sort((a,b)=>a.category.localeCompare(b.category,'id')||a.name.localeCompare(b.name,'id'));let allCats=['<option value="all">Semua kategori</option>',...CATS.map(c=>`<option value="${esc(c)}" ${filter.category===c?'selected':''}>${esc(c)}</option>`)];return `<div class="page-head"><div><h1>Koleksi pakaian</h1><p>Detail, status, grup, dan foto</p></div><button class="button primary small" data-action="add">+ Tambah</button></div><div class="filterbar"><input class="input" id="search" placeholder="Cari nama, label, grup…" value="${esc(filter.search)}" aria-label="Cari pakaian"><select class="input" id="cat-filter">${allCats.join('')}</select><select class="input" id="status-filter"><option value="all">Semua status</option>${Object.entries(STATUSES).map(([k,v])=>`<option value="${k}" ${filter.status===k?'selected':''}>${v}</option>`).join('')}</select></div><div class="hint" style="margin-bottom:9px">${arr.length} item ditemukan · Angka x = dipakai sejak terakhir dicuci / batas target.</div>${arr.length?`<div class="item-grid">${arr.map(itemCard).join('')}</div>`:empty('Belum ada pakaian yang cocok','Ubah filter atau tambah pakaian baru.')}`}
function activity(){let dates=[...new Set(state.wears.map(w=>w.date))].sort().reverse();return `<div class="page-head"><div><h1>Riwayat pakai</h1><p>Setiap item dicatat maksimal satu kali per tanggal</p></div><button class="button primary small" data-action="outfit">+ Catat</button></div>${!dates.length?empty('Belum ada pemakaian','Gunakan tombol Catat untuk memilih baju harian.'):dates.map(date=>`<div class="card"><div class="section-head" style="margin:0 0 5px"><h2>${niceDate(date)}</h2><span class="mini muted">${state.wears.filter(w=>w.date===date).length} item</span></div>${state.wears.filter(w=>w.date===date).map(w=>{const i=state.items.find(x=>x.id===w.itemId);return `<div class="list-entry"><div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1">${thumb(i||{name:w.itemName||'Item terhapus',photo:null},'mini-thumb')}<div style="min-width:0;flex:1"><strong>${esc(i?.name||w.itemName||'Item terhapus')}</strong><small>${esc(i?.category||w.category||'')}</small></div></div><button class="button small danger" data-action="undo-wear" data-id="${w.id}">Batalkan</button></div>`}).join('')}</div>`).join('')}`}
function audit(){const total=state.items.length;let last=state.audits[0];const checked=auditSelected.size;return `<div class="page-head"><div><h1>Cek ulang inventaris</h1><p>Cek pakaian laundry atau audit seluruh lemari</p></div></div><div class="card"><div class="section-head" style="margin:0 0 8px"><h2>Cek hasil laundry</h2><span class="pill">${state.items.filter(i=>i.status==='laundry').length} pending</span></div><p class="hint">Centang hanya pakaian yang benar-benar sudah diterima. Yang belum dicentang tetap di laundry, tidak dianggap hilang.</p>${state.items.some(i=>i.status==='laundry')?`${state.items.filter(i=>i.status==='laundry').sort((a,b)=>a.category.localeCompare(b.category,'id')||a.name.localeCompare(b.name,'id')).map(i=>`<label class="audit-item"><input type="checkbox" data-laundry-check="${i.id}" ${laundrySelected.has(i.id)?'checked':''}>${thumb(i,'mini-thumb')}<span class="details" style="min-width:0;flex:1"><strong>${esc(i.name)}</strong><small>${esc(i.category)}${i.group?' · '+esc(i.group):''}</small></span></label>`).join('')}<div class="button-row" style="margin-top:12px"><button type="button" class="button primary" data-laundry-action="receive" ${laundrySelected.size?'':'disabled'}>Terima ${laundrySelected.size} pakaian</button></div>`:empty('Belum ada yang di laundry','Pindahkan pakaian dari ember kotor ke laundry terlebih dulu.')}</div><div class="card"><strong>Pakaian di ember kotor</strong><p class="hint">Jika semuanya sudah diserahkan, pindahkan sekaligus ke status laundry.</p><div class="button-row"><span class="pill dirty">${state.items.filter(i=>i.status==='dirty').length} di ember</span><button type="button" class="button" data-laundry-action="send-all" ${state.items.some(i=>i.status==='dirty')?'':'disabled'}>Masukkan semua ke laundry</button></div>${state.items.filter(i=>i.status==='dirty').sort((a,b)=>a.category.localeCompare(b.category,'id')||a.name.localeCompare(b.name,'id')).map(i=>`<div class="list-entry"><div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1">${thumb(i,'mini-thumb')}<div style="min-width:0;flex:1"><strong>${esc(i.name)}</strong><small>${esc(i.category)}${i.group?' · '+esc(i.group):''}</small></div></div><button type="button" class="button small" data-laundry-action="send-one" data-id="${i.id}">Laundry</button></div>`).join('')}</div>${last?`<div class="notice">Pemeriksaan terakhir: <strong>${niceDate(last.date)}</strong> — ${last.found} ditemukan, ${last.missing} tidak ditemukan.</div>`:''}<div class="card"><strong>Audit semua pakaian</strong><p class="hint">Cek pakaian di lemari, ember, dan laundry. Barang yang tidak dicentang akan ditandai <strong>hilang / belum ketemu</strong> saat audit diselesaikan. Barang yang ditemukan kembali dari status hilang akan menjadi siap pakai.</p><div class="button-row"><button class="button ${auditActive?'soft':'primary'}" data-action="start-audit">${auditActive?'Ulangi pilihan':'Mulai cek ulang'}</button>${auditActive?`<button class="button" data-action="select-all-audit">Tandai semua</button>`:''}</div></div>${auditActive?`<div class="card"><div class="section-head" style="margin:0"><h2>Daftar pengecekan</h2><span class="pill">${checked}/${total} ketemu</span></div><div class="progress"><div style="width:${total?Math.round(checked/total*100):100}%"></div></div>${state.items.slice().sort((a,b)=>a.category.localeCompare(b.category)||a.name.localeCompare(b.name)).map(i=>`<label class="audit-item"><input type="checkbox" data-audit-check="${i.id}" ${auditSelected.has(i.id)?'checked':''}><span class="details"><strong>${esc(i.name)}</strong><small>${esc(i.category)} · ${STATUSES[i.status]}${i.group?' · '+esc(i.group):''}</small></span></label>`).join('')||'<p class="hint">Belum ada item.</p>'}<div style="margin-top:15px" class="button-row"><button class="button primary fill" data-action="finish-audit" ${total===0?'disabled':''}>Selesaikan audit (${checked} ditemukan, ${total-checked} belum)</button></div></div>`:`${empty('Belum ada audit berjalan','Tekan “Mulai cek ulang” untuk mencocokkan seluruh item.')}`}
${state.audits.length?`${section('Riwayat audit')}<div class="card">${state.audits.slice(0,15).map(a=>`<div class="list-entry"><div><strong>${niceDate(a.date)}</strong><small>${a.found} ditemukan · ${a.missing} tidak ditemukan</small></div><span class="pill ${a.missing?'warning':'good'}">${a.missing?'Perlu dicek':'Lengkap'}</span></div>`).join('')}</div>`:''}`}
function settings(){const n=state.items.length;return `<div class="page-head"><div><h1>Pengaturan</h1><p>Batas pemakaian & data lokal</p></div></div><div class="card"><strong>Target pemakaian sebelum dicuci</strong><p class="hint">Angka ini pengingat, bukan pemindahan otomatis ke ember. Tiap item bisa punya batas sendiri.</p><form id="limits-form">${CATS.map(c=>`<div class="category-summary"><label for="limit-${CATS.indexOf(c)}">${esc(c)}</label><input class="input" style="width:75px;min-height:34px;padding:6px 8px" id="limit-${CATS.indexOf(c)}" name="limit-${CATS.indexOf(c)}" type="number" min="1" max="99" value="${Number(state.settings.limits[c])||DEFAULT_LIMITS[c]}"></div>`).join('')}<button type="submit" class="button primary" style="margin-top:14px">Simpan target</button></form></div><div class="card"><strong>Backup / restore data</strong><p class="hint">${n} item tersimpan <strong>di perangkat ini saja</strong> (termasuk foto). GitHub Pages hanya meng-host aplikasi; tidak menyinkronkan datamu antarperangkat. Simpan backup JSON secara berkala di Files / iCloud Drive.</p><div class="button-row"><button class="button primary" data-action="export">↓ Ekspor JSON</button><button class="button" data-action="import">↑ Impor JSON</button></div><input type="file" id="import-input" accept=".json,application/json" style="display:none"></div><div class="card"><strong>Pasang di iPhone (PWA)</strong><p class="hint">Buka URL GitHub Pages menggunakan <strong>Safari</strong> → tombol <strong>Bagikan</strong> → <strong>Tambahkan ke Layar Utama</strong>. Setelah pertama kali dimuat, aplikasi bisa dibuka tanpa internet. Jangan hapus data situs Safari/PWA tanpa mengekspor backup.</p></div><div class="card"><strong>Kelola database</strong><p class="hint">Menghapus semua data tidak dapat dibatalkan tanpa file backup.</p><button class="button danger" data-action="reset">Hapus semua data</button></div><div class="hint" style="text-align:center">Lemari v1.0 · Tanpa akun, server, atau pelacak.</div>`}
function render(){el.innerHTML=({home,items:itemsPage,activity,audit,settings})[tab]();document.querySelectorAll('.bottom-nav button').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));if(tab==='items'){$('#search').addEventListener('input',e=>{filter.search=e.target.value;const pos=e.target.selectionStart;render();$('#search').focus();$('#search').setSelectionRange(pos,pos)});$('#cat-filter').value=filter.category;$('#status-filter').value=filter.status;$('#cat-filter').addEventListener('change',e=>{filter.category=e.target.value;render()});$('#status-filter').addEventListener('change',e=>{filter.status=e.target.value;render()})}if(tab==='settings'){$('#limits-form').addEventListener('submit',e=>{e.preventDefault();for(let j=0;j<CATS.length;j++){const v=Number(e.target.elements[`limit-${j}`].value);if(!Number.isInteger(v)||v<1||v>99)return toast('Target harus 1–99.');state.settings.limits[CATS[j]]=v}commit('Target diperbarui')});$('#import-input').addEventListener('change',handleImport)}}
function goto(t){tab=t;render();window.scrollTo(0,0)}
function itemForm(id){const i=id?state.items.find(x=>x.id===id):null;if(id&&!i)return;const groupList=getGroupNames().map(g=>`<option value="${esc(g)}"></option>`).join('');openModal(i?'Detail pakaian':'Tambah pakaian',`<form id="item-form"><div class="field"><label for="f-name">Nama / label *</label><input class="input" id="f-name" required maxlength="90" placeholder="Contoh: Polo navy Uniqlo" value="${esc(i?.name||'')}"></div><div class="field-row"><div class="field"><label for="f-category">Kategori</label><select id="f-category" class="input">${catsOptions(i?.category||'Kaos')}</select></div><div class="field"><label for="f-limit">Batas pakai (x)</label><input class="input" id="f-limit" type="number" min="1" max="99" placeholder="Ikuti kategori" value="${i?.limit||''}"></div></div><div class="field-row"><div class="field"><label for="f-group">Grup / set</label><input class="input" id="f-group" list="groups-list" maxlength="60" placeholder="Mis. Tidur A" value="${esc(i?.group||'')}"><datalist id="groups-list">${groupList}</datalist></div><div class="field"><label for="f-code">Kode / warna</label><input class="input" id="f-code" maxlength="60" placeholder="Mis. Hitam #02" value="${esc(i?.code||'')}"></div></div><div class="field-row"><div class="field"><label for="f-status">Lokasi / status</label><select class="input" id="f-status">${Object.entries(STATUSES).map(([s,name])=>`<option value="${s}" ${i?.status===s?'selected':''}>${name}</option>`).join('')}</select></div><div class="field"><label for="f-count">Jumlah pakai sejak cuci</label><input class="input" id="f-count" type="number" min="0" max="99999" value="${count(i||{})}"></div></div><div class="field"><label for="f-notes">Catatan</label><textarea class="input" id="f-notes" rows="2" maxlength="500" placeholder="Brand, ukuran, karakteristik, dll">${esc(i?.notes||'')}</textarea></div><div class="field"><label for="f-photo">Foto pakaian (opsional)</label>${i?.photo?`<img src="${i.photo}" class="photo-preview" alt="Foto pakaian">`:''}<input id="f-photo" class="input" type="file" accept="image/*"><span class="hint">Foto diperkecil otomatis agar lebih hemat ruang.</span>${i?.photo?'<label class="mini"><input type="checkbox" id="f-remove-photo"> Hapus foto saat simpan</label>':''}</div><div class="form-footer"><button class="button primary" type="submit">${i?'Simpan perubahan':'Tambah pakaian'}</button>${i?'<button class="button danger" type="button" id="delete-item">Hapus</button>':'<button class="button" type="button" data-close>Batalkan</button>'}</div></form>`);
$('#item-form').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget;const name=$('#f-name').value.trim();if(!name)return;const customLimit=$('#f-limit').value.trim()?Number($('#f-limit').value):null;let wearsSinceWash=Number($('#f-count').value);if(customLimit!==null&&(!Number.isInteger(customLimit)||customLimit<1||customLimit>99))return toast('Batas pakai harus 1–99.');if(!Number.isInteger(wearsSinceWash)||wearsSinceWash<0||wearsSinceWash>99999)return toast('Jumlah pakai tidak valid.');const btn=form.querySelector('button[type=submit]');btn.disabled=true;try{let photo=i?.photo||null;if($('#f-remove-photo')?.checked)photo=null;if($('#f-photo').files[0])photo=await shrinkPhoto($('#f-photo').files[0]);const newStatus=$('#f-status').value;let resetAt=i?.resetAt||0;if(i&&(i.status==='laundry'||i.status==='dirty')&&newStatus==='ready'){if(!confirm('Tandai selesai dicuci? Hitungan pemakaian item ini akan direset ke 0.')){btn.disabled=false;return}wearsSinceWash=0;resetAt=Date.now()}const vals={name,resetAt,category:$('#f-category').value,limit:customLimit,group:$('#f-group').value.trim(),code:$('#f-code').value.trim(),status:$('#f-status').value,wearsSinceWash,notes:$('#f-notes').value.trim(),photo,updatedAt:Date.now()};if(i)Object.assign(i,vals);else state.items.push({id:uid(),createdAt:Date.now(),resetAt:0,...vals});closeModal();commit(i?'Pakaian diperbarui':'Pakaian ditambahkan')}catch(err){console.error(err);toast('Foto tidak bisa diproses. Coba foto lain.');btn.disabled=false}});
$('#modal-root [data-close]')?.addEventListener('click',closeModal);if(i)$('#delete-item').addEventListener('click',()=>{if(confirm(`Hapus "${i.name}" dari koleksi? Riwayat pakai lama tetap ada.`)){state.items=state.items.filter(x=>x.id!==i.id);closeModal();commit('Item dihapus')}})}
function shrinkPhoto(file){return new Promise((resolve,reject)=>{if(!file.type.startsWith('image/'))return reject(new Error('Bukan gambar'));const img=new Image(),url=URL.createObjectURL(file);img.onload=()=>{try{let ratio=Math.min(1,900/Math.max(img.width,img.height));let canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*ratio));canvas.height=Math.max(1,Math.round(img.height*ratio));let ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);resolve(canvas.toDataURL('image/jpeg',.76))}catch(e){reject(e)}finally{URL.revokeObjectURL(url)}};img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('Gagal membaca foto'))};img.src=url})}
function outfitModal(prefillGroup){outfitSelected=new Set();outfitDate=localDate();if(prefillGroup){state.items.filter(i=>i.group===prefillGroup&&i.status==='ready').forEach(i=>outfitSelected.add(i.id))}drawOutfitModal()}
function drawOutfitModal(){const eligible=state.items.filter(i=>i.status==='ready').sort((a,b)=>a.category.localeCompare(b.category,'id')||a.name.localeCompare(b.name,'id'));const dateUsed=new Set(state.wears.filter(w=>w.date===outfitDate).map(w=>w.itemId));const groups=getGroupNames();openModal('Catat pakaian dipakai',`<div class="field"><label for="wear-date">Tanggal pemakaian</label><input class="input" id="wear-date" type="date" value="${outfitDate}" max="${localDate()}"></div>${groups.length?`<div class="field"><label for="wear-group">Pilih satu grup/set (opsional)</label><select class="input" id="wear-group"><option value="">— Pilih grup —</option>${groups.map(g=>`<option value="${esc(g)}">${esc(g)}</option>`).join('')}</select></div>`:''}<div class="hint">Hanya item berstatus <strong>siap pakai</strong> yang bisa dicatat. Item yang sudah dicatat pada tanggal ini tidak bisa dihitung dua kali.</div><div id="wear-items">${eligible.length?eligible.map(i=>`<label class="checkbox-row"><input data-wear="${i.id}" type="checkbox" ${outfitSelected.has(i.id)?'checked':''} ${dateUsed.has(i.id)?'disabled':''}>${thumb(i,'mini-thumb')}<span class="content"><strong>${esc(i.name)}</strong><small>${esc(i.category)}${i.group?' · '+esc(i.group):''} · ${count(i)}/${limit(i)}x</small></span>${dateUsed.has(i.id)?'<span class="pill good">Tercatat</span>':''}</label>`).join(''):empty('Tidak ada pakaian siap pakai','Pindahkan item yang sudah bersih ke status siap pakai.')}</div><div class="form-footer"><button type="button" class="button primary" id="save-wear" ${!eligible.length?'disabled':''}>Catat yang dipilih</button><button type="button" class="button" data-close>Tutup</button></div>`);
$('#wear-date').addEventListener('change',e=>{document.querySelectorAll('[data-wear]:checked').forEach(x=>outfitSelected.add(x.dataset.wear));outfitDate=e.target.value;if(!outfitDate||outfitDate>localDate()){outfitDate=localDate();toast('Tanggal harus hari ini atau sebelumnya')}drawOutfitModal()});$('#wear-group')?.addEventListener('change',e=>{const chosen=e.target.value;if(!chosen)return;const used=new Set(state.wears.filter(w=>w.date===outfitDate).map(w=>w.itemId));state.items.filter(i=>i.group===chosen&&i.status==='ready'&&!used.has(i.id)).forEach(i=>outfitSelected.add(i.id));drawOutfitModal()});document.querySelectorAll('[data-wear]').forEach(x=>x.addEventListener('change',e=>{if(e.target.checked)outfitSelected.add(e.target.dataset.wear);else outfitSelected.delete(e.target.dataset.wear)}));$('#save-wear').addEventListener('click',()=>{let ids=[...outfitSelected].filter(id=>state.items.some(i=>i.id===id&&i.status==='ready')&&!state.wears.some(w=>w.date===outfitDate&&w.itemId===id));if(!ids.length)return toast('Pilih minimal satu pakaian yang belum tercatat.');ids.forEach(id=>{const i=state.items.find(x=>x.id===id);state.wears.push({id:uid(),itemId:id,itemName:i.name,category:i.category,date:outfitDate,createdAt:Date.now()});i.wearsSinceWash=count(i)+1});closeModal();commit(`${ids.length} pakaian dicatat untuk ${niceDate(outfitDate)}`)})}
function moveStatus(i,to){if(to==='ready'&&(i.status==='laundry'||i.status==='dirty')){if(confirm(`"${i.name}" sudah selesai dicuci? Hitungan pakai akan direset ke 0.`)){i.wearsSinceWash=0;i.resetAt=Date.now();i.status='ready';commit('Selesai dicuci, hitungan direset')}}else{i.status=to;commit('Status diperbarui')}}
function detailsStatus(i){openModal('Ubah status — '+i.name,`<p class="hint">Pilih lokasi pakaian. Kembali dari ember/laundry ke siap pakai akan mereset hitungan setelah konfirmasi.</p><div class="button-row" style="margin-bottom:15px">${Object.entries(STATUSES).map(([s,label])=>`<button class="button small ${i.status===s?'soft':''}" data-set-status="${s}">${esc({ready:'Siap',dirty:'Ember',laundry:'Laundry',missing:'Hilang'}[s])}</button>`).join('')}</div><button class="button" data-close>Tutup</button>`);document.querySelectorAll('[data-set-status]').forEach(b=>b.addEventListener('click',()=>{const s=b.dataset.setStatus;closeModal();moveStatus(i,s)}));$('#modal-root [data-close]')?.addEventListener('click',closeModal)}
function doAudit(){if(!state.items.length)return;const absent=state.items.filter(i=>!auditSelected.has(i.id));if(!confirm(`Selesaikan audit? ${auditSelected.size} ditemukan, ${absent.length} tidak ditemukan dan akan ditandai hilang.`))return;for(const i of state.items){if(!auditSelected.has(i.id))i.status='missing';else if(i.status==='missing')i.status='ready'}state.audits.unshift({id:uid(),date:localDate(),found:auditSelected.size,missing:absent.length,missingNames:absent.map(i=>i.name)});auditActive=false;auditSelected=new Set();commit(`Audit selesai: ${absent.length} belum ketemu`)}
function downloadJSON(){const data=JSON.stringify({...state,exportedAt:new Date().toISOString()},null,2);const blob=new Blob([data],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`lemari-backup-${localDate()}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);toast('Backup JSON disiapkan — simpan ke Files / iCloud')}
function validImport(s){return s&&typeof s==='object'&&Array.isArray(s.items)&&Array.isArray(s.wears)&&Array.isArray(s.audits)&&s.items.every(i=>i&&typeof i.id==='string'&&typeof i.name==='string'&&CATS.includes(i.category)&&Object.keys(STATUSES).includes(i.status)&&(!i.photo||typeof i.photo==='string'&&i.photo.startsWith('data:image/')))&&s.wears.every(w=>w&&typeof w.itemId==='string'&&typeof w.date==='string')}
async function handleImport(e){
  const file=e.target.files?.[0];
  if(!file)return;

  try{
    const s=JSON.parse(await file.text());

    if(!validImport(s))throw Error('Struktur backup tidak sesuai');

    if(!confirm(`Ganti SEMUA data saat ini dengan backup berisi ${s.items.length} pakaian? Sebaiknya ekspor data saat ini dulu.`))return;

    const presets={};

    if(s.outfitPresets&&typeof s.outfitPresets==='object'&&!Array.isArray(s.outfitPresets)){
      for(const [date,ids] of Object.entries(s.outfitPresets)){
        if(/^\d{4}-\d{2}-\d{2}$/.test(date)&&date>=localDate()&&Array.isArray(ids)){
          presets[date]=[...new Set(ids.filter(id=>typeof id==='string'&&s.items.some(i=>i.id===id)))];
        }
      }
    }

    state={
      version:1,
      items:s.items,
      wears:s.wears,
      audits:s.audits,
      outfitCompletedDate:typeof s.outfitCompletedDate==='string'?s.outfitCompletedDate:null,
      outfitPresets:presets,
      settings:{limits:{...DEFAULT_LIMITS,...(s.settings?.limits||{})}}
    };

    recommendationSelected.clear();
    recommendationPositions.clear();
    auditActive=false;
    auditSelected=new Set();

    await save();
    render();
    toast('Backup berhasil dipulihkan');
  }catch(e){
    console.error(e);
    toast('Impor gagal: file JSON tidak valid');
  }finally{
    e.target.value='';
  }
}
function handleAction(name,b){const id=b.dataset.id,i=id&&state.items.find(x=>x.id===id);if(name==='add')itemForm();else if(name==='edit')itemForm(id);else if(name==='status'&&i)detailsStatus(i);else if(name==='dirty'&&i)moveStatus(i,'dirty');else if(name==='outfit')outfitModal();else if(name==='wear-group')outfitModal(b.dataset.group);else if(name==='export')downloadJSON();else if(name==='import')$('#import-input')?.click();else if(name==='show-due'){filter={search:'',category:'all',status:'ready'};goto('items')}else if(name==='undo-wear'){const w=state.wears.find(x=>x.id===id);if(!w)return;if(confirm(`Batalkan pencatatan ${w.itemName||'pakaian'} pada ${niceDate(w.date)}?`)){const item=state.items.find(x=>x.id===w.itemId);if(item&&w.createdAt>=(item.resetAt||0))item.wearsSinceWash=Math.max(0,count(item)-1);state.wears=state.wears.filter(x=>x.id!==w.id);commit('Catatan dibatalkan')}}else if(name==='start-audit'){auditActive=true;auditSelected=new Set();render()}else if(name==='select-all-audit'){auditSelected=new Set(state.items.map(i=>i.id));render()}else if(name==='finish-audit')doAudit();else if(name==='reset'){if(confirm('Hapus SEMUA pakaian, riwayat, foto, dan audit? Buat backup dulu.')){if(confirm('Konfirmasi terakhir: data tidak bisa dikembalikan tanpa backup.')){state={version:1,items:[],wears:[],audits:[],outfitCompletedDate:null,settings:{limits:{...DEFAULT_LIMITS}}};recommendationSelected.clear();recommendationPositions.clear();auditActive=false;auditSelected=new Set();commit('Semua data dihapus')}}}}
document.addEventListener('click',e=>{const laundry=e.target.closest('[data-laundry-action]');if(laundry){const action=laundry.dataset.laundryAction;if(action==='send-one'){const i=state.items.find(x=>x.id===laundry.dataset.id&&x.status==='dirty');if(!i)return;i.status='laundry';laundrySelected.delete(i.id);commit('Pakaian masuk laundry (pending)')}else if(action==='send-all'){const dirty=state.items.filter(i=>i.status==='dirty');if(!dirty.length)return;if(!confirm(`Masukkan ${dirty.length} pakaian dari ember ke laundry?`))return;dirty.forEach(i=>i.status='laundry');commit(`${dirty.length} pakaian masuk laundry (pending)`)}else if(action==='receive'){const returned=state.items.filter(i=>i.status==='laundry'&&laundrySelected.has(i.id));if(!returned.length)return toast('Centang pakaian yang sudah diterima.');if(!confirm(`Konfirmasi ${returned.length} pakaian sudah diterima dan bersih? Hitungan pakai akan menjadi 0.`))return;returned.forEach(i=>{i.status='ready';i.wearsSinceWash=0;i.resetAt=Date.now()});laundrySelected.clear();commit(`${returned.length} pakaian diterima; sisanya tetap pending`)}return}const go=e.target.closest('[data-tab-go]');if(go){goto(go.dataset.tabGo);return}const b=e.target.closest('[data-action]');if(b){handleAction(b.dataset.action,b);return}const change=e.target.closest('.bottom-nav [data-tab]');if(change)goto(change.dataset.tab)});
document.addEventListener('change',e=>{if(e.target.matches('[data-laundry-check]')){const id=e.target.dataset.laundryCheck;if(e.target.checked)laundrySelected.add(id);else laundrySelected.delete(id);render();return}if(e.target.matches('[data-audit-check]')){if(e.target.checked)auditSelected.add(e.target.dataset.auditCheck);else auditSelected.delete(e.target.dataset.auditCheck);render()}});
$('#quick-add').addEventListener('click',()=>itemForm());
async function init(){try{const stored=await transact('readonly',o=>o.get('wardrobe'));if(stored&&Array.isArray(stored.items)){state={...state,...stored,settings:{limits:{...DEFAULT_LIMITS,...(stored.settings?.limits||{})}}}}render()}catch(err){console.error(err);el.innerHTML=`<div class="alert"><strong>Database lokal tidak tersedia.</strong> Buka aplikasi melalui Safari normal (bukan Private Browsing) dan pastikan penyimpanan situs diizinkan. Jangan masukkan data sampai masalah ini selesai.</div>`;$('#quick-add').disabled=true;return}if('serviceWorker'in navigator){navigator.serviceWorker.register('./sw.js').catch(console.warn)}}
init();
// Refresh halaman utama saat tanggal berubah atau rekomendasi tidur mulai berlaku (19.00).
setInterval(()=>{const today=localDate(),night=isNight();if(today!==renderedDay){renderedDay=today;recommendationSelected.clear();recommendationPositions.clear();if(tab==='home')render()}else if(night!==renderedNight){renderedNight=night;if(tab==='home')render()}},30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){const today=localDate();if(today!==renderedDay){recommendationSelected.clear();recommendationPositions.clear()}renderedDay=today;renderedNight=isNight();if(tab==='home')render()}});
