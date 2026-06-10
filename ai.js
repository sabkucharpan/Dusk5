/* ============================================================
   Dusk — Scramble AI opponent
   Generates legal moves by trying anchor squares + rack
   permutations, validates with the real engine, then picks
   a move by difficulty. Time-boxed so it never hangs the UI.
   ============================================================ */
"use strict";

var AI=(function(){

  /* group dictionary words by length once, for quick candidate lookup */
  var byLen=null, maxDictLen=15;
  function indexDict(){
    if(byLen)return;
    byLen={};
    DICT.forEach(function(w){
      var L=w.length;
      if(L<2||L>maxDictLen)return;
      (byLen[L]||(byLen[L]=[])).push(w);
    });
  }

  function letterCount(rackChars){
    var m={blank:0};
    rackChars.forEach(function(ch){ if(ch==='?')m.blank++; else m[ch]=(m[ch]||0)+1; });
    return m;
  }
  /* can `word` (lowercase) be formed using available counts + board-fixed letters?
     fixed: map of index->letter already on board for this line slot. */
  function canForm(word, avail){
    var need={}, blanksNeeded=0;
    for(var i=0;i<word.length;i++){var ch=word[i].toUpperCase();need[ch]=(need[ch]||0)+1;}
    for(var ch in need){
      var have=avail[ch]||0;
      if(need[ch]>have){ blanksNeeded+=need[ch]-have; }
    }
    return blanksNeeded<=(avail.blank||0);
  }

  /* Collect anchor squares: empty cells adjacent to an existing tile.
     First move => only centre. */
  function anchors(board){
    var firstMove=board.every(function(row){return row.every(function(x){return !x;});});
    if(firstMove)return [{r:7,c:7,first:true}];
    var out=[];
    for(var r=0;r<15;r++)for(var c=0;c<15;c++){
      if(board[r][c])continue;
      var adj=(r>0&&board[r-1][c])||(r<14&&board[r+1][c])||(c>0&&board[r][c-1])||(c<14&&board[r][c+1]);
      if(adj)out.push({r:r,c:c,first:false});
    }
    return out;
  }

  /* Try to lay `word` along a line so that it covers (ar,ac) and fits the board.
     dir: 'H' or 'V'. offset = index in word that sits on the anchor.
     Returns placed[] (only new tiles) or null. */
  function tryLay(board, word, ar, ac, dir, offset, avail){
    var placed=[], dr=(dir==='V')?1:0, dc=(dir==='H')?1:0;
    var sr=ar-dr*offset, sc=ac-dc*offset;
    if(sr<0||sc<0)return null;
    var er=sr+dr*(word.length-1), ec=sc+dc*(word.length-1);
    if(er>14||ec>14)return null;
    /* cell just before and after must be empty/edge (so we don't truncate a longer word) */
    var br=sr-dr, bc=sc-dc; if(br>=0&&bc>=0&&board[br][bc])return null;
    var fr=er+dr, fc=ec+dc; if(fr<=14&&fc<=14&&fr>=0&&fc>=0&&board[fr][fc])return null;
    var rem={}; for(var k in avail)rem[k]=avail[k];
    var touchedExisting=false, usedNew=0;
    for(var i=0;i<word.length;i++){
      var r=sr+dr*i, c=sc+dc*i, L=word[i].toUpperCase();
      var cell=board[r][c];
      if(cell){
        if(cell.letter.toUpperCase()!==L)return null;
        touchedExisting=true;
      }else{
        if((rem[L]||0)>0){rem[L]--;placed.push({r:r,c:c,letter:L,blank:false});}
        else if((rem.blank||0)>0){rem.blank--;placed.push({r:r,c:c,letter:L,blank:true});}
        else return null;
        usedNew++;
      }
    }
    if(usedNew===0)return null;
    return placed;
  }

  /* Main search. order: 'long' (hard) | 'short' (easy) | 'mid' (medium). */
  function findMoves(board, rack, budgetMs, maxResults, order){
    indexDict();
    var avail=letterCount(rack.map(function(t){return t.ch;}));
    var anchorList=anchors(board);
    var results=[], t0=Date.now(), seen={};
    var ceiling=budgetMs+700; /* absolute safety stop */
    var lengths=[];
    if(order==="short"){ for(var L=2;L<=maxDictLen;L++)lengths.push(L); }
    else if(order==="mid"){ [5,4,6,3,7,2,8,9,10,11,12,13,14,15].forEach(function(x){if(x<=maxDictLen)lengths.push(x);}); }
    else { for(var L2=maxDictLen;L2>=2;L2--)lengths.push(L2); }
    for(var i=anchorList.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var tmp=anchorList[i];anchorList[i]=anchorList[j];anchorList[j]=tmp;}

    outer:
    for(var li=0;li<lengths.length;li++){
      var wl=lengths[li];
      var cands=byLen[wl]; if(!cands)continue;
      for(var wi=0;wi<cands.length;wi++){
        if((wi&255)===0){
          var el=Date.now()-t0;
          if(el>ceiling)break outer;
          if(el>budgetMs && results.length>=6)break outer;
        }
        var word=cands[wi];
        if(!canForm(word,avail))continue;
        for(var ai=0;ai<anchorList.length;ai++){
          var a=anchorList[ai];
          var dirs=['H','V'];
          for(var di=0;di<dirs.length;di++){
            var dir=dirs[di];
            for(var off=0;off<word.length;off++){
              var placed=tryLay(board,word,a.r,a.c,dir,off,avail);
              if(!placed)continue;
              if(a.first && !placed.some(function(p){return p.r===7&&p.c===7;})) continue;
              var res=validatePlay(board,placed);
              if(!res.ok)continue;
              var key=placed.map(function(p){return p.r+p.letter+p.c;}).sort().join("");
              if(seen[key])continue; seen[key]=1;
              results.push({placed:placed,score:res.score,words:res.words,bingo:res.bingo});
              if(results.length>=maxResults*8)break outer;
            }
          }
        }
      }
    }
    return results;
  }

  /* difficulty: easy => low/mid scoring move, medium => decent, hard => best */
  function chooseMove(board, rack, level){
    var budget = level==="hard"?1400:level==="medium"?800:500;
    var order = level==="hard"?"long":level==="medium"?"mid":"short";
    var moves=findMoves(board, rack, budget, 40, order);
    if(!moves.length)return null;
    moves.sort(function(a,b){return b.score-a.score;});
    var pick;
    if(level==="hard"){
      pick=moves[0];
    }else if(level==="medium"){
      var top=moves.slice(0,Math.max(1,Math.ceil(moves.length*0.4)));
      pick=top[Math.floor(Math.random()*Math.min(top.length,4))];
    }else{ // easy: prefer modest moves
      var modest=moves.filter(function(m){return m.score<=16;});
      var pool=modest.length?modest:moves.slice(-Math.max(1,Math.floor(moves.length*0.3)));
      pick=pool[Math.floor(Math.random()*pool.length)];
    }
    return pick;
  }

  return { chooseMove:chooseMove, findMoves:findMoves };
})();

if(typeof module!=="undefined"&&module.exports){module.exports=AI;}
