;(()=>{
const db=window.GUIDES_DB;
const {items,skills,tables,bosses,cols,pics}=db, keys=Object.keys,entries=Object.entries,
names={FARMING:['wheat','Start with wheat in the Hub. Move to the Garden to unlock plots and crops. Track crop milestones separately from Farming XP. For the last ten levels, check your unique gold medals before spending them.','WHEAT THEORETICAL_HOE_WHEAT_1 MELON RANCHERS_BOOTS','Garden Jacob%27s_Farming_Contest'],
MINING:['diamond_pickaxe','Plan your tool first. Use commissions to progress through Heart of the Mountain, then compare powder costs. Pin the next upgrade or switch to a project for its entire material chain.','MITHRIL_ORE TITANIUM_DRILL_4 DIVAN_HELMET','Reforging'],
COMBAT:['diamond_sword','Kill mobs that you can defeat consistently. Rotate families for Bestiary milestones. Check the Combat requirement before starting a new Slayer tier or entering the Catacombs.','ASPECT_OF_THE_END TERMINATOR HYPERION','Bestiary Kuudra Accessories'],
FORAGING:['golden_axe','Chop trees in the Park and follow the route into the Galatea content. Track your wood collections alongside Foraging. Heart of the Forest uses its own tier progression.','TREECAPITATOR_AXE JUNGLE_AXE LOG','Heart_of_the_Forest'],
FISHING:['fishing_rod','Choose water or lava first. Check the area speed cap, then balance Fishing Speed and Sea Creature Chance. Use trophy fishing for a separate Crimson Isle goal.','ROD_OF_THE_SEA FISHING_ROD MAGMA_ROD','Sea_Creatures Trophy_Fish'],
ENCHANTING:['enchanted_book','Enchant equipment at the table. Use the Experimentation Table for repeatable daily XP. Minecraft experience levels pay for enchants and are separate from Enchanting skill XP.','EXPERIMENTATION_TABLE GRAND_EXP_BOTTLE TITANIC_EXP_BOTTLE',''],
ALCHEMY:['potion','Brew a base potion, add a compatible ingredient and collect the finished potions. Use the brewing table below to compare XP per ingredient. Measure one complete batch for the action calculator.','NETHER_STALK ENCHANTED_SUGAR_CANE ENCHANTED_FERMENTED_SPIDER_EYE','Potions'],
CARPENTRY:['crafting_table_front','Finish the Carpenter introduction in the Hub. Craft materials manually and check your XP gain before committing a large stack. Use the recipe links to work backwards from the furniture you want.','WORKBENCH ENCHANTED_DIAMOND_BLOCK ENCHANTED_HAY_BLOCK','Minions'],
RUNECRAFTING:['magma_cream','Defeat Runic mobs for runes. At the Rune Pedestal in the Hub, combine matching runes or apply one to compatible gear. Check rank restrictions before choosing your goal.','BITE_RUNE;1 AXE_FADING_BLUE_RUNE;1','Runes'],
SOCIAL:['emerald','Travel to other players’ private islands and receive visitors on yours. Check each level for island tools and cosmetics. Track only the Social XP you have earned.','ISLAND_NPC SOCIAL_DISPLAY',''],
TAMING:['bone','Equip a pet while gaining skill XP. Match its type to the activity and check the XP on the pet itself. Taming progress is separate from individual pet levels. George handles level cap upgrades.','SUPER_EGG PET_ITEM_EXP_SHARE','Pets Pet_Items'],
HUNTING:['prismarine_shard','Compare hunting, charming and fusion XP before choosing a route. A shard can be kept for fusion or consumed for attribute progress. Use the rarity table to budget the next level.','HUNTING_TOOLKIT','Attributes'],
SLAYER:['rotten_flesh','Accept a quest from Maddox or use the Batphone. Earn the required Combat XP from the correct family and defeat the boss. The planner uses completion XP, excluding temporary perks. Vampire quests use Motes in the Rift.','AATROX_BATPHONE REVENANT_FLESH WARDEN_HELMET',''],
CATACOMBS:['wither_rose','Enter through the Dungeon Hub. Choose a class, clear rooms and collect secrets before the boss. Use average Catacombs XP per finished run, including your usual score and bonuses. Class XP is tracked separately.','DUNGEON_STONE BOSS_SPIRIT_BOW NECRON_BLADE HYPERION','Dungeoneering'],
RIFT:['ender_eye','Enter through the Wizard Tower. Watch your remaining time and secure each area’s objectives before moving on. Use the checklist to plan your next visit.','RIFT_NECKLACE_INSIDE RIFT_PRISM','']},
label=k=>skills[k]?.name||({CATACOMBS:'Catacombs',SLAYER:'Slayer',RIFT:'The Rift',index:'Item library',sources:'Data & credits'}[k]||k.replaceAll('_',' ')),
view=$('v7View'),small=s=>el('div','small',s),box=(p,c='panel nine')=>p.appendChild(el('section',c)),title=(p,t)=>p.appendChild(el('h2','',t)),
real=k=>db.alias[k]||k, // ids of merged duplicates lead to the entry that was kept
mem=()=>state.atlas9??={pins:[],progress:{},done:{}}, clean=s=>String(s).replace(/[\ue000-\uf8ff]|§./g,'').trim(),
pic=(k)=>{let a=items[k],im=el('img','px9'),base=a?.m||names[k]?.[0]||k;im.alt='';im.loading='lazy';im.src=libraryIcon(LIBRARY_ICONS.id,k)||(a&&source26(a.n))||'data:image/png;base64,'+(pics[base]||pics[{skull:'player_head',dye:'lapis_lazuli',record_13:'music_disc_13',fish:'cod',wooden_slab:'oak_planks',double_plant:'sunflower',nether_stalk:'nether_wart',log:'oak_log'}[base]]||pics[base==='skull'?'ender_pearl':'book']);return im},
fold=(p,t)=>{let d=p.appendChild(el('details','fold9'));d.append(el('summary','',t));return d},
button=(p,n,f,c='')=>p.appendChild(btn(n,f,c)),field=(p,t,v,fn)=>{let l=p.appendChild(el('label','field9',t)),i=l.appendChild(el('input'));i.type='number';i.min=0;i.inputMode='decimal';i.value=v;i.oninput=()=>fn(Math.max(0,Number(i.value)||0));return i},
select=(p,t,options,v,fn)=>{let l=p.appendChild(el('label','field9',t)),s=l.appendChild(el('select'));for(let [x,n] of entries(options))s.add(new Option(n,x));s.value=v;s.onchange=()=>fn(s.value);return s},
grid=p=>box(p,'grid9'),top=p=>box(p,'row9'),norm=s=>s.toLowerCase().replace(/[^a-z0-9]/g,''),all=progression.library,index=all.map(k=>[k,norm(items[k].n),norm(k)]),
find=q=>{q=real(q);let s=norm(q);return !s?all:index.filter(([k,n,i])=>n.includes(s)||i.includes(s)).sort((a,b)=>rank(a)-rank(b)).map(a=>a[0]);function rank([k,n,i]){return k===q||n===s?0:i===s?1:n.startsWith(s)?2:3}},
tier=a=>{let e=el('small','tier9',a.tier?.replaceAll('_',' ')||a.category||'');e.style.color=({LEGENDARY:'#ffc044',EPIC:'#de90ff',RARE:'#7ebaff',UNCOMMON:'#79eb95',MYTHIC:'#ff87e0',DIVINE:'#6ff'})[a.tier]||'#ddd';return e};
// Library ids of a pet end in its rarity: SNAIL;0 is common, SNAIL;4 is legendary.
const petId=k=>/;\d$/.test(k)&&/ Pet$/.test(items[k].n)?k.slice(0,-2):null,pets={};
for(let k of keys(items).sort()){let id=petId(k);if(id){(pets[id]??=[]).push(k);items[k].tier??=RARITIES[k.at(-1)]?.toUpperCase()}}
const petNamed=Object.fromEntries(entries(pets).map(([id,a])=>[items[a[0]].n,id])),
// One entry per pet, at its first position: the pasted ID, or else the highest rarity among the ids given.
onePet=(ids,q)=>{let has=new Set(ids),seen=new Set;return ids.flatMap(k=>{let id=petId(k);if(!id)return [k];if(seen.has(id))return [];seen.add(id);return [petId(q in items?q:'')===id&&has.has(q)?q:pets[id].filter(x=>has.has(x)).pop()]})};
let route={},qtext='',category='',rarity='',limit=40;
window.atlasRoute={get:()=>route,set:r=>{route=r}}; // for js/history.js
function go(k,id=''){route={k,id:real(id)};v7Go('atlas');window.scrollTo(0,0)}
function item(p,k,count){k=real(k);let a=items[k];if(!a){let line=small((count?fmt(count)+' × ':'')+label(k));if(count)line.append(profileSync.owned(k,count));p.append(line);return}
let b=button(p,'',()=>go('item',k),'tile9');let name=el('span','',(count?fmt(count)+' × ':'')+a.n);if(count)name.append(profileSync.owned(k,count));b.append(pic(k),name,tier(a));b.title=k;if(!['MOB','NPC'].includes(a.category))b.dataset.libraryItem=k;return b}
function table(p,rows){let t=box(p,'scroll9').appendChild(el('table'));rows.forEach((r,i)=>{let tr=t.insertRow();for(let x of r)tr.append(el(i?'td':'th','',clean(x??'')))})}
function tabset(p,key){for(let [n,r] of entries(tables[key]||{})){let d=fold(p,n+'  ·  '+label(key).replace('%27',"'"));table(d,r)}}
function pinlist(p){let m=mem();m.pins=[...new Set(m.pins.map(real))];let a=m.pins.filter(k=>items[k]&&!window.pinPriority?.lists('item',k));if(a.length){let d=box(p);title(d,'Saved from the library');let g=grid(d);a.forEach(k=>item(g,k))}}
const isPinned=k=>mem().pins.map(real).includes(k);
function togglePin(k){let m=mem();m.pins=isPinned(k)?m.pins.filter(x=>real(x)!==k):[...m.pins,k];save();if(page==='home'||page==='v7'&&v7Page==='pinned')render()}
window.itemLibrary={open:k=>go('item',k),pic,tier:k=>tier(items[k]),isPinned,togglePin}; // for js/item-menu.js and js/values.js
function pin(p,k){let on=isPinned(k),b=button(p,on?'◆  Saved':'◇  Save item',()=>{togglePin(k);let next=pin(p,k);b.replaceWith(next)},on?'active':'');return b}
function search(i,out,full=false){
 let pos=-1;
 function update(){let q=i.value.trim();out.replaceChildren();pos=-1;if(full){qtext=i.value;limit=40;return catalogue(out)}if(!q)return;
 let s=norm(q);if(!s)return;for(let k of keys(names))if(norm(label(k)).includes(s)||k==='CATACOMBS'&&'dungeoneering'.includes(s))card(out,k);
 let legacy=v7Find(q),hits=onePet(find(q),real(q)),shown=hits.slice(0,6);
 legacy=legacy.filter(n=>{let id=petNamed[petOf26(n)+' Pet'];if(id&&!shown.some(k=>petId(k)===id))shown.push(pets[id].at(-1));return !id});
 for(let k of shown)item(out,k);
 let listed=new Set(shown.map(k=>norm(items[k].n)));legacy=legacy.filter(n=>!listed.has(norm(n)));
 for(let n of legacy.slice(0,8)){let b=button(out,'',()=>v7Detail(n),'tile9');b.dataset.plannerItem=n;b.append(itemIcon(n),el('span','',n),small('Mining'))}
 for(let m of mobFind(q).slice(0,4))out.append(mobCard(m,'v7-result'));
 button(out,'All matches in library · '+fmt(hits.length),()=>{qtext=q;rarity=category='';limit=40;go('index')})
 }
 i.oninput=update;i.onkeydown=e=>{let rows=out.querySelectorAll('button');if(e.key==='Escape'){i.value='';update();return}if(!rows.length)return;if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();rows[pos]?.classList.remove('focus9');pos=(pos+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length;rows[pos].classList.add('focus9');rows[pos].scrollIntoView({block:'nearest'})}if(e.key==='Enter'||!full&&e.key==='Tab'&&!e.shiftKey){e.preventDefault();rows[Math.max(pos,0)].click()}}
}
function catalogue(out){let ids=onePet(find(qtext).filter(k=>(!category||items[k].category===category)&&(!rarity||items[k].tier===rarity)),real(qtext.trim()));out.replaceChildren(small(fmt(ids.length)+' results · names and internal IDs'));let g=grid(out);ids.slice(0,limit).forEach(k=>item(g,k));if(limit<ids.length)button(out,'Show 40 more',()=>{limit+=40;catalogue(out)})}
function library(){let p=box(view),i=p.appendChild(el('input','search'));i.placeholder='Find an item or paste its ID';i.value=qtext;let filters=top(p),out=box(p,'results9');for(let x of ['category','tier'])select(filters,x==='tier'?'Rarity':'Type',{'':'All',...Object.fromEntries([...new Set(all.map(k=>items[k][x]).filter(Boolean))].sort((a,b)=>x==='tier'?progression.rarityRank(a)-progression.rarityRank(b):a.localeCompare(b)).map(v=>[v,label(v)]))},x==='tier'?rarity:category,v=>{if(x==='tier')rarity=v;else category=v;limit=40;catalogue(out)});search(i,out,true);catalogue(out)}
function pretty(v){if(v===null)return '—';if(typeof v==='number')return fmt(v);if(typeof v!=='object')return clean(v).replaceAll('_',' ');return Array.isArray(v)?v.map(pretty).join(' · '):entries(v).map(([k,x])=>label(k)+' → '+pretty(x)).join('  /  ')}
function detail(k,banner){let a=items[k],layout=view.appendChild(el('div','info-page')),p=box(layout),main=layout.appendChild(el('div'));title(p,'Details');banner.append(tier(a));pin(banner,k);p.append(small('ID · '+k));if(!['MOB','NPC'].includes(a.category))p.append(profileSync.owned(k));
 if(k.endsWith('_NPC')&&!a.offers&&!a.l.length)p.append(small('No shop offers are listed for this NPC.'));if(a.category)p.append(small(label(a.category)));if(a.l.length)p.append(el('p','lore9',a.l.join('\n')));if(a.hint)p.append(small(a.hint));
 let same=pets[petId(k)]||[],plan=[a.n,a.n+' — '+label(a.tier||'').toLowerCase().replace(/^./,x=>x.toUpperCase())].find(n=>D[n]);
 if(plan)button(p,'Mining planner  →  '+plan,()=>{state.selected=plan;page='recipe';render()});
 else if(v7All().includes(a.n))button(p,'Planner details  →  '+a.n,()=>v7Detail(a.n));
 if(same.length>1){let r=box(main);title(r,'Rarities');let g=grid(r);for(let x of same){let b=item(g,x);if(x===k){b.classList.add('active');b.setAttribute('aria-current','true')}}}
 for(let [key,v] of entries(a))if(!['tier','category','l','n','hint','m','routes','use','offers','loot'].includes(key)&&pretty(v)){let d=fold(p,label(key).replace(/^./,x=>x.toUpperCase()));if(typeof v==='object'&&!Array.isArray(v))table(d,entries(v).map(([n,x])=>[label(n),pretty(x)]).map((r,i)=>r).reduce((a,r)=>[...a,r],[['Property','Value']]));else d.append(el('p','',pretty(v)))}
 if(a.offers){let c=box(main);title(c,'Shop inventory');c.append(small('Select an item for prices and ingredients.'));let g=grid(c);for(let id of new Set(a.offers))item(g,id)}
 if(a.loot){let c=box(main);title(c,'Recorded drops');for(let [id,ch] of a.loot){let line=top(c);item(line,id);if(ch)line.append(small(ch))}}
 if(['MOB','NPC'].includes(a.category)&&!a.routes){if(!main.children.length)main.remove();return}
 let r=box(main),how=window.RIFT_OBTAINING[k];title(r,'How to obtain');if(how)r.append(el('p','obtain9',how));else if(!a.routes?.length)r.append(small('No structured recipe, shop or drop is recorded for this ID. Check the item notes above.'));
 for(let [type,x,y,z,extra] of a.routes||[]){let c=box(r,'route9');
 if(type==='Drop'){c.append(el('b','',x),small([y||'Chance unknown',z>1?'× '+z:'',pretty(extra||[])].filter(Boolean).join(' · ')));continue}
 let craft=type==='crafting',shop=type==='Shop',kat=type==='Kat';c.append(el('b','',shop?x+' · × '+z:kat?'Kat · '+fmt(x)+' coins':(craft?'Crafting table':'Forge')+' · × '+x));if(!shop&&z)c.append(small(fmt(z/3600)+' h · base time'));
 let split=box(c,craft?'split9':'');if(craft){let slots=box(split,'slots9');for(let pair of y){let s=button(slots,'',()=>pair&&items[pair[0]]&&go('item',pair[0]));if(!pair){s.disabled=true;continue}let [id,qty]=pair;s.title=items[id]?.n||id;s.setAttribute('aria-label',s.title+' × '+qty);s.append(pic(id),el('b','',qty));s.dataset.libraryItem=id;if(id.startsWith('ENCHANTED_'))s.className='shine9'}}
 let g=grid(split),tot=new Map;for(let [id,num] of y.filter(Boolean))tot.set(id,(tot.get(id)||0)+num);tot.forEach((n,id)=>item(g,id,n))}
 if(a.use){let c=box(main);title(c,'Used in');let g=grid(c);for(let id of progression.sortBy(a.use,id=>[progression.libraryPlace.get(real(id))??Infinity]))item(g,id)}
}
function card(p,k){let b=button(p,'',()=>go(k),'tile9 skill9'),sub=el('span'),v=mem().progress[k];b.append(pic(k),sub,el('b','','›'));sub.append(el('strong','',label(k)),small(skills[k]?'Level '+(v?.lv||0)+' / '+skills[k].maxLevel:k==='SLAYER'?'6 bosses':k==='RIFT'?'9 areas':'Dungeoneering'));return b}
function check(p,id,t,note=''){let l=p.appendChild(el('label','check9')),b=l.appendChild(el('input'));b.type='checkbox';b.checked=!!mem().done[id];b.onchange=()=>{mem().done[id]=b.checked;save()};let x=l.appendChild(el('span','',t));if(note)x.append(small(note))}
// All Catacombs XP so far on the way to the last level. Classes are left out: they have XP of their own.
function catacombsTotal(p,xp){
 title(p,'Total Catacombs XP');let out=box(p,'summary9');
 return ()=>{let {lv=0,partial=0,total=0}=mem().progress.Catacombs||{},max=xp.length-1,all=xp[max],
 now=lv>=max?Math.max(all,total):Math.min(xp[lv]+partial,xp[lv+1]-1),bar=el('progress');bar.max=all;bar.value=now;bar.setAttribute('aria-label','Total Catacombs XP');
 out.replaceChildren(el('b','',fmt(now)+' / '+fmt(all)+' XP'),small('Level '+lv+' / '+max+' · '+(now<all?(Math.floor(now/all*1000)/10)+'% · '+fmt(all-now)+' XP to level '+max:now>all?fmt(now-all)+' XP past level '+max:'Complete')),bar)}
}
function planner(k){
 let totalBox=k==='CATACOMBS'&&box(view),p=box(view),sl=k==='SLAYER',ca=k==='CATACOMBS',spec=skills[k],id=k;title(p,sl?'Quest planner':ca?'Dungeon XP':'Level planner');
 if(sl||ca){let choices=sl?keys(bosses):['Catacombs','Healer','Mage','Berserk','Archer','Tank'];id=mem()[k]||choices[0];select(p,sl?'Boss':'Track',Object.fromEntries(choices.map(n=>[n,label(n)])),id,v=>{mem()[k]=v;save();render()})}
 let xp=sl?bosses[id][0]:ca?db.cata.map((n,i,a)=>a.slice(0,i+1).reduce((x,y)=>x+y,0)):spec.levels.map(l=>l.totalExpRequired);
 xp=[0,...xp];let max=xp.length-1,st=mem().progress[id]??={lv:0,partial:0,goal:max,rate:0,stage:0},g=grid(p),drawTotal=ca&&catacombsTotal(totalBox,xp);
 let lv=field(g,'Current level',st.lv,n=>{st.lv=Math.min(max,Math.floor(n));calc()}),part=field(g,'XP into level',st.partial,n=>{st.partial=n;calc()}),target=field(g,'Target level',st.goal,n=>{st.goal=Math.min(max,Math.floor(n));calc()});lv.max=target.max=max;
 if(sl)select(g,'Boss tier',Object.fromEntries(bosses[id][1].map((x,i)=>[i,'Tier '+(i+1)+' · '+fmt(x)+' XP'])),st.stage,x=>{st.stage=Number(x);calc()});
 else field(g,ca?'XP per run':'XP per action',st.rate,n=>{st.rate=n;calc()});
 let out=box(p,'summary9');function calc(){if(ca)drawTotal();
 let need=Math.max(0,xp[st.goal]-xp[st.lv]-st.partial),per=sl?bosses[id][1][st.stage]:st.rate;
 out.replaceChildren();if(!lv.validity.valid||!target.validity.valid||st.partial>=(xp[st.lv+1]-xp[st.lv])||st.lv===max&&st.partial>0){out.append(small('Check the level and XP. Enter only the XP gained since reaching your current level.'));return}
 let bar=el('progress');bar.max=xp[st.goal]||1;bar.value=need?xp[st.goal]-need:bar.max;out.append(el('b','',fmt(need)+' XP left'),small('Target · '+fmt(xp[st.goal])+' total XP'+(per?'   /   '+fmt(Math.ceil(need/per))+(sl?' bosses':ca?' runs':' actions'):'')),bar);
 if(sl){let r=tables[id]['Quest requirements'].find(r=>r.includes(['Tier I','Tier II','Tier III','Tier IV','Tier V'][st.stage])||r[0]===['I','II','III','IV','V'][st.stage]);let price=r?.find(s=>/Coins|Motes/.test(s));if(price)out.append(small('Base quest cost · '+fmt(Math.ceil(need/per)*parseInt(price.replaceAll(',','')))+' '+price.split(' ').pop()))}
 save()
 }calc();
 let d=fold(p,'All '+max+' levels · XP & unlocks');table(d,[['Level','Step XP','Total XP',...(spec?['Rewards']:[])],...xp.slice(1).map((x,i)=>[i+1,fmt(x-xp[i]),fmt(x),...(spec?[spec.levels[i].unlocks.join(' · ')]:[])])]);
 if(sl){let s=box(view);title(s,label(id));s.append(small('Quest stats and base drops by tier. The two Tier V spider rows describe successive phases of one quest.'));tabset(s,id)}
 if(ca){let s=box(view);title(s,'Floor clears');for(let mode of ['Normal','Master']){let d=fold(s,mode+' mode');for(let i=mode==='Master'?1:0;i<=7;i++){let f=i?(mode==='Normal'?'F':'M')+i:'Entrance';check(d,'floor'+f,f+' · '+['Watcher','Bonzo','Scarf','Professor','Thorn','Livid','Sadan',mode==='Master'?'Wither King':'Wither Lords'][i])}}}
}
function collection(k){if(!cols[k])return;let p=box(view);title(p,'Collections');for(let [id,a] of entries(cols[k].items)){let d=fold(p,a.name+' · '+a.maxTiers+' tiers');let o=small(''),key='collection'+id;function upd(n){mem().done[key]=n;let x=a.tiers.find(t=>t.amountRequired>n);o.textContent=x?fmt(x.amountRequired-n)+' to tier '+x.tier+'  ·  '+x.unlocks.join(' · '):'Collection complete';save()}field(d,'Collected',mem().done[key]||0,upd);d.append(o);d.ontoggle=()=>{if(d.open)upd(mem().done[key]||0)};table(d,[['Tier','Total','Unlocks'],...a.tiers.map(t=>[t.tier,fmt(t.amountRequired),t.unlocks.join(' · ')])])}}
function shards(){let p=box(view);title(p,'Attribute shards');let a=progression.sortBy(db.shards.attributes.filter(a=>db.shards.attribute_levelling[a.rarity]),a=>[progression.rarityRank(a.rarity),a.shardId]),d=box(p,'results9');function update(i){let x=a[i],cost=db.shards.attribute_levelling[x.rarity];d.replaceChildren(small(x.abilityName+' · '+x.alignment+' · '+x.rarity));item(d,x.internalName);let key='shard'+x.shardId,out=small('');function total(n){mem().done[key]=n;out.textContent=fmt(Math.max(0,cost.reduce((a,b)=>a+b)-n))+' shards still needed for level 10';save()}field(d,'Already consumed',mem().done[key]||0,total);d.append(out);total(mem().done[key]||0)}
 let s=select(p,'Choose shard',Object.fromEntries(a.map((x,i)=>[i,x.displayName+' · '+x.abilityName])),mem().shard||0,i=>{mem().shard=i;update(i)});p.append(d);update(s.value)}
function skill(k){
 let [,,ids,related]=names[k],p=box(view);
 if(k==='MINING'){p.before(quick);title(p,'Recipes');let g=grid(p);for(let cat of ['Drill Parts','Gear','Tools','Mining Pets','Planning']){let d=fold(p,cat);for(let [n,v] of entries(D))if(v.cat===cat){let b=button(d,'',()=>{state.selected=n;page='recipe';render();scrollTo(0,0)},'tile9');b.dataset.plannerItem=n;b.append(itemIcon(n),el('span','',n))}}}
 if(k==='COMBAT'){title(p,'Bosses & dungeons');let g=grid(p);card(g,'SLAYER');card(g,'CATACOMBS')}
 if(k==='HUNTING'){button(p,'Mining attributes →',()=>v7Go('hunting'));shards()}
 if(k==='RIFT'){title(p,'Checklist');for(let [area,tasks] of entries(db.rift)){let d=fold(p,label(area));for(let a of tasks)check(d,'rift'+a.id,a.name,a.description)}}else planner(k);if(!p.children.length)p.remove();
 let s=box(view);title(s,'Field guide');let g=grid(s);for(let id of ids.split(' '))if(items[id])item(g,id);
 for(let n of [label(k),...related.split(' ')])tabset(s,n);collection(k)
}
function credits(){let p=box(view);title(p,'Offline snapshot');p.append(el('p','',fmt(db.apiCount)+' Hypixel item records combined with NEU variants, mobs, NPCs and other IDs. Some items have no source data. XP calculations use base values. Pet templates show variable stats where no fixed value exists.'),small('Hypixel resources · items, skills, collections, election · '+new Date(db.date).toLocaleDateString()),small('NotEnoughUpdates-REPO · MIT · see included license. Minecraft base icons via PrismarineJS. Independent fan project.'),small('Adapted data © Hypixel SkyBlock Wiki contributors, CC BY-SA 4.0. Tables have been shortened and reformatted. See SOURCES.txt for URLs and license.'));for(let k of keys(tables)){let d=fold(p,label(k));tabset(d,k)}}
const old=v7Render;v7Render=function(){if(v7Page==='pinned'){old();pinlist(view);return}if(v7Page!=='atlas')return old();
 v7Counters=[];view.replaceChildren();let {k,id}=route,h=box(view,'banner9'),t=el('div');h.append(pic(k==='item'?id:names[k]?k:'book'),t);t.append(el('div','eyebrow',k==='item'?'Item library':names[k]?'Skills & progression':'Library'),el('h1','',k==='item'?items[id].n:label(k)));if(names[k])t.append(el('p','',names[k][1]));
 if(k==='item')detail(id,h);else if(k==='index')library();else if(k==='sources')credits();else skill(k)};
let quick=$('v713Quick'),park=el('div');park.hidden=true;document.body.append(park);park.append(quick);
const oldRender=render;render=function(){if(quick.parentNode!==park)park.append(quick);oldRender();if(page==='home')dashboard();for(let x of document.querySelectorAll('#skills9 [data-skill]'))x.classList.toggle('active',page==='v7'&&x.dataset.skill===(v7Page!=='atlas'?v7Page:route.k==='item'?'index':route.k))};
let side=$('sidebar'),home=$('homeView'),nav9=el('div');nav9.id='skills9';$('homeNav').after(nav9);
function navbutton(k,n,img,f){let b=button(nav9,'',f||(()=>go(k)),'side9');b.dataset.skill=k;b.append(pic(img||k),el('span','',n||label(k)));return b}
const group=t=>nav9.append(el('div','eyebrow',t)),fill=(b,img,n)=>{b.replaceChildren(pic(img),el('span','',n));return b};
navbutton('index','Item library','book');navbutton('calendar','Event calendar','clock_00',()=>v7Go('calendar'));navbutton('pinned','Pinned','map',()=>v7Go('pinned'));navbutton('player','Player inspector','spyglass',()=>v7Go('player'));navbutton('museum','Museum','gold_block',()=>v7Go('museum'));navbutton('kat','Kat pet care','KAT_FLOWER',()=>v7Go('kat'));navbutton('values','Item value tracker','gold_ingot',()=>v7Go('values'));
group('Mining tools');
let recipes=el('details');recipes.id='recipes9';fill(recipes.appendChild(el('summary','side9')),'crafting_table_front','Recipes');recipes.append($('search'),$('nav'),$('navCount'));
nav9.append($('hotmNav'),$('nucleusNav'),$('trailsMenu'),recipes);
group('Skills');for(let k of keys(names))if(skills[k])navbutton(k);
group('Bosses & areas');for(let k of keys(names))if(!skills[k])navbutton(k);
group('About');navbutton('sources','Data & credits','book');
fill($('homeNav'),'grass_block_side','Overview');$('homeNav').classList.add('side9');
let banner=el('header','sky9');banner.innerHTML='<h1>Overview</h1><p>Your skills, pinned recipes and tasks in one place.</p>';home.prepend(banner);
v7Q.placeholder='Search items, skills, mobs, trails or IDs…';search(v7Q,v7Matches);
// A picked result opens its page, so the list under the search box is done.
v7Matches.addEventListener('click',e=>{if(!e.target.closest('button'))return;v7Q.value='';v7Matches.replaceChildren();document.activeElement.blur()});
let left=$('homeMain'),directory=box(left),pins=box(left,'');left.prepend(directory);title(directory,'Skills & progression');let cards=grid(directory);
const todo=box($('homeSide'));$('homeSide').prepend(todo);todo.id='todo9';let heading=top(todo);title(heading,'To-do list');let counter=heading.appendChild(small('')),form=todo.appendChild(el('form','taskform9')),input=form.appendChild(el('input','search'));input.placeholder='Add a task…';input.maxLength=280;input.setAttribute('aria-label','New task');let plus=form.appendChild(el('button','','+'));plus.type='submit';plus.title='Add task';plus.setAttribute('aria-label','Add task');let list=box(todo,'list9');list.setAttribute('aria-label','Tasks');let hint=todo.appendChild(small('Drag the grip to reorder. With a keyboard, use ↑ or ↓ on the grip.'));
form.onsubmit=e=>{e.preventDefault();let text=input.value.trim();if(!text)return;mem().tasks.push({text,done:false});input.value='';save();tasks();input.focus()};
function tasks(){
 let a=mem().tasks??=[];list.replaceChildren();let count=()=>counter.textContent=a.filter(x=>x.done).length+' / '+a.length+' done';count();hint.hidden=a.length<2;
 for(let [i,t] of a.entries()){
 let row=box(list,'task9'),grip=button(row,'⠿',()=>{},'grip9');grip.setAttribute('aria-label','Move '+t.text);
 let l=row.appendChild(el('label')),chk=l.appendChild(el('input'));chk.type='checkbox';chk.checked=t.done;chk.onchange=()=>{t.done=chk.checked;count();save()};l.append(el('span','',t.text));let del=button(row,'×',()=>{a.splice(i,1);save();tasks();let undo=button(todo,'Undo removal',()=>{a.splice(i,0,t);save();tasks();undo.remove()});setTimeout(()=>undo.remove(),7000)});del.setAttribute('aria-label','Delete '+t.text);
 grip.onkeydown=e=>{if(!['ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();let j=Math.max(0,Math.min(a.length-1,i+(e.key==='ArrowUp'?-1:1)));a.splice(i,1);a.splice(j,0,t);save();tasks();list.children[j].firstChild.focus()};
 grip.onpointerdown=e=>{if(e.button!==0||a.length<2)return;e.preventDefault();grip.setPointerCapture(e.pointerId);row.classList.add('moving9');let offset=e.clientY-row.getBoundingClientRect().top,y=e.clientY,frame;
 function move(){let r=list.getBoundingClientRect();if(y<84||y>innerHeight-65){let dist=y<84?-9:9;if(list.scrollHeight>list.clientHeight)list.scrollTop+=dist;else plannerHistory.scroller().scrollBy(0,dist)}else if(y<r.top+28)list.scrollTop-=8;else if(y>r.bottom-28)list.scrollTop+=8;
 row.style.transform='translateY('+(y-offset-row.offsetTop-list.getBoundingClientRect().top+list.scrollTop)+'px)';
 let centre=y-offset+row.offsetHeight/2;for(let other of list.children){if(other===row)continue;let b=other.getBoundingClientRect(),up=other.offsetTop<row.offsetTop;if(up&&centre<b.top+b.height/2||!up&&centre>b.top+b.height/2){if(up)list.insertBefore(other,row.nextSibling);else list.insertBefore(other,row);break}}
 frame=requestAnimationFrame(move)}
 grip.onpointermove=e=>{y=e.clientY};grip.onlostpointercapture=()=>{cancelAnimationFrame(frame);let j=[...list.children].indexOf(row);a.splice(i,1);a.splice(j,0,t);save();tasks()};move()}
 }}
function dashboard(){tasks();cards.replaceChildren();keys(names).forEach(k=>card(cards,k));pins.replaceChildren();pinlist(pins)}
if(!mayorData||mayorData.lastUpdated<db.election.lastUpdated){mayorData=db.election;mayorSource='Included snapshot · refresh online'}
{let panel=$('mayorPanel'),notes=panel.querySelectorAll(':scope>p:not(#mayorStatus)'),d=fold(panel,'Next election & candidates');d.append($('mayorNext'),$('v7Term'),...notes);panel.querySelector('h3').remove()}
let show=showMayor;showMayor=function(){show();if(matchMedia('(max-width:1050px)').matches)for(let c of $('mayorCurrent').children){let perks=[...c.querySelectorAll('.mayor-perk')];if(perks.length){let d=fold(c,'Perks · '+perks.length);d.append(...perks)}}if(mayorData&&Date.now()-mayorData.lastUpdated>600000){for(let x of $('mayorCurrent').querySelectorAll('.eyebrow'))x.textContent=x.textContent.replace(/Active/i,'Snapshot');$('mayorStatus').textContent='Snapshot · '+new Date(mayorData.lastUpdated).toLocaleString()+' · '+(mayorBusy?'Refreshing…':'May be outdated')}};render();
})();
