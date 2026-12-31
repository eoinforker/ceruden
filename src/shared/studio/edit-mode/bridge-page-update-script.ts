/** Guest half of "drop the preview once the page itself changed". Shares the bridge's closure. */
export const BRIDGE_PAGE_UPDATE_SCRIPT = String.raw`
var NO_TRANSITION="*,*::before,*::after{transition:none!important}\n";
var seen="",seenAt=0;
var texts=new Map(),watched=null,watcher=null,checkTimer=0,settleBy=0;
function byId(id){
  var list=document.querySelectorAll("[data-ceruden-id]");
  for(var i=0;i<list.length;i++){if(list[i].getAttribute("data-ceruden-id")===id)return list[i];}
  return null;
}
function readStyles(css){
  var ov=document.querySelector("style["+UI_ATTR+"-overrides]"),kept=ov?ov.textContent:"";
  // Transitions would report the value they start from, so they are held off while reading.
  if(ov)ov.textContent=NO_TRANSITION+(css?kept:"");
  var out=watched.map(function(w){
    if(!w.el||!w.el.isConnected)return null;
    var cs=getComputedStyle(w.el);
    return w.props.map(function(p){return String(cs[p]);});
  });
  if(ov){ov.textContent=NO_TRANSITION+kept;void getComputedStyle(document.documentElement).color;ov.textContent=kept;}
  return out;
}
function tellSelected(){
  var s=snapOf(sel);
  seen=JSON.stringify([s.className,s.text,s.styles]);seenAt=Date.now();
  emit({type:"select",element:s});
}
// Without a preview in the way, what the page shows now is what the panel should show.
function refreshSelected(){
  if(!sel||editEl||watched||Date.now()-seenAt<400||texts.has(sel.getAttribute("data-ceruden-id")))return;
  if(document.querySelector("style["+UI_ATTR+"-overrides]"))return;
  seenAt=Date.now();
  var s=snapOf(sel);
  if(JSON.stringify([s.className,s.text,s.styles])!==seen)tellSelected();
}
function sameValue(a,b){
  if(a===b)return true;
  return /px$/.test(a)&&/px$/.test(b)&&Math.abs(parseFloat(a)-parseFloat(b))<0.6;
}
function shownText(el){return (el.textContent||"").replace(/\s+/g," ").trim();}
function stopWatch(){
  clearTimeout(checkTimer);checkTimer=0;settleBy=0;watched=null;
  if(watcher){watcher.disconnect();watcher=null;}
}
function checkPage(){
  checkTimer=0;
  if(!watched)return;
  var now=readStyles(false),changed=false,unmatched=[];
  watched.forEach(function(w,i){
    if(!now[i]){changed=true;return;}
    var held=texts.get(w.id),wrote=w.text&&!!held&&held.pageWrote;
    if(wrote||now[i].some(function(v,k){return !sameValue(v,w.base[k]);}))changed=true;
    if((w.text&&(!wrote||shownText(w.el)!==w.wantText))||now[i].some(function(v,k){return !sameValue(v,w.want[k]);}))unmatched.push(w.id);
  });
  if(!changed)return;
  // Classes and their CSS arrive separately, so a half-applied update gets a moment to finish.
  if(unmatched.length){
    if(!settleBy)settleBy=Date.now()+2000;
    if(Date.now()<settleBy){checkTimer=setTimeout(checkPage,250);return;}
  }
  stopWatch();
  emit({type:"page-updated",unmatched:unmatched});
}
function watchPage(list){
  stopWatch();
  watched=list.map(function(item){return{id:item.id,props:item.props,text:item.text,el:byId(item.id)};});
  var base=readStyles(false),want=readStyles(true);
  watched.forEach(function(w,i){w.base=base[i]||[];w.want=want[i]||[];w.wantText=w.el?shownText(w.el):"";});
  watcher=new MutationObserver(function(records){
    var ours=records.every(function(r){return isUi(r.target)||isUi(r.target.parentNode);});
    if(!ours&&!checkTimer)checkTimer=setTimeout(checkPage,200);
  });
  if(document.head)watcher.observe(document.head,{childList:true,characterData:true,subtree:true});
  watched.forEach(function(w){
    if(!w.el)return;
    watcher.observe(w.el,{attributes:true,attributeFilter:["class","style"],childList:true,characterData:true,subtree:true});
    if(w.el.parentNode)watcher.observe(w.el.parentNode,{childList:true});
  });
}
function markPageWrites(records){
  records.forEach(function(r){texts.forEach(function(held){if(held.el!==editEl&&held.el.contains(r.target))held.pageWrote=true;});});
}
var textWatcher=new MutationObserver(markPageWrites);
function writeText(el,val){
  // Records queued before this write belong to the page; the write's own must not count.
  markPageWrites(textWatcher.takeRecords());
  el.textContent=String(val);
  textWatcher.takeRecords();
}
function applyText(id,val){
  var el=byId(id);
  if(!el||el.children.length)return;
  if(!texts.has(id)||texts.get(id).el!==el)textWatcher.observe(el,{childList:true,characterData:true,subtree:true});
  texts.set(id,{el:el,pageWrote:false});
  writeText(el,val);
  sync();
}
function restoreText(id,val){
  markPageWrites(textWatcher.takeRecords());
  var held=texts.get(id),el=held?held.el:byId(id);
  texts.delete(id);
  // Words the page has written since stay; only our own preview is put back.
  if(el&&!el.children.length&&!(held&&held.pageWrote))writeText(el,val);
  sync();
}
`
