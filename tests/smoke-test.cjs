// Logic test for app.js using a minimal simulated DOM; not a visual browser test.
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const root=path.join(__dirname,"..");
const html=fs.readFileSync(path.join(root,"index.html"),"utf8");
const source=fs.readFileSync(path.join(root,"app.js"),"utf8");
const seed=JSON.parse(fs.readFileSync(path.join(root,"songs.json"),"utf8"));
const saved=new Map();
class El {
  constructor(tag="DIV",id="") {
    this.id=id;this.tagName=tag.toUpperCase();this.value="";this.textContent="";this.hidden=false;
    this.children=[];this.style={};this.dataset={};this.disabled=false;this.className="";this.open=false;
    this.classList={add:c=>{this.className+=" "+c;},toggle:(c,on)=>{if(on)this.className+=" "+c;}};
  }
  append(...els){this.children.push(...els);}
  replaceChildren(...els){this.children=els;}
  querySelectorAll(tag){return this.children.filter(x=>x.tagName===tag.toUpperCase());}
  querySelector(tag){return this.querySelectorAll(tag)[0]||null;}
  setAttribute(){}
  removeAttribute(){}
  addEventListener(type,fn){this["on"+type]=fn;}
  click(){if(!this.disabled)this.onclick?.();}
  showModal(){this.open=true;}
  close(){this.open=false;}
  focus(){}
  remove(){}
}
function makeEnvironment(){
  const nodes=new Map();
  for(const [markup,tag,id] of html.matchAll(/<([a-z][\w-]*)\b[^<>]*?\bid="([^"]+)"[^<>]*>/g)){
    assert(!nodes.has(id),"duplicate DOM id "+id);const el=new El(tag,id);el.hidden=/\bhidden(?:\s|>)/.test(markup);nodes.set(id,el);
  }
  const get=id=>{assert(nodes.has(id),"missing DOM id "+id);return nodes.get(id);};
  get("freeForm").append(new El("button"));
  get("spotifyQuiz").append(new El("span"),new El("span"),new El("span"));
  const tabs=["quiz","database","statistics"].map(n=>{const el=new El("button");el.dataset.tab=n;return el;});
  const brand=new El("a"),location={hash:""};
  const document={
    getElementById:get,
    querySelectorAll:s=>s===".page"?tabs.map(t=>get(t.dataset.tab)):tabs,
    querySelector:()=>brand,createElement:tag=>new El(tag),addEventListener(){},body:new El("body")
  };
  const ctx=vm.createContext({
    document,location,history:{replaceState:(a,b,h)=>location.hash=h},
    window:{addEventListener(){}},console,URL,Blob,setTimeout,clearTimeout,
    localStorage:{getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v)},
    fetch:async()=>({ok:true,json:async()=>JSON.parse(JSON.stringify(seed))}),
    crypto:require("node:crypto").webcrypto,confirm:()=>true
  });
  vm.runInContext(source,ctx);
  return {nodes,ctx,run:code=>vm.runInContext(code,ctx),get};
}
(async()=>{
  assert.equal(seed.length,104);
  assert.equal(new Set(seed.map(s=>s.id)).size,104);
  assert(seed.every(s=>s.year>=1970&&s.year<=1990&&s.spotifyUrl.startsWith("https://open.spotify.com/search/")));
  const e=makeEnvironment(),{run,get}=e;
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(get("error").hidden,true,get("error").textContent);
  assert.equal(get("songCount").textContent,"104 Songs");
  assert.equal(get("answers").children.length,4);
  run('answer(String(current.song[current.mode]))');
  assert.equal(get("roundCorrect").textContent,1);
  assert.equal(get("feedbackMessage").textContent,"Richtig!");
  assert(get("spotifyQuiz").href.startsWith("https://open.spotify.com/"));
  run('nextQuestion(); $("mode").value="artist"; $("format").value="free"; startRound(); answer(current.song.artist.toUpperCase())');
  assert.equal(get("roundCorrect").textContent,1);
  run('$("format").value="flash"; startRound(); revealFlash(); gradeFlash(false)');
  assert.equal(get("roundWrong").textContent,1);
  assert.equal(get("totalAnswers").textContent,3);
  assert.equal(get("totalMastered").textContent,0);
  run('practiceErrors(); revealFlash(); gradeFlash(true); nextQuestion()');
  assert.equal(get("roundEndTitle").textContent,"Keine weiteren passenden Aufgaben");
  assert.equal(get("totalAnswers").textContent,4);
  run('openSongDialog(); $("editArtist").value="Test Artist"; $("editTitle").value="Test Track"; $("editYear").value="1999"; $("editSpotify").value="https://open.spotify.com/track/123"; saveSong({preventDefault(){}})');
  assert.equal(get("songCount").textContent,"105 Songs");
  run('openSongDialog(songs.find(s=>s.title==="Test Track")); $("editTitle").value="Edited Track"; saveSong({preventDefault(){}})');
  assert(run('songs.some(s=>s.title==="Edited Track")'));
  const e2=makeEnvironment();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(e2.get("songCount").textContent,"105 Songs");
  assert.equal(e2.get("totalAnswers").textContent,4);
  assert(e2.run('songs.some(s=>s.title==="Edited Track")'));
  run('deleteSong(songs.find(s=>s.title==="Edited Track"))');
  assert.equal(get("songCount").textContent,"104 Songs");
  await run('importSongs({size:100,text:async()=>JSON.stringify([{artist:"New Artist",title:"New Track",year:1999}])})');
  assert.equal(get("songCount").textContent,"105 Songs");
  assert(run('songs.some(s=>s.title==="New Track")'));
  await run('importSongs({size:100,text:async()=>JSON.stringify([{artist:"New Artist",title:"New Track",year:1999}])})');
  assert.equal(get("songCount").textContent,"105 Songs");
  await run('importSongs({size:100,text:async()=>JSON.stringify([{artist:"Invalid"}])})');
  assert.equal(get("songCount").textContent,"105 Songs");
  assert(get("dbMessage").textContent.startsWith("Import fehlgeschlagen"));
  run('$("resetDb").onclick(); $("scope").value="all"; $("mode").value="mixed"; $("format").value="choice"; startRound()');
  assert.equal(get("songCount").textContent,"104 Songs");
  for(let i=0;i<10;i++)run('answer(String(current.song[current.mode])); nextQuestion()');
  assert.equal(get("roundEndTitle").textContent,"Runde beendet!");
  assert.equal(get("roundCorrect").textContent,10);
  assert(run('equivalent("THE KINKS","The Kinks","artist")'));
  assert(run('equivalent("Ca plane pour moi","Ça plane pour moi","title")'));
  assert(run('equivalent("1986","1986","year")'));
  assert(!run('equivalent("1986?","1986","year")'));
  console.log("PASS: 104 tracks; quiz modes; feedback; Spotify URL; review; persistence; add/edit/delete; import/merge and validation; reset; round completion.");
})().catch(err=>{console.error(err);process.exit(1)});
