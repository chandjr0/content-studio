// Content Studio screens. Data comes from server.py (/api/state, /api/results, /api/connections).
const ic=d=>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`
const X=ic('M6 6l12 12M18 6L6 18'),LT=ic('M14.5 5.5L8 12l6.5 6.5'),RT=ic('M9.5 5.5L16 12l-6.5 6.5'),CLIP=ic('M20 11.5l-8.2 8.2a5 5 0 0 1-7-7L13 4.500a3.300 3.300 0 0 1 4.700 4.700l-8.200 8.200a1.700 1.700 0 0 1-2.400-2.400L14.500 7.600'),MIC=ic('M12 3.500a3 3 0 0 0-3 3V12a3 3 0 0 0 6 0V6.500a3 3 0 0 0-3-3zM5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3')
const $=s=>document.querySelector(s),MAX=5
let TZ='UTC'
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const fmt=(t,o)=>new Intl.DateTimeFormat('en-GB',{timeZone:TZ,...o}).format(t*1000)
const time=t=>new Intl.DateTimeFormat('en-US',{timeZone:TZ,hour:'numeric',minute:'2-digit'}).format(t*1000)
const iso=t=>new Intl.DateTimeFormat('en-CA',{timeZone:TZ}).format(t*1000)           // 2026-12-14
const hm=t=>fmt(t,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
const ts=(d,h)=>{const u=Date.parse(`${d}T${h}:00Z`)/1000,off=t=>Date.parse(`${iso(t)}T${hm(t)}:00Z`)/1000-Math.floor(t/60)*60;const t=u-off(u);return u-off(t)} // wall-clock time in TZ to seconds, daylight saving included
const now=()=>Date.now()/1000
const full=t=>fmt(t,{weekday:'short',day:'numeric',month:'short'}).replace(',','')+', '+time(t)
let S={items:[],accounts:[],jobs:[],brands:{}},plat=localStorage.plat||'',tab=null,week=0,cur=null,brand=localStorage.brand||''
const home=i=>i.brand||S.accounts.find(a=>i.id.includes(a.name.toLowerCase().replace(/[^a-z0-9]+/g,'-')))?.name||S.config?.default_brand||''
const PHONE=n=>(S.brands?.[n]?.phone||[]).length?'posted from your phone.':'' // brands Meta's API can't post to
const mine=i=>!brand||(i.queue.length?i.queue.some(x=>x.account==brand):home(i)==brand)
const TABS=[['all','All'],['review','To review'],['ready','Ready'],['scheduled','Scheduled'],['posted','Posted']]
const PLS=[['ig','Instagram'],['tt','TikTok'],['fb','Facebook']]
const day=d=>fmt(ts(d,'12:00'),{day:'numeric',month:'short'})
const fits=(i,p)=>!p||p!='tt'||i.kind=='reel'
function pst(i,p){if(!p||i.status=='kept')return i.status;const s=i.plat?.[p]?.state // where a post stands on one platform
  return s=='posted'||s=='scheduled'?s:i.approved||i.status=='posted'?'ready':'review'}
const elsewhere=(i,p)=>PLS.map(([k])=>k!=p&&i.plat?.[k]?.state=='posted'&&{k,at:i.plat[k].at||i.date}).filter(Boolean).sort((a,b)=>a.at.localeCompare(b.at))[0]
const FBS={scheduled:'Scheduled',posted:'Posted',failed:'Not scheduled',sending:'Check the page',cancelled:'Cancelled'}
const IGS={waiting:'Scheduled',publishing:'Posting now',posted:'Posted',missed:'Missed',failed:'Failed',check:'Check the page',cancelled:'Cancelled',"no account":'No account'}
const trouble=x=>['failed','sending'].includes(x.fb)||['missed','failed','check'].includes(x.ig)
const kind=i=>i.kind=='reel'?`Reel, ${Math.floor(i.secs/60)}:${String(i.secs%60).padStart(2,'0')}`:i.kind=='carousel'?`${i.n} slides`:'Image'
const src=(k,i,on,n)=>`/${k}/${encodeURIComponent(i.id)}/${on}/${n}?${i.v}`

async function api(path,body){
  const r=await fetch('/api/'+path,body?{method:'POST',headers:{'X-Studio':'1','Content-Type':'application/json'},body:JSON.stringify(body)}:{}).catch(()=>{throw Error('The dashboard is not running. Start it again with bin/content-studio.')})
  const d=await r.json();if(!r.ok)throw Error(d.error);return d}
async function load(){try{S=await api('state');TZ=S.config.timezone;if(!F.voice)F.voice=S.config.default_voice||S.kit.voices[0]?.name||'';if(!tab)tab=TABS.map(t=>t[0]).slice(1).find(t=>S.items.some(i=>i.status==t))||'review';$('#banner').innerHTML=S.error?`<div class="banner" role="alert">Can't reach Meta right now: ${esc(S.error)}</div>`:''}catch(e){$('#banner').innerHTML=`<div class="banner" role="alert">${esc(e.message)}</div>`}if(page)draw()}
function toast(m){const t=$('#toast');t.textContent=m;t.hidePopover();t.showPopover();clearTimeout(t.k);t.k=setTimeout(()=>t.hidePopover(),3500)}

function queue(b=brand){return S.items.flatMap(i=>i.queue.filter(x=>x.fb!='draft'&&(!b||x.account==b)).map(x=>({i,x,t:x.ts})))}
function perDay(b=brand){ // a post going to several places at one time counts once
  const m={};queue(b).forEach(e=>{const d=iso(e.t);(m[d]??={})[e.i.id+e.t]=e});return m}
function drawWeek(){
  const days=perDay(),t0=ts(iso(now()),'12:00')+week*7*86400
  $('#weektitle').textContent=week==0?'Next 7 days':`${fmt(t0,{day:'numeric',month:'long'})} to ${fmt(t0+6*86400,{day:'numeric',month:'long'})}`
  $('#today').hidden=week==0
  $('#weeknote').textContent=[...Array(7)].some((_,k)=>days[iso(t0+k*86400)])?'':'Nothing scheduled'
  $('#week').innerHTML=[...Array(7)].map((_,k)=>{const t=t0+k*86400,d=iso(t),es=Object.values(days[d]||{}).sort((a,b)=>a.t-b.t)
    return `<div class="day ${d==iso(now())?'today':d<iso(now())?'past':''}"><header><b>${d==iso(now())?'Today':fmt(t,{weekday:'short'})}</b><small>${fmt(t,{day:'numeric',month:'short'})}${es.length?` · ${es.length} of ${MAX}`:''}</small></header>${es.map(e=>{const bad=trouble(e.x),done=e.i.status=='posted'
      return `<button class="slot" data-id="${esc(e.i.id)}" title="${esc(e.i.title)}"><img src="${src('thumb',e.i,'ig',0)}" alt=""><span><strong>${time(e.t)}</strong><em class="${bad?'bad':''}">${bad?'Needs attention':done?'Posted':esc(S.accounts.length>1&&!brand?e.x.account:e.i.title)}</em></span></button>`}).join('')}</div>`}).join('')
}
function drawGrid(){
  const p=plat,st=i=>pst(i,p),M=S.items.filter(i=>mine(i)&&fits(i,p))
  $('#tabs').innerHTML=TABS.map(([k,l])=>`<button role="tab" aria-selected="${tab==k}" data-tab="${k}">${l}<i>${M.filter(i=>k=='all'?TABS.some(t=>t[0]==st(i)):st(i)==k).length}</i></button>`).join('')
  const q=$('#q').value.trim().toLowerCase(),ty=$('#type').value
  const at=i=>p?(i.plat?.[p]?.ts||Date.parse(i.plat?.[p]?.at||0)/1000||0):Math.max(0,...i.queue.map(x=>x.ts))
  const L=M.filter(i=>(tab=='all'?TABS.some(t=>t[0]==st(i)):st(i)==tab)&&(!ty||(ty=='reel')==(i.kind=='reel'))&&(!q||(i.title+i.igcap).toLowerCase().includes(q)))
    .sort((a,b)=>tab=='all'?b.date.localeCompare(a.date)||a.id.localeCompare(b.id):tab=='scheduled'?at(a)-at(b):tab=='posted'?at(b)-at(a)||b.date.localeCompare(a.date):p&&tab=='ready'&&(elsewhere(a,p)||elsewhere(b,p))?(elsewhere(a,p)?.at||'9999').localeCompare(elsewhere(b,p)?.at||'9999')||a.date.localeCompare(b.date):!!a.note-!!b.note||b.date.localeCompare(a.date)||a.id.localeCompare(b.id))
  const none={all:['No posts yet','Finished videos and posts show up here.'],review:['Nothing to review','New videos and posts show up here when they are finished.'],ready:['Nothing is waiting to be scheduled','Approve a post and it moves here.'],scheduled:['Nothing scheduled yet','Open a post under Ready and pick a time.'],posted:['Nothing posted yet','Posts move here once they are live.']}[tab]||['','']
  $('#grid').innerHTML=L.map(i=>{const x=i.queue.find(trouble)||i.queue[0],bad=st(i)=='scheduled'&&(!p||p!='tt')&&i.queue.some(trouble),y=p&&i.plat?.[p],o=p&&tab!='posted'&&elsewhere(i,p)
    const line=p&&!bad&&tab=='scheduled'?['',y.ts?full(y.ts):'Scheduled']:p&&tab=='posted'?['',y.at?day(y.at):'Posted']:o?['',`On ${PL[o.k]} ${day(o.at)}`]:p&&y?.state=='drafts'?['','In TikTok drafts']:bad?['bad','Needs attention']:i.status=='scheduled'?['',full(x.ts)]:i.note?['warn','Changes requested']:i.newver?['warn','New version']:i.status=='posted'?['',x?full(x.ts):fmt(Date.parse(i.date)/1000,{day:'numeric',month:'short'})]:['',fmt(Date.parse(i.date)/1000,{day:'numeric',month:'short'})]
    return `<button class="card" data-id="${esc(i.id)}"><span class="pic"><img loading="lazy" src="${src('thumb',i,'ig',0)}" alt=""></span><h3>${esc(i.title)}</h3><p class="${line[0]}">${tab=='all'?TABS.find(t=>t[0]==st(i))[1]+' · ':''}${line[0]?'':kind(i)+' · '}${line[1]}</p></button>`}).join('')||`<div class="empty"><b>${q||ty?'No posts match':p&&tab!='review'?{ready:`Everything is on ${PL[p]} or planned`,scheduled:`Nothing scheduled for ${PL[p]}`,posted:`Nothing marked as posted on ${PL[p]} yet`}[tab]:none[0]}</b>${q||ty?'Try another search or type.':p?'':none[1]}</div>`
}

function freeSlots(i){ // next open times; reels do evenings, images do daytime. Never more than 5 posts a day.
  const days=perDay(''),out=[],hours=i.kind=='reel'?['19:00','21:00']:['13:00','17:00','09:00','11:00'].sort()
  for(let k=0;k<28&&out.length<3;k++){const d=iso(now()+k*86400),es=Object.values(days[d]||{});let n=es.length
    for(const h of hours){const t=ts(d,h);if(out.length<3&&n<MAX&&t>now()+1800&&!es.some(e=>Math.abs(e.t-t)<3000))out.push(t)}}
  return out}

function open(id){const i=S.items.find(x=>x.id==id);if(!i)return
  const h=S.accounts.find(a=>a.name==home(i))
  const free=freeSlots(i)[0]||now()+86400
  cur={id,on:'ig',n:0,igcap:i.igcap,fbcap:i.fbcap,when:free,to:h?{[h.name]:{fb:true,ig:!!h.ig&&(i.kind!='reel'||S.ig_reels)}}:{},mode:null,err:'',busy:''}
  sheet();if(!$('#sheet').open)$('#sheet').showModal()}
const item=()=>S.items.find(x=>x.id==cur.id)

function plats(i){ // where it is on each platform; the ones posted from the phone are marked here
  return `<div><div class="lab"><span>Platforms</span></div><div class="accs" style="margin:0">${PLS.filter(([k])=>fits(i,k)).map(([k,l])=>{const p=i.plat?.[k]||{};let r
    if(cur.mk==k)r=`<input class="field" type="date" id="mkd" value="${iso(now())}" max="${iso(now())}" aria-label="Day it went up on ${l}" style="flex:0 1 150px"><button class="btn go" data-do="mkok" data-k="${k}">Save</button><button class="btn quiet" data-do="mkno">Cancel</button>`
    else if(p.state=='posted')r=`<span>${p.how=='shared'?'Shared from Instagram':'Posted'+(p.at?' '+day(p.at):'')}</span>${p.url?`<a href="${esc(p.url)}" target="_blank" rel="noopener">Open</a>`:''}${p.how=='marked'?`<button class="btn quiet" data-do="mkundo" data-k="${k}">Undo</button>`:''}`
    else if(p.state=='scheduled')r=`<span>${p.ts?'Scheduled '+full(p.ts):'Scheduled'}</span>`
    else r=`<span>${p.state=='drafts'?'In TikTok drafts':'Not yet'}</span><button class="btn quiet" data-do="mk" data-k="${k}">I posted it</button>`
    return `<div class="stat"><b>${l}</b>${r}</div>`}).join('')}</div></div>`}
function sheet(keep){const i=item();if(!i){$('#sheet').close();return}
  const reel=i.kind=='reel',c=cur,st=i.status,scroll=$('#sheet .body')?.scrollTop
  const media=reel?`<video src="${src('file',i,'ig',0)}" poster="${src('thumb',i,'ig',0)}" controls playsinline preload="metadata"></video>`
    :`<img src="${src('file',i,c.on,c.on=='fb'?0:c.n)}" alt="${c.on=='fb'?'Facebook image':'Slide '+(c.n+1)}"><button class="arrow l" data-go="-1" aria-label="Previous slide" ${c.on=='fb'||c.n==0?'hidden':''}>${LT}</button><button class="arrow r" data-go="1" aria-label="Next slide" ${c.on=='fb'||c.n>=i.n-1?'hidden':''}>${RT}</button>`
  const stage=`<div class="frame">${media}</div>${reel?'':`<div class="tabs" role="tablist"><button role="tab" aria-selected="${c.on=='ig'}" data-on="ig">Instagram${i.n>1?`<i>${c.n+1} of ${i.n}</i>`:''}</button><button role="tab" aria-selected="${c.on=='fb'}" data-on="fb">Facebook</button></div>`}`
  const key=reel||c.on=='ig'?'igcap':'fbcap',edit=st=='ready'
  const cap=`<div><label class="lab" for="cap"><span>${reel?'Caption':c.on=='ig'?'Instagram caption':'Facebook caption'}</span><small id="count">${c[key].length} of 2200</small></label>${edit?`<textarea id="cap" data-key="${key}" maxlength="2200" placeholder="Write a caption" rows="9">${esc(c[key])}</textarea>`:`<p style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(c[key])||'<span class="hint">No caption yet. You can write one after approving.</span>'}</p>`}</div>`
  const picker=min=>`<div><div class="lab"><span>When</span><small>${esc(TZ.replace(/_/g,' '))} time</small></div><div class="chips">${freeSlots(i).map(t=>`<button data-t="${t}" aria-pressed="${t==c.when}">${full(t)}</button>`).join('')}</div><div class="when"><input class="field" type="date" id="d" aria-label="Date" value="${iso(c.when)}" min="${iso(now())}" max="${iso(now()+28*86400)}"><input class="field" type="time" id="h" aria-label="Time" value="${hm(c.when)}"></div></div>`
  let body='',foot=''
  const cov=reel&&i.cover?`<div><div class="lab"><span>Cover</span>${i.cover_ok?'<span class="tag go">Approved</span>':i.cover_note?'<span class="tag warn">Change asked</span>':'<span class="tag warn">Needs your OK</span>'}</div><div style="display:flex;gap:14px;align-items:flex-start"><a href="/cover/${encodeURIComponent(i.id)}?${i.v}" target="_blank" rel="noopener"><img src="/cover/${encodeURIComponent(i.id)}?${i.v}" alt="Cover" style="width:120px;aspect-ratio:9/16;object-fit:cover;border-radius:8px;border:1px solid var(--line)"></a><div style="display:flex;flex-direction:column;gap:8px;flex:1">${i.cover_note?`<div class="note">${esc(i.cover_note)}</div>`:''}${i.cover_ok?'':'<button class="btn go" data-do="coverok">Approve cover</button>'}<button class="btn" data-do="covermode">Change the cover</button><a class="btn" href="/cover/${encodeURIComponent(i.id)}?${i.v}" download="${esc((i.title.replace(/[^A-Za-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'video')+'-cover.jpg')}">Download cover</a></div></div></div>`:''
  if(c.mode=='cover'){body=`<div><label class="lab" for="cnote"><span>What should change on the cover?</span></label><textarea id="cnote" rows="5" placeholder="For example: bigger title, use my face, different photo"></textarea></div><p class="hint">Claude makes a new cover next to this one. The video stays as it is.</p>`;foot=`<div class="row"><button class="btn" data-do="back">Back</button><button class="btn go" data-do="coversend">Send</button></div>`}
  else if(c.mode=='move'){body=picker();foot=`<div class="row"><button class="btn" data-do="back">Back</button><button class="btn go" data-do="domove">Move to ${full(c.when)}</button></div>`}
  else if(c.mode=='posted'){body=`<div><div class="lab"><span>Where did it go up?</span></div><div class="accs">${PLS.filter(([k])=>fits(i,k)).map(([k,l])=>`<label class="tog"><input type="checkbox" data-pm="${k}" ${i.plat?.[k]?.state=='posted'?'checked disabled':''}><span>${l}</span></label>`).join('')}</div></div><div><label class="lab" for="pmd"><span>Day it went up</span></label><input class="field" type="date" id="pmd" value="${iso(now())}" max="${iso(now())}"></div><p class="hint">It moves to Posted. You can undo each platform there.</p>`
    foot=`<div class="row"><button class="btn" data-do="back">Back</button><button class="btn go" data-do="pmsave">Mark as posted</button></div>`}
  else if(c.mode=='cancel'){body=`<p>This takes the post off the schedule. It stays under Ready, so you can schedule it again.</p>`;foot=`<div class="row"><button class="btn" data-do="back">Keep it</button><button class="btn bad" data-do="docancel">Cancel this post</button></div>`}
  else if(st=='review'){body=(i.note?`<div class="note"><b>Changes requested</b>\n${esc(i.note)}</div>`:'')+cov+cap+plats(i)
    foot=`<button class="btn go wide" data-do="approve">Approve</button><div class="row"><button class="btn" data-do="changes">Ask for changes</button><button class="btn" data-do="posted">Already posted</button></div>`}
  else if(st=='ready'){
    body=cov+cap+`<div><div class="lab"><span>Where</span></div><div class="accs">${S.accounts.map(a=>`<div><b>${esc(a.name)}</b>${['ig','fb'].filter(k=>k=='fb'||a.ig).map(k=>`<label class="tog"><input type="checkbox" data-acc="${esc(a.name)}" data-k="${k}" ${c.to[a.name]?.[k]?'checked':''} ${k=='ig'&&reel&&!S.ig_reels?'disabled':''}><span>${k=='ig'?'Instagram':'Facebook'}</span></label>`).join('')}</div>`).join('')||'<div>Accounts are still loading</div>'}${reel&&S.tiktok?.length?`<div><b>TikTok</b>${S.tiktok.map(t=>`<label class="tog"><input type="checkbox" data-tt="${esc(t.open_id)}" ${c.tt?.[t.open_id]?'checked':''}><span>${esc(ttName(t))}</span></label>`).join('')}</div>`:''}</div>${reel&&!S.ig_reels?'<p class="hint" style="margin-top:8px">Instagram reels can\'t be scheduled from here yet. Post this one on Instagram yourself.</p>':''}${S.accounts.length&&!S.accounts.some(a=>a.name==home(i))?`<p class="hint" style="margin-top:8px">${esc(home(i))}: ${esc(PHONE(home(i))||'not connected to Meta here, so post it yourself.')} Leave the boxes above empty for this one.</p>`:''}</div>`+picker()
    const n=Object.values(c.to).reduce((s,x)=>s+(x.ig?1:0)+(x.fb?1:0),0)+Object.values(c.tt||{}).filter(Boolean).length,d=Object.keys(perDay('')[iso(c.when)]||{}).length
    if(d>=MAX)body+=`<p class="note">That day already has ${d} posts. Your limit is ${MAX} a day.</p>`
    foot=`<button class="btn go wide" data-do="schedule" ${n?'':'disabled'}>${n?`Schedule for ${full(c.when)}`:'Choose an account'}</button><div class="row"><button class="btn" data-do="changes">Ask for changes</button><button class="btn" data-do="posted">Already posted</button></div>`;body+=plats(i)}
  else{
    const rows=i.queue.filter(x=>['scheduled','failed','sending'].includes(x.fb)||['waiting','publishing','missed','failed','check'].includes(x.ig)).map(x=>{const p=[['ig','Instagram',IGS,x.ig_url],['fb','Facebook',FBS,x.fb_url]].filter(r=>x[r[0]]!='skip')
      return `<div><div class="lab"><span>${esc(x.account)}</span><small>${full(x.ts)}</small></div><div class="accs" style="margin:0">${p.map(([k,l,m,u])=>`<div class="stat"><b>${l}</b>${u?`<a href="${esc(u)}" target="_blank" rel="noopener">Open post</a>`:`<span>${m[x[k]]||x[k]}</span>`}</div>`).join('')}</div>${x.error?`<p class="err" style="margin-top:8px">${esc(x.error)}</p>`:''}${['scheduled','failed'].includes(x.fb)||['waiting','missed','failed','check'].includes(x.ig)?`<div style="display:flex;gap:8px;margin-top:10px"><button class="btn" data-do="move" data-q="${x.id}">Change time</button><button class="btn bad" data-do="cancel" data-q="${x.id}">Cancel post</button></div>`:''}</div>`}).join('')
    body=plats(i)+rows+cov+cap
    if(i.queue.some(x=>x.ig=='waiting'))foot='<p class="hint">Keep this computer on and awake at the posting time. Instagram posts are sent from here.</p>'}
  if(reel&&!c.mode){foot+=`<button class="btn wide" data-do="share">${WA}Share on WhatsApp</button>`
    if(c.shared)body=`<div class="note"><b>Send it on WhatsApp</b>\nThe caption is copied, and the video is selected in the Files window.\n1. In WhatsApp Web, open the person's chat.\n2. Drag the video from the Files window into the chat.\n3. Click the caption box, press Ctrl+V, then send.</div>`+body}
  if(c.err)foot=`<p class="err" role="alert">${esc(c.err)}</p>`+foot
  const side=`<div class="sidehead"><div class="grow"><h2 id="stitle">${esc(i.title)}</h2><p>${kind(i)} · ${TABS.find(t=>t[0]==st)[1]}</p></div><button class="x" data-do="close" aria-label="Close">${X}</button></div><div class="body">${body}</div>${foot?`<div class="foot">${foot}</div>`:''}`
  if(keep&&$('#sheet .side'))$('#sheet .side').innerHTML=side
  else $('#sheet').innerHTML=`<div class="stage">${stage}</div><div class="side">${side}</div>`
  if(scroll&&!c.mode)$('#sheet .body').scrollTop=scroll
  if(c.busy)$('#sheet').querySelectorAll('.foot button,.body button').forEach(b=>{b.disabled=true;if(b.classList.contains('go')||b.dataset.do=='docancel')b.textContent=c.busy})}

// Share on WhatsApp: the phone/Windows/Mac share menu sends the video with its caption in one go;
// where there is no share menu (Linux), save the video, copy the caption and open WhatsApp Web
const WA='<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true" style="margin-right:6px;vertical-align:-3px"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7a2.8 2.8 0 0 0 1.8-1.3 2.3 2.3 0 0 0 .2-1.3c-.1-.1-.2-.2-.5-.3Z"/></svg>'
async function share(i){const cap=cur.igcap||'',name=(i.title.replace(/[^A-Za-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'video')+'.mp4'
  if(navigator.canShare&&navigator.share){toast('Getting the video ready')
    try{const b=await (await fetch(src('file',i,'ig',0))).blob(),f=new File([b],name,{type:'video/mp4'})
      if(navigator.canShare({files:[f]})){try{await navigator.share({files:[f],text:cap})}catch(e){if(e.name!='AbortError')toast('Could not share: '+e.message)}return}}catch{}}
  try{await navigator.clipboard.writeText(cap)}catch{}
  const w=Object.assign(document.createElement('a'),{href:'https://web.whatsapp.com/',target:'whatsapp',rel:'noopener'});document.body.append(w);w.click();w.remove() // window.open is taken by open() above
  try{await api('reveal',{id:i.id})}catch(e){return toast(e.message)}
  cur.shared=true;sheet(true)}

async function act(path,body,busy,done,after,more=[]){cur.busy=busy;cur.err='';sheet(true);const id=cur.id
  try{await api(path,body);for(const m of more)await api(path,m);await load();if(done)toast(done);if(cur?.id==id){cur.busy='';cur.mode=null;after?.();if($('#sheet').open)sheet(true)}}
  catch(e){await load();if(cur?.id==id){cur.busy='';cur.err=e.message;sheet(true)}else toast(e.message)}}

$('#sheet').addEventListener('click',e=>{if(e.target==$('#sheet')&&e.clientX<$('#sheet').getBoundingClientRect().left)return $('#sheet').close()
  const b=e.target.closest('button');if(!b||b.disabled)return;const i=item(),c=cur
  if(b.dataset.on){c.on=b.dataset.on;return sheet()}
  if(b.dataset.go){c.n+=+b.dataset.go;return sheet()}
  if(b.dataset.t){c.when=+b.dataset.t;return sheet(true)}
  const w=()=>`${iso(c.when)} ${hm(c.when)}`
  switch(b.dataset.do){
    case'close':return $('#sheet').close()
    case'back':c.mode=null;c.err='';return sheet(true)
    case'changes':{const id=i.id;$('#sheet').close();return chatFor(id)}
    case'cancel':case'move':c.mode=b.dataset.do;c.q=+b.dataset.q;c.err='';if(c.mode=='move')c.when=i.queue.find(x=>x.id==c.q).ts;return sheet(true)
    case'share':return share(i)
    case'posted':c.mode='posted';c.err='';return sheet(true)
    case'pmsave':{const ks=[...document.querySelectorAll('#sheet [data-pm]:checked:not(:disabled)')].map(x=>x.dataset.pm),d=$('#pmd').value
      if(!ks.length){c.err='Tick where it was posted.';return sheet(true)}if(!d){c.err='Pick the day it went up.';return sheet(true)}
      return act('pmark',{id:i.id,on:ks[0],date:d},'Saving',`Marked as posted on ${ks.map(k=>PL[k]).join(', ')}`,null,ks.slice(1).map(k=>({id:i.id,on:k,date:d})))}
    case'coverok':return act('coverok',{id:i.id},'Approving','Cover approved')
    case'covermode':c.mode='cover';c.err='';return sheet(true)
    case'coversend':{const n=$('#cnote').value.trim();if(!n){c.err='Write what should change.';return sheet(true)}return act('coverchange',{id:i.id,note:n},'Sending','Sent. A new cover will show here.')}
    case'approve':return act('approve',{id:i.id},'Approving','Approved. Now pick a time.')
    case'mk':c.mk=b.dataset.k;sheet(true);return $('#mkd')?.focus()
    case'mkno':c.mk=null;return sheet(true)
    case'mkok':{const d=$('#mkd').value;if(!d)return;return act('pmark',{id:i.id,on:b.dataset.k,date:d},'Saving',`Marked as posted on ${PL[b.dataset.k]}`,()=>{c.mk=null})}
    case'mkundo':return act('pmark',{id:i.id,on:b.dataset.k,date:null},'Saving',`Not on ${PL[b.dataset.k]} after all`)
    case'domove':return act('move',{qid:c.q,when:w()},'Moving','Time changed')
    case'docancel':return act('cancel',{qid:c.q},'Cancelling','Post cancelled')
    case'schedule':return act('schedule',{id:i.id,when:w(),igcap:c.igcap,fbcap:i.kind=='reel'?c.igcap:c.fbcap,targets:Object.entries(c.to).map(([name,v])=>({name,...v})),tiktok:Object.keys(c.tt||{}).filter(k=>c.tt[k])},i.kind=='reel'?'Uploading the video':'Scheduling','Scheduled')
  }})
$('#sheet').addEventListener('input',e=>{const t=e.target,c=cur
  if(t.id=='cap'){c[t.dataset.key]=t.value;$('#count').textContent=`${t.value.length} of 2200`}
  if(t.dataset.tt){(c.tt??={})[t.dataset.tt]=t.checked;sheet(true)}
  if(t.dataset.acc){(c.to[t.dataset.acc]??={})[t.dataset.k]=t.checked;sheet(true);document.querySelector(`[data-acc="${CSS.escape(t.dataset.acc)}"][data-k=${t.dataset.k}]`)?.focus()}})
$('#sheet').addEventListener('change',e=>{if((e.target.id=='d'||e.target.id=='h')&&$('#d').value&&$('#h').value){cur.when=ts($('#d').value,$('#h').value);sheet(true)}})
$('#sheet').addEventListener('keydown',e=>{if(/TEXTAREA|INPUT|VIDEO/.test(e.target.tagName))return;const d={ArrowLeft:-1,ArrowRight:1}[e.key],i=cur&&item();if(d&&i&&i.kind!='reel'&&cur.on=='ig'&&i.n>cur.n+d&&cur.n+d>=0){cur.n+=d;sheet()}})
$('#sheet').addEventListener('close',()=>{$('#sheet').innerHTML='';cur=null})
let files=[]
function newPost(err='',busy=''){const d=$('#new'),cap=$('#ncap')?.value||'',acc=$('#nacc')?.value||brand||S.config.default_brand
  d.innerHTML=`<div style="display:flex"><h2 class="grow" id="ntitle">Upload a finished post</h2><button class="x" aria-label="Close">${X}</button></div>
  <label class="drop"><input type="file" id="nfile" multiple accept=".jpg,.jpeg,.png,.webp,.mp4,.mov"><b>${files.length?'Choose different files':'Drop photos or a video here'}</b><span class="hint">1 to 10 photos, or one video up to 90 seconds</span></label>
  ${files.length?`<div class="minis">${files.map(f=>f.type.startsWith('video')?`<video src="${f.url}" muted></video>`:`<img src="${f.url}" alt="">`).join('')}</div>`:''}
  <div style="margin:18px 0"><label class="lab" for="nacc">Brand</label><select class="field" id="nacc" style="width:100%">${S.accounts.map(a=>`<option ${a.name==acc?'selected':''}>${esc(a.name)}</option>`).join('')}</select></div>
  <label class="lab" for="ncap">Caption</label><textarea id="ncap" maxlength="2200" rows="5" placeholder="Write a caption">${esc(cap)}</textarea>
  ${err?`<p class="err" role="alert" style="margin-top:10px">${esc(err)}</p>`:''}<button class="btn go wide" id="nsave" style="margin-top:16px" ${busy||!files.length?'disabled':''}>${busy||'Save and pick a time'}</button>`
  d.querySelector('.x').onclick=()=>d.close()
  const take=l=>{files.forEach(f=>URL.revokeObjectURL(f.url));files=[...l].slice(0,10).map(f=>({f,type:f.type,url:URL.createObjectURL(f)}));newPost()}
  $('#nfile').onchange=e=>take(e.target.files)
  const z=d.querySelector('.drop');z.ondragover=e=>{e.preventDefault();z.classList.add('over')};z.ondragleave=()=>z.classList.remove('over');z.ondrop=e=>{e.preventDefault();take(e.dataTransfer.files)}
  $('#nsave').onclick=async()=>{const key=Date.now().toString(36)+Math.random().toString(36).slice(2,10),caption=$('#ncap').value,account=$('#nacc').value;newPost('','Saving')
    try{let n=0;for(const {f} of files){const r=await fetch(`/api/upload/${key}/${String(++n).padStart(2,'0')}.${f.name.split('.').pop().toLowerCase()}`,{method:'POST',headers:{'X-Studio':'1'},body:f});if(!r.ok)throw Error((await r.json()).error)}
      const r=await api('new',{key,caption,account});await load();files=[];d.close();tab='ready';drawGrid();open(r.id)}catch(e){newPost(e.message)}}
  if(!d.open)d.showModal()}
$('#new').addEventListener('close',()=>{files=[];$('#new').innerHTML=''})

// ---------- pages ----------
const PAGES=[['home','Dashboard','M4.500 4.500h6v8h-6zM13.500 4.500h6v4.500h-6zM13.500 12h6v7.500h-6zM4.500 15.500h6v4h-6z'],['chat','Chat','M5.500 5h13A1.500 1.500 0 0 1 20 6.500v9a1.500 1.500 0 0 1-1.500 1.500H11l-4.500 3.500V17h-1A1.500 1.500 0 0 1 4 15.500v-9A1.500 1.500 0 0 1 5.500 5z'],['posts','Posts','M7.500 7.500h12v12h-12zM4.500 16V6a1.500 1.500 0 0 1 1.500-1.500h10'],['tiktok','TikTok','M14 4v10.500a3.500 3.500 0 1 1-3.500-3.500M14 4c.500 2.500 2.500 4.500 5.500 4.500'],['kit','Editing Kit','M12 3l2.600 5.400 5.900.800-4.300 4.100 1 5.900L12 16.400 6.800 19.200l1-5.900L3.500 9.200l5.900-.800z'],['results','Results','M4.500 19.500h15M7 16v-4M12 16V5M17 16V9'],['brands','Brands','M12 4l8 4.500-8 4.500-8-4.500zM4 12.500l8 4.500 8-4.500M4 16l8 4.500 8-4.500'],['connections','Connections','M9.500 14.500l5-5M8 11l-2.500 2.500a3.500 3.500 0 0 0 5 5L13 16M11 8l2.500-2.500a3.500 3.500 0 0 1 5 5L16 13']]
let page='',R={},on='ig',sort='new',conn=null,styles=null
const names=()=>Object.keys(S.brands||{})
const one=()=>brand||names().find(n=>n==S.config?.default_brand)||names()[0]||''
const num=n=>n==null?'–':n>=1e6?(n/1e6).toFixed(1)+'M':n>=1e4?Math.round(n/1e3)+'K':Number(n).toLocaleString('en')
const ago=t=>{const m=Math.max(0,(now()-t)/60);return m<2?'just now':m<60?Math.round(m)+' min ago':m<1440?Math.round(m/60)+' h ago':fmt(t,{day:'numeric',month:'short'})}
const rich=t=>{let h='',ul=false;for(const l of String(t||'').split('\n')){const b=esc(l).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>'),li=b.match(/^\s*[-•] (.*)/);if(ul&&!li){h+='</ul>';ul=false}
  if(li){if(!ul){h+='<ul>';ul=true}h+=`<li>${li[1]}</li>`}else if(/^#+ /.test(b))h+=`<h3>${b.replace(/^#+ /,'')}</h3>`;else if(b.trim())h+=`<p dir="auto">${b}</p>`}return h+(ul?'</ul>':'')}
const BUSY=['queued','working','applying']
const JS={queued:'Waiting its turn',working:'Working',applying:'Scheduling',plan:'Plan ready for you',confirm:'Needs your OK',question:'Needs your answer',done:'Finished',failed:'Stopped with a problem',stopped:'Stopped'}
const seen=()=>JSON.parse(localStorage.seen||'{}'),isNew=j=>['plan','question','confirm'].includes(j.status)||['done','failed'].includes(j.status)&&seen()[j.id]!=j.messages.length
const jobs=()=>(S.jobs||[]).filter(j=>!brand||j.brand==brand||[OTHER,''].includes(j.brand))
const jobRow=j=>`<button class="line" data-job="${j.id}"><span class="grow"><b dir="auto">${esc(j.title)}</b><small>${j.brand?esc(j.brand)+' · ':''}${j.status=='working'&&j.step?esc(j.step):ago(j.messages.at(-1)?.at||j.created)}</small></span><span class="tag ${j.status=='working'?'go':['plan','question','confirm'].includes(j.status)?'warn':j.status=='failed'?'bad':''}">${JS[j.status]}</span></button>`

function go(){const [a,b]=location.hash.slice(1).split('/'),c=a=='chat'&&b||null,e=a=='edit'?decodeURIComponent(b||''):null,n=c||e?'chat':PAGES.some(x=>x[0]==a)?a:'home'
  if(n!=page||c!=chat||e!=edit){keep();page=n;chat=c;edit=e;F.prompt=texts[where()]??(e?S.items.find(i=>i.id==e)?.note||'':'');Object.assign(F,{files:[],err:''});look();scrollTo(0,0)}build()}
function build(){$('#page').innerHTML=VIEW[page]();document.title=PAGES.find(p=>p[0]==page)[1]+' · Content Studio';$('#q')?.addEventListener('input',drawGrid);$('#type')?.addEventListener('input',drawGrid);$('#plat')?.addEventListener('input',e=>{plat=localStorage.plat=e.target.value;drawGrid()});AFTER[page]?.();draw()}
function draw(){
  if(page=='tiktok')drawTT()
  if(page=='kit')drawKit()
  if(brand&&names().length&&!names().includes(brand))brand=''
  const n={posts:S.items.filter(i=>i.status=='review'&&mine(i)).length,chat:jobs().filter(j=>isNew(j)&&j.id!=chat).length}
  $('#nav').innerHTML=PAGES.map(([k,l,d])=>`<a href="#${k}" ${page==k&&!chat&&!edit?'aria-current="page"':''}>${ic(d)}<span>${l}</span>${n[k]?`<em>${n[k]}</em>`:''}</a>`).join('')
  const opts=[['','All brands'],...names().map(n=>[n,n])]
  const sel=$('#brand'),h=opts.map(([k,l])=>`<option value="${esc(k)}">${esc(l)}</option>`).join('');if(sel.dataset.h!=h){sel.innerHTML=h;sel.dataset.h=h}sel.value=brand
  const off=S.error||S.expires&&S.expires-now()<86400
  $('#health').innerHTML=`<i class="dot ${off?'off':S.synced?'':'wait'}"></i><span>${off?'Connection problem':S.synced?S.accounts.length+' brands connected':'Connecting'}</span>`
  if(page=='home'){drawNeeds();drawWeek();drawBrand()}if(page=='posts')drawGrid();if(page=='chat')drawThread();drawChats()}

const head=(t,r='')=>`<div class="top"><h1>${t}</h1><div class="grow"></div>${r}</div>`
const VIEW={
home:()=>head('Dashboard','<a class="btn go" href="#chat">New chat</a>')+'<div class="bar"><div class="tabs big" role="tablist" id="btabs"></div></div>'+(brand?`<div id="bhead"></div><div class="bar" style="margin-top:8px"><div class="seg" role="tablist" id="bsub"></div></div>
  <div data-panel="overview"><div class="halves"><section><div class="sec"><h2>Needs you</h2></div><div class="list" id="needs"></div></section><section><div class="sec"><h2 class="grow">Last 7 days</h2><span class="hint">Posts and views</span></div><div id="glance"></div></section></div><section><div class="sec"><h2 id="weektitle"></h2><span class="hint grow" id="weeknote"></span><button class="btn quiet" id="today" data-week="0">Today</button><button class="btn quiet sq" data-week="-1" aria-label="Earlier week">${LT}</button><button class="btn quiet sq" data-week="1" aria-label="Later week">${RT}</button></div><div class="week" id="week"></div></section></div>
  <div data-panel="results" id="p-results"></div><div data-panel="series" id="p-series"></div><div data-panel="insp" id="p-insp"></div>`
  :`<div class="halves"><section><div class="sec"><h2>Needs you</h2></div><div class="list" id="needs"></div></section><section><div class="sec"><h2 class="grow">Brands</h2><span class="hint">Followers</span></div><div id="bl"></div></section></div><section><div class="sec"><h2 id="weektitle"></h2><span class="hint grow" id="weeknote"></span><button class="btn quiet" id="today" data-week="0">Today</button><button class="btn quiet sq" data-week="-1" aria-label="Earlier week">${LT}</button><button class="btn quiet sq" data-week="1" aria-label="Later week">${RT}</button></div><div class="week" id="week"></div></section>`),
posts:()=>head('Posts','<button class="btn" id="newbtn">Upload a finished post</button>')+`<div class="bar"><div class="tabs" role="tablist" id="tabs"></div><div class="grow"></div><select class="field" id="plat" aria-label="Platform"><option value="">All platforms</option>${PLS.map(([k,l])=>`<option value="${k}" ${plat==k?'selected':''}>${l}</option>`).join('')}</select><select class="field" id="type" aria-label="Type"><option value="">All types</option><option value="reel">Reels</option><option value="img">Image posts</option></select><input class="field" id="q" type="search" placeholder="Search posts" aria-label="Search posts"></div><div class="grid" id="grid"></div>`,
chat:()=>chat||edit?`<div class="chat"><div class="ctop"><div class="grow"><h1 id="ctitle" dir="auto"></h1><p class="hint" id="cmeta"></p></div><a class="btn quiet" href="#chat">New chat</a></div><div id="thread"></div><form id="cf" class="dock"></form></div>`:`<div class="start"><h1>What do you need?</h1><form id="cf"></form><div id="recent"></div></div>`,
results:()=>head('Results',`<div class="tabs"><button data-plat="ig" aria-pressed="${on=='ig'}">Instagram</button><button data-plat="fb" aria-pressed="${on=='fb'}">Facebook</button></div>`)+`<div id="res"><p class="hint">Loading</p></div>`,
brands:()=>head('Brands')+'<div id="bf"></div>',
kit:()=>head('Editing Kit','<button class="btn go" id="kitall">Approve the whole kit</button>')+'<p class="hint" style="max-width:720px;margin:-6px 0 18px">The graphics and hooks for your videos. Play each graphic, then press <b>Looks good</b> or write what to change.</p><div id="kit"><p class="hint">Loading</p></div>',
tiktok:()=>head('TikTok',((S.tiktok||[]).length?`<select class="field" id="ttacc" aria-label="TikTok account">${S.tiktok.map(a=>`<option value="${esc(a.open_id)}" ${a.open_id==ttAcc?'selected':''}>${esc(ttName(a))}</option>`).join('')}</select>`:'')+'<button class="btn" id="ttadd">Add another TikTok</button>')+'<div id="ttaddhelp" hidden></div><div id="tt"><p class="hint">Loading</p></div>',
connections:()=>head('Connections','<button class="btn" id="recheck">Check again</button>')+'<div id="con"><p class="hint">Checking your connections</p></div>'}
const AFTER={home:()=>{bSig='';loadBrand()},chat:()=>{sig='';form();drawThread();if(innerWidth>900)$('#f-prompt').focus({preventScroll:true});if(chat){const c=chat;for(const t of[0,250])setTimeout(()=>c==chat&&scrollTo(0,1e6),t)}},results:()=>loadResults(),brands:()=>{styles=null;brandForm()},connections:()=>loadConn(),tiktok:()=>{ttSig='';drawTT()},kit:()=>{kitSig='';drawKit()}}

function drawNeeds(){const J=jobs(),I=S.items.filter(mine),bad=I.filter(i=>i.status=='scheduled'&&i.queue.some(trouble)),rv=I.filter(i=>i.status=='review'&&!i.note),rd=I.filter(i=>i.status=='ready')
  const stack=l=>`<span class="stack">${l.slice(0,3).map(i=>`<img src="${src('thumb',i,'ig',0)}" alt="">`).join('')}</span>`
  const go=(t,l,a,z)=>`<button class="line" data-tabgo="${t}">${stack(l)}<span class="grow"><b>${l.length} ${l.length==1?'post':'posts'} ${a}</b><small>${z}</small></span>${RT}</button>`
  const rows=bad.map(i=>`<button class="line" data-id="${esc(i.id)}">${stack([i])}<span class="grow"><b>${esc(i.title)}</b><small>This post did not go out as planned</small></span><span class="tag bad">Needs attention</span></button>`).concat(J.filter(isNew).map(jobRow),J.filter(j=>BUSY.includes(j.status)).map(jobRow))
  if(rd.length)rows.push(go('ready',rd,'to schedule','Approved, no time picked yet'));if(rv.length)rows.push(go('review',rv,'to review','Look at them and approve'))
  $('#btabs').innerHTML=[['','All brands'],...names().map(n=>[n,n])].map(([k,l])=>`<button role="tab" aria-selected="${brand==k}" data-btab="${esc(k)}">${esc(l)}</button>`).join('')
  $('#needs').innerHTML=rows.join('')||'<p class="hint">Nothing is waiting for you.</p>'
  if($('#bl'))$('#bl').innerHTML=names().filter(n=>!brand||n==brand).map(n=>{const s=S.stats?.[n]||{};return `<button class="line" data-brandgo="${esc(n)}"><span class="grow"><b>${esc(n)}</b></span><span class="nums"><span><b>${num(s.ig)}</b><small>Instagram</small></span><span><b>${num(s.fb)}</b><small>Facebook</small></span></span></button>`}).join('')}

// ---------- chat: ask for anything ----------
const OTHER='Someone else'
const F={prompt:'',files:[],busy:'',err:'',hey:false,open:false,avatar:localStorage.avatar||'auto',voice:localStorage.voice||S.config?.default_voice||S.kit?.voices[0]?.name||''}
const texts={new:localStorage.draft||''} // unsent text of each chat
let chat=null,edit=null,rec=null,K={},sig='',stat=''
const job=()=>chat&&S.jobs.find(j=>j.id==chat),where=()=>chat||edit||'new'
function keep(){const t=$('#f-prompt');if(t){F.prompt=t.value;texts[where()]=t.value;if(where()=='new')localStorage.draft=t.value}}
const face=(a,c='')=>`<img class="face ${c}" src="/avatar/${a}" alt="">`,nick=v=>v.split(' - ').slice(0,2).join(' - ')
const CHECK=ic('M5 12.500l4.500 4.500L19 7.500'),PLAY=ic('M8 5.500v13l10.500-6.500z'),PAUSE=ic('M8.500 6v12M15.500 6v12')
function look(){const j=job();F.hey=!!j?.avatar;F.open=false;demo.id='';F.avatar=j?.avatar||localStorage.avatar||'auto';F.voice=j?.voice||localStorage.voice||S.config?.default_voice||S.kit?.voices[0]?.name||'';demo.pause()} // what this chat uses
function form(){const C=where()!='new',j=job(),wait=j&&BUSY.includes(j.status),k=S.kit||{avatars:[],voices:[]}
  const ph=!C?'Ask for anything. For example: schedule 5 posts for tomorrow. Or paste a link and say what to make from it.':wait?'Claude is working. You can write the next message now.':{plan:'Ask for a change in the plan',confirm:'Ask for a change, or press the button above',question:'Write your answer'}[j?.status]||'Write a message'
  stat=where()+j?.status;const pos=$('#cf .hey .faces')?.scrollTop||0
  $('#cf').innerHTML=`${F.err?`<p class="err" role="alert" style="margin:0 2px 10px">${esc(F.err)}</p>`:''}${C&&F.hey&&F.open?hey(k):''}<div class="composer ${C?'slim':''}"><textarea id="f-prompt" dir="auto" rows="1" maxlength="${C?6000:8000}" aria-label="Message" placeholder="${ph}">${esc(F.prompt)}</textarea>
  ${F.files.length?`<div class="chips">${F.files.map((f,n)=>`<button type="button" data-drop="${n}" aria-label="Remove ${esc(f.name)}">${esc(f.name.length>28?f.name.slice(0,25)+'…':f.name)} ${X}</button>`).join('')}</div>`:''}
  <div class="tools"><label class="btn quiet file">${CLIP}Files<input type="file" id="f-files" multiple accept="image/*,video/*,audio/*,.pdf"></label><button type="button" class="btn quiet ${rec?'rec':''}" data-f="rec">${MIC}${rec?'Stop recording':'Voice note'}</button><button type="button" class="btn quiet tick" role="checkbox" aria-checked="${F.hey}" data-f="hey"><i>${CHECK}</i>HeyGen video</button>${F.hey?`<button type="button" class="btn quiet picked" data-f="open" aria-expanded="${F.open}">${F.avatar.length==32?face(F.avatar):''}${esc(nick(F.voice))}</button>`:''}${!C&&(S.ekit?.hooks?.hooks||[]).length?`<select class="field" id="f-hook" aria-label="Hook" style="max-width:200px"><option value="">Hook: Claude picks</option>${S.ekit.hooks.hooks.map(h=>`<option value="${esc(h.id)}" ${F.hook==h.id?'selected':''}>Hook: ${esc(h.name)}</option>`).join('')}</select>`:''}<span class="grow"></span>${wait?j.status=='applying'?'':'<button type="button" class="btn" data-f="stop">Stop</button>':`<button class="btn go">${F.busy||'Send'}</button>`}</div></div>
  ${!C&&F.hey&&F.open?hey(k):''}`
  if($('#cf .hey .faces'))$('#cf .hey .faces').scrollTop=pos
  if(F.busy)$('#cf').querySelectorAll('button,input,textarea').forEach(x=>x.disabled=true);if(rec)$('#f-prompt').readOnly=true}
// HeyGen switch: who presents, and whose voice
const hey=k=>`<div class="hey"><div class="sec"><h2 class="grow">Avatar</h2><a class="btn quiet" href="https://app.heygen.com/avatars" target="_blank" rel="noopener">Add in HeyGen</a><button type="button" class="btn quiet" data-f="kit" ${F.kit?'disabled':''}>${F.kit||'Refresh'}</button></div>
  <div class="faces"><button type="button" class="any" data-a="auto" aria-pressed="${F.avatar=='auto'}">Let Claude choose</button>${k.avatars.map((a,n)=>`<button type="button" data-a="${a.id}" aria-pressed="${F.avatar==a.id}" aria-label="Avatar ${n+1}"><img src="/avatar/${a.id}" alt="" loading="lazy"></button>`).join('')}</div>
  <div class="sec"><h2>Voice</h2></div><div class="voices">${k.voices.map(v=>`<div class="voice"><button type="button" class="btn quiet sq" data-play="${esc(v.id)}" ${v.demo?'':'disabled'} aria-label="${demo.id==v.id?'Stop':'Play'} ${esc(v.name)}">${demo.id==v.id?PAUSE:PLAY}</button><button type="button" class="vname" data-v="${esc(v.name)}" aria-pressed="${F.voice==v.name}"><span>${esc(nick(v.name))}</span>${F.voice==v.name?CHECK:''}</button></div>`).join('')}</div></div>`
const demo=new Audio();demo.id='';demo.onpause=demo.onended=()=>{if(demo.id&&demo.paused){demo.id='';keep();cform()}}
function play(id){const same=demo.id==id;demo.id='';demo.pause();if(!same){demo.src='/voice/'+id;demo.id=id;demo.play().catch(()=>{demo.id='';F.err='This sample could not be played.';cform()})}keep();cform()}
const cform=()=>{if($('#cf')){const y=scrollY,a=document.activeElement,t=a?.id=='f-prompt'&&a.selectionStart;form();scrollTo(0,y);if(t!==false&&t!=null&&!F.busy){const p=$('#f-prompt');p.focus({preventScroll:true});p.setSelectionRange(t,t)}}}
async function doing(busy,fn){const w=where();keep();F.busy=busy;F.err='';cform();try{await fn()}catch(e){F.err=e.message}F.busy='';if(where()==w){cform();if(innerWidth>900)$('#f-prompt')?.focus()}}
async function send(url,body){const r=await fetch(url,{method:'POST',headers:{'X-Studio':'1'},body}).catch(()=>{throw Error('The upload stopped. Try again.')}),d=await r.json();if(!r.ok)throw Error(d.error);return d}
const newkey=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,10)
const addFiles=l=>{keep();for(const f of l)F.files.push(f.name&&f.name!='image.png'?f:new File([f],`pasted-${F.files.length+1}.${f.type.split('/')[1]||'png'}`,{type:f.type}));cform()}
// Voice note: Chrome types it live while you speak; the recording then checks the language on this computer and rewrites it only if Chrome listened in the wrong one.
async function record(){if(rec)return rec.stop()
  keep();let m;try{m=await navigator.mediaDevices.getUserMedia({audio:true})}catch{F.err='The microphone is blocked. Allow it in the browser and try again.';return cform()}
  const c=[],w=where(),start=F.prompt.trim()?F.prompt.trim()+'\n':'',L=localStorage.vlang||S.config.voice_languages[0],SR=window.SpeechRecognition||window.webkitSpeechRecognition
  let done='',part='',sr=SR&&new SR()
  const show=()=>{if(where()!=w)return;F.prompt=start+(done+' '+part).replace(/\s+/g,' ').trim();const t=$('#f-prompt');if(t){t.value=F.prompt;t.scrollTop=t.scrollHeight}}
  if(sr){sr.lang=L;sr.continuous=sr.interimResults=true
    sr.onresult=e=>{let f='',i='';for(const r of e.results)r.isFinal?f+=r[0].transcript+' ':i+=r[0].transcript;part=f+i;show()}
    sr.onend=()=>{done+=' '+part;part='';if(rec?.state=='recording'&&sr)try{sr.start()}catch{}} // Chrome stops after a pause; keep listening
    sr.onerror=e=>{if(e.error!='no-speech'&&e.error!='aborted')sr=null}
    sr.start()}
  rec=new MediaRecorder(m);rec.ondataavailable=e=>c.push(e.data)
  rec.onstop=()=>{m.getTracks().forEach(t=>t.stop());rec=null;const s=sr;sr=null;s?.stop();setTimeout(()=>voice(new Blob(c),w,start,(done+part).trim()?L:''),s?400:0)}
  rec.start();F.err='';cform()}
const voice=(b,w,start,typed)=>doing(typed?'Checking':'Writing it down',async()=>{const r=await send('/api/voice'+(typed?'?keep='+typed:''),b);localStorage.vlang=r.lang
  if(r.text!=null){if(where()==w)F.prompt=start+r.text;else texts[w]=start+r.text}})
const submit=()=>doing('Sending',async()=>{const w=where(),j=job(),mode=F.hey?{avatar:F.avatar,voice:F.voice}:{avatar:'',voice:''},turned=j&&mode.avatar+mode.voice!=(j.avatar||'')+(j.voice||'')
  if(!F.prompt.trim()&&!F.files.length&&!(turned&&F.hey))throw Error('Write or say something first.')
  const key=F.files.length?newkey():'';for(const f of F.files){F.busy='Uploading';cform();await send(`/api/jobfile/${key}/${encodeURIComponent(f.name)}`,f)}
  let id=chat
  const hk=w=='new'&&F.hook&&(S.ekit?.hooks?.hooks||[]).find(h=>h.id==F.hook)
  if(w=='new')id=(await api('job',{name:brand,prompt:F.prompt+(hk?`\n\nHook: ${hk.name} (id ${hk.id} in Editing Kit/hooks.json). Pattern: ${hk.line}`:''),key,...mode})).id
  else if(edit)id=(await api('changes',{id:edit,note:F.prompt||'Use the files I added.',run:true,key})).id
  else await api('reply',{id,text:F.prompt,key,...(turned?mode:{})})
  delete texts[w];if(w=='new')localStorage.draft='';Object.assign(F,{prompt:'',files:[],open:false,hook:''});demo.id='';demo.pause()
  await load();poke();if(id!=chat)location.hash='chat/'+id;else{drawThread();scrollTo(0,1e6)}})
async function say(body){const id=chat;F.err='';try{await api(body.stop?'stop':body.confirm?'confirm':'reply',{id,...body})}catch(e){F.err=e.message}await load();poke();if(chat==id){drawThread(true);cform();scrollTo(0,1e6)}}
// a schedule Claude prepared: one button carries it out
function planned(m,j,live){const left=m.actions.filter(a=>a.state!='done'),L=[...m.actions].sort((a,b)=>(a.when||'').localeCompare(b.when||'')),dos=[...new Set(left.map(a=>a.do))],n=left.length,p=n==1?'post':'posts'
  const verb=dos.length>1?`Confirm ${n} changes`:{schedule:`Schedule ${n} ${p}`,move:`Move ${n} ${p}`,cancel:`Cancel ${n} ${p}`}[dos[0]],unseen=left.filter(a=>a.do=='schedule'&&S.items.find(i=>i.id==a.id)?.status=='review').length
  return `<div class="planned">${L.map(a=>{const i=S.items.find(x=>x.id==a.id),t=a.when&&full(ts(...a.when.split(' ')))
    return `<button type="button" class="line" ${i?`data-id="${esc(i.id)}"`:'disabled'}>${i?`<img src="${src('thumb',i,'ig',0)}" alt="">`:''}<span class="grow"><b dir="auto">${esc(i?.title||a.title)}</b><small>${a.do=='cancel'?'Take off the schedule':(a.do=='move'?'Move to ':'')+t}${i?' · '+esc(home(i))+' · '+kind(i):''}${a.on?.length==1?' · only '+(a.on[0]=='facebook'?'Facebook':'Instagram'):''}</small>${a.error?`<small class="err">${esc(a.error)}</small>`:''}</span>${a.state=='done'?`<span class="tag go">${{schedule:'Scheduled',move:'Moved',cancel:'Cancelled'}[a.do]}</span>`:''}</button>`}).join('')}</div>
    ${live&&j.status=='confirm'?`<div class="acts"><button class="btn go" data-c="confirm">${m.actions.some(a=>a.state)?'Try again: ':''}${verb}</button>${unseen?`<span class="hint">This also approves ${unseen==1?'the one post':`the ${unseen} posts`} you haven't reviewed. Click a post to see it.</span>`:''}</div>`:''}`}

// the chat so far
function drawThread(force){if(!$('#thread'))return;const j=job(),pid=j?.post||edit,i=pid&&S.items.find(x=>x.id==pid)
  if(chat&&!j){$('#thread').innerHTML=S.synced||S.jobs.length?'<p class="hint">This chat no longer exists.</p>':'';return}
  if(j)localStorage.seen=JSON.stringify({...seen(),[j.id]:j.messages.length})
  const st=$('#step');if(st&&j)st.textContent=j.status=='queued'?'Waiting for another chat to finish.':j.step||'Starting'
  const s=JSON.stringify([where(),j?.status,j?.title,j?.messages.length,j?.messages.at(-1)?.actions?.map(a=>a.state+(S.items.find(i=>i.id==a.id)?.status)),i&&[i.v,i.status,i.queue,i.links],S.accounts.length,K.mode,K.busy,K.err]);if(s==sig&&!force)return
  const down=sig&&innerHeight+scrollY>document.documentElement.scrollHeight-160,was=sig.split('"')[1];sig=s
  const last=j?j.messages.findLastIndex(m=>m.post):-1,ask=j?j.messages.findLastIndex(m=>m.actions?.length):-1
  const you=(t,n=[],a,v)=>`<div class="say you">${a?`<p class="with">${a.length==32?face(a,'big'):''}HeyGen video${v?', voice '+esc(nick(v)):''}</p>`:''}${rich(t)}${n.length?`<p class="hint">${n.map(esc).join(', ')}</p>`:''}</div>`
  const first=(j?.kind=='change'||edit)&&last<0&&i?card(i):'',busy=j&&BUSY.includes(j.status)
  $('#ctitle').textContent=j?.title||i?.title||'';$('#cmeta').textContent=j?j.brand||'':i?home(i):''
  $('#thread').innerHTML=first+(j?you(j.prompt,j.names||[],null)+j.messages.map((m,n)=>(m.who=='you'?you(m.text,m.names||[],m.avatar,m.voice):`<div class="say ${m.who}">${rich(m.text)}</div>`)+(m.actions?.length?planned(m,j,n==ask):'')+(n==last&&i?card(i):'')).join(''):i?'<p class="hint">Tell Claude what to change. It makes a new version and keeps this one.</p>':'')
   +(busy?`<p class="hint"><i class="dot pulse"></i><span id="step">${esc(j.status=='queued'?'Waiting for another chat to finish.':j.step||'Starting')}</span></p>`:'')
   +(j?.status=='plan'?'<div class="acts"><button class="btn go" data-c="go">Approve and make it</button></div>':['failed','stopped'].includes(j?.status)?'<div class="acts"><button class="btn" data-c="retry">Try again</button></div>':'')
  if(down&&was==where())scrollTo(0,1e6)}

// the finished video or post inside the chat: post it or download it
function card(i){if(K.id!=i.id||K.v!=i.v){const j=S.jobs.find(x=>x.post==i.id),w=j?.when&&ts(...j.when.split(' ')),a=S.accounts.find(x=>x.name==home(i));K={id:i.id,v:i.v,mode:null,cap:i.igcap,fbcap:i.fbcap,when:w>now()?w:0,to:null}}
  const a=S.accounts.find(x=>x.name==home(i)),reel=i.kind=='reel';K.when||=freeSlots(i)[0]||now()+86400;if(a)K.to??={ig:!!a.ig&&(!reel||S.ig_reels),fb:true}
  const media=reel?`<video src="${src('file',i,'ig',0)}" poster="${src('thumb',i,'ig',0)}" controls playsinline preload="none"></video>`:`<div class="slides" tabindex="0" aria-label="Slides">${[...Array(i.n)].map((_,n)=>`<img src="${src('file',i,'ig',n)}" alt="Slide ${n+1}" loading="lazy">`).join('')}</div>`
  const dl=c=>`<a class="btn ${c||''}" href="/download/${encodeURIComponent(i.id)}" download>Download</a>`,st=i.status;let b=''
  if(st=='kept')b=`<p>Ready to send to anyone.</p><div class="acts">${dl('go')}</div>`
  else if((st=='review'||st=='ready')&&K.mode!='post')b=`<p>${st=='ready'?'Approved. What should happen with it?':'Happy with it? Or write below what to change.'}</p><div class="acts"><button class="btn go" data-c="post">Post it</button>${dl()}</div>`
  else if(st=='review'||st=='ready'){const n=(K.to?.ig?1:0)+(K.to?.fb?1:0)+Object.values(K.tt||{}).filter(Boolean).length,d=Object.keys(perDay('')[iso(K.when)]||{}).length
    b=`<div><label class="lab" for="k-cap"><span>Caption</span></label><textarea id="k-cap" dir="auto" rows="5" maxlength="2200" placeholder="Write a caption, or ask Claude for one">${esc(K.cap)}</textarea></div>
    <div><div class="lab"><span>${esc(home(i))}</span></div>${a?`<div class="chips">${[['ig','Instagram'],['fb','Facebook']].filter(([k])=>k=='fb'||a.ig).map(([k,l])=>`<button type="button" data-k="${k}" aria-pressed="${!!K.to[k]}">${l}</button>`).join('')}</div>`:(S.synced?`<p class="hint">${esc(PHONE(home(i))||'Not connected to Meta here.')}</p>`:'<p class="hint">Accounts are still loading</p>')}</div>${i.kind=='reel'&&S.tiktok?.length?`<div><div class="lab"><span>TikTok</span></div><div class="chips">${S.tiktok.map(t=>`<button type="button" data-tt="${esc(t.open_id)}" aria-pressed="${!!K.tt?.[t.open_id]}">${esc(ttName(t))}</button>`).join('')}</div></div>`:''}
    <div><div class="lab"><span>When</span><small>${esc(TZ.replace(/_/g,' '))} time</small></div><div class="chips">${freeSlots(i).map(t=>`<button type="button" data-kt="${t}" aria-pressed="${t==K.when}">${full(t)}</button>`).join('')}</div><div class="when" style="margin-top:8px"><input class="field" type="date" id="kd" aria-label="Date" value="${iso(K.when)}" min="${iso(now())}" max="${iso(now()+28*86400)}"><input class="field" type="time" id="kh" aria-label="Time" value="${hm(K.when)}"></div>${d>=MAX?`<p class="hint" style="margin-top:8px">That day already has ${d} posts. Your limit is ${MAX}.</p>`:''}</div>
    <div class="acts"><button class="btn go" data-c="schedule" ${n?'':'disabled'}>${n?'Schedule for '+full(K.when):'Choose where to post'}</button><button class="btn quiet" data-c="back">Back</button></div>`}
  else{const x=i.queue.find(q=>trouble(q))||i.queue[0],l=Object.entries(i.links).length?i.links:{ig:x?.ig_url,fb:x?.fb_url}
    b=(i.stale?'<p class="note">The earlier version is still on the schedule. Open it and cancel that one, then post this version.</p>':'')+(st=='scheduled'?`<p>${i.queue.some(trouble)?'<span class="err">This post needs attention.</span>':`Scheduled for ${full(x.ts)}.`}</p><div class="acts"><button class="btn" data-id="${esc(i.id)}">Change time or cancel</button>${dl()}</div>`
     :`<p>Posted.</p><div class="acts">${[['ig','Instagram'],['fb','Facebook']].filter(([k])=>l[k]).map(([k,t])=>`<a class="btn" href="${esc(l[k])}" target="_blank" rel="noopener">Open on ${t}</a>`).join('')}${dl()}</div>`)}
  return `<div class="result">${media}<div class="rbody"><div><b>${esc(i.title)}</b><p class="hint">${kind(i)}</p></div>${b}${K.err?`<p class="err" role="alert">${esc(K.err)}</p>`:''}${K.busy?`<p class="hint"><i class="dot pulse"></i>${K.busy}</p>`:''}</div></div>`}
async function kact(busy,fn){const w=where();K.busy=busy;K.err='';drawThread();try{await fn()}catch(e){K.err=e.message}K.busy='';await load();if(where()==w)drawThread(true)}
async function cardDo(d){const i=S.items.find(x=>x.id==K.id);if(K.busy)return
  if(d=='back'){K.mode=null;return drawThread()}
  if(d=='post')return i.status=='ready'?(K.mode='post',drawThread()):kact('Approving',async()=>{await api('approve',{id:i.id});K.mode='post'})
  if(d=='schedule')return kact(i.kind=='reel'?'Uploading the video':'Scheduling',async()=>{const fb=i.kind=='reel'||K.fbcap==i.igcap||!K.fbcap?K.cap:K.fbcap;await api('schedule',{id:i.id,when:`${iso(K.when)} ${hm(K.when)}`,igcap:K.cap,fbcap:fb,targets:[{name:home(i),ig:K.to.ig,fb:K.to.fb}],tiktok:Object.keys(K.tt||{}).filter(k=>K.tt[k])});K.mode=null;toast('Scheduled')})}
const chatFor=id=>{const j=S.jobs.find(x=>x.post==id);location.hash=j?'chat/'+j.id:'edit/'+encodeURIComponent(id)}

// previous chats, in the sidebar
function drawChats(){const day=t=>iso(t)==iso(now())?'Today':iso(t)==iso(now()-86400)?'Yesterday':now()-t<7*86400?'Last 7 days':'Earlier',at=j=>j.messages.at(-1)?.at||j.created
  let g='';const h=jobs().sort((a,b)=>at(b)-at(a)).map(j=>{const d=day(at(j)),c=BUSY.includes(j.status)?'<i class="dot pulse"></i>':isNew(j)&&chat!=j.id?`<i class="dot ${j.status=='failed'?'off':'new'}" title="${JS[j.status]}"></i>`:'';return (d==g?'':`<h3>${g=d}</h3>`)+`<a href="#chat/${j.id}" ${chat==j.id?'aria-current="page"':''}><span dir="auto">${esc(j.title)}</span>${c}</a>`}).join('')
  $('#chats').innerHTML=h;if($('#recent'))$('#recent').innerHTML=h&&'<h2>Previous chats</h2>'+h}

// ---------- results ----------
async function loadResults(){const n=one();try{R=await api('results?name='+encodeURIComponent(n));R.name=n}catch(e){$('#res').innerHTML=`<p class="err">${esc(e.message)}</p>`;return}if(page=='results')drawResults()}
const mid=a=>{a=a.filter(x=>x!=null).sort((x,y)=>x-y);return a.length?a[a.length>>1]:null}
function drawResults(busy='',err=''){const r=R.results,ps=(r.posts||[]).filter(p=>p.on==on),reels=ps.filter(p=>p.type=='reel').slice(0,10)
  const hist=Object.entries(r.history||{}).filter(h=>h[1][on]!=null),old=hist.filter(h=>h[0]<=iso(now()-6.5*86400)).at(-1)||hist[0],diff=old?r[on]-old[1][on]:0
  const tile=(v,l,s)=>`<div class="tile"><small>${l}</small><b>${v}</b><span>${s}</span></div>`,skip=mid(reels.map(p=>p.skip)),w=mid(reels.map(p=>p.watch))
  const list=sort=='top'?[...ps].sort((a,b)=>(b.views||0)-(a.views||0)):ps,comp=R.competitors.list||[]
  $('#res').innerHTML=`${err?`<p class="note" role="alert">${esc(err)}</p>`:''}<p class="hint" style="margin-bottom:12px">${esc(R.name)}${r.updated?' · updated '+ago(r.updated):''} <button class="link" data-r="results">${busy=='results'?'Updating':'Update now'}</button></p>
  <div class="strip">${tile(num(r[on]),'Followers',old&&old[0]!=iso(now())?`${diff>=0?'+':''}${diff} since ${fmt(Date.parse(old[0])/1000,{day:'numeric',month:'short'})}`:'Counting from today')}${tile(num(mid(reels.map(p=>p.views))),'Typical reel views',`Last ${reels.length} reels`)}${tile(w==null?'–':Math.round(w)+' s','Typical watch time','Per viewer')}${on=='ig'?tile(skip==null?'–':Math.round(skip)+'%','Skip the start','Lower is better'):''}</div>
  <section><div class="sec"><h2 class="grow">Why it is or isn't growing</h2><button class="btn" data-r="advice">${busy=='advice'?'Reading your numbers':r.advice?'Ask again':'Ask Claude'}</button></div>${r.advice?`<div class="advice">${rich(r.advice.text)}</div><p class="hint">Written ${ago(r.advice.at)}. Claude also reads this when it plans your next video.</p>`:'<p class="hint">Claude reads your latest numbers and tells you what to change in the next video.</p>'}</section>
  <section><div class="sec"><h2 class="grow">Posts</h2><div class="tabs"><button data-sort="new" aria-pressed="${sort=='new'}">Newest</button><button data-sort="top" aria-pressed="${sort=='top'}">Most views</button></div></div>${ps.length?`<div class="scroll"><table><thead><tr><th>Post<th>Views<th>Watched${on=='ig'?'<th>Skipped<th>Saves':''}<th>Shares<th>Likes</tr></thead><tbody>${list.slice(0,30).map(p=>`<tr><td><a href="${esc(p.url)}" target="_blank" rel="noopener" dir="auto">${esc(p.title)||'No caption'}</a><small>${p.type=='reel'?'Reel':'Image'} · ${fmt(Date.parse(p.at)/1000,{day:'numeric',month:'short'})}</small><td>${num(p.views)}<td>${p.watch==null?'–':p.watch+' s'}${on=='ig'?`<td>${p.skip==null?'–':Math.round(p.skip)+'%'}<td>${num(p.saves)}`:''}<td>${num(p.shares)}<td>${num(p.likes)}`).join('')}</tbody></table></div>`:'<p class="hint">No posts here yet.</p>'}</section>
  <section><div class="sec"><h2 class="grow">Competitors on Instagram</h2>${comp.length?`<button class="btn" data-r="competitors">${busy=='competitors'?'Updating':'Update'}</button>`:''}</div><form id="compf" class="when" style="margin-bottom:8px"><input class="field" id="compu" placeholder="Instagram username, for example @natgeo" aria-label="Instagram username"><button class="btn">${busy=='competitor'?'Adding':'Add'}</button></form>
  ${comp.map(c=>`<div class="comp"><div class="sec"><b class="grow">@${esc(c.user)}</b><span class="hint">${c.error?esc(c.error):`${num(c.followers)} followers · typical reel ${num(mid(c.posts.filter(p=>p.type=='reel').map(p=>p.views)))} views`}</span><button class="x" data-rm="${esc(c.user)}" aria-label="Remove @${esc(c.user)}">${X}</button></div>${[...(c.posts||[])].sort((a,b)=>(b.views||b.likes)-(a.views||a.likes)).slice(0,3).map(p=>`<div class="stat"><a class="grow" href="${esc(p.url)}" target="_blank" rel="noopener" dir="auto">${esc(p.title)||'No caption'}</a><span>${p.views?num(p.views)+' views':num(p.likes)+' likes'}</span><button class="btn" data-ref="${esc(p.url)}">Use as reference</button></div>`).join('')}</div>`).join('')||'<p class="hint">Add pages you want to beat. You see their best recent posts and can use one as a reference.</p>'}</section>`
  if(busy)$('#res').querySelectorAll('[data-r],#compf button').forEach(b=>b.disabled=true)}
async function rAct(path,body){const n=R.name;drawResults(path.replace('drop',''));let err='';try{await api(path,{name:n,...body})}catch(e){err=e.message}if(page!='results'||one()!=n)return;await loadResults();if(err&&page=='results')drawResults('',err)}

// ---------- brands ----------
function brandForm(){const n=one(),b=S.brands?.[n];if(!b)return $('#bf').innerHTML='<p class="hint">Loading</p>';styles??=b.styles.map(s=>({...s}))
  const ex=S.items.filter(i=>i.path&&i.status!='review'),f=(k,l,p,r)=>`<div><label class="lab" for="b-${k}">${l}</label><textarea id="b-${k}" class="short" dir="auto" rows="${r}" placeholder="${p}">${esc(b[k])}</textarea></div>`
  $('#bf').innerHTML=`<form id="bform"><section class="form narrow"><div><h2>${esc(n)}</h2><p class="hint">Claude reads this before every video for this brand.</p></div>${f('about','What it is about','What this page talks about',2)}${f('method','How videos are made','For example: AI presenter, or our own raw videos',2)}<div class="two">${f('audience','Who it is for','Who should watch',2)}${f('language','Language','Voice, text on screen and captions',2)}</div>${f('notes','Always remember','Rules for every video of this brand',3)}</section>
  <section class="narrow"><div class="sec"><h2>Editing styles</h2></div>${styles.map((s,k)=>`<div class="style" data-k="${k}"><div class="when"><input class="field" data-s="name" value="${esc(s.name)}" placeholder="Name of the style" aria-label="Name of the style" maxlength="60"><select class="field" data-s="kind" aria-label="Type"><option value="reel">Reel</option><option value="image" ${s.kind=='image'?'selected':''}>Image post</option></select><button type="button" class="x" data-delstyle="${k}" aria-label="Remove this style">${X}</button></div><textarea class="short" data-s="how" dir="auto" rows="3" placeholder="How it should look and feel" aria-label="How it should look">${esc(s.how)}</textarea><select class="field full" data-s="example" aria-label="Example to match"><option value="">No example to match</option>${s.example&&!ex.some(i=>i.path==s.example)?`<option selected value="${esc(s.example)}">${esc(s.example.split('/').pop())}</option>`:''}${ex.map(i=>`<option value="${esc(i.path)}" ${i.path==s.example?'selected':''}>Match: ${esc(i.title)}</option>`).join('')}</select></div>`).join('')}<button type="button" class="btn" id="addstyle" style="margin-top:4px">Add a style</button></section><p class="err" id="berr"></p><button class="btn go">Save ${esc(n)}</button></form>`}
async function saveBrand(){const n=one(),b={name:n,styles};for(const k of['about','method','audience','language','notes'])b[k]=$('#b-'+k).value
  try{await api('brand',b);styles=null;await load();brandForm();toast('Saved')}catch(e){$('#berr').textContent=e.message}}
function keepBrand(){const b=S.brands[one()];for(const k of['about','method','audience','language','notes'])b[k]=$('#b-'+k).value}

// ---------- connections ----------
async function loadConn(fresh){if(fresh)$('#con').innerHTML='<p class="hint">Checking your connections</p>';try{conn=await api('connections'+(fresh?'?fresh=1':''))}catch(e){$('#con').innerHTML=`<p class="err">${esc(e.message)}</p>`;return}if(page!='connections')return
  const left=S.expires?Math.floor((S.expires-now())/86400):null,row=(ok,n,u,d)=>`<div class="line"><span class="grow"><b>${esc(n)}</b><small>${esc(u)}</small></span><span class="hint">${esc(d)}</span><span class="tag ${ok?'go':'bad'}">${ok?'Connected':'Not connected'}</span></div>`
  $('#con').innerHTML=`<section><div class="sec"><h2>Facebook and Instagram</h2></div><div class="list">${S.accounts.map(a=>row(!S.error,a.name,'Facebook'+(a.ig?' and Instagram @'+a.ig:''),'')).join('')||'<p class="hint">Accounts are still loading</p>'}</div>${left!=null?`<p class="hint" style="margin-top:12px">The Meta key works until ${fmt(S.expires,{day:'numeric',month:'long',year:'numeric'})} (${left} days).</p>`:''}</section><section><div class="sec"><h2>TikTok</h2><a class="btn" href="/tiktok/connect">Connect TikTok</a></div><div class="list">${(S.tiktok||[]).map(t=>row(true,t.name,'TikTok'+(S.tt_public?'':' (videos go to your TikTok drafts until TikTok approves the app)'),'Login works until '+fmt(t.expires,{day:'numeric',month:'long',year:'numeric'}))).join('')||'<p class="hint">No TikTok account connected</p>'}${(S.tt_queue||[]).filter(x=>x.status!='posted'||x.ts>now()-7*86400).map(x=>row(x.status!='failed'&&x.status!='missed',x.account+' · '+x.when,'TikTok: '+x.status,x.error||'')).join('')}</div></section><section><div class="sec"><h2>Tools</h2></div><div class="list">${conn.list.map(c=>row(c.on,c.name,c.use,c.detail)).join('')}</div></section><p class="hint">Not connected yet: ${conn.later.join(', ')}.</p>`}

// ---------- clicks ----------
document.addEventListener('click',e=>{const q=s=>e.target.closest(s);let b
  if(b=q('#page [data-id]'))return open(b.dataset.id)
  if(b=q('#page [data-job]')){location.hash='chat/'+b.dataset.job;return}
  if(b=q('[data-c]')){const d=b.dataset.c;return d=='confirm'?say({confirm:true}):d=='go'?say({go:true}):d=='retry'?say({retry:true}):cardDo(d)}
  if(b=q('button[data-tt]')){(K.tt??={})[b.dataset.tt]=!K.tt[b.dataset.tt];return drawThread(true)}
  if(b=q('[data-k]')){K.to[b.dataset.k]=!K.to[b.dataset.k];return drawThread(true)}
  if(b=q('[data-kt]')){K.when=+b.dataset.kt;return drawThread(true)}
  if(b=q('[data-tab]')){tab=b.dataset.tab;return drawGrid()}
  if(b=q('[data-tabgo]')){tab=b.dataset.tabgo;location.hash='posts';return}
  if(b=q('[data-brandgo]')){brand=localStorage.brand=b.dataset.brandgo;location.hash='results';return}
  if(b=q('[data-week]')){week=+b.dataset.week?week+ +b.dataset.week:0;return drawWeek()}
  if(q('#newbtn'))return newPost();if(q('#recheck'))return loadConn(true)
  if(b=q('[data-drop]')){keep();F.files.splice(+b.dataset.drop,1);return cform()}
  if(b=q('[data-play]'))return play(b.dataset.play)
  if(b=q('#cf [data-a]')){keep();F.avatar=localStorage.avatar=b.dataset.a;return cform()}
  if(b=q('#cf [data-v]')){keep();F.voice=localStorage.voice=b.dataset.v;return cform()}
  if(b=q('[data-f]')){const k=b.dataset.f;if(k=='rec')return record();if(k=='stop')return say({stop:true});keep()
    if(k=='hey'){F.hey=!F.hey;F.open=F.hey;if(!F.hey)demo.pause()}if(k=='open')F.open=!F.open
    if(k=='kit'){F.kit='Asking HeyGen, half a minute';cform();return api('kit',{}).then(load).catch(x=>{F.err=x.message}).finally(()=>{F.kit='';keep();cform()})}
    return cform()}
  if(b=q('[data-plat]')){on=b.dataset.plat;document.querySelectorAll('[data-plat]').forEach(x=>x.setAttribute('aria-pressed',x.dataset.plat==on));return R.results&&drawResults()}
  if(b=q('[data-sort]')){sort=b.dataset.sort;return drawResults()}
  if(b=q('[data-r]'))return rAct(b.dataset.r)
  if(b=q('[data-rm]'))return rAct('dropcompetitor',{user:b.dataset.rm})
  if(b=q('[data-ref]')){texts.new=localStorage.draft='Make a reel like this one: '+b.dataset.ref;location.hash='chat';return}
  if(q('#addstyle')){keepBrand();styles.push({name:'',how:'',kind:'reel',example:''});brandForm();return document.querySelector(`.style[data-k="${styles.length-1}"] input`).focus()}
  if(b=q('[data-delstyle]')){keepBrand();styles.splice(+b.dataset.delstyle,1);return brandForm()}})
document.addEventListener('submit',e=>{e.preventDefault();if(e.target.id=='cf'&&!F.busy&&!BUSY.includes(job()?.status))submit();if(e.target.id=='bform')saveBrand();if(e.target.id=='compf'&&$('#compu').value.trim())rAct('competitor',{user:$('#compu').value})})
document.addEventListener('input',e=>{const t=e.target,s=t.closest('.style');if(s&&t.dataset.s)styles[s.dataset.k][t.dataset.s]=t.value;if(t.id=='f-prompt'){texts[where()]=t.value;if(where()=='new')localStorage.draft=t.value}if(t.id=='k-cap')K.cap=t.value})
document.addEventListener('change',e=>{const t=e.target
  if(t.id=='brand'){if($('#cf'))keep();brand=localStorage.brand=t.value;BV=null;bSub='overview';if(page=='chat'){draw();cform()}else build()}
  if((t.id=='kd'||t.id=='kh')&&$('#kd').value&&$('#kh').value){K.when=ts($('#kd').value,$('#kh').value);drawThread(true)}
  if(t.id=='f-files')addFiles(t.files)})
for(const t of['dragover','dragleave','drop'])document.addEventListener(t,e=>{const c=e.target.closest?.('.composer');if(!c)return;e.preventDefault();c.classList.toggle('over',t=='dragover');if(t=='drop'&&e.dataTransfer.files.length&&!F.busy)addFiles(e.dataTransfer.files)})
document.addEventListener('paste',e=>{const f=e.clipboardData?.files;if(e.target.id=='f-prompt'&&f?.length&&!F.busy){e.preventDefault();addFiles(f)}})
document.addEventListener('keydown',e=>{if(e.target.id=='f-prompt'&&e.key=='Enter'&&!e.shiftKey&&!e.isComposing&&innerWidth>900){e.preventDefault();if(!F.busy&&!BUSY.includes(job()?.status))submit()}})
window.addEventListener('hashchange',go)
let timer=0
const poke=()=>{clearTimeout(timer);timer=setTimeout(tick,2500)} // look again soon after sending something
async function tick(){clearTimeout(timer);if(!document.hidden&&!$('#sheet').open&&!$('#new').open&&!K.busy){await load();const s=where()+job()?.status;if(s!=stat){if(chat&&!F.busy){keep();cform()}}}
  timer=setTimeout(tick,(S.jobs||[]).some(j=>BUSY.includes(j.status))?4000:30000)}
load().then(()=>{go();timer=setTimeout(tick,4000)})

// ---------- TikTok: which approved reels are on TikTok, scheduled, in drafts or not yet ----------
let ttTab='not',ttAcc='',ttSig='',ttBusy=''
const TTT=[['not','Not on TikTok yet'],['sched','Scheduled'],['drafts','In your TikTok drafts'],['on','On TikTok']]
function ttState(i){const q=(S.tt_queue||[]).filter(x=>x.item==i.id&&(!ttAcc||x.open_id==ttAcc))
  if(S.tt_marked?.[i.id]||i.plat?.tt?.how=='found')return['on',null]
  const p=q.find(x=>x.status=='posted');if(p)return['on',p]
  const a=q.find(x=>['waiting','posting','processing'].includes(x.status));if(a)return['sched',a]
  const d=[...q].reverse().find(x=>x.status=='in TikTok drafts');if(d)return['drafts',d]
  const l=q.at(-1);return['not',l&&['failed','missed'].includes(l.status)?l:null]}
function drawTT(force){const el=$('#tt');if(!el)return
  const accs=S.tiktok||[];if(!accs.length){el.innerHTML='<p class="hint">No TikTok account is connected. <a class="link" href="#connections">Connect one under Connections</a>.</p>';return}
  if(!accs.some(a=>a.open_id==ttAcc))ttAcc=accs[0].open_id
  const reels=S.items.filter(i=>i.kind=='reel'&&i.approved&&i.status!='kept'&&mine(i)).sort((a,b)=>b.date.localeCompare(a.date))
  const g={not:[],sched:[],drafts:[],on:[]};for(const i of reels){const [k,x]=ttState(i);g[k].push({i,x})}
  g.sched.sort((a,b)=>a.x.ts-b.x.ts)
  const sig=JSON.stringify([ttTab,ttAcc,ttBusy,brand,reels.map(i=>i.id+i.v+i.igcap.length),S.tt_queue,S.tt_marked,S.tt_public]);if(sig==ttSig&&!force)return;ttSig=sig
  const def=`${iso(now()+86400)}T19:00`,busy=(d,id)=>ttBusy==d+id?'disabled aria-busy="true"':ttBusy?'disabled':''
  const btn=(d,id,l,c='btn quiet',x='')=>`<button class="${c}" data-ttdo="${d}" data-ttid="${esc(id)}" ${x} ${busy(d,id)}>${l}</button>`
  const row=({i,x})=>{const meta=[fmt(ts(i.date,'12:00'),{day:'numeric',month:'short'}),i.secs?Math.round(i.secs)+' s':'',i.igcap?'':'no caption yet'].filter(Boolean).join(' · ')
    let info='',acts=''
    if(ttTab=='not'){info=x?`<small style="color:var(--bad)">Last try ${esc(x.status)}${x.error?': '+esc(x.error):''}</small>`:''
      acts=btn('now',i.id,'Send to drafts now')+`<input class="field" type="datetime-local" data-ttwhen="${esc(i.id)}" value="${def}" aria-label="When">`+btn('sched',i.id,'Schedule','btn')+btn('mark',i.id,'Already on TikTok')}
    else if(ttTab=='sched'){info=`<small>${x.status=='waiting'?'Goes to TikTok '+full(x.ts):'Sending now'}</small>`;acts=x.status=='waiting'?`<button class="btn quiet" data-ttdo="cancel" data-ttid="${esc(i.id)}" data-qid="${x.id}" ${busy('cancel',i.id)}>Cancel</button>`:''}
    else if(ttTab=='drafts'){info=`<small>Sent ${x.ts?full(x.ts):''}. Open TikTok, paste the caption, post.</small>`;acts=btn('mark',i.id,'I posted it','btn go')}
    else acts=S.tt_marked?.[i.id]?btn('unmark',i.id,'Not on TikTok after all'):''
    if(i.igcap&&ttTab!='on')acts=btn('copy',i.id,'Copy caption')+acts
    return `<div class="line" style="flex-wrap:wrap;gap:10px 16px"><img src="${src('thumb',i,'ig',0)}" alt="" style="width:44px;height:56px;object-fit:cover;border-radius:6px;flex:none"><span class="grow" style="min-width:220px"><b dir="auto">${esc(i.title)}</b><small>${esc(meta)}</small>${info}</span><span style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${acts}</span></div>`}
  const l=g[ttTab]
  el.innerHTML=(S.tt_public?'':'<p class="hint" style="margin-bottom:14px">Until TikTok approves the app, videos go to your TikTok drafts, not straight to your profile. Open TikTok, paste the caption, post, then press "I posted it" here.</p>')
    +`<div class="bar"><div class="tabs" role="tablist">${TTT.map(([k,t])=>`<button role="tab" aria-selected="${ttTab==k}" data-tttab="${k}">${t}<i>${g[k].length}</i></button>`).join('')}</div></div>`
    +(ttTab=='not'&&l.length>1?`<div class="note" style="border-left-color:var(--go);margin:14px 0;display:flex;gap:10px;align-items:center;flex-wrap:wrap;white-space:normal"><span>Plan all ${l.length}: one every</span><select class="field" id="ttevery"><option value="1">day</option><option value="2">2 days</option></select><span>at</span><input class="field" type="time" id="tttime" value="19:00"><span>from</span><input class="field" type="date" id="ttstart" value="${iso(now()+86400)}"><button class="btn go" data-ttdo="bulk" data-ttid="all" data-ids='${esc(JSON.stringify(l.map(r=>r.i.id)))}' ${busy('bulk','all')}>Plan ${l.length} reels</button></div>`:'')
    +`<div class="list">${l.map(row).join('')||`<p class="empty">${ttTab=='not'?'Every approved reel is on TikTok or planned.':'Nothing here.'}</p>`}</div>`}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-ttdo],[data-tttab]');if(!b||page!='tiktok')return
  if(b.dataset.tttab){ttTab=b.dataset.tttab;return drawTT(true)}
  const d=b.dataset.ttdo,id=b.dataset.ttid,i=S.items.find(x=>x.id==id);let path,body,msg
  if(d=='copy'){try{await navigator.clipboard.writeText(i.igcap);toast('Caption copied')}catch{toast('Could not copy; select the caption in the post instead')}return}
  if(d=='now'){path='ttnow';body={id,account:ttAcc};msg='Sending to your TikTok drafts in a minute'}
  else if(d=='sched'){const v=document.querySelector(`[data-ttwhen="${CSS.escape(id)}"]`)?.value;if(!v)return toast('Pick a date and time');path='ttschedule';body={id,account:ttAcc,when:v.replace('T',' ')};msg='Scheduled for TikTok'}
  else if(d=='mark'||d=='unmark'){path='ttmark';body={id,on:d=='mark'};msg=d=='mark'?'Marked as on TikTok':'Moved back to Not yet'}
  else if(d=='cancel'){path='ttcancel';body={qid:b.dataset.qid};msg='Taken off the TikTok schedule'}
  else if(d=='bulk'){const ids=JSON.parse(b.dataset.ids),ev=$('#ttevery').value,t=$('#tttime').value,st=$('#ttstart').value;if(!t||!st)return toast('Pick a start date and time')
    if(!confirm(`Plan ${ids.length} reels for TikTok: one every ${ev==1?'day':ev+' days'} at ${t}, starting ${st}?`))return;path='ttbulk';body={ids,account:ttAcc,start:`${st} ${t}`,every:+ev};msg=`Planned ${ids.length} reels`}
  else return
  ttBusy=d+id;drawTT(true);try{await api(path,body);toast(msg)}catch(err){toast(err.message)}ttBusy='';await load();drawTT(true)})
document.addEventListener('change',e=>{if(e.target.id=='ttacc'){ttAcc=e.target.value;drawTT(true)}})

// ---------- brand tabs on the dashboard, TikTok accounts ----------
const ttName=a=>(S.tiktok||[]).filter(x=>x.name==a.name).length>1?`${a.name} (…${a.open_id.slice(-4)})`:a.name
document.addEventListener('click',e=>{const b=e.target.closest('[data-btab],#ttadd');if(!b)return
  if(b.dataset.btab!=null){brand=localStorage.brand=b.dataset.btab;BV=null;bSub='overview';return build()}
  const h=$('#ttaddhelp');h.hidden=false;h.innerHTML=`<div class="note" style="margin:14px 0;white-space:normal;border-left-color:var(--go)"><b>To add your other TikTok:</b><br>1. In this browser, open <a class="link" href="https://www.tiktok.com" target="_blank" rel="noopener">tiktok.com</a> and switch to the other account (profile picture → Switch account), or log out there.<br>2. Come back and press Continue. TikTok asks which account to allow; it connects the one that is logged in.<br><span class="hint">While the TikTok app is still in test mode, only accounts added as test users in the TikTok developer site can connect.</span><br><a class="btn go" style="margin-top:10px" href="/tiktok/connect">Continue</a></div>`})

// ---------- one brand on one page: accounts, pipeline, results per platform, series, inspirations ----------
// Series and inspirations are made in Chat; here they are only shown, renamed, removed.
let BV=null,bPlat='all',bErr='',bSub='overview',bSig=''
const PL={ig:'Instagram',fb:'Facebook',tt:'TikTok'}
const PIC={fb:'<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.6-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H8v3h2.5V21z"/></svg>',
  ig:'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="4" width="16" height="16" rx="4.5"/><circle cx="12" cy="12" r="3.6"/><circle cx="16.9" cy="7.1" r=".6" fill="currentColor"/></svg>',
  tt:'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5M14 4c.5 2.5 2.5 4.5 5.5 4.5"/></svg>'}
const pIcon=on=>`<span class="pic-${on} pico">${PIC[on]}</span>`
const SUB=[['overview','Overview'],['results','Results'],['series','Series'],['insp','Inspirations']]
const EP={review:['To review','warn'],ready:['Ready','info'],scheduled:['Scheduled','info'],posted:['Posted','ok'],kept:['Kept','']}
async function loadBrand(fresh){if(page!='home'||!brand)return
  const n=brand;try{if(fresh)for(const t of BV?.mapped||[])await api('ttnumbers',{name:t}).catch(()=>{});const d=await api('brand?name='+encodeURIComponent(n));if(n==brand){BV=d;bErr='';bSig=''}}catch(e){bErr=e.message}drawBrand()}
const inWeek=p=>Date.parse(p.at)/1000>now()-7*86400
function drawBrand(){if(page!='home'||!brand||!$('#bhead'))return
  document.querySelectorAll('[data-panel]').forEach(x=>x.hidden=x.dataset.panel!=bSub)
  $('#bsub').innerHTML=SUB.map(([k,l])=>`<button role="tab" aria-selected="${bSub==k}" data-bsub="${k}">${l}${k=='series'&&BV?.series.length?`<i>${BV.series.length}</i>`:k=='insp'&&BV?.inspirations.length?`<i>${BV.inspirations.length}</i>`:''}</button>`).join('')
  if(!BV){$('#bhead').innerHTML=bErr?`<p class="err">${esc(bErr)}</p>`:'<p class="hint" style="margin:18px 0">Loading</p>';return}
  const I=S.items.filter(mine),cnt=k=>I.filter(i=>i.status==k).length
  const sig=JSON.stringify([bSub,bPlat,BV,I.map(i=>i.id+i.status)]);if(sig==bSig)return;bSig=sig
  const B=S.brands[brand]||{},about=(B.about||'').split(/(?<=\.)\s/)[0]
  // header: one line about the brand, its accounts, and where its posts are
  const chip=a=>{const bad=a.error;return `<div class="acc${bad?' bad':''}">${pIcon(a.on)}<div class="grow"><b dir="auto">${esc(a.handle)}</b><small>${bad?`<a class="link" href="/tiktok/connect" target="_blank">Needs your OK</a>`:a.how=='phone'?'You post from your phone':'Posts from the Studio'}</small></div><div class="big"><b>${num(a.followers)}</b><small>followers</small></div></div>`}
  const step=(k,l)=>`<button class="step" data-bpipe="${k}"><b>${cnt(k)}</b><small>${l}</small></button>`
  $('#bhead').innerHTML=`<p class="hint about">${esc(about)} <a class="link" href="#brands">Profile</a></p>
    <div class="accrow">${BV.accounts.map(chip).join('')}</div>
    <div class="pipe">${step('review','To review')}${RT}${step('ready','Ready')}${RT}${step('scheduled','Scheduled')}${RT}${step('posted','Posted')}</div>`
  if(bSub=='overview'){
    const w=BV.posts.filter(inWeek),plats=[...new Set(BV.accounts.map(a=>a.on))],mx=Math.max(1,...plats.map(o=>w.filter(p=>p.on==o).reduce((s,p)=>s+(p.views||0),0)))
    $('#glance').innerHTML=plats.map(o=>{const l=w.filter(p=>p.on==o),v=l.reduce((s,p)=>s+(p.views||0),0),ph=BV.accounts.every(a=>a.on!=o||a.how=='phone')
      return `<div class="gl">${pIcon(o)}<span class="grow"><b>${PL[o]}</b><span class="bar2"><i style="width:${ph?0:Math.max(2,v/mx*100)}%" class="pic-${o}"></i></span></span><span class="nums"><span><b>${ph?'–':l.length}</b><small>Posts</small></span><span><b>${ph?'–':num(v)}</b><small>Views</small></span></span></div>`}).join('')+(BV.accounts.some(a=>a.how=='phone')?'<p class="hint" style="margin-top:10px">Accounts you post from your phone can\'t be read here.</p>':'')}
  if(bSub=='results'){
    const pick=p=>bPlat=='all'||(bPlat=='meta'?['ig','fb'].includes(p.on):p.on==bPlat),ps=BV.posts.filter(pick),top=ps.slice(0,30),has=k=>BV.posts.filter(p=>k=='all'||(k=='meta'?['ig','fb'].includes(p.on):p.on==k)).length
    const vs=ps.map(p=>p.views||0),tot=vs.reduce((a,b)=>a+b,0),best=ps.reduce((a,p)=>(p.views||0)>(a?.views||0)?p:a,null)
    const tile=(n,l)=>`<div class="tile"><b>${n}</b><small>${l}</small></div>`
    const row=p=>`<a class="line" href="${esc(p.url||'#')}" target="_blank" rel="noopener">${p.pic?`<img class="th" src="${esc(p.pic)}" alt="" loading="lazy">`:'<span class="th"></span>'}<span class="grow"><b dir="auto">${esc(p.title||'(no caption)')}</b><small>${pIcon(p.on)} ${fmt(Date.parse(p.at)/1000,{day:'numeric',month:'short'})} · ${p.type=='reel'?'Reel':'Image'}${p.watch?` · ${p.watch} s watched`:''}</small></span><span class="nums"><span><b>${num(p.views)}</b><small>Views</small></span><span><b>${num(p.likes)}</b><small>Likes</small></span><span><b>${num(p.comments)}</b><small>Comments</small></span><span><b>${num(p.shares)}</b><small>Shares</small></span></span></a>`
    $('#p-results').innerHTML=`<div class="sec"><div class="tabs" role="tablist">${[['all','All'],['meta','Instagram + Facebook'],['tt','TikTok']].map(([k,l])=>`<button role="tab" aria-selected="${bPlat==k}" data-bplat="${k}">${l}<i>${has(k)}</i></button>`).join('')}</div><span class="grow"></span><button class="btn quiet" data-bdo="refresh">Refresh numbers</button></div>
      ${ps.length?`<div class="tiles">${tile(ps.length,'Posts')}${tile(num(tot),'Views')}${tile(num(Math.round(tot/ps.length)),'Average views')}${tile(best?num(best.views):'–','Best post')}</div>`:''}
      <div class="list">${top.map(row).join('')||`<p class="empty"><b>No posts to show</b>${bPlat=='tt'&&BV.accounts.some(a=>a.on=='tt'&&a.error)?'TikTok needs your OK first: see the TikTok card above.':'Accounts you post from your phone can\'t be read here.'}</p>`}</div>`}
  if(bSub=='series'){
    const ep=(e,k,x)=>{const i=e.post&&S.items.find(y=>y.id==e.post),[l,c]=i?EP[i.status]||[i.status,'']:['Not made yet','']
      return `<button class="ep ${c}" ${i?`data-id="${esc(i.id)}"`:`data-bdo="make" data-s="${x.id}" data-k="${k}"`} title="${esc(i?'Open':'Make this episode')}">${i?`<img src="${src('thumb',i,'ig',0)}" alt="">`:`<span class="ph">+</span>`}<span class="no">${k+1}</span><b dir="auto">${esc(e.title||i?.title||'Episode '+(k+1))}</b><small><i class="dot ${c=='ok'?'':c=='warn'?'wait':'off'}" style="${c?'':'background:var(--line2)'}"></i>${esc(l)}</small></button>`}
    $('#p-series').innerHTML=(BV.series.map(x=>{const made=x.episodes.filter(e=>e.post).length
      return `<article class="scard"><div class="sec" style="margin:0 0 4px"><h2 class="grow" dir="auto">${esc(x.name)} <span class="pill">Series ${x.season||1}</span></h2><span class="hint">${made} of ${x.episodes.length} made</span><button class="btn quiet" data-bdo="srename" data-s="${x.id}">Rename</button><button class="btn quiet" data-bdo="sdrop" data-s="${x.id}">Delete</button><button class="btn go" data-bdo="make" data-s="${x.id}" data-k="${x.episodes.findIndex(e=>!e.post)<0?x.episodes.length:x.episodes.findIndex(e=>!e.post)}">Make next episode</button></div>
        ${x.idea?`<p class="hint" dir="auto">${esc(x.idea)}</p>`:''}<div class="eps">${x.episodes.map((e,k)=>ep(e,k,x)).join('')}</div></article>`}).join(''))
      +`<div class="ask"><span class="grow"><b>${BV.series.length?'Another series?':'No series yet'}</b><small>Tell the chat, for example: "Start a series World's Biggest Mysteries for ${esc(brand)}, 5 episodes".</small></span><button class="btn go" data-bdo="chat" data-t="Start a new series for ${esc(brand)}: ">Start in Chat</button></div>`}
  if(bSub=='insp'){
    const host=u=>{try{return new URL(u).hostname.replace(/^www\./,'').split('.')[0]}catch{return''}}
    $('#p-insp').innerHTML=(BV.inspirations.length?`<div class="icards">${BV.inspirations.map((x,k)=>`<article class="icard"><div style="display:flex;gap:12px;align-items:center"><span class="av">${esc((x.name||host(x.url)||'?')[0].toUpperCase())}</span><span class="grow"><b dir="auto">${esc(x.name||x.url)}</b><small><a class="link" href="${esc(x.url)}" target="_blank" rel="noopener">${esc(host(x.url)||'link')}</a></small></span></div>${x.note?`<p class="hint" dir="auto">${esc(x.note)}</p>`:''}<div style="display:flex;gap:8px;margin-top:auto"><button class="btn go" data-bdo="clone" data-k="${k}">Clone a post</button><button class="btn quiet" data-bdo="idrop" data-k="${k}">Remove</button></div></article>`).join('')}</div>`:'')
      +`<div class="ask"><span class="grow"><b>${BV.inspirations.length?'Add more creators':'No inspirations yet'}</b><small>Send the chat their links, for example: "Add @creator as an inspiration for ${esc(brand)}: I like their hooks".</small></span><button class="btn go" data-bdo="chat" data-t="Add these creators as inspirations for ${esc(brand)}: ">Add in Chat</button></div>`}}
function toChat(text){texts.new=text;localStorage.draft=text;location.hash='chat'}
async function bSave(path,body,msg){try{await api(path,body);if(msg)toast(msg)}catch(e){toast(e.message)}await loadBrand()}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-bdo],[data-bplat],[data-bsub],[data-bpipe]');if(!b||page!='home'||!brand)return
  if(b.dataset.bsub){bSub=b.dataset.bsub;return drawBrand()}
  if(b.dataset.bpipe){tab=b.dataset.bpipe;location.hash='posts';return}
  if(!BV)return
  if(b.dataset.bplat){bPlat=b.dataset.bplat;return drawBrand()}
  const d=b.dataset.bdo,x=BV.series.find(s=>s.id==b.dataset.s)
  if(d=='chat')return toChat(b.dataset.t)
  if(d=='refresh'){b.disabled=true;b.textContent='Reading numbers';if(S.accounts.some(a=>a.name==brand))await api('results',{name:brand}).catch(err=>toast(err.message));return loadBrand(true)}
  if(d=='srename'){const n=prompt('New name for this series',x.name);if(!n||!n.trim())return;return bSave('series',{...x,name:n.trim()},'Renamed')}
  if(d=='sdrop'){if(!confirm(`Delete the series "${x.name}"? Its videos stay.`))return;return bSave('dropseries',{id:x.id},'Series deleted')}
  if(d=='make'){const k=+b.dataset.k,ep=x.episodes[k]
    return toChat(`Make episode ${k+1} of my series "${x.name}"${x.season>1?` (series ${x.season})`:''} for ${brand}${ep?.title?`: ${ep.title}`:'. Suggest the topic.'}\nSeries idea: ${x.idea||'(none yet)'}\n${k?'Earlier episodes: '+x.episodes.slice(0,k).map((e,j)=>`${j+1}. ${e.title}`).join('; ')+'\n':''}Same hook style, look and length as the earlier episodes. Show "${x.name} · Episode ${k+1}" on screen, and link the finished video to this episode in the series.`)}
  if(d=='clone'){const y=BV.inspirations[+b.dataset.k];return toChat(`Clone a post from ${y.name||'this creator'} for ${brand}, in my own version: ${y.url}\n${y.note?'Take from them: '+y.note+'\n':''}Pick their best recent post that fits ${brand}, or tell me which one to use.`)}
  if(d=='idrop'){const y=BV.inspirations[+b.dataset.k];if(!confirm(`Remove ${y.name||y.url} from inspirations?`))return;return bSave('brand',{name:brand,inspirations:BV.inspirations.filter((_,k)=>k!=+b.dataset.k)},'Removed')}})

// Editing Kit page: preview each kit piece, approve it or write what to change (saved in the workspace, Editing Kit/decisions.json)
let kitSig='',kitOpen='',kitTab='gfx'
function drawKit(force){const el=$('#kit');if(!el)return;const K=S.ekit||{pieces:[]},M=K.marks||{}
  const sig=JSON.stringify([K,kitOpen]);if(sig==kitSig&&!force)return;kitSig=sig
  if(!K.pieces.length)kitTab='hooks'
  const tabs=`<div class="tabs" role="tablist" style="margin-bottom:18px"><button role="tab" data-ktab="gfx" aria-selected="${kitTab=='gfx'}">Graphics<i>${K.pieces.length}</i></button><button role="tab" data-ktab="hooks" aria-selected="${kitTab=='hooks'}">Hooks<i>${(K.hooks?.hooks||[]).length}</i></button></div>`
  if(kitTab=='hooks'){const Hk=K.hooks||{hooks:[]};el.innerHTML=tabs+`<p class="hint" style="max-width:760px;margin:0 0 16px">Hook types for short videos. Pick one in Chat when you ask for a new video (the <b>Hook</b> menu next to Send), or let Claude choose. <b>Proven</b> = worked on your own page; <b>Test it</b> = not tried yet.</p>
    <details style="margin:0 0 18px"><summary style="cursor:pointer;font-weight:500">Rules every hook follows</summary><ul>${(Hk.rules||[]).map(r=>`<li>${esc(r)}</li>`).join('')}</ul></details>
    <div class="kitgrid" style="grid-template-columns:repeat(auto-fill,minmax(320px,1fr))">${Hk.hooks.map(h=>`<div class="kitcard"><div class="kitbody"><div style="display:flex;gap:10px;align-items:center"><b class="grow">${esc(h.name)}</b><span class="tag ${/yours|reference/.test(h.proof)?'go':'warn'}">${/yours|reference/.test(h.proof)?'Proven':'Test it'}</span></div>
    <p style="margin:10px 0 6px;font-weight:500" dir="auto">“${esc(h.example)}”</p><p class="hint" style="margin:0 0 10px" dir="auto">Pattern: ${esc(h.line)}</p>
    <p style="margin:0 0 6px;font-size:13.5px"><b>On screen:</b> ${esc(h.visual)}</p><p style="margin:0 0 6px;font-size:13.5px"><b>Best for:</b> ${esc(h.best)}</p><p class="hint" style="margin:0">${esc(h.why)}</p></div></div>`).join('')}</div>
    <details style="margin-top:18px"><summary class="hint" style="cursor:pointer">Sources</summary><ul class="hint">${(Hk.sources||[]).map(x=>`<li>${/^https?:/.test(x)?`<a class="link" href="${esc(x)}" target="_blank" rel="noopener">${esc(x)}</a>`:esc(x)}</li>`).join('')}</ul></details>`;return}
  const ok=K.pieces.filter(p=>M[p.id]?.verdict=='ok').length,ch=K.pieces.filter(p=>M[p.id]?.verdict=='change').length
  el.innerHTML=tabs+`<p style="margin:0 0 16px"><b>${esc(K.kit||'Kit')}</b> · ${ok} of ${K.pieces.length} approved${ch?` · ${ch} to change`:''}</p><div class="kitgrid">${K.pieces.map(p=>{const m=M[p.id]||{}
    return `<div class="kitcard"><video src="/kit/${p.id}.mp4" poster="/kit/${p.id}.jpg" muted loop playsinline autoplay preload="metadata"></video>
    <div class="kitbody"><div style="display:flex;gap:10px;align-items:center"><b class="grow">${esc(p.title)}</b>${m.verdict?`<span class="tag ${m.verdict=='ok'?'go':'warn'}">${m.verdict=='ok'?'Approved':'Change asked'}</span>`:''}</div>
    <p class="hint" style="margin:6px 0 12px">${esc(p.use)}</p>
    ${m.verdict=='change'&&kitOpen!=p.id?`<p style="margin:0 0 12px;font-size:13.5px" dir="auto">“${esc(m.note)}”</p>`:''}
    ${kitOpen==p.id?`<textarea id="kitnote" rows="3" class="full" style="padding:8px 10px" placeholder="What should change? e.g. bigger text, other colour, faster">${esc(m.note||'')}</textarea><div style="display:flex;gap:8px;margin-top:8px"><button class="btn go" data-kit="save" data-kid="${p.id}">Save note</button><button class="btn quiet" data-kit="close">Cancel</button></div>`
     :`<div style="display:flex;gap:8px;flex-wrap:wrap">${m.verdict!='ok'?`<button class="btn go" data-kit="ok" data-kid="${p.id}">Looks good</button>`:''}<button class="btn" data-kit="open" data-kid="${p.id}">${m.verdict=='change'?'Edit note':'Change something'}</button>${m.verdict?`<button class="btn quiet" data-kit="undo" data-kid="${p.id}">Undo</button>`:''}</div>`}
    </div></div>`}).join('')}</div>`}
document.addEventListener('click',async e=>{const t=e.target.closest('[data-ktab]');if(t&&page=='kit'){kitTab=t.dataset.ktab;drawKit(true);return}
  const b=e.target.closest('[data-kit],#kitall');if(!b||page!='kit')return
  const d=b.id=='kitall'?'all':b.dataset.kit,id=b.dataset.kid
  if(d=='open'){kitOpen=id;drawKit(true);$('#kitnote')?.focus();return}
  if(d=='close'){kitOpen='';drawKit(true);return}
  if(d=='all'&&!confirm('Approve every piece of the kit? Pieces with a change note keep it until you undo it.'))return
  const body=d=='all'?{id:'*',verdict:'ok'}:d=='save'?{id,verdict:'change',note:$('#kitnote').value}:{id,verdict:d=='ok'?'ok':''}
  if(d=='all'){const M=S.ekit?.marks||{};for(const p of S.ekit.pieces)if(M[p.id]?.verdict!='change')await api('ekitmark',{id:p.id,verdict:'ok'}).catch(x=>toast(x.message))}
  else try{await api('ekitmark',body)}catch(x){return toast(x.message)}
  kitOpen='';S=await api('state');drawKit(true);toast(d=='save'?'Note saved':d=='undo'?'Undone':'Approved')})

document.addEventListener('change',e=>{if(e.target.id=='f-hook')F.hook=e.target.value})

