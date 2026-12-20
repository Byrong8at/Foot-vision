"use strict";
const $=id=>document.getElementById(id), v=$("v"), cv=$("cv"), ctx=cv.getContext("2d"),clone=structuredClone;
const post=(type,fields={})=>parent.postMessage({isStreamlitMessage:true,type:"streamlit:"+type,...fields},location.origin);
const uid=()=>crypto.randomUUID(), clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
let raw=false,narrator=new Audio(),voiceURLs={},info,doc,S,stopId,sel=-1,tool="Sélection",pending=[],drag,hover,zoom=1,undo=[],redo=[],running=false,playing=false,voices=[],epoch=0;
const current=()=>S?.stops.find(e=>e.id===stopId),item=()=>current()?.items[sel], W=()=>cv.width,H=()=>cv.height;
const time=t=>new Date(Math.max(0,t)*1000).toISOString().slice(11,23);
function notice(s){$("toast").textContent=s}
function resize(){post("setFrameHeight",{height:Math.ceil(document.body.getBoundingClientRect().height+15)})}
new ResizeObserver(resize).observe(document.body);
const kinds=["Sélection","Bloc","Ligne","Anneaux","Halo","Passe","Appel","Espace","Polygone","Cercle","Texte","Carré","Crayon","Hors-jeu","Distance","Projecteur","Loupe","Étiquette"];
const multi=["Bloc","Ligne","Anneaux","Polygone"],singles=["Halo","Texte","Étiquette"];
const tips={"Sélection":"Déplacez un dessin ou l’un de ses sommets. Cliquez sur un joueur pour y placer un halo avec l’outil Halo.","Crayon":"Maintenez le bouton enfoncé pour dessiner.","Hors-jeu":"Cliquez sur deux points de la ligne en suivant la perspective. Repère manuel uniquement.","Carré":"Cliquez sur deux coins opposés. Ajustez les sommets pour la perspective.","Espace":"Cliquez sur deux coins opposés de la zone."};
function choose(k){pending=[];tool=k;for(let b of $("tools").children)b.classList.toggle("active",b.dataset.kind===k);
$("hint").textContent=tips[k]||(multi.includes(k)?"Placez les points, puis Entrée ou Terminer.":singles.includes(k)?"Cliquez à l’emplacement voulu.":"Cliquez au départ, puis à l’arrivée.");if(k!=="Sélection")sel=-1;refresh()}
kinds.forEach((k,i)=>{let b=document.createElement("button");b.innerHTML="<b>"+["↖","⬡","⌁","◎","◉","→","⇢","▱","⬠","○","T","□","✎","╱","↔","◍","⊕","№"][i]+"</b>"+k;b.dataset.kind=k;b.onclick=()=>choose(k);$("tools").append(b)});
for(let x of ["#42ff9c","#ff545b","#ffe343","#4ebcff","#ffffff"]){let b=document.createElement("button");b.className="swatch";b.style.background=x;b.onclick=()=>{$("color").value=x;style()};$("palette").append(b)}
function remember(){undo.push(JSON.stringify([S,stopId,sel]));if(undo.length>90)undo.shift();redo=[];notice("Modifié")}
function historyStep(a,b){if(pending.length){pending.pop();draw();return}if(!a.length)return;b.push(JSON.stringify([S,stopId,sel]));[S,stopId,sel]=JSON.parse(a.pop());if(current())v.currentTime=frame(current().t);refresh()}
function shape(kind,p){return {kind,p,color:$("color").value,width:+$("width").value,alpha:+$("alpha").value/100}}
function style(){let it=item();if(it&&!it.lock){remember();Object.assign(it,shape(it.kind,it.p))}refresh()}
for(let id of ["width","alpha","color"])$(id).onchange=style;
function map4(src,dst){
 let rows=[];
 src.forEach(([x,y],i)=>{let [a,b]=dst[i];rows.push([x,y,1,0,0,0,-a*x,-a*y,a],[0,0,0,x,y,1,-b*x,-b*y,b])});
 for(let k=0;k<8;k++){
 let best=k;for(let i=k+1;i<8;i++)if(Math.abs(rows[i][k])>Math.abs(rows[best][k]))best=i;
 [rows[best],rows[k]]=[rows[k],rows[best]];let div=rows[k][k];if(Math.abs(div)<1e-8)throw Error("Repères dégénérés");
 rows[k]=rows[k].map(a=>a/div);rows.forEach((r,i)=>{if(i!==k)rows[i]=r.map((v,j)=>v-r[k]*rows[k][j])})
 }return rows.map(r=>r[8])
}
function proj(m,[x,y]){let z=m[6]*x+m[7]*y+1;return [(m[0]*x+m[1]*y+m[2])/z,(m[3]*x+m[4]*y+m[5])/z]}
function path(c,it){
 let a=it.p,[x,y]=a[0], k=it.kind;c.beginPath();
 if(k==="Halo"){c.ellipse(x,y,44,13,0,0,Math.PI*2);return}
 if(["Cercle","Projecteur","Loupe"].includes(k)&&a[1]){c.arc(x,y,dist(a[0],a[1]),0,Math.PI*2);return}
 if(k==="Hors-jeu"&&a[1]){let dx=a[1][0]-x,dy=a[1][1]-y,m=3000/Math.max(1,Math.hypot(dx,dy));c.moveTo(x-dx*m,y-dy*m);c.lineTo(x+dx*m,y+dy*m);return}
 if(k!=="Anneaux"){c.moveTo(x,y);for(let p of a.slice(1))c.lineTo(...p);if(["Bloc","Espace","Polygone","Carré"].includes(k)&&a.length>=3)c.closePath()}
}
function label(c,s,x,y,color,size){
 c.font="bold "+size+"px Segoe UI";c.textAlign="center";c.textBaseline="middle";
 let width=Math.min(1880,c.measureText(s).width+32);x=clamp(x,width/2,1920-width/2);y=clamp(y,size,1920*H()/W()-size);
 c.fillStyle="#06131ded";c.fillRect(x-width/2,y-size*.8,width,size*1.6);c.fillStyle=color;c.fillText(s,x,y,width-14)
}
function paint(c,it,focus=false){
 if(it.hidden||!it.p.length)return;
 let a=it.p,k=it.kind,[x,y]=a[0];c.save();c.lineCap="round";c.lineJoin="round";c.strokeStyle=c.fillStyle=it.color;c.lineWidth=it.width;c.shadowColor="#000a";c.shadowBlur=3;
 path(c,it);
 if(["Bloc","Espace","Polygone","Carré"].includes(k)&&a.length>=3){c.save();c.globalAlpha*=it.alpha;c.fill();c.restore()}
 if(k==="Appel")c.setLineDash([22,15]);c.stroke();c.setLineDash([]);
 if(["Ligne","Bloc","Anneaux"].includes(k))for(let p of a){c.beginPath();c.ellipse(...p,27,9,0,0,2*Math.PI);c.stroke()}
 if(["Passe","Appel"].includes(k)&&a[1]){let [u,z]=a[1];c.save();c.translate(u,z);c.rotate(Math.atan2(z-y,u-x));c.beginPath();c.moveTo(4,0);c.lineTo(-29,-14);c.lineTo(-24,0);c.lineTo(-29,14);c.fill();c.restore()}
 if(k==="Distance"&&a[1]){
 let m=it.measure;
 let length=m?dist(...a.map(p=>proj(m,p))).toFixed(1)+" m":Math.round(dist(...a)*W()/1920)+" px";
 label(c,length,(x+a[1][0])/2,(y+a[1][1])/2-32,it.color,30)}
 if(k==="Projecteur"&&a[1]){c.beginPath();c.rect(0,0,1920,1920*H()/W());c.arc(x,y,dist(...a),0,Math.PI*2);c.fillStyle="rgba(0,6,12,.53)";c.fill("evenodd")}
 if(k==="Loupe"&&a[1]&&dist(...a)>0){
 let r=dist(...a);c.save();c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.clip();c.drawImage(v,(x-r/2)*W()/1920,(y-r/2)*W()/1920,r*W()/1920,r*W()/1920,x-r,y-r,2*r,2*r);c.restore()}
 if(k==="Étiquette")label(c,it.text||"Joueur",x,y-50,it.color,30);
 if(k==="Texte")label(c,it.text||"Texte",x,y,it.color,36);
 if(k==="Hors-jeu")label(c,"Hors-jeu indicatif · manuel",960,60,it.color,30);
 if(focus&&!it.lock){c.lineWidth=3;c.strokeStyle="#041b22";c.fillStyle="#fff";for(let p of a){c.beginPath();c.arc(...p,7,0,Math.PI*2);c.fill();c.stroke()}}
 c.restore()
}
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function points(k,a){if(a.length===2&&["Carré","Espace"].includes(k)){
 let [[x,y],[u,z]]=a;if(k==="Carré"){let n=Math.max(Math.abs(u-x),Math.abs(z-y));u=x+Math.sign(u-x||1)*n;z=y+Math.sign(z-y||1)*n}
 return [[x,y],[u,y],[u,z],[x,z]]}return a}
function level(e,elapsed){if(!e.animate)return e.items.length;let n=Math.max(1,e.items.length);return elapsed>=.75*e.duration?n:Math.min(n,1+Math.floor(elapsed/.65),1+Math.floor(elapsed*n/e.duration))}
function scene(c,e,n,caption=true,focus=false){e.items.slice(0,n).forEach((it,i)=>paint(c,it,focus&&i===sel&&tool==="Sélection"));
 if(caption&&e.comment)label(c,e.comment,960,1920*H()/W()*.89,"#54ffae",37)}
function setup(c){c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,W(),H());c.scale(W()/1920,W()/1920)}
function draw(clean=false,elapsed=Infinity){
 if(!S)return;setup(ctx);if(raw)return;
 let cur=current();
 for(let e of sorted())if(e!==cur&&e.on&&e.t>=S.a&&e.t<S.b&&e.t<=v.currentTime){
 let dt=v.currentTime-e.t;
 for(let it of e.items){let duration=lasting(e,it);if($("mode").value==="Vidéo annotée"&&(!it.after||it.after==="all")&&it.kind!=="Loupe"&&!duration)duration=e.duration;if(dt>=duration)continue;
 ctx.save();ctx.globalAlpha=it.after==="fade"?1-dt/duration:1;paint(ctx,it);ctx.restore()}}
 if(cur)scene(ctx,cur,level(cur,elapsed),true,!clean&&!running);
 if(!clean&&pending.length)paint(ctx,shape(tool==="Calibrage"?"Ligne":tool,points(tool,hover&&tool!=="Crayon"?[...pending,hover]:pending)));
}
function pos(e){let r=cv.getBoundingClientRect();return [(e.clientX-r.left)*1920/r.width,(e.clientY-r.top)*1920/r.width]}
function hit(p){
 let e=current();if(!e)return;let order=e.items.map((_,i)=>i).reverse();
 for(let i of order){let it=e.items[i];if(it.lock||it.hidden)continue;
 let j=it.p.findIndex(a=>dist(a,p)<17);if(j>=0&&i===sel&&it.p.length>1)return [i,j];
 ctx.save();ctx.setTransform(1,0,0,1,0,0);path(ctx,it);ctx.lineWidth=36;
 let ok=j>=0||ctx.isPointInStroke(...p)||(["Espace","Bloc","Carré","Cercle","Polygone","Halo"].includes(it.kind)&&ctx.isPointInPath(...p))||(it.kind==="Texte"&&Math.abs(it.p[0][1]-p[1])<32&&Math.abs(it.p[0][0]-p[0])<it.text.length*11+16);
 ctx.restore();if(ok)return [i,-1]}
}
function lasting(e,it){return it.kind==="Loupe"||it.after==="none"?0:["hold","fade"].includes(it.after)?it.seconds||1:e.keep}
function addStop(save=true){
 pause();if(save)remember();let t=clamp(Math.round(v.currentTime*info.fps)/info.fps,S.a,S.b-1/info.fps);let e={id:uid(),t,duration:5,keep:0,comment:"",on:true,animate:false,voice:"",title:"Arrêt "+(S.stops.length+1),items:[]};
 S.stops.push(e);stopId=e.id;sel=-1;v.currentTime=frame(t);refresh();return e
}
function finish(){
 if(!pending.length)return;
 let min=tool==="Calibrage"?4:singles.includes(tool)||tool==="Anneaux"?1:["Bloc","Polygone"].includes(tool)?3:2;
 if(pending.length<min){notice("Il faut "+min+" points");return}
 let it=shape(tool,points(tool,pending));if(tool==="Calibrage"){
 let w=Number(prompt("Largeur réelle du rectangle en mètres","16.5")),h=Number(prompt("Profondeur réelle en mètres","40.32"));
 if(w>0&&h>0){try{
 let field=[[0,0],[w,0],[w,h],[0,h]],cal={to:map4(pending,field),from:map4(field,pending)};remember();let e=current()||addStop(false);e.cal=cal;for(let x of e.items)if(x.kind==="Distance")x.measure=cal.to;notice("Repères enregistrés")}catch(err){notice(err.message)}}
 choose("Sélection");return}
 if(tool==="Distance"&&current()?.cal)it.measure=current().cal.to;
 if(tool==="Carré"&&current()?.cal){
 let {to,from}=current().cal,[a,b]=pending.map(x=>proj(to,x));let n=Number(prompt("Côté en mètres","5"));if(!(n>0)){pending=[];return}
 let dx=Math.sign(b[0]-a[0]||1)*n,dy=Math.sign(b[1]-a[1]||1)*n;
 it.p=[a,[a[0]+dx,a[1]],[a[0]+dx,a[1]+dy],[a[0],a[1]+dy]].map(x=>proj(from,x))}
 if(["Texte","Étiquette"].includes(tool)){it.text=prompt("Texte à afficher");if(!it.text){pending=[];return}}
 remember();let e=current()||addStop(false);e.items.push(it);pending=[];sel=e.items.length-1;refresh()
}
cv.onpointerdown=e=>{
 if(!S||e.button!==0)return;pause();let p=pos(e);hover=null;
 if(v.seeking){notice("Chargement de l’image…");return}if(tool==="Sélection"){let h=hit(p);sel=h?h[0]:-1;
 if(h){let it=item();drag={p,pts:clone(it.p),j:h[1]};$("color").value=it.color;$("width").value=it.width;$("alpha").value=Math.round(it.alpha*100);cv.setPointerCapture(e.pointerId)}refresh();return}
 pending.push(p);if(tool==="Calibrage"){if(pending.length===4)finish();else notice(pending.length+" / 4 repères")}
 else if(tool==="Crayon")cv.setPointerCapture(e.pointerId);
 else if(singles.includes(tool)||(!multi.includes(tool)&&pending.length===2))finish();
 draw()
};
cv.onpointermove=e=>{let p=pos(e);if(drag&&item()){
 if(!drag.saved){remember();drag.saved=true}
 item().p=drag.pts.map((a,i)=>drag.j===-1||i===drag.j?[a[0]+p[0]-drag.p[0],a[1]+p[1]-drag.p[1]]:a);draw()
 }else if(pending.length){hover=p;if(tool==="Crayon"&&e.buttons&&dist(p,pending.at(-1))>4)pending.push(p);draw()}};
cv.onpointerup=cv.onpointercancel=()=>{drag=null;if(tool==="Crayon"&&pending.length){if(pending.length>1)finish();else pending=[]}};
cv.ondblclick=()=>{if(tool==="Texte")return;if(tool==="Sélection"&&item()?.kind==="Texte"&&!item().lock){let text=prompt("Modifier le texte",item().text);if(text){remember();item().text=text;draw()}}else if(multi.includes(tool)){if(pending.length>1&&dist(pending.at(-1),pending.at(-2))<4)pending.pop();finish()}};

function change(op){
 let it=item(),e=current();if(!it||it.lock&&!["Verrou","Visible"].includes(op))return;
 remember();
 const cx=it.p.reduce((s,p)=>s+p[0],0)/it.p.length,cy=it.p.reduce((s,p)=>s+p[1],0)/it.p.length;
 if(op==="Suppr."){e.items.splice(sel,1);sel=-1}
 if(op==="Visible")it.hidden=!it.hidden;
 if(op==="Verrou")it.lock=!it.lock;
 if(op==="Devant"||op==="Derrière"){e.items.splice(sel,1);if(op==="Devant"){e.items.push(it);sel=e.items.length-1}else{e.items.unshift(it);sel=0}}
 if(op==="Copier"){let copy=clone(it);copy.p=it.p.map(([x,y])=>[x+38,y+38]);e.items.push(copy);sel=e.items.length-1}
 if(op==="Style")it.kind=({Bloc:"Anneaux",Anneaux:"Ligne",Ligne:"Bloc"})[it.kind]||it.kind;
 if(op==="Sommet −"&&multi.includes(it.kind)&&it.p.length>(it.kind==="Ligne"?2:3))it.p.pop();
 if(["↻ 15°","Taille +","Taille −"].includes(op)){
 let a=op==="↻ 15°"?Math.PI/12:0,m=op==="Taille +"?1.1:op==="Taille −"?.9:1;
 it.p=it.p.map(([x,y])=>[cx+m*((x-cx)*Math.cos(a)-(y-cy)*Math.sin(a)),cy+m*((y-cy)*Math.cos(a)+(x-cx)*Math.sin(a))])}
 refresh()
}
for(let op of ["Copier","Suppr.","Visible","Verrou","Devant","Derrière","↻ 15°","Taille +","Taille −","Sommet −","Style"]){let b=document.createElement("button");b.textContent=op;b.onclick=()=>change(op);$("stack").append(b)}
$("layers").onchange=()=>{sel=+$("layers").value;choose("Sélection");if(item()){$("color").value=item().color;$("width").value=item().width;$("alpha").value=Math.round(item().alpha*100);refresh()}};
const props=["title","at","duration","keep","comment","voice","on","animate"];
for(let key of props)$(key).onchange=()=>{let e=current();if(!e)return;remember();let input=$(key),value=input.value;
 if(input.type==="checkbox")value=input.checked;
 if(input.type==="number")value=clamp(+value,+input.min,+input.max||info.duration);
 if(key==="at"){e.t=clamp(value,S.a,S.b-1/info.fps);v.currentTime=frame(e.t)}else e[key]=value;refresh()};
function sorted(){return S.stops.slice().sort((x,y)=>x.t-y.t)}
function active(){return sorted().filter(e=>e.on&&e.t>=S.a&&e.t<S.b)}
function clock(){
 if(!S)return;let t=v.currentTime;$("time").textContent=time(current()?.t??t);
 $("seek").value=t;$("needle").style.left=100*t/info.duration+"%";$("play").textContent=v.paused&&!running?"▶":"Ⅱ"
}
function select(e){pause();pending=[];stopId=e.id;sel=-1;v.currentTime=frame(e.t);refresh()}
function refresh(){
 if(!S)return;
 $("keybind").value=S.key||"F";$("after").disabled=!item()||item().lock||item().kind==="Loupe";$("after").value=item()?.after||"all";$("seconds").value=item()?.seconds||1;$("seconds").classList.toggle("hide",!["hold","fade"].includes($("after").value));
 let e=current();$("empty").classList.toggle("hide",!!e);$("props").classList.toggle("hide",!e);
 $("px").textContent=$("width").value;$("pct").textContent=$("alpha").value+"%";
 $("layers").replaceChildren(new Option("Choisir un dessin",-1));
 if(e){for(let key of props){let input=$(key);if(input.type==="checkbox")input.checked=e[key];else input.value=key==="at"?e.t.toFixed(3):e[key]}
 e.items.forEach((it,i)=>$("layers").add(new Option((i+1)+" · "+it.kind+(it.hidden?" ◌":"")+(it.lock?" 🔒":""),i)))}
 $("layers").value=sel;for(let b of $("stack").children)b.disabled=!item();
 $("undo").disabled=!undo.length&&!pending.length;$("redo").disabled=!redo.length;
 $("name").value=S.name;$("a").value=S.a.toFixed(3);$("b").value=S.b.toFixed(3);$("mute").checked=S.mute;
 $("span").style.left=S.a/info.duration*100+"%";$("span").style.width=(S.b-S.a)/info.duration*100+"%";
 $("clock").textContent="Source "+time(info.duration)+"　•　Extrait "+time(S.b-S.a)+"　•　Montage "+time(active().reduce((s,e)=>s+e.duration,S.b-S.a));
 $("count").textContent="Arrêts sur image ("+S.stops.length+")";
 $("pins").replaceChildren();$("list").replaceChildren();
 sorted().forEach((a,i)=>{
 let b=document.createElement("button");b.title=a.title;b.textContent="A"+(i+1);b.style.left=clamp(a.t/info.duration*100,2,98)+"%";b.classList.toggle("active",a===e);b.onpointerdown=ev=>{ev.stopPropagation();let start=ev.clientX,move=false;b.setPointerCapture(ev.pointerId);
 b.onpointermove=x=>{if(Math.abs(x.clientX-start)>3||move){move=true;b.style.left=(rail(x)/info.duration*100)+"%"}};
 b.onpointerup=x=>{b.onpointermove=null;b.onpointerup=null;if(move){remember();a.t=clamp(rail(x),S.a,S.b-1/info.fps)}select(a)}};
 b.onclick=ev=>ev.stopPropagation();$("pins").append(b);
 let row=document.createElement("div");row.className="row"+(e===a?" focus":"");
 let title=document.createElement("span");title.className="grow";title.textContent=(a.on?"▶ ":"○ ")+(i+1)+"　"+a.title;
 row.append(title,document.createTextNode(time(a.t)+" → "+time(a.t-S.a+active().reduce((s,z)=>s+(z.t<a.t||z.t===a.t&&S.stops.indexOf(z)<S.stops.indexOf(a)?z.duration:0),0))+"　 /　 "+a.duration+" s　 /　 "+a.items.length));row.onclick=()=>select(a);$("list").append(row)});
 clock();draw();resize()
}
function frame(t){return Math.min(info.duration-.00001,(Math.round(t*info.fps)+.25)/info.fps)}
function pause(){raw=false;narrator.pause();running=false;epoch++;v.pause();clock()}
function seek(t){pause();stopId=null;sel=-1;pending=[];v.currentTime=frame(clamp(t,0,info.duration));refresh()}
function bound(k,val){remember();let dt=1/info.fps;if(k==="a")S.a=clamp(val,0,S.b-dt);else S.b=clamp(val,S.a+dt,info.duration);refresh()}
for(let k of ["a","b"])$(k).onchange=()=>bound(k,+$(k).value);
$("in").onclick=()=>bound("a",v.currentTime);$("out").onclick=()=>bound("b",v.currentTime);
$("whole").onclick=()=>{remember();S.a=0;S.b=info.duration;refresh()};
$("name").onchange=()=>{remember();S.name=$("name").value};
$("mute").onchange=()=>{S.mute=$("mute").checked;v.muted=S.mute};
let grip;
function rail(e){let r=$("rail").getBoundingClientRect();return clamp((e.clientX-r.left)/r.width*info.duration,0,info.duration)}
$("rail").onpointerdown=e=>{if(e.target.tagName==="BUTTON")return;grip=e.target.dataset.k||"seek";$("rail").setPointerCapture(e.pointerId);if(grip==="seek")seek(rail(e));else remember()};
$("rail").onpointermove=e=>{if(!grip)return;let t=rail(e);if(grip==="seek"){v.currentTime=t;clock()}else{S[grip]=grip==="a"?Math.min(t,S.b-1/info.fps):Math.max(t,S.a+1/info.fps);refresh()}};
$("rail").onpointerup=$("rail").onpointercancel=()=>grip=null;
$("seek").oninput=()=>seek(+$("seek").value);
$("cal").onclick=()=>{pause();choose("Calibrage");$("hint").textContent="Rectangle terrain · cliquez en haut à gauche, en haut à droite, en bas à droite, puis en bas à gauche."};
$("keybind").onchange=()=>{let k=$("keybind").value.toUpperCase();if(/^[A-HJ-NP-X]$/.test(k))S.key=k;refresh()};
$("after").onchange=$("seconds").onchange=()=>{if(!item()||item().lock)return;remember();item().after=$("after").value;item().seconds=clamp(+$("seconds").value,.05,60);refresh()};
$("add").onclick=()=>addStop();
$("duplicate").onclick=()=>{let e=clone(current());remember();e.id=uid();e.title+=" · copie";e.t=Math.min(S.b-1/info.fps,e.t+1);S.stops.push(e);select(e)};
$("remove").onclick=()=>{remember();S.stops=S.stops.filter(x=>x!==current());stopId=null;sel=-1;refresh()};
$("undo").onclick=()=>historyStep(undo,redo);$("redo").onclick=()=>historyStep(redo,undo);$("finish").onclick=finish;
$("prev").onclick=()=>seek(v.currentTime-1/info.fps);$("next").onclick=()=>seek(v.currentTime+1/info.fps);
$("stop").onclick=()=>seek(S.a);$("speed").onchange=()=>v.playbackRate=+$("speed").value;
$("volume").oninput=()=>v.volume=+$("volume").value;$("sound").onclick=()=>{v.muted=!v.muted;$("sound").textContent=v.muted?"×":"♫"};
$("full").onclick=()=>document.fullscreenElement?document.exitFullscreen():$("player").requestFullscreen();
function scale(z){zoom=clamp(z,1,3);$("plane").style.transform="scale("+zoom+")"}
$("plus").onclick=()=>scale(zoom+.25);$("minus").onclick=()=>scale(zoom-.25);
async function play(montage=false,original=false){
 if(!montage&&(!v.paused||running)){pause();return}
 pause();raw=original;const token=epoch;running=montage;let queue=montage?active():[];
 stopId=null;sel=-1;pending=[];
 if(montage||v.currentTime>=S.b-.01||v.currentTime<S.a)v.currentTime=S.a;
 refresh();
 async function tick(){
  if(token!==epoch)return;
  if(queue.length&&v.currentTime>=queue[0].t-.003){
    let e=queue.shift();v.pause();v.currentTime=frame(e.t);stopId=e.id;if(v.seeking)await new Promise(r=>v.addEventListener("seeked",r,{once:true}));if(token!==epoch)return;
    if(voiceURLs[e.voice]&&!S.mute){narrator.src=voiceURLs[e.voice];narrator.volume=v.volume;narrator.play().catch(()=>notice("Voix indisponible"))}
    let start=performance.now();clock();
    await new Promise(resolve=>{function hold(){let sec=(performance.now()-start)/1000;if(epoch!==token||sec>=e.duration)resolve();else{draw(true,sec);requestAnimationFrame(hold)}}hold()});
    if(token!==epoch)return;narrator.pause();stopId=null;await v.play()
  }
  if(v.currentTime>=S.b-.01||v.ended){pause();if($("loop").checked){v.currentTime=S.a;play(montage)}return}
  clock();draw(true);requestAnimationFrame(tick)
 }
 try{await v.play();tick()}catch(err){if(epoch===token)notice("Lecture impossible")}
}
$("original").onclick=()=>{pause();play(false,true)};$("play").onclick=()=>play();$("preview").onclick=()=>play(true);
v.onseeked=()=>{clock();if(!running)draw()};
$("png").onclick=()=>{draw(true);let a=document.createElement("a"),out=document.createElement("canvas");out.width=W();out.height=H();let c=out.getContext("2d");c.drawImage(v,0,0,W(),H());c.drawImage(cv,0,0);
 a.href=out.toDataURL();a.download="capture-"+v.currentTime.toFixed(3)+".png";a.click();draw()};
async function send(action){
 pause();if(pending.length){finish();if(pending.length)return}
 let layers={};let mode=$("mode").value;let focus=current()?.id;let pos=v.currentTime;
 if(action==="export"&&mode==="Arrêt seul"&&!active().some(e=>e.id===focus)){notice("Sélectionnez un arrêt actif");return}
 if(action==="export"&&mode!=="Extrait brut"){
 let out=document.createElement("canvas");out.width=W();out.height=H();let c=out.getContext("2d");
 for(let e of active()){
 if(mode==="Arrêt seul"&&e.id!==focus)continue;
 if(e.items.some(it=>it.kind==="Loupe")){
 v.currentTime=frame(e.t);if(v.seeking)await new Promise(r=>v.addEventListener("seeked",r,{once:true}))}
 e.levels=e.animate?Math.max(1,e.items.length):1;
 e.tails=[];e.items.forEach((it,i)=>{let seconds=lasting(e,it);if(mode==="Vidéo annotée"&&(!it.after||it.after==="all")&&it.kind!=="Loupe"&&!seconds)seconds=e.duration;if(!seconds||it.hidden)return;
 let key=e.id+"-keep-"+i;setup(c);paint(c,it);layers[key]=out.toDataURL();e.tails.push({key,seconds,fade:it.after==="fade"})});
 if(mode!=="Vidéo annotée")for(let j=0;j<e.levels;j++){setup(c);scene(c,e,e.animate?j+1:e.items.length);layers[e.id+"-"+j]=out.toDataURL()}
 }}
 if(v.currentTime!==pos)v.currentTime=pos;
 notice(action==="export"?"Export demandé…":"Sauvegarde…");
 post("setComponentValue",{value:{nonce:uid(),state:S,focus,action,layers,mode,height:$("quality").value},dataType:"json"})
}
$("save").onclick=()=>send("save");$("export").onclick=()=>send("export");
document.onkeydown=e=>{
 if(!S||(["INPUT","SELECT","TEXTAREA"].includes(e.target.tagName)&&e.target.type!=="range"))return;
 let key=e.key.toLowerCase(),id=key===(S.key||"F").toLowerCase()?"add":({" ":"play",arrowright:"next",arrowleft:"prev",i:"in",o:"out",enter:"finish","+":"plus","-":"minus"})[key];
 if(e.ctrlKey||e.metaKey)id=({s:"save",y:"redo",z:e.shiftKey?"redo":"undo"})[key];
 if(id){e.preventDefault();$(id).click()}else if(key==="escape"){choose("Sélection");sel=-1;refresh()}else if(key==="delete")change("Suppr.")
};
async function thumbs(){
 let t=document.createElement("video");t.muted=true;t.preload="auto";t.src=v.src;
 let out=document.createElement("canvas");out.width=144;out.height=80;
 for(let i=0;i<12;i++){
  await new Promise(res=>{t.onseeked=res;t.currentTime=(i+.5)*info.duration/12});
  out.getContext("2d").drawImage(t,0,0,144,80);let img=new Image();img.src=out.toDataURL("image/jpeg",.7);$("strip").append(img)
 }t.removeAttribute("src");t.load()
}
// The component runs below the Streamlit app, which may have a proxy prefix.
function mediaURL(raw){
 const url=new URL(raw,location.href);
 const marker=location.pathname.lastIndexOf("/component/");
 if(marker>0 && url.origin===location.origin && url.pathname.startsWith("/media/")){
  url.pathname=location.pathname.slice(0,marker)+url.pathname;
 }
 return url.href;
}
window.onmessage=e=>{
 if(e.source!==parent||e.data.type!=="streamlit:render")return;
 let args=e.data.args;voices=args.voices;voiceURLs=Object.fromEntries(Object.entries(args.voiceURLs||{}).map(([name,url])=>[name,mediaURL(url)]));
 $("voice").replaceChildren(new Option("Sans voix",""),...voices.map(n=>new Option(n.slice(11),n)));
 if(doc?.id===args.doc.id){$("voice").value=current()?.voice||"";notice(args.status||"");return}
 doc=args.doc;info=args.info;S=doc.state||{a:0,b:info.duration,name:doc.name,stops:[],mute:false};
 cv.width=info.w;cv.height=info.h;$("plane").style.aspectRatio=W()+"/"+H();$("plane").style.width="100%";
 $("spec").textContent=W()+" × "+H()+"　"+info.fps.toFixed(2)+" i/s";$("seek").max=info.duration;
 v.muted=S.mute;v.volume=.5;v.onloadedmetadata=()=>{v.currentTime=S.a;thumbs();refresh()};v.onerror=()=>notice("Erreur vidéo "+v.error?.message);
 v.src=mediaURL(args.url);choose("Sélection");resize()
};
post("componentReady",{apiVersion:1});

