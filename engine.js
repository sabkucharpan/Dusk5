/* ============================================================
   Dusk — Scramble rules engine
   Unit-tested: placement legality, multi-word extraction,
   premium scoring, blanks, bingo. Do not edit casually.
   ============================================================ */
"use strict";

var PREM=[["TW","","","DL","","","","TW","","","","DL","","","TW"],["","DW","","","","TL","","","","TL","","","","DW",""],["","","DW","","","","DL","","DL","","","","DW","",""],["DL","","","DW","","","","DL","","","","DW","","","DL"],["","","","","DW","","","","","","DW","","","",""],["","TL","","","","TL","","","","TL","","","","TL",""],["","","DL","","","","DL","","DL","","","","DL","",""],["TW","","","DL","","","","ST","","","","DL","","","TW"],["","","DL","","","","DL","","DL","","","","DL","",""],["","TL","","","","TL","","","","TL","","","","TL",""],["","","","","DW","","","","","","DW","","","",""],["DL","","","DW","","","","DL","","","","DW","","","DL"],["","","DW","","","","DL","","DL","","","","DW","",""],["","DW","","","","TL","","","","TL","","","","DW",""],["TW","","","DL","","","","TW","","","","DL","","","TW"]];
var DIST={A:9,B:2,C:2,D:4,E:12,F:2,G:3,H:2,I:9,J:1,K:1,L:4,M:2,N:6,O:8,P:2,Q:1,R:6,S:4,T:6,U:4,V:2,W:2,X:1,Y:2,Z:1,"?":2};
var VALS={A:1,B:3,C:3,D:2,E:1,F:4,G:2,H:4,I:1,J:8,K:5,L:1,M:3,N:1,O:1,P:3,Q:10,R:1,S:1,T:1,U:1,V:4,W:4,X:8,Y:4,Z:10,"?":0};
var PLABEL={DL:"2L",TL:"3L",DW:"2W",TW:"3W",ST:"\u2605"};
var N=15;
var DICT=null; /* set by game.js after dict-data.js loads */

function emptyBoard(){return Array.from({length:N},function(){return Array(N).fill(null);});}

function runFrom(b,r,c,dr,dc){
  var r0=r,c0=c;
  while(true){var nr=r0-dr,nc=c0-dc;if(nr<0||nc<0||nr>=N||nc>=N||!b[nr][nc])break;r0=nr;c0=nc;}
  var cells=[];var rr=r0,cc=c0;
  while(rr>=0&&cc>=0&&rr<N&&cc<N&&b[rr][cc]){cells.push({r:rr,c:cc});rr+=dr;cc+=dc;}
  return cells;
}
function wordAt(b,cells,placedSet){
  var word=cells.map(function(p){return b[p.r][p.c].letter;}).join('');
  var detail=cells.map(function(p){return {r:p.r,c:p.c,letter:b[p.r][p.c].letter,blank:b[p.r][p.c].blank,isNew:placedSet.has(p.r+','+p.c)};});
  return {word:word,cells:detail};
}

/* placed: [{r,c,letter,blank}] — blank letters already chosen */
function validatePlay(board, placed){
  if(!placed.length) return {ok:false,reason:'Place at least one tile.'};
  var firstMove = board.every(function(row){return row.every(function(x){return !x;});});
  for(var i=0;i<placed.length;i++){ var p=placed[i]; if(board[p.r][p.c]) return {ok:false,reason:'A tile overlaps an existing tile.'}; }
  var b=board.map(function(row){return row.slice();});
  var placedSet=new Set();
  placed.forEach(function(p){ b[p.r][p.c]={letter:p.letter.toLowerCase(),blank:!!p.blank}; placedSet.add(p.r+','+p.c); });
  var rows=new Set(placed.map(function(p){return p.r;})), cols=new Set(placed.map(function(p){return p.c;}));
  var sameRow=rows.size===1, sameCol=cols.size===1;
  if(!sameRow && !sameCol) return {ok:false,reason:'Tiles must share one row or one column.'};
  var single=placed.length===1;
  var axis = single ? null : (sameRow?'H':'V');
  if(axis==='H'){var r=placed[0].r;var cs=placed.map(function(p){return p.c;}).sort(function(a,bb){return a-bb;});for(var c=cs[0];c<=cs[cs.length-1];c++) if(!b[r][c]) return {ok:false,reason:'Your tiles must be connected with no gaps.'};}
  if(axis==='V'){var c2=placed[0].c;var rs=placed.map(function(p){return p.r;}).sort(function(a,bb){return a-bb;});for(var r2=rs[0];r2<=rs[rs.length-1];r2++) if(!b[r2][c2]) return {ok:false,reason:'Your tiles must be connected with no gaps.'};}
  if(firstMove){
    if(!placedSet.has('7,7')) return {ok:false,reason:'The first word must cross the centre star.'};
    if(placed.length<2) return {ok:false,reason:'The first word must be at least two letters.'};
  }
  var words=[]; var seen=new Set();
  var addRun=function(cells){ if(cells.length>=2){ var key=cells.map(function(c){return c.r+','+c.c;}).join('|'); if(!seen.has(key)){seen.add(key); words.push(wordAt(b,cells,placedSet)); } } };
  if(single){
    addRun(runFrom(b,placed[0].r,placed[0].c,0,1));
    addRun(runFrom(b,placed[0].r,placed[0].c,1,0));
  }else if(axis==='H'){
    addRun(runFrom(b,placed[0].r,placed[0].c,0,1));
    placed.forEach(function(p){ addRun(runFrom(b,p.r,p.c,1,0)); });
  }else{
    addRun(runFrom(b,placed[0].r,placed[0].c,1,0));
    placed.forEach(function(p){ addRun(runFrom(b,p.r,p.c,0,1)); });
  }
  if(!words.length) return {ok:false,reason:'A play must form a word of two or more letters.'};
  if(!firstMove){
    var touches = words.some(function(w){return w.cells.some(function(c){return !c.isNew;});});
    if(!touches) return {ok:false,reason:'New words must connect to tiles already on the board.'};
  }
  var bad = words.filter(function(w){return !DICT.has(w.word.toLowerCase());}).map(function(w){return w.word.toUpperCase();});
  if(bad.length) return {ok:false,reason:'Not a word: '+Array.from(new Set(bad)).join(', ')};
  var total=0; var breakdown=[];
  words.forEach(function(w){
    var sum=0, mult=1;
    w.cells.forEach(function(cell){
      var lv=VALS[cell.letter.toUpperCase()]; if(cell.blank) lv=0;
      if(cell.isNew){
        var pr=PREM[cell.r][cell.c];
        if(pr==='DL') lv*=2; else if(pr==='TL') lv*=3;
        else if(pr==='DW'||pr==='ST') mult*=2; else if(pr==='TW') mult*=3;
      }
      sum+=lv;
    });
    var ws=sum*mult; total+=ws; breakdown.push({word:w.word.toUpperCase(),score:ws});
  });
  if(placed.length===7) total+=50;
  return {ok:true, words:words.map(function(w){return w.word.toUpperCase();}), breakdown:breakdown, bingo:placed.length===7, score:total};
}

function commitPlaced(board, placed){
  var b=board.map(function(row){return row.slice();});
  placed.forEach(function(p){ b[p.r][p.c]={letter:p.letter.toLowerCase(),blank:!!p.blank}; });
  return b;
}

/* node test hook */
if(typeof module!=="undefined"&&module.exports){module.exports={PREM:PREM,DIST:DIST,VALS:VALS,N:N,emptyBoard:emptyBoard,validatePlay:validatePlay,commitPlaced:commitPlaced,setDict:function(d){DICT=d;}};}
