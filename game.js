/* ============================================================
   Dusk — Scramble game logic
   Navigation · modes (classic/blitz/zen) · drag & drop ·
   autosave (localStorage) · settings · history · unseen tiles
   ============================================================ */
"use strict";

/* ===================== STORE (localStorage with fallback) ===================== */
var Store={
  mem:{},
  get:function(k){try{var v=localStorage.getItem(k);return v?JSON.parse(v):null;}catch(e){return this.mem[k]||null;}},
  set:function(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){this.mem[k]=v;}},
  del:function(k){try{localStorage.removeItem(k);}catch(e){delete this.mem[k];}}
};
var K_SAVE="dusk.save.v2", K_SET="dusk.settings.v2", K_STATS="dusk.stats.v2";

/* ===================== HELPERS ===================== */
function $(id){return document.getElementById(id);}
function show(id){$(id).classList.remove("hidden");}
function hide(id){$(id).classList.add("hidden");}
var SCREENS=["hub","scrHome","modes","setup","app"];
function screen(id){SCREENS.forEach(function(s){$(s).classList.toggle("hidden",s!==id);});}
function shuffleArr(a){for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=a[i];a[i]=a[j];a[j]=t;}return a;}

/* ===================== SETTINGS ===================== */
var settings={theme:"dusk",music:"off",sfx:"on"};
function applySettings(persist){
  document.documentElement.setAttribute("data-theme",settings.theme);
  Sound.on=settings.sfx==="on";
  if(Music.cur!==settings.music)Music.start(settings.music);
  ["themeChips","musicChips","sfxChips"].forEach(function(rowId){
    var row=$(rowId);if(!row)return;
    Array.prototype.forEach.call(row.children,function(ch){
      var on=(ch.dataset.theme&&ch.dataset.theme===settings.theme)||
             (ch.dataset.music&&ch.dataset.music===settings.music)||
             (ch.dataset.sfx&&ch.dataset.sfx===settings.sfx);
      ch.classList.toggle("on",on);
    });
  });
  if(persist)Store.set(K_SET,settings);
}

/* ===================== STATS ===================== */
function getStats(){return Store.get(K_STATS)||{games:0,best:{score:0,words:"",player:""}};}
function bumpBest(score,words,player){
  var st=getStats();
  if(score>st.best.score){st.best={score:score,words:words.join(", "),player:player};Store.set(K_STATS,st);}
}
function bumpGames(){var st=getStats();st.games++;Store.set(K_STATS,st);}

/* ===================== GAME STATE ===================== */
var S=null;
var pendingMode="classic", pendingSecs=60, pendingLevel="medium";

function buildBag(){var b=[];for(var ch in DIST)for(var i=0;i<DIST[ch];i++)b.push(ch);return shuffleArr(b);}
function freshState(n0,n1,mode,secs,ai,level){
  return {v:2, mode:mode, turnSecs:secs, timeLeft:secs, ai:!!ai, aiLevel:level||"medium", aiSeat:1,
    bag:buildBag(),
    players:[{name:n0,score:0,rack:[],words:[],swaps:3},{name:n1,score:0,rack:[],words:[],swaps:3}],
    cur:0, board:emptyBoard(), tentative:[], selId:null,
    swapMode:false, swapSet:[], passStreak:0, over:false,
    pendingBlank:null, tileSeq:0, history:[], lastMove:[]};
}
function draw(n){var out=[];while(n-->0&&S.bag.length)out.push(S.bag.pop());return out;}
function fillRack(p){var got=draw(7-p.rack.length);got.forEach(function(ch){p.rack.push({id:S.tileSeq++,ch:ch});});}
function rackValue(p){return p.rack.reduce(function(s,t){return s+(t.ch==='?'?0:VALS[t.ch]);},0);}
function curP(){return S.players[S.cur];}
function isZen(){return S&&S.mode==="zen";}
function passLimit(){return S.mode==="blitz"?4:2;}

/* ===================== SAVE / LOAD ===================== */
function saveGame(){
  if(!S||S.over)return;
  var snap={v:2,mode:S.mode,turnSecs:S.turnSecs,bag:S.bag,cur:S.cur,passStreak:S.passStreak,
    tileSeq:S.tileSeq,history:S.history,lastMove:S.lastMove,
    ai:S.ai,aiLevel:S.aiLevel,aiSeat:S.aiSeat,
    players:S.players.map(function(p){return{name:p.name,score:p.score,words:p.words,rack:p.rack,swaps:p.swaps};}),
    board:S.board};
  Store.set(K_SAVE,snap);
}
function loadGame(){
  var d=Store.get(K_SAVE);
  if(!d||d.v!==2||!d.players||!d.board)return null;
  return d;
}
function resumeFromSave(){
  var d=loadGame(); if(!d){toast("No saved game found.");return;}
  S=freshState(d.players[0].name,d.players[1].name,d.mode,d.turnSecs,d.ai,d.aiLevel);
  S.aiSeat=d.aiSeat!=null?d.aiSeat:1;
  S.bag=d.bag; S.cur=d.cur; S.passStreak=d.passStreak; S.tileSeq=d.tileSeq;
  S.history=d.history||[]; S.lastMove=d.lastMove||[];
  S.players=d.players.map(function(p){return{name:p.name,score:p.score,words:p.words||[],rack:p.rack,swaps:p.swaps!=null?p.swaps:3};});
  S.board=d.board;
  enterGame();
}
function clearSave(){Store.del(K_SAVE);}
function isAITurn(){return S&&S.ai&&S.cur===S.aiSeat&&!S.over;}

/* ===================== ATMOSPHERE ===================== */
function buildAtmosphere(){
  var sh="";for(var i=0;i<40;i++)sh+='<i style="left:'+(Math.random()*100)+'%;top:'+(Math.random()*55)+'%;animation-delay:'+(Math.random()*5).toFixed(2)+'s"></i>';
  $("stars").innerHTML=sh;
  var mh="";for(var j=0;j<14;j++)mh+='<i style="left:'+(Math.random()*100)+'%;animation-duration:'+(14+Math.random()*16).toFixed(1)+'s;animation-delay:'+(Math.random()*14).toFixed(1)+'s"></i>';
  $("motes").innerHTML=mh;
}

/* ===================== LAYOUT ===================== */
var CELL=24, GAP=2, BPAD=6, RT=46;
var boardEl;
function layout(){
  var w=Math.min(document.documentElement.clientWidth,680)-20;
  CELL=Math.floor((Math.min(w,610)-2*BPAD-14*GAP)/15);
  CELL=Math.max(20,Math.min(CELL,40));
  RT=Math.min(58,Math.floor((w-20-6*8)/7));
  document.documentElement.style.setProperty("--cell",CELL+"px");
  document.documentElement.style.setProperty("--rt",RT+"px");
  boardEl.style.gridTemplateColumns="repeat(15,"+CELL+"px)";
  boardEl.style.gap=GAP+"px";
  boardEl.style.padding=BPAD+"px";
}

/* ===================== RENDER ===================== */
function rackById(id){return curP().rack.find(function(t){return t.id===id;});}
function tentAt(r,c){return S.tentative.find(function(t){return t.r===r&&t.c===c;});}
function lastHas(r,c){return S.lastMove.some(function(m){return m.r===r&&m.c===c;});}

function renderBoard(justCell){
  var h="";
  for(var r=0;r<N;r++)for(var c=0;c<N;c++){
    var pr=PREM[r][c], committed=S.board[r][c], t=tentAt(r,c);
    var cls="cell", inner="";
    if(committed){
      cls+=" has"; if(committed.blank)cls+=" blanktile";
      if(lastHas(r,c))cls+=" last";
      inner=committed.letter.toUpperCase()+'<span class="v">'+(committed.blank?0:VALS[committed.letter.toUpperCase()])+'</span>';
    }else if(t){
      cls+=" tent"; if(t.blank)cls+=" blanktile";
      inner=t.letter.toUpperCase()+'<span class="v">'+(t.blank?0:VALS[t.letter.toUpperCase()])+'</span>';
      if(justCell===r+','+c)cls+=" just";
    }else{
      if(pr==="DL")cls+=" dl";else if(pr==="TL")cls+=" tl";else if(pr==="DW")cls+=" dw";else if(pr==="TW")cls+=" tw";else if(pr==="ST")cls+=" st";
      if(pr)inner='<span class="pl">'+PLABEL[pr]+'</span>';
    }
    h+='<div class="'+cls+'" data-r="'+r+'" data-c="'+c+'">'+inner+'</div>';
  }
  boardEl.innerHTML=h;
}
function renderRack(){
  var p=curP();
  $("rack").innerHTML=p.rack.map(function(t){
    var cls="rtile"; if(t.ch==='?')cls+=" blank";
    if(!S.swapMode&&t.id===S.selId)cls+=" sel";
    if(S.swapMode&&S.swapSet.indexOf(t.id)>=0)cls+=" swapsel";
    var v=t.ch==='?'?'':'<span class="v">'+VALS[t.ch]+'</span>';
    var face=t.ch==='?'?'\u2605':t.ch;
    return '<div class="'+cls+'" data-tid="'+t.id+'">'+face+v+'</div>';
  }).join("");
}
function renderScores(){
  $("n0").textContent=S.players[0].name; $("n1").textContent=S.players[1].name;
  if(isZen()){
    $("s0").textContent=S.players[0].words.length; $("s1").textContent=S.players[1].words.length;
  }else{
    $("s0").textContent=S.players[0].score; $("s1").textContent=S.players[1].score;
  }
  $("p0").classList.toggle("active",S.cur===0&&!S.over);
  $("p1").classList.toggle("active",S.cur===1&&!S.over);
  $("bagN").textContent=S.bag.length;
  /* swap button reflects remaining swaps for the current player */
  var sw=curP()?curP().swaps:3;
  var sb=$("swapBtnLabel"); if(sb)sb.textContent="Swap "+sw;
  var sbtn=$("swapBtn"); if(sbtn)sbtn.disabled=(sw<=0)||S.bag.length<1;
}
function renderTimer(){
  if(S.mode!=="blitz")return;
  var pct=Math.max(0,Math.min(100,100*S.timeLeft/S.turnSecs));
  $("timerFill").style.width=pct+"%";
  $("timerFill").classList.toggle("low",S.timeLeft<=10);
  $("timerNum").textContent=S.timeLeft;
}
function updatePlayBtn(){
  var lbl=$("playLabel");
  var canPlay=S.tentative.length>0&&!S.swapMode;
  $("playBtn").disabled=!canPlay;
  $("recallBtn").disabled=S.tentative.length===0;
  if(canPlay&&!isZen()){
    var res=validatePlay(S.board,S.tentative.map(function(t){return{r:t.r,c:t.c,letter:t.letter,blank:t.blank};}));
    lbl.textContent=res.ok?("Play \u00b7 +"+res.score):"Play word";
  }else lbl.textContent="Play word";
}
function renderAll(justCell){renderBoard(justCell);renderRack();renderScores();updatePlayBtn();}

/* ===================== TOAST ===================== */
var toastT=null;
function toast(msg,kind){
  var el=$("toast");el.textContent=msg;el.className="show "+(kind||"");
  clearTimeout(toastT);toastT=setTimeout(function(){el.className="";},kind==="good"?3200:2400);
}

/* ===================== TILE ACTIONS ===================== */
function selectTile(id){
  if(S.swapMode){
    var i=S.swapSet.indexOf(id);
    if(i>=0)S.swapSet.splice(i,1);else S.swapSet.push(id);
    $("swapLabel").textContent=S.swapSet.length?("Trade "+S.swapSet.length+" tile"+(S.swapSet.length>1?"s":"")):("Swap \u00b7 "+curP().swaps+" left");
    renderRack();Sound.pick();return;
  }
  S.selId=(S.selId===id)?null:id;renderRack();Sound.pick();
}
function placeTileAt(id,r,c){
  if(S.board[r][c]||tentAt(r,c))return false;
  var p=curP();var idx=p.rack.findIndex(function(t){return t.id===id;});
  if(idx<0)return false;
  var tile=p.rack[idx];
  if(tile.ch==='?'){S.pendingBlank={tile:tile,r:r,c:c};openBlank();return true;}
  p.rack.splice(idx,1);
  S.tentative.push({id:tile.id,ch:tile.ch,letter:tile.ch,blank:false,r:r,c:c});
  S.selId=null;Sound.place();renderAll(r+','+c);return true;
}
function recallTent(t){
  var i=S.tentative.indexOf(t);if(i<0)return;
  S.tentative.splice(i,1);
  curP().rack.push({id:t.id,ch:t.ch});
  Sound.pick();renderAll();
}
function recallAll(){
  S.tentative.forEach(function(t){curP().rack.push({id:t.id,ch:t.ch});});
  S.tentative=[];renderAll();
}
function moveTent(t,r,c){t.r=r;t.c=c;Sound.place();renderAll(r+','+c);}

function openBlank(){
  $("blankGrid").innerHTML="ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map(function(L){return '<button data-l="'+L+'">'+L+'</button>';}).join("");
  show("blank");
}
function chooseBlank(L){
  var pb=S.pendingBlank;if(!pb)return;
  var p=curP();var idx=p.rack.findIndex(function(t){return t.id===pb.tile.id;});
  if(idx>=0)p.rack.splice(idx,1);
  S.tentative.push({id:pb.tile.id,ch:'?',letter:L,blank:true,r:pb.r,c:pb.c});
  S.pendingBlank=null;S.selId=null;hide("blank");Sound.place();renderAll(pb.r+','+pb.c);
}

/* ===================== TURN ACTIONS ===================== */
function doPlay(){
  if(S.swapMode||!S.tentative.length)return;
  var placed=S.tentative.map(function(t){return{r:t.r,c:t.c,letter:t.letter,blank:t.blank};});
  var res=validatePlay(S.board,placed);
  if(!res.ok){toast(res.reason,"bad");Sound.bad();return;}
  S.board=commitPlaced(S.board,placed);
  var p=curP();
  S.lastMove=placed.map(function(x){return{r:x.r,c:x.c};});
  if(isZen()){
    res.words.forEach(function(w){p.words.push(w);});
    S.history.push({n:p.name,t:"play",words:res.words.join(", "),score:null});
    toast(p.name+" played "+res.words.join(", ")+(res.bingo?" \u00b7 all seven!":""),"good");
  }else{
    p.score+=res.score;
    res.words.forEach(function(w){p.words.push(w);});
    S.history.push({n:p.name,t:"play",words:res.words.join(", "),score:res.score});
    bumpBest(res.score,res.words,p.name);
    toast(p.name+" +"+res.score+(res.bingo?" \u00b7 BINGO!":"")+" \u00b7 "+res.words.join(", "),"good");
  }
  S.passStreak=0;
  S.tentative=[];fillRack(p);
  Sound[res.bingo?"great":"good"]();
  renderScores();
  if(S.bag.length===0&&p.rack.length===0){finalizeOut(p);return;}
  endTurn();
}
function doPass(){
  if(S.swapMode)return;
  recallAll();
  S.passStreak++;
  S.history.push({n:curP().name,t:"pass",words:"passed",score:null});
  if(S.passStreak>=passLimit()){finalizePasses();return;}
  toast(curP().name+" passed.");
  endTurn();
}
function startSwap(){
  if(S.tentative.length){toast("Recall your tiles first.");return;}
  if(curP().swaps<=0){toast(curP().name+" has used all 3 swaps this game.");return;}
  if(S.bag.length<1){toast("The bag is empty \u2014 nothing to swap.");return;}
  S.swapMode=true;S.swapSet=[];S.selId=null;
  $("actions").classList.add("hidden");$("swapBar").classList.remove("hidden");
  $("swapLabel").textContent="Swap \u00b7 "+curP().swaps+" left";
  toast("Tap the tiles you want to trade, then confirm.");
  renderRack();
}
function cancelSwap(){S.swapMode=false;S.swapSet=[];$("swapBar").classList.add("hidden");$("actions").classList.remove("hidden");renderRack();updatePlayBtn();}
function confirmSwap(){
  if(!S.swapSet.length){toast("Tap one or more tiles to trade first.");return;}
  var p=curP();
  var n=S.swapSet.length;
  var giving=p.rack.filter(function(t){return S.swapSet.indexOf(t.id)>=0;});
  var keep=p.rack.filter(function(t){return S.swapSet.indexOf(t.id)<0;});
  /* draw replacements BEFORE returning old tiles, so you can't redraw the same ones */
  var fresh=draw(Math.min(n,S.bag.length));
  giving.forEach(function(t){S.bag.push(t.ch);});
  shuffleArr(S.bag);
  fresh.forEach(function(ch){keep.push({id:S.tileSeq++,ch:ch});});
  /* if the bag had fewer than n, top back up from the bag to keep a full rack */
  p.rack=keep; fillRack(p);
  p.swaps--;
  S.passStreak=0;
  S.history.push({n:p.name,t:"swap",words:"swapped "+n+" tile"+(n>1?"s":""),score:null});
  cancelSwap();
  Sound.pick();
  toast(p.name+" swapped "+n+" tile"+(n>1?"s":"")+" \u00b7 "+p.swaps+" swap"+(p.swaps===1?"":"s")+" left.");
  endTurn();
}
function blitzTimeout(){
  if(S.swapMode)cancelSwap();
  recallAll();
  S.passStreak++;
  S.history.push({n:curP().name,t:"timeout",words:"ran out of time",score:null});
  Sound.bad();
  if(S.passStreak>=passLimit()){finalizePasses();return;}
  toast("\u23f1 "+curP().name+" ran out of time.","bad");
  endTurn();
}

/* ===================== TURN FLOW ===================== */
var timerOn=false;
function endTurn(){
  timerOn=false;
  S.cur=1-S.cur;S.selId=null;
  saveGame();
  showHandoff();
}
function showHandoff(){
  var p=curP();
  /* AI never sees a hand-off screen — it plays on its own */
  if(isAITurn()){ runAITurn(); return; }
  var firstTurn=S.history.length===0;
  /* if the human is up but the opponent is the AI, no "pass the device" framing */
  $("hoEye").textContent=(S.ai)?"Your turn":(firstTurn?"Now playing":"Pass the device");
  $("hoName").textContent=p.name;
  $("hoScores").innerHTML=S.players.map(function(pl){
    var v=isZen()?(pl.words.length+" words"):pl.score;
    return '<div class="s"><div class="n">'+pl.name+'</div><div class="p">'+v+'</div></div>';
  }).join("");
  show("handoff");
}
function revealTurn(){
  hide("handoff");
  renderAll();
  S.timeLeft=S.turnSecs;renderTimer();
  timerOn=true;
  Sound.pick();
}

/* ===================== AI TURN ===================== */
function aiPlaceWord(placed, done){
  /* animate placing each tile from the rack with a small stagger */
  var p=curP();
  var i=0;
  function step(){
    if(i>=placed.length){done();return;}
    var pl=placed[i++];
    var idx=p.rack.findIndex(function(t){return t.ch===pl.letter||(pl.blank&&t.ch==='?');});
    if(idx<0){ // blank fallback
      idx=p.rack.findIndex(function(t){return t.ch==='?';});
    }
    if(idx>=0){
      var tile=p.rack[idx];p.rack.splice(idx,1);
      S.tentative.push({id:tile.id,ch:tile.ch,letter:pl.letter,blank:!!pl.blank,r:pl.r,c:pl.c});
      Sound.place();renderAll(pl.r+","+pl.c);
    }
    setTimeout(step,230);
  }
  step();
}
function runAITurn(){
  timerOn=false;
  show("handoff");
  $("hoEye").textContent=S.aiLevel.charAt(0).toUpperCase()+S.aiLevel.slice(1)+" opponent";
  $("hoName").textContent=curP().name+" is thinking\u2026";
  $("hoScores").innerHTML=S.players.map(function(pl){
    var v=isZen()?(pl.words.length+" words"):pl.score;
    return '<div class="s"><div class="n">'+pl.name+'</div><div class="p">'+v+'</div></div>';
  }).join("");
  $("hoReady").classList.add("hidden");
  /* defer so the "thinking" screen paints before the search blocks */
  setTimeout(function(){
    var move=null;
    try{ move=AI.chooseMove(S.board, curP().rack, S.aiLevel); }catch(e){ move=null; }
    hide("handoff");
    $("hoReady").classList.remove("hidden");
    renderAll();
    if(move){
      aiPlaceWord(move.placed, function(){
        setTimeout(doPlay, 420);
      });
    }else{
      /* no move: swap if it still has swaps and tiles remain, else pass */
      var p=curP();
      if(p.swaps>0 && S.bag.length>=1){
        var n=Math.min(p.rack.length,3,S.bag.length);
        var giving=p.rack.slice(0,n);
        var fresh=draw(n);
        giving.forEach(function(t){S.bag.push(t.ch);});
        shuffleArr(S.bag);
        p.rack=p.rack.slice(n);
        fresh.forEach(function(ch){p.rack.push({id:S.tileSeq++,ch:ch});});
        fillRack(p);
        p.swaps--;
        S.passStreak=0;
        S.history.push({n:p.name,t:"swap",words:"swapped "+n+" tile"+(n>1?"s":""),score:null});
        toast(p.name+" swapped "+n+" tile"+(n>1?"s":"")+".");
        endTurn();
      }else{
        S.passStreak++;
        S.history.push({n:curP().name,t:"pass",words:"passed",score:null});
        toast(curP().name+" passed.");
        if(S.passStreak>=passLimit()){finalizePasses();return;}
        endTurn();
      }
    }
  },550);
}
function anyOverlayOpen(){
  return ["handoff","blank","how","pause","settings","history","bag","over"].some(function(id){
    return !$(id).classList.contains("hidden");
  });
}
setInterval(function(){
  if(!S||S.over||S.mode!=="blitz"||!timerOn)return;
  if(isAITurn())return;
  if($("app").classList.contains("hidden")||anyOverlayOpen())return;
  S.timeLeft--;
  renderTimer();
  if(S.timeLeft<=5&&S.timeLeft>0)Sound.tickSoft();
  if(S.timeLeft<=0){timerOn=false;blitzTimeout();}
},1000);

/* ===================== END GAME ===================== */
function finalizeOut(outP){
  var opp=S.players[1-S.players.indexOf(outP)];
  var note;
  if(isZen()){note="Every tile found its place.";}
  else{
    var oppVal=rackValue(opp);
    outP.score+=oppVal;opp.score-=oppVal;
    note=outP.name+" emptied their rack \u2014 collecting "+oppVal+" from "+opp.name+"'s tiles.";
  }
  endGame(note);
}
function finalizePasses(){
  var note;
  if(isZen()){note="The board rests where it is.";}
  else{
    S.players.forEach(function(p){p.score-=rackValue(p);});
    note="Too many scoreless turns. Leftover tiles were subtracted.";
  }
  endGame(note);
}
function longestWord(p){return p.words.reduce(function(a,w){return w.length>a.length?w:a;},"");}
function endGame(note){
  S.over=true;timerOn=false;renderScores();clearSave();bumpGames();
  var a=S.players[0],b=S.players[1];
  if(isZen()){
    $("ovEye").textContent="Played to the last light";
    $("ovTitle").textContent="A board full of words";
    $("ovScores").innerHTML=S.players.map(function(p){
      return '<div class="s"><div class="n">'+p.name+'</div><div class="p">'+p.words.length+'</div></div>';
    }).join("");
    var la=longestWord(a),lb=longestWord(b);
    var bestLine=[];
    if(la)bestLine.push(a.name+"'s longest: "+la);
    if(lb)bestLine.push(b.name+"'s longest: "+lb);
    $("ovBest").textContent=bestLine.join(" \u00b7 ");
    $("ovBest").classList.toggle("hidden",!bestLine.length);
  }else{
    $("ovEye").textContent="The light has gone";
    $("ovTitle").textContent=a.score>b.score?(a.name+" wins"):b.score>a.score?(b.name+" wins"):"A perfect tie";
    $("ovScores").innerHTML=S.players.map(function(p){
      return '<div class="s"><div class="n">'+p.name+'</div><div class="p">'+p.score+'</div></div>';
    }).join("");
    $("ovBest").classList.add("hidden");
  }
  $("ovNote").textContent=note;
  hide("handoff");show("over");Sound.great();
}

/* ===================== OVERVIEW PANELS ===================== */
function openHistory(){
  var list=$("histList");
  if(!S.history.length){list.innerHTML='<div class="hempty">No moves yet \u2014 the board is waiting.</div>';}
  else{
    list.innerHTML=S.history.slice().reverse().map(function(h){
      var s=h.score!=null?("+"+h.score):"";
      return '<div class="hrow"><span class="hp">'+h.n+'</span><span class="hw">'+h.words+'</span><span class="hs">'+s+'</span></div>';
    }).join("");
  }
  show("history");
}
function openBag(){
  var counts={};for(var ch in DIST)counts[ch]=DIST[ch];
  for(var r=0;r<N;r++)for(var c=0;c<N;c++){
    var x=S.board[r][c];if(x)counts[x.blank?'?':x.letter.toUpperCase()]--;
  }
  S.tentative.forEach(function(t){counts[t.ch]--;});
  curP().rack.forEach(function(t){counts[t.ch]--;});
  $("bagEye").textContent="Unseen by "+curP().name;
  var keys=Object.keys(DIST);
  $("bagGrid").innerHTML=keys.map(function(k){
    var n=Math.max(0,counts[k]);
    return '<div class="bcell'+(n===0?' zero':'')+'"><div class="bl">'+(k==='?'?'\u2605':k)+'</div><div class="bn">'+n+'</div></div>';
  }).join("");
  show("bag");
}

/* ===================== DRAG & DROP ===================== */
var drag=null, clickGuard=0;
function guard(){clickGuard=Date.now();}
function cellFromPoint(x,y){
  var rect=boardEl.getBoundingClientRect();
  var px=x-rect.left-BPAD, py=y-rect.top-BPAD;
  if(px<0||py<0)return null;
  var c=Math.floor(px/(CELL+GAP)), r=Math.floor(py/(CELL+GAP));
  if(r<0||r>14||c<0||c>14)return null;
  return {r:r,c:c};
}
function dragTargetOK(r,c){
  if(S.board[r][c])return false;
  var t=tentAt(r,c);
  if(t&&!(drag.src.type==="tent"&&drag.src.t===t))return false;
  return true;
}
function beginDrag(e,src){
  if(drag)return;
  drag={src:src,x0:e.clientX,y0:e.clientY,moved:false,hl:null,
        touch:e.pointerType==="touch",face:src.face,val:src.val,el:src.el};
  window.addEventListener("pointermove",onDragMove);
  window.addEventListener("pointerup",onDragUp);
  window.addEventListener("pointercancel",onDragCancel);
}
function ghostPoint(e){return {x:e.clientX,y:e.clientY-(drag.touch?64:6)};}
function onDragMove(e){
  if(!drag)return;
  var dx=e.clientX-drag.x0, dy=e.clientY-drag.y0;
  if(!drag.moved){
    if(Math.hypot(dx,dy)<10)return;
    drag.moved=true;
    var g=$("ghost");var sz=Math.max(54,Math.round(CELL*1.7));
    g.style.width=sz+"px";g.style.height=Math.round(sz*1.12)+"px";
    g.style.fontSize=Math.round(sz*.52)+"px";
    g.innerHTML=drag.face+(drag.val!==""?'<span class="v">'+drag.val+'</span>':"");
    g.style.display="flex";
    if(drag.el)drag.el.classList.add("dragging");
  }
  var gp=ghostPoint(e);
  var g2=$("ghost");g2.style.left=gp.x+"px";g2.style.top=gp.y+"px";
  if(drag.hl){drag.hl.classList.remove("target");drag.hl=null;}
  var cell=cellFromPoint(gp.x,gp.y);
  if(cell&&dragTargetOK(cell.r,cell.c)){
    var el=boardEl.querySelector('[data-r="'+cell.r+'"][data-c="'+cell.c+'"]');
    if(el){el.classList.add("target");drag.hl=el;}
  }
}
function endDragCleanup(){
  $("ghost").style.display="none";
  if(drag&&drag.hl)drag.hl.classList.remove("target");
  if(drag&&drag.el)drag.el.classList.remove("dragging");
  window.removeEventListener("pointermove",onDragMove);
  window.removeEventListener("pointerup",onDragUp);
  window.removeEventListener("pointercancel",onDragCancel);
  drag=null;
}
function onDragUp(e){
  if(!drag)return;
  var d=drag;
  if(!d.moved){
    endDragCleanup();
    if(d.src.type==="rack")selectTile(d.src.id);
    else if(d.src.type==="tent")recallTent(d.src.t);
    guard();return;
  }
  var gp=ghostPoint(e);
  var cell=cellFromPoint(gp.x,gp.y);
  endDragCleanup();guard();
  if(cell&&dragTargetOK.call(null,cell.r,cell.c)===undefined){}
  if(cell&&S.board[cell.r][cell.c])cell=null;
  if(cell){
    var occupied=tentAt(cell.r,cell.c);
    if(occupied&&!(d.src.type==="tent"&&d.src.t===occupied))cell=null;
  }
  if(d.src.type==="rack"){
    if(cell)placeTileAt(d.src.id,cell.r,cell.c);
  }else if(d.src.type==="tent"){
    if(cell){
      if(cell.r===d.src.t.r&&cell.c===d.src.t.c){renderAll();}
      else moveTent(d.src.t,cell.r,cell.c);
    }
    else recallTent(d.src.t);
  }
}
function onDragCancel(){endDragCleanup();}

/* ===================== GAME ENTRY ===================== */
function enterGame(){
  document.body.toggleAttribute("data-zen",isZen());
  document.body.setAttribute("data-mode",S.mode);
  screen("app");layout();renderAll();renderTimer();
  showHandoff();
}
function startGame(){
  clearSave();
  if(pendingMode==="ai"){
    var me=($("in0").value.trim()||"You").slice(0,14);
    var foe=pendingLevel==="hard"?"Dusk (Hard)":pendingLevel==="easy"?"Dusk (Easy)":"Dusk";
    S=freshState(me,foe,"classic",60,true,pendingLevel);
  }else{
    var n0=($("in0").value.trim()||"Player 1").slice(0,14);
    var n1=($("in1").value.trim()||"Player 2").slice(0,14);
    S=freshState(n0,n1,pendingMode,pendingSecs,false,null);
  }
  fillRack(S.players[0]);fillRack(S.players[1]);
  enterGame();
}
function refreshScrHome(){
  var d=loadGame();
  $("resumeGame").classList.toggle("hidden",!d);
  $("resumeNote").classList.toggle("hidden",!d);
  if(d){
    var label=d.mode.charAt(0).toUpperCase()+d.mode.slice(1);
    var sc=d.mode==="zen"
      ?(d.players[0].words.length+" \u2013 "+d.players[1].words.length+" words")
      :(d.players[0].score+" \u2013 "+d.players[1].score);
    $("resumeNote").textContent=label+" \u00b7 "+d.players[0].name+" vs "+d.players[1].name+" \u00b7 "+sc;
  }
  var st=getStats();
  $("statline").classList.toggle("hidden",st.games===0);
  if(st.games>0){
    var bits="Games played <b>"+st.games+"</b>";
    if(st.best.score>0)bits+=" \u00b7 best play <b>"+st.best.words+"</b> for <b>"+st.best.score+"</b> ("+st.best.player+")";
    $("statline").innerHTML=bits;
  }
}

/* ===================== EVENTS ===================== */
function wire(){
  boardEl=$("board");
  /* hub */
  $("cardScramble").addEventListener("click",function(){Sound.ensure();refreshScrHome();screen("scrHome");});
  $("hubSettings").addEventListener("click",function(){Sound.ensure();show("settings");});
  /* scrHome */
  $("backHub").addEventListener("click",function(){screen("hub");});
  $("newGame").addEventListener("click",function(){screen("modes");});
  $("resumeGame").addEventListener("click",function(){Sound.ensure();resumeFromSave();});
  $("howFromHome").addEventListener("click",function(){show("how");});
  /* modes */
  $("backScr").addEventListener("click",function(){refreshScrHome();screen("scrHome");});
  Array.prototype.forEach.call(document.querySelectorAll(".mcard"),function(card){
    card.addEventListener("click",function(e){
      var chip=e.target.closest(".chip");
      var mode=card.dataset.mode;
      if(chip&&chip.dataset.secs){
        pendingSecs=parseInt(chip.dataset.secs,10);pendingMode="blitz";
        Array.prototype.forEach.call($("blitzChips").children,function(c){c.classList.toggle("on",c===chip);});
      }else if(chip&&chip.dataset.level){
        pendingLevel=chip.dataset.level;pendingMode="ai";
        Array.prototype.forEach.call($("aiChips").children,function(c){c.classList.toggle("on",c===chip);});
      }else{
        pendingMode=mode;
      }
      Array.prototype.forEach.call(document.querySelectorAll(".mcard"),function(m){m.classList.toggle("selon",m.dataset.mode===pendingMode);});
      Sound.pick();
      if(chip)return; /* adjusting a chip shouldn't navigate */
      if(pendingMode==="blitz")$("setupEye").textContent="Blitz \u00b7 "+pendingSecs+"s turns";
      else if(pendingMode==="ai")$("setupEye").textContent="vs Computer \u00b7 "+pendingLevel;
      else $("setupEye").textContent=pendingMode.charAt(0).toUpperCase()+pendingMode.slice(1);
      /* tailor the setup screen for solo play */
      if(pendingMode==="ai"){
        $("setupTitle").textContent="What's your name?";
        $("field1").classList.add("hidden");
        $("in0").value=$("in0").value&&$("in0").value!=="Player 1"?$("in0").value:"You";
      }else{
        $("setupTitle").textContent="Who's playing?";
        $("field1").classList.remove("hidden");
      }
      screen("setup");
    });
  });
  /* setup */
  $("backModes").addEventListener("click",function(){screen("modes");});
  $("startBtn").addEventListener("click",function(){Sound.ensure();startGame();});
  /* board & rack pointer interactions */
  $("rack").addEventListener("pointerdown",function(e){
    var el=e.target.closest("[data-tid]");if(!el)return;
    e.preventDefault();
    var id=+el.dataset.tid;
    if(S.swapMode){selectTile(id);guard();return;}
    var t=rackById(id);if(!t)return;
    beginDrag(e,{type:"rack",id:id,el:el,face:t.ch==='?'?'\u2605':t.ch,val:t.ch==='?'?'':VALS[t.ch]});
  });
  boardEl.addEventListener("pointerdown",function(e){
    var el=e.target.closest("[data-r]");if(!el)return;
    var r=+el.dataset.r,c=+el.dataset.c;
    var t=tentAt(r,c);
    if(!t)return;
    e.preventDefault();
    beginDrag(e,{type:"tent",t:t,el:el,face:t.letter.toUpperCase(),val:t.blank?'':VALS[t.letter.toUpperCase()]});
  });
  boardEl.addEventListener("click",function(e){
    if(Date.now()-clickGuard<400)return;
    var el=e.target.closest("[data-r]");if(!el)return;
    var r=+el.dataset.r,c=+el.dataset.c;
    if(S.board[r][c]||tentAt(r,c))return;
    if(S.swapMode)return;
    if(S.selId==null){toast("Tap or drag a tile from your rack.");return;}
    placeTileAt(S.selId,r,c);
  });
  /* actions */
  $("playBtn").addEventListener("click",doPlay);
  $("recallBtn").addEventListener("click",function(){recallAll();});
  $("shuffleBtn").addEventListener("click",function(){shuffleArr(curP().rack);renderRack();Sound.pick();});
  $("swapBtn").addEventListener("click",startSwap);
  $("passBtn").addEventListener("click",doPass);
  $("swapCancel").addEventListener("click",cancelSwap);
  $("swapConfirm").addEventListener("click",confirmSwap);
  /* overlays */
  $("blankGrid").addEventListener("click",function(e){var b=e.target.closest("[data-l]");if(b)chooseBlank(b.dataset.l);});
  $("blankCancel").addEventListener("click",function(){S.pendingBlank=null;hide("blank");});
  $("hoReady").addEventListener("click",revealTurn);
  $("howClose").addEventListener("click",function(){hide("how");});
  $("menuBtn").addEventListener("click",function(){show("pause");});
  $("resumeBtn").addEventListener("click",function(){hide("pause");});
  $("settingsFromPause").addEventListener("click",function(){hide("pause");show("settings");});
  $("historyBtn").addEventListener("click",function(){hide("pause");openHistory();});
  $("historyClose").addEventListener("click",function(){hide("history");});
  $("howFromPause").addEventListener("click",function(){hide("pause");show("how");});
  $("exitBtn").addEventListener("click",function(){
    if(S&&!S.over){recallAll();saveGame();}
    hide("pause");S=null;screen("hub");
  });
  $("bagBtn").addEventListener("click",openBag);
  $("bagClose").addEventListener("click",function(){hide("bag");});
  $("againBtn").addEventListener("click",function(){hide("over");screen("modes");});
  $("overHome").addEventListener("click",function(){hide("over");S=null;screen("hub");});
  /* settings */
  $("settingsClose").addEventListener("click",function(){hide("settings");});
  $("themeChips").addEventListener("click",function(e){var c=e.target.closest("[data-theme]");if(!c)return;settings.theme=c.dataset.theme;applySettings(true);Sound.pick();});
  $("musicChips").addEventListener("click",function(e){var c=e.target.closest("[data-music]");if(!c)return;Sound.ensure();settings.music=c.dataset.music;applySettings(true);});
  $("sfxChips").addEventListener("click",function(e){var c=e.target.closest("[data-sfx]");if(!c)return;settings.sfx=c.dataset.sfx;applySettings(true);if(Sound.on)Sound.pick();});
  /* persistence on leave */
  window.addEventListener("beforeunload",function(){if(S&&!S.over){recallAll();saveGame();}});
  document.addEventListener("visibilitychange",function(){if(document.hidden&&S&&!S.over){saveGame();}});
  window.addEventListener("resize",function(){if(S){layout();renderBoard();}});
}

/* ===================== BOOT ===================== */
function boot(){
  buildAtmosphere();
  DICT=new Set(window.DUSK_WORDS.split(" "));
  window.DUSK_WORDS=null;
  var saved=Store.get(K_SET);
  if(saved&&saved.theme)settings=saved;
  boardEl=$("board");
  wire();
  applySettings(false);
  hide("loading");
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot);
else boot();
