"use strict";

const $ = id => document.getElementById(id);
const dirs = ["year", "artist", "title"];
const modeNames = {year:"Erscheinungsjahr", artist:"Interpret", title:"Songtitel"};
const storageKey = "musikgedaechtnis.v1";
let seed = [], songs = [], current = null, activeTab = "quiz";
let local = {edits:{}, deleted:[], records:{}, settings:null};
let round = {right:0, wrong:0, streak:0, asked:[], limit:10, config:null};

function readLocal() {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey) || "null");
    if (raw && typeof raw === "object") {
      local.edits = raw.edits && typeof raw.edits === "object" ? raw.edits : {};
      local.deleted = Array.isArray(raw.deleted) ? raw.deleted : [];
      local.records = raw.records && typeof raw.records === "object" ? raw.records : {};
      local.settings = raw.settings || null;
    }
  } catch { $("storageWarning").hidden = false; }
}
function persist() {
  try { localStorage.setItem(storageKey, JSON.stringify(local)); }
  catch { $("storageWarning").hidden = false; }
}
function normalize(value) {
  return String(value).normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase()
    .replace(/ß/g,"ss").replace(/&/g," und ").replace(/[^\p{L}\p{N}]+/gu," ").trim().replace(/\s+/g," ");
}
function equivalent(given, correct, mode) {
  if (mode === "year") return /^\d{4}$/.test(given.trim()) && Number(given) === Number(correct);
  const a=normalize(given), b=normalize(correct);
  return !!a && (a===b || a.replace(/^the /,"") === b.replace(/^the /,""));
}
function songKey(s) { return [normalize(s.artist),normalize(s.title),s.year].join("|"); }
function spotifySearch(s) { return "https://open.spotify.com/search/" + encodeURIComponent(s.artist + " " + s.title); }
function safeSpotify(s) {
  const raw = String(s.spotifyUrl || "").trim();
  if (!raw) return spotifySearch(s);
  try {
    const url = new URL(raw);
    if (url.protocol === "https:" && ["open.spotify.com","spotify.link"].includes(url.hostname)) return url.href;
  } catch {}
  return spotifySearch(s);
}
function makeId() {
  return "local-" + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+Math.random().toString(36).slice(2,10));
}
function validateSong(raw, idOverride) {
  if (!raw || typeof raw!=="object") throw Error("Ein Song muss ein JSON-Objekt sein.");
  const artist = String(raw.artist ?? "").trim(), title = String(raw.title ?? "").trim();
  const year = Number(raw.year);
  if (!artist || !title || artist.length>200 || title.length>250 || !Number.isInteger(year) || year<1900 || year>2100) {
    throw Error("Jeder Song benötigt Interpret, Titel und ein gültiges Jahr (1900–2100).");
  }
  let id = String(idOverride ?? raw.id ?? "");
  if (!/^[\w-]{1,100}$/.test(id) || ["__proto__","constructor","prototype"].includes(id)) id=makeId();
  const song={id, artist, title, year, spotifyUrl:String(raw.spotifyUrl ?? "").trim()};
  if (song.spotifyUrl && safeSpotify(song)===spotifySearch(song) && song.spotifyUrl!==spotifySearch(song)) {
    throw Error("Spotify-Link muss auf https://open.spotify.com/… oder https://spotify.link/… verweisen.");
  }
  song.spotifyUrl=safeSpotify(song);
  return song;
}
function rebuildSongs() {
  const map = new Map(seed.map(s=>[s.id,s]));
  for (const [id, raw] of Object.entries(local.edits)) {
    try { if (/^[\w-]{1,100}$/.test(id)) map.set(id,validateSong(raw,id)); } catch {}
  }
  for (const id of local.deleted) map.delete(id);
  songs = Array.from(map.values());
  $("songCount").textContent = songs.length + " Songs";
  renderMastery(); renderDatabase(); renderStatistics();
}
function recordKey(song,mode) { return song.id + ":" + mode; }
function getRecord(song,mode) {
  const rec=local.records[recordKey(song,mode)];
  if (rec && Number.isFinite(rec.attempts) && Number.isFinite(rec.correct)) return rec;
  return {attempts:0, correct:0, streak:0, lastCorrect:null, lastAt:0};
}
function setRecord(song,mode,correct) {
  const old=getRecord(song,mode);
  local.records[recordKey(song,mode)]={
    attempts:old.attempts+1, correct:old.correct+(correct?1:0),
    streak:correct ? (old.streak||0)+1 : 0, lastCorrect:correct, lastAt:Date.now()
  };
  persist();
}
function freshSettings() {
  return {mode:"year",format:"choice",scope:"all",roundLength:10,
    yearMin:songs.length?Math.min(...songs.map(s=>s.year)):1970,
    yearMax:songs.length?Math.max(...songs.map(s=>s.year)):1990};
}
function loadSettings() {
  const defaults=freshSettings(), s={...defaults,...(local.settings||{})};
  for (const id of ["mode","format","scope","roundLength","yearMin","yearMax"]) {
    $(id).value=s[id];
    if ($(id).value==="") $(id).value=defaults[id];
  }
}
function readSettings() {
  return {mode:$("mode").value,format:$("format").value,scope:$("scope").value,
    roundLength:Number($("roundLength").value),
    yearMin:$("yearMin").value===""?NaN:Number($("yearMin").value),
    yearMax:$("yearMax").value===""?NaN:Number($("yearMax").value)};
}
function getPool(config=readSettings()) {
  const modes=config.mode==="mixed"?dirs:[config.mode];
  if (!Number.isInteger(config.yearMin)||!Number.isInteger(config.yearMax)||
      config.yearMin>config.yearMax || config.yearMin<1900 || config.yearMax>2100) return [];
  return songs.filter(s=>s.year>=config.yearMin&&s.year<=config.yearMax).flatMap(song=>
    modes.filter(mode=>{
      const r=getRecord(song,mode);
      return config.scope==="all" || (config.scope==="weak"&&(r.streak||0)<2) ||
        (config.scope==="wrong"&&r.lastCorrect===false);
    }).map(mode=>({song,mode,key:recordKey(song,mode)})));
}
function updatePoolInfo(config=readSettings()) {
  const pool=getPool(config);
  const count=new Set(pool.map(q=>q.song.id)).size;
  $("poolInfo").textContent=count+" Songs · "+pool.length+" Lernaufgaben";
  return pool;
}
function shuffle(items) {
  const arr=[...items];
  for(let i=arr.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[arr[i],arr[j]]=[arr[j],arr[i]];}
  return arr;
}
function chooseQuestion(pool) {
  const recent=new Set(round.asked.slice(-3));
  let eligible=pool.filter(x=>!recent.has(x.key));
  if(!eligible.length) eligible=pool.filter(x=>x.key!==round.asked.at(-1));
  if(!eligible.length) eligible=pool;
  const fresh=new Set(round.asked);
  let weighted=eligible.map(q=>{
    const r=getRecord(q.song,q.mode);
    // Falsche Aufgaben bevorzugen, aber erst nach anderen Fragen erneut stellen.
    const weight=(r.lastCorrect===false?5:r.streak>=2?0.7:2)*(fresh.has(q.key)?0.4:1.5);
    return {q,weight};
  });
  let pick=Math.random()*weighted.reduce((a,b)=>a+b.weight,0);
  for(const entry of weighted){pick-=entry.weight;if(pick<=0)return entry.q;}
  return weighted.at(-1)?.q;
}
function validAnswers(song,mode) {
  const hints=dirs.filter(m=>m!==mode);
  return songs.filter(s=>hints.every(m=>equivalent(String(s[m]),String(song[m]),m)))
    .map(s=>String(s[mode]));
}
function makeOptions(song,mode) {
  const answer=String(song[mode]);
  if(mode==="year"){
    const valid=new Set(validAnswers(song,mode));
    const other=shuffle([-3,-2,-1,1,2,3,-4,4]).map(n=>String(song.year+n)).filter(v=>!valid.has(v)).slice(0,3);
    return shuffle([answer,...other]);
  }
  const seen=new Set(validAnswers(song,mode).map(normalize));
  const alternatives=[];
  // Erst zeitlich passende Titel/Interpreten, dann den Rest der Datenbank.
  const nearby=shuffle(songs.filter(s=>s.id!==song.id&&Math.abs(s.year-song.year)<=5));
  const others=shuffle(songs.filter(s=>s.id!==song.id));
  for (const s of [...nearby,...others]){
    const value=String(s[mode]), key=normalize(value);
    if(!seen.has(key)){seen.add(key);alternatives.push(value);}
    if(alternatives.length===3)break;
  }
  return shuffle([answer,...alternatives]);
}
function updateRoundMetrics() {
  const total=round.right+round.wrong;
  $("roundCorrect").textContent=round.right;
  $("roundWrong").textContent=round.wrong;
  $("roundRate").textContent=total?Math.round(round.right/total*100)+" %":"–";
  $("roundStreak").textContent=round.streak;
  $("progressBar").style.width=(round.limit?Math.min(100,total/round.limit*100):0)+"%";
  $("questionCount").textContent=round.limit?"Frage "+Math.min(round.limit,total+1)+" / "+round.limit:"Frage "+(total+1);
}
function startRound() {
  const config=readSettings();
  if (!Number.isInteger(config.yearMin)||!Number.isInteger(config.yearMax)||config.yearMin>config.yearMax||config.yearMin<1900||config.yearMax>2100) {
    $("poolInfo").textContent="Bitte gültigen Jahresbereich auswählen (1900–2100).";
    return;
  }
  local.settings=config; persist();
  round={right:0,wrong:0,streak:0,asked:[],limit:config.roundLength,config};
  current=null; updateRoundMetrics(); nextQuestion();
}
function showEnd(empty=false) {
  current=null;
  $("questionArea").hidden=true; $("roundEnd").hidden=false;
  $("questionType").textContent=empty?"Lernstoff":"Rundenergebnis";
  const total=round.right+round.wrong;
  $("questionCount").textContent=total+" beantwortet";
  $("roundEndTitle").textContent=empty?(total?"Keine weiteren passenden Aufgaben":"Keine passenden Songs"):"Runde beendet!";
  $("roundEndMessage").textContent=total?
    total+" Fragen beantwortet · "+round.right+" richtig · "+Math.round(round.right/total*100)+" % Trefferquote.":
    "Ändere den Zeitraum oder den Lernstoff und starte eine neue Runde.";
  $("reviewBtn").hidden=!songs.some(s=>dirs.some(m=>getRecord(s,m).lastCorrect===false));
  $("continueBtn").textContent=empty?"Neu starten":"Neue Runde";
}
function nextQuestion() {
  updateRoundMetrics();
  if (round.limit && round.right+round.wrong>=round.limit) {showEnd();return;}
  const pool=updatePoolInfo(round.config);
  if(!pool.length){showEnd(true);return;}
  const q=chooseQuestion(pool);
  current={...q,format:round.config.format,answered:false,revealed:false};
  round.asked.push(q.key);
  if(round.asked.length>1000)round.asked=round.asked.slice(-500);
  renderQuestion();
}
function renderQuestion() {
  const {song,mode}=current;
  $("roundEnd").hidden=true; $("questionArea").hidden=false;
  $("questionType").textContent=modeNames[mode];
  const main=mode==="title"?song.artist:song.title;
  const sub=mode==="year"?song.artist:mode==="artist"?String(song.year):String(song.year);
  $("questionPrompt").textContent=({year:"Welches Jahr gehört zu diesem Song?",artist:"Von wem stammt dieser Song?",title:"Wie heißt der Song?"})[mode];
  $("questionMain").textContent=main; $("questionSub").textContent=sub;
  $("answers").replaceChildren(); $("freeForm").hidden=true; $("revealBtn").hidden=true;
  $("feedback").hidden=true; $("feedback").className="feedback"; $("selfGrade").hidden=true;
  $("nextBtn").hidden=true; $("skipBtn").hidden=false; $("spotifyQuiz").hidden=true;
  $("freeAnswer").value=""; $("freeAnswer").disabled=false;
  $("freeForm").querySelector("button").disabled=false;
  const alternatives=validAnswers(song,mode);
  if(new Set(alternatives.map(normalize)).size>1){
    $("questionPrompt").textContent+=current.format==="flash"?" (Beispiel aus deiner Datenbank.)":" (Eine passende Antwort aus deiner Datenbank genügt.)";
  }
  if(current.format==="choice"){
    const options=makeOptions(song,mode);
    if (options.length<2) current.format="free";
    else options.forEach((v,i)=>{
      const b=document.createElement("button");b.type="button";b.className="answer";
      b.dataset.value=v;b.setAttribute("aria-label",(i+1)+": "+v);
      const key=document.createElement("span");key.className="option-key";key.textContent=i+1;
      const label=document.createElement("span");label.className="option-text";label.textContent=v;
      b.append(key,label);b.addEventListener("click",()=>answer(v));$("answers").append(b);
    });
  }
  if(current.format==="free"){
    $("freeForm").hidden=false;
    $("freeAnswer").placeholder=mode==="year"?"Jahr eingeben (z. B. 1984)":"Deine Antwort";
    $("freeAnswer").inputMode=mode==="year"?"numeric":"text";
  }
  if(current.format==="flash")$("revealBtn").hidden=false;
}
function revealSpotify() {
  $("spotifyQuiz").href=safeSpotify(current.song);
  $("spotifyQuiz").children[1].textContent=safeSpotify(current.song).includes("/search/")?"Song auf Spotify suchen":"Song auf Spotify öffnen";
  $("spotifyQuiz").hidden=false;
}
function showFeedback(correct,neutral=false,detailPrefix="",given=null) {
  const {song,mode}=current;
  $("feedback").hidden=false;
  $("feedback").className="feedback "+(neutral?"neutral":correct?"":"wrong");
  $("feedbackMessage").textContent=neutral?(detailPrefix||"Auflösung"):correct?"Richtig!":"Noch nicht ganz – richtig ist: "+song[mode];
  const alternative=given!=null&&correct&&!equivalent(given,String(song[mode]),mode);
  $("feedbackDetail").textContent=(alternative?"Deine Antwort passt ebenfalls. Beispiel: ":"")+song.artist+" – "+song.title+" ("+song.year+")";
  revealSpotify();
}
function markAnswer(correct) {
  current.answered=true;
  setRecord(current.song,current.mode,correct);
  if(correct){round.right++;round.streak++;}else{round.wrong++;round.streak=0;}
  updateRoundMetrics();
  $("questionCount").textContent=round.limit?"Frage "+(round.right+round.wrong)+" / "+round.limit:(round.right+round.wrong)+" beantwortet";
  $("selfGrade").hidden=true; $("skipBtn").hidden=true; $("nextBtn").hidden=false;
  renderMastery(); renderStatistics(); updatePoolInfo(round.config);
  $("nextBtn").focus({preventScroll:true});
}
function answer(value) {
  if(!current||current.answered||current.revealed)return;
  const correct=validAnswers(current.song,current.mode).some(v=>equivalent(String(value),v,current.mode));
  for(const b of $("answers").querySelectorAll("button")){
    b.disabled=true;
    if(equivalent(b.dataset.value,String(current.song[current.mode]),current.mode))b.classList.add("correct");
    else if(b.dataset.value===value)b.classList.add("incorrect");
  }
  $("freeAnswer").disabled=true;$("freeForm").querySelector("button").disabled=true;
  showFeedback(correct,false,"",String(value));markAnswer(correct);
}
function revealFlash() {
  if(!current||current.answered||current.revealed)return;
  current.revealed=true; $("revealBtn").hidden=true;$("skipBtn").hidden=true;
  showFeedback(false,true,"Auflösung: "+current.song[current.mode]);$("selfGrade").hidden=false;
}
function gradeFlash(correct) {
  if(!current||!current.revealed||current.answered)return;
  showFeedback(correct);markAnswer(correct);
}
function skipQuestion() {
  if(!current||current.answered||current.revealed)return;
  current.answered=true;
  for(const b of $("answers").querySelectorAll("button")){
    b.disabled=true;if(equivalent(b.dataset.value,String(current.song[current.mode]),current.mode))b.classList.add("correct");
  }
  $("freeAnswer").disabled=true;$("freeForm").querySelector("button").disabled=true;$("revealBtn").hidden=true;
  showFeedback(false,true,"Übersprungen – "+current.song[current.mode]);$("skipBtn").hidden=true;$("nextBtn").hidden=false;
}
function metrics() {
  let total=0, correct=0, secure=0;const byMode={};
  dirs.forEach(m=>byMode[m]={attempts:0,correct:0,secure:0});
  const errors=[];
  for(const s of songs)for(const m of dirs){
    const r=getRecord(s,m),b=byMode[m];
    total+=r.attempts;correct+=r.correct;b.attempts+=r.attempts;b.correct+=r.correct;
    if(r.streak>=2){secure++;b.secure++;}
    if(r.lastCorrect===false)errors.push({song:s,mode:m,r});
  }
  return {total,correct,secure,byMode,errors};
}
function renderMastery() {
  const m=metrics(), total=songs.length*dirs.length;
  $("masteredCount").textContent=m.secure;$("masteryTotal").textContent=total;
  $("masteryBar").style.width=(total?m.secure/total*100:0)+"%";
}
function renderStatistics() {
  const m=metrics();
  $("totalAnswers").textContent=m.total;$("totalCorrect").textContent=m.correct;
  $("totalRate").textContent=m.total?Math.round(m.correct/m.total*100)+" %":"–";
  $("totalMastered").textContent=m.secure;
  $("modeStats").replaceChildren();$("errorRows").replaceChildren();
  dirs.forEach(mode=>{
    const b=m.byMode[mode],row=document.createElement("div");row.className="stats-row";
    const line=document.createElement("div");line.className="stat-line";
    const label=document.createElement("strong");label.textContent=modeNames[mode];
    const value=document.createElement("span");value.className="small muted";value.textContent=b.secure+" / "+songs.length+" sicher · "+(b.attempts?Math.round(b.correct/b.attempts*100)+" %":"–");
    line.append(label,value);
    const track=document.createElement("div");track.className="progress-track";
    const bar=document.createElement("div");bar.className="progress-value";bar.style.width=(songs.length?b.secure/songs.length*100:0)+"%";track.append(bar);row.append(line,track);$("modeStats").append(row);
  });
  $("practiceErrors").disabled=!m.errors.length;
  if(!m.errors.length){const p=document.createElement("p");p.className="muted small";p.textContent="Noch keine offenen Fehler. Starte ein Training, um deinen Lernstand aufzubauen.";$("errorRows").append(p);return;}
  const errors=[...m.errors].sort((a,b)=>b.r.lastAt-a.r.lastAt);
  for(const {song,mode} of errors){
    const row=document.createElement("div");row.className="error-list-item";
    const text=document.createElement("div"),title=document.createElement("strong"),sub=document.createElement("div");
    title.textContent=song.artist+" – "+song.title;sub.className="muted small";sub.textContent=modeNames[mode]+" · "+song.year;text.append(title,sub);
    const btn=document.createElement("button");btn.type="button";btn.className="secondary";btn.textContent="Trainieren";btn.onclick=()=>practiceErrors(mode,song.year);
    row.append(text,btn);$("errorRows").append(row);
  }
}
function practiceErrors(mode="mixed",year=null) {
  $("mode").value=mode;$("scope").value="wrong";
  const defaults=freshSettings();
  $("yearMin").value=year??defaults.yearMin;$("yearMax").value=year??defaults.yearMax;
  selectTab("quiz");startRound();
}
function selectTab(name) {
  if(!["quiz","database","statistics"].includes(name))name="quiz";
  activeTab=name;
  document.querySelectorAll(".page").forEach(s=>s.hidden=s.id!==name);
  document.querySelectorAll(".tabs .tab").forEach(b=>{
    b.classList.toggle("active",b.dataset.tab===name);
    if(b.dataset.tab===name)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");
  });
  if(location.hash!=="#"+name)history.replaceState(null,"","#"+name);
  if(name==="database")renderDatabase();
  if(name==="statistics")renderStatistics();
}
function compareText(a,b){return a.localeCompare(b,"de",{sensitivity:"base"});}
function renderDatabase() {
  const query=normalize($("songSearch").value),sort=$("sortSongs").value;
  const filtered=songs.filter(s=>!query||normalize([s.artist,s.title,s.year].join(" ")).includes(query));
  filtered.sort((a,b)=>sort==="artist"?compareText(a.artist,b.artist)||a.year-b.year:sort==="title"?compareText(a.title,b.title)||a.year-b.year:sort==="yearDesc"?b.year-a.year||compareText(a.artist,b.artist):a.year-b.year||compareText(a.artist,b.artist));
  const rows=$("songRows");rows.replaceChildren();$("dbCount").textContent=filtered.length+" von "+songs.length+" Songs";
  for(const s of filtered){
    const tr=document.createElement("tr");
    for(const text of [s.year,s.artist,s.title]){const td=document.createElement("td");td.textContent=text;tr.append(td);}
    const linkCell=document.createElement("td"),link=document.createElement("a");
    link.className="table-spotify";link.href=safeSpotify(s);link.target="_blank";link.rel="noopener noreferrer";link.textContent=safeSpotify(s).includes("/search/")?"Suchen ↗":"Öffnen ↗";linkCell.append(link);tr.append(linkCell);
    const actions=document.createElement("td");actions.className="table-action";
    const edit=document.createElement("button");edit.className="text-btn";edit.textContent="Bearbeiten";edit.onclick=()=>openSongDialog(s);
    const del=document.createElement("button");del.className="text-btn danger";del.textContent="Löschen";del.onclick=()=>deleteSong(s);
    actions.append(edit,del);tr.append(actions);rows.append(tr);
  }
  if(!filtered.length){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=5;td.textContent="Keine Songs gefunden.";td.className="muted";tr.append(td);rows.append(tr);}
}
function dbMessage(message,warning=false){
  $("dbMessage").hidden=false;$("dbMessage").className="notice"+(warning?" warning":"");$("dbMessage").textContent=message;
}
function openSongDialog(s=null) {
  $("dialogTitle").textContent=s?"Song bearbeiten":"Song hinzufügen";
  $("editId").value=s?.id||"";$("editArtist").value=s?.artist||"";$("editTitle").value=s?.title||"";$("editYear").value=s?.year||"";
  $("editSpotify").value=s?.spotifyUrl?.includes("/search/")?"":s?.spotifyUrl||"";
  $("dialogError").hidden=true;$("songDialog").showModal();$("editArtist").focus();
}
function saveSong(event) {
  event.preventDefault();
  try {
    const id=$("editId").value||makeId();
    const s=validateSong({id,artist:$("editArtist").value,title:$("editTitle").value,year:$("editYear").value,spotifyUrl:$("editSpotify").value});
    if(songs.some(x=>x.id!==s.id&&songKey(x)===songKey(s)))throw Error("Dieser Song ist bereits mit demselben Jahr vorhanden.");
    local.edits[s.id]=s;local.deleted=local.deleted.filter(i=>i!==s.id);
    persist();rebuildSongs();$("songDialog").close();dbMessage("Song gespeichert.");updatePoolInfo();
    if(current?.song.id===s.id||!current)startRound();
  } catch(e){$("dialogError").hidden=false;$("dialogError").textContent=e.message;}
}
function deleteSong(s) {
  if(!confirm("„"+s.title+"“ aus deiner lokalen Datenbank löschen?"))return;
  delete local.edits[s.id];if(!local.deleted.includes(s.id))local.deleted.push(s.id);
  persist();rebuildSongs();dbMessage("Song gelöscht.");updatePoolInfo();
  if(current?.song.id===s.id)startRound();
}
function exportSongs() {
  const sorted=[...songs].sort((a,b)=>a.year-b.year||compareText(a.artist,b.artist));
  const blob=new Blob([JSON.stringify(sorted,null,2)+"\n"],{type:"application/json"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="songs.json";document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
  dbMessage(sorted.length+" Songs exportiert.");
}
async function importSongs(file) {
  try {
    if(file.size>5*1024*1024)throw Error("Die Datei ist größer als 5 MB.");
    const raw=JSON.parse(await file.text());
    const list=Array.isArray(raw)?raw:raw.songs;
    if(!Array.isArray(list)||!list.length)throw Error("Erwartet wird eine JSON-Liste mit mindestens einem Song.");
    if(list.length>20000)throw Error("Bitte höchstens 20.000 Songs je Import.");
    const validated=list.map(x=>validateSong(x));
    const keyMap=new Map(songs.map(s=>[songKey(s),s])),idSet=new Set(songs.map(s=>s.id));
    if(!confirm(validated.length+" Songs importieren und vorhandene identische Einträge zusammenführen?"))return;
    let added=0,updated=0;
    for(const s of validated){
      const same=keyMap.get(songKey(s));
      if(same){s.id=same.id;updated++;}
      else {if(idSet.has(s.id))s.id=makeId();added++;}
      idSet.add(s.id);keyMap.set(songKey(s),s);local.edits[s.id]=s;
      local.deleted=local.deleted.filter(id=>id!==s.id);
    }
    persist();rebuildSongs();updatePoolInfo();
    dbMessage(added+" Songs hinzugefügt, "+updated+" vorhandene Einträge zusammengeführt.");
    startRound();
  }catch(e){dbMessage("Import fehlgeschlagen: "+e.message,true);}
  finally{$("fileInput").value="";}
}
function bindHandlers() {
  document.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>selectTab(b.dataset.tab)));
  document.querySelector(".brand").addEventListener("click",e=>{e.preventDefault();selectTab("quiz");});
  window.addEventListener("hashchange",()=>selectTab(location.hash.slice(1)));
  for (const id of ["mode","format","yearMin","yearMax","scope","roundLength"]) $(id).addEventListener("change",()=>{updatePoolInfo();startRound();});
  $("restartBtn").onclick=startRound;$("continueBtn").onclick=startRound;
  $("nextBtn").onclick=nextQuestion;$("skipBtn").onclick=skipQuestion;
  $("reviewBtn").onclick=()=>practiceErrors();$("practiceErrors").onclick=()=>practiceErrors();
  $("freeForm").onsubmit=e=>{e.preventDefault();if($("freeAnswer").value.trim())answer($("freeAnswer").value);};
  $("revealBtn").onclick=revealFlash;$("gradeWrong").onclick=()=>gradeFlash(false);$("gradeCorrect").onclick=()=>gradeFlash(true);
  $("songSearch").oninput=renderDatabase;$("sortSongs").onchange=renderDatabase;
  $("addBtn").onclick=()=>openSongDialog();$("songForm").onsubmit=saveSong;
  $("cancelSong").onclick=$("cancelSong2").onclick=()=>$("songDialog").close();
  $("exportBtn").onclick=exportSongs;$("importBtn").onclick=()=>$("fileInput").click();
  $("fileInput").onchange=()=>{if($("fileInput").files[0])importSongs($("fileInput").files[0]);};
  $("resetDb").onclick=()=>{
    if(!confirm("Alle lokalen Datenbankänderungen löschen und die Repository-Daten wiederherstellen?"))return;
    local.edits={};local.deleted=[];persist();rebuildSongs();startRound();dbMessage("Datenbank wiederhergestellt.");
  };
  $("resetStats").onclick=()=>{
    if(!confirm("Den gesamten lokalen Lernfortschritt wirklich löschen?"))return;
    local.records={};persist();renderStatistics();renderMastery();startRound();
  };
  document.addEventListener("keydown",e=>{
    if(activeTab!=="quiz"||$("songDialog").open||["INPUT","SELECT","TEXTAREA"].includes(e.target.tagName)||e.ctrlKey||e.metaKey||e.altKey||!current)return;
    if(!current.answered&&!current.revealed&&current.format==="choice"&&/^[1-4]$/.test(e.key)){
      const b=$("answers").children[Number(e.key)-1];if(b){e.preventDefault();b.click();}
    }else if(e.key==="Enter"&&e.target.tagName!=="BUTTON"&&e.target.tagName!=="A"){
      if(!$("nextBtn").hidden){e.preventDefault();nextQuestion();}
      else if(!$("revealBtn").hidden){e.preventDefault();revealFlash();}
    }
  });
}
async function init() {
  try{
    readLocal();const response=await fetch("./songs.json");
    if(!response.ok)throw Error("HTTP "+response.status);
    const raw=await response.json();if(!Array.isArray(raw))throw Error("songs.json ist keine Liste.");
    seed=raw.map(x=>validateSong(x));
    if(new Set(seed.map(x=>x.id)).size!==seed.length)throw Error("Doppelte Song-IDs in songs.json.");
    rebuildSongs();loadSettings();bindHandlers();selectTab(location.hash.slice(1));startRound();
  }catch(e){
    $("error").hidden=false;$("error").textContent="Songdatenbank konnte nicht geladen werden: "+e.message+". Bitte über GitHub Pages oder einen lokalen Webserver öffnen.";
    $("questionMain").textContent="Songdatenbank nicht verfügbar";$("questionPrompt").textContent="Bitte Setup überprüfen.";
    $("restartBtn").disabled=true;
  }
}
init();
