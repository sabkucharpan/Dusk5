/* ============================================================
   Dusk — audio: gentle effects + generative ambient soundtracks
   Reliable unlock on first gesture; music waits for ctx running.
   ============================================================ */
"use strict";

var Sound={
  on:true, ctx:null, unlocked:false,
  ensure:function(){
    if(!this.ctx){ try{ this.ctx=new (window.AudioContext||window.webkitAudioContext)(); }catch(e){ this.ctx=null; } }
    if(this.ctx&&this.ctx.state==="suspended"){ try{ this.ctx.resume(); }catch(e){} }
    return this.ctx;
  },
  unlock:function(cb){
    var c=this.ensure();
    if(!c){ if(cb)cb(); return; }
    if(c.state==="running"){ this.unlocked=true; if(cb)cb(); return; }
    var self=this;
    var p=c.resume();
    if(p&&p.then){ p.then(function(){ self.unlocked=true; if(cb)cb(); }).catch(function(){ if(cb)cb(); }); }
    else { self.unlocked=(c.state==="running"); if(cb)cb(); }
  },
  tone:function(f,d,t,v,when){
    if(!this.on||!this.ctx)return;
    var o=this.ctx.currentTime+(when||0);
    var osc=this.ctx.createOscillator(),g=this.ctx.createGain();
    osc.type=t||"sine";osc.frequency.value=f;
    g.gain.setValueAtTime(0.0001,o);
    g.gain.exponentialRampToValueAtTime(v||0.08,o+0.02);
    g.gain.exponentialRampToValueAtTime(0.0001,o+d);
    osc.connect(g);g.connect(this.ctx.destination);
    osc.start(o);osc.stop(o+d+0.02);
  },
  place:function(){this.ensure();this.tone(330,0.12,"sine",0.05);},
  pick:function(){this.ensure();this.tone(523,0.07,"sine",0.04);},
  good:function(){this.ensure();var s=this;[392,523,659].forEach(function(f,i){s.tone(f,0.3,"sine",0.06,i*0.08);});},
  great:function(){this.ensure();var s=this;[523,659,784,1047,1319].forEach(function(f,i){s.tone(f,0.4,"sine",0.06,i*0.07);});},
  bad:function(){this.ensure();this.tone(220,0.18,"triangle",0.05);this.tone(180,0.22,"triangle",0.04,0.06);},
  tickSoft:function(){this.ensure();this.tone(660,0.05,"sine",0.03);}
};

var Music={
  cur:"off", want:"off", nodes:[], timers:[], master:null,
  stopAll:function(){
    this.timers.forEach(function(t){clearTimeout(t);});this.timers=[];
    if(this.master&&Sound.ctx){
      try{
        var now=Sound.ctx.currentTime;
        this.master.gain.cancelScheduledValues(now);
        this.master.gain.setValueAtTime(this.master.gain.value,now);
        this.master.gain.linearRampToValueAtTime(0.0001,now+0.5);
      }catch(e){}
    }
    var old=this.nodes.slice();this.nodes=[];var om=this.master;this.master=null;
    setTimeout(function(){
      old.forEach(function(n){try{if(n.stop)n.stop();}catch(e){}try{n.disconnect();}catch(e){}});
      if(om){try{om.disconnect();}catch(e){}}
    },650);
  },
  start:function(name){
    this.want=name;
    var self=this;
    this.stopAll();
    if(name==="off"){ this.cur="off"; return; }
    Sound.unlock(function(){
      if(self.want!==name)return;
      var ctx=Sound.ctx;
      if(!ctx||ctx.state!=="running"){ self.cur="off"; return; }
      self.cur=name;
      self._build(ctx,name);
    });
  },
  _build:function(ctx,name){
    var master=ctx.createGain();
    master.gain.setValueAtTime(0.0001,ctx.currentTime);
    master.gain.linearRampToValueAtTime(0.085,ctx.currentTime+2.2);
    master.connect(ctx.destination);
    this.master=master;
    if(name==="embers")this._embers(ctx,master);
    else if(name==="chimes")this._chimes(ctx,master);
    else if(name==="tide")this._tide(ctx,master);
    else if(name==="dusk")this._duskpad(ctx,master);
  },
  _reg:function(n){this.nodes.push(n);return n;},
  _embers:function(ctx,out){
    var lp=this._reg(ctx.createBiquadFilter());lp.type="lowpass";lp.frequency.value=520;lp.connect(out);
    var freqs=[73.42,110.0,146.83,220.0],gains=[0.5,0.34,0.22,0.08],types=["sine","sine","triangle","sine"];
    for(var i=0;i<freqs.length;i++){
      var o=this._reg(ctx.createOscillator());o.type=types[i];o.frequency.value=freqs[i];
      o.detune.value=(i%2?1:-1)*4;
      var g=this._reg(ctx.createGain());g.gain.value=gains[i];
      o.connect(g);g.connect(lp);o.start();
    }
    var lfo=this._reg(ctx.createOscillator());lfo.frequency.value=0.05;
    var lg=this._reg(ctx.createGain());lg.gain.value=0.02;
    lfo.connect(lg);lg.connect(out.gain);lfo.start();
  },
  _chimes:function(ctx,out){
    var pad=this._reg(ctx.createOscillator());pad.type="sine";pad.frequency.value=146.83;
    var pg=this._reg(ctx.createGain());pg.gain.value=0.16;pad.connect(pg);pg.connect(out);pad.start();
    var delay=this._reg(ctx.createDelay(2));delay.delayTime.value=0.46;
    var fb=this._reg(ctx.createGain());fb.gain.value=0.34;
    var wet=this._reg(ctx.createGain());wet.gain.value=0.5;
    delay.connect(fb);fb.connect(delay);delay.connect(wet);wet.connect(out);
    var notes=[293.66,329.63,392.0,440.0,523.25,587.33];
    var self=this;
    function pluck(){
      if(self.cur!=="chimes")return;
      var f=notes[Math.floor(Math.random()*notes.length)];
      var o=ctx.createOscillator(),g=ctx.createGain();
      o.type="sine";o.frequency.value=f;
      var now=ctx.currentTime;
      g.gain.setValueAtTime(0.0001,now);
      g.gain.exponentialRampToValueAtTime(0.32,now+0.02);
      g.gain.exponentialRampToValueAtTime(0.0001,now+3.4);
      o.connect(g);g.connect(out);g.connect(delay);
      o.start(now);o.stop(now+3.6);
      self.timers.push(setTimeout(pluck,2200+Math.random()*3600));
    }
    this.timers.push(setTimeout(pluck,700));
  },
  _tide:function(ctx,out){
    var len=ctx.sampleRate*3, buf=ctx.createBuffer(1,len,ctx.sampleRate), d=buf.getChannelData(0);
    var last=0;
    for(var i=0;i<len;i++){var w=Math.random()*2-1;last=(last+0.02*w)/1.02;d[i]=last*3.2;}
    var src=this._reg(ctx.createBufferSource());src.buffer=buf;src.loop=true;
    var lp=this._reg(ctx.createBiquadFilter());lp.type="lowpass";lp.frequency.value=300;lp.Q.value=0.6;
    var g=this._reg(ctx.createGain());g.gain.value=0.85;
    src.connect(lp);lp.connect(g);g.connect(out);src.start();
    var lfo=this._reg(ctx.createOscillator());lfo.frequency.value=0.07;
    var la=this._reg(ctx.createGain());la.gain.value=170;
    lfo.connect(la);la.connect(lp.frequency);lfo.start();
    var lfo2=this._reg(ctx.createOscillator());lfo2.frequency.value=0.045;
    var la2=this._reg(ctx.createGain());la2.gain.value=0.03;
    lfo2.connect(la2);la2.connect(out.gain);lfo2.start();
  },
  _duskpad:function(ctx,out){
    var lp=this._reg(ctx.createBiquadFilter());lp.type="lowpass";lp.frequency.value=900;lp.connect(out);
    var freqs=[130.81,164.81,196.0,246.94],gains=[0.26,0.2,0.18,0.12];
    for(var i=0;i<freqs.length;i++){
      var o=this._reg(ctx.createOscillator());o.type="sine";o.frequency.value=freqs[i];o.detune.value=(i%2?1:-1)*3;
      var g=this._reg(ctx.createGain());g.gain.value=gains[i];
      o.connect(g);g.connect(lp);o.start();
    }
    var lfo=this._reg(ctx.createOscillator());lfo.frequency.value=0.06;
    var lg=this._reg(ctx.createGain());lg.gain.value=140;
    lfo.connect(lg);lg.connect(lp.frequency);lfo.start();
  }
};
