(function () {
  const $ = (id) => document.getElementById(id);
  const g = window.glassbar || {};
  const dock = $('dock'), dockBar = $('dockBar'), dockSearch = $('dockSearch'), dockStack = $('dockStack');
  const appSlots = $('appSlots'), runningSlots = $('runningSlots'), runDivider = $('runDivider');
  const grid = $('appGrid'), gridList = $('appGridList'), gridSearch = $('gridSearch');
  const ctxMenu = $('ctxMenu'), searchResults = $('searchResults');
  const interactiveSelectors = '.gb-prompt.open,.win-pop.open,.gb-toast.open,.dock-bar,.dock-stack,.dock-search,.appgrid,.folder-panel.open,.settings-panel.open,.search-results.open,.vol-pop.open,.ctxmenu.open,.widget,.w-customizer.open,.w-gallery.open,.desk-lyrics.open,.player-panel.open,.flip-view.open,.tray-flyout.open,.file-drop-mask.open,.custom-app-mask.open,.notice-card.open,.cdw-modal-mask:not([hidden]),.cdw-modal';
  let apps = [], running = {}, sysConfig = {}, allSearch = [], searchSelection = 0;
  let gridOpen = false, panelOpen = '', desktopIconsHidden = false;
  let hiddenProcs = new Set();
  const DOCK_COUNT = 18, RUN_COUNT = 12;

  // ======================= Glass engine (0.4.3: live, true see-through) =======================
  // The glass is NOT painted from a picture any more. For every visible glass surface this
  // page reports its exact on-screen rounded rect; gbhelper puts a native window right under
  // it (just below this overlay window) and DWM blurs whatever is really behind it — other
  // windows, folders, the wallpaper — live, in place, 1:1. No capture, no scaling.
  //   frosted → full rounded rect, acrylic (or lighter blur), light neutral tint
  //   liquid  → the same full rounded rect, light uniform blur, almost no tint; the rim
  //             highlight / edge refraction is pure CSS (gradients + inset shadows) — nothing
  //             ever samples the wallpaper, so the whole surface is uniformly live see-through
  // CSS on top only adds tint / rim light / shadow. Without the helper (non-Windows, tests)
  // the CSS tint alone remains.
  let material='liquid',glassSigR='',glassForce=true;
  function glassOpen(el){
    if(document.body.classList.contains('fs-lyrics-only')){
      if(el.id==='deskLyrics')return el.classList.contains('open')&&!el.classList.contains('dl-clear');
      if(el.id==='ctxMenu')return el.classList.contains('open');
      return false;
    }
    if(el.id==='deskLyrics')return el.classList.contains('open')&&!el.classList.contains('dl-clear');
    if(el.id==='appGrid'||el.id==='ctxMenu'||el.id==='noticeCard'||el.id==='trayFlyout')return el.classList.contains('open');
    if(el.id==='dropCard'||el.id==='customAppDialog')return !!el.parentElement?.classList.contains('open');
    if(el.id==='cdwGalleryCard'||el.id==='cdwEditorCard')return !!el.parentElement && !el.parentElement.hidden;
    if(el.closest('.dock-stack'))return dockStack.classList.contains('stack-open');
    return true;
  }
  function ringFor(h){return Math.round(Math.max(7,Math.min(12,h*.14)));}
  let dgOn=new Set(),dgRep=new Set(),dgSig='';
  function dgApply(){
    for(const id of [...dgOn])if(!dgRep.has(id))dgOn.delete(id);
    const sig=[...dgOn].sort().join(',');if(sig===dgSig)return;dgSig=sig;
    for(const el of document.querySelectorAll('.glass,.dock-glass')){const want=dgOn.has(el.id)?'1':'';if((el.dataset.dg||'')!==want){if(want)el.dataset.dg='1';else delete el.dataset.dg;}}
  }
  function glassTick(){
    material=document.documentElement.dataset.material||'liquid';
    const liquid=material==='liquid';
    if(!dock.classList.contains('ready')||document.hidden){if(glassSigR!=='[]'){glassSigR='[]';g.glassRects?.([]);}dgRep=new Set();dgApply();return;}
    const stackR=dockStack.getBoundingClientRect();
    const out=[];let n=0;
    for(const el of document.querySelectorAll('.dock-glass,.glass')){
      if(!el.offsetWidth||!glassOpen(el))continue;
      const r=el.getBoundingClientRect();if(r.width<4||r.height<4)continue;
      const cs=el._cs||(el._cs=getComputedStyle(el));
      if(cs.visibility==='hidden'||Number(cs.opacity)<.05)continue;
      // 0.7.2: effective opacity (element × ancestors) → the DWM glass fades with the surface's open/close animation
      let op=Number(cs.opacity);for(let a=el.parentElement;a&&a!==document.body&&op>=.05;a=a.parentElement){const o=a._csO||(a._csO=getComputedStyle(a));op*=Number(o.opacity);}
      if(op<.05)continue;
      const z=r.width/el.offsetWidth;
      const rk=el.offsetWidth+'|'+(document.documentElement.dataset.glass||'');const rad=(el._rad!=null&&el._radW===rk)?el._rad:(el._radW=rk,el._rad=parseFloat(cs.borderTopLeftRadius)||0);
      let x=r.left,y=r.top,w=r.width,h=r.height;
      // 0.7.3: clipped (by the stack carousel or the window edge) → the DWM glass cannot match a straight cut; main keeps
      // such a surface on CSS for as long as it is clipped
      let clip=r.left<-0.5||r.top<-0.5||r.right>innerWidth+0.5||r.bottom>innerHeight+0.5;
      if(el.closest('.dock-stack')){const t=Math.max(y,stackR.top),b=Math.min(y+h,stackR.bottom);if(b-t<4)continue;if(t>y+0.5||b<y+h-0.5)clip=true;y=t;h=b-t;}
      if(!el.id)el.id='gl'+(++n)+'_'+Math.random().toString(36).slice(2,6);
      out.push({id:el.id,x:Math.round(x),y:Math.round(y),w:Math.round(w),h:Math.round(h),r:Math.round(rad*z),ring:0,mat:liquid?'liquid':'frosted',panel:!el.classList.contains('dock-glass'),op:Math.round(op*100)/100});
      if(clip)out[out.length-1].clip=1;
    }
    // 0.7.3: a surface lying over another glass surface (e.g. the right-click menu over the Dock) stays CSS: its DWM glass
    // window sits under this whole renderer window, so the other surface's icons/text would show through it unblurred
    for(let i=0;i<out.length;i++){const a=out[i];if(a.clip)continue;for(let j=0;j<i;j++){const b=out[j];if(a.x<b.x+b.w-1&&b.x<a.x+a.w-1&&a.y<b.y+b.h-1&&b.y<a.y+a.h-1){a.clip=1;break;}}}
    dgRep=new Set(out.filter(o=>!o.clip).map(o=>o.id));dgApply();
    const sig=JSON.stringify(out);
    if(sig!==glassSigR||glassForce){glassSigR=sig;glassForce=false;g.glassRects?.(out);}
  }
  g.onGlassResend?.(()=>{glassForce=true;});
  // 0.4.4: which native glass method main picked ('css' = safe mode, denser CSS tint only)
  g.onGlassMethod?.((d)=>{document.documentElement.dataset.glass=(d&&d.method==='css')?'css':(d&&d.method==='comp')?'comp':'dwm';const dgWas=document.documentElement.dataset.dglass||'';document.documentElement.dataset.dglass=(d&&d.dglass)?'1':'';glassForce=true;
    if(dgWas!==document.documentElement.dataset.dglass)setTimeout(()=>{try{const e=document.getElementById('dockGlass');if(!e)return;const cs=getComputedStyle(e),b=getComputedStyle(e,'::before');g.dglassCss?.({on:document.documentElement.dataset.dglass==='1',bg:cs.backgroundImage+' | '+cs.backgroundColor,before:b.content,material:document.documentElement.dataset.material||''});}catch(_){}},60);});
  // 0.7.2: pointer light / hover lift / press spring are driven by gbhelper's global cursor poll (the old pointer-event
  // path never fired: icons cover .dock-glass as siblings, so closest('.dock-glass') was always null).
  // Per-surface DWM glass: main lists the surfaces whose slot is really drawing → their CSS background is dropped.
  // 0.7.3: a surface drops its CSS only while (a) main confirmed ITS slot draws and (b) this renderer reports it this very
  // frame, unclipped. The moment it hides / gets clipped its CSS is back (same frame) and it needs a fresh confirmation
  // from main before going glass-only again — never an empty frame, never glass on a surface main has not verified.
  g.onDglassIds?.((ids)=>{dgOn=new Set((Array.isArray(ids)?ids:[]).filter(id=>dgRep.has(id)));dgApply();});
  document.addEventListener('visibilitychange',()=>{glassForce=true;});

  // ======================= Rhythm (律动) — always inside the dock glass =======================
  let rhythmMode='soft',meterOn=false,beat=0,beatTarget=0,beatAt=0,beatAgc=.2;
  // 0.4.7 光斑 rhythm: drifting, pulsing light spots in album colours (canvas, sprites, additive).
  const rCanvas=$('rCanvas'),rCtx=rCanvas.getContext('2d');
  const FALLBACK_PAL=[[94,140,255],[168,104,255],[64,214,200],[255,120,170],[255,186,90]];
  let rPal=FALLBACK_PAL.slice(),rSprites=[],rSpriteMode='';
  // 0.4.8: each spot wanders its own path — Catmull-Rom curves through random waypoints (no
  // ping-pong, no stops at waypoints), two octaves per axis, independent speeds / sizes / phases,
  // plus slow size "breathing" and occasional fade. Values are pre-rolled tables, so per frame it's
  // a handful of multiplies per spot.
  const BLOB_N=6,blobs=[],WP=256;
  const rollTable=()=>{const a=new Float32Array(WP);for(let k=0;k<WP;k++)a[k]=Math.random()*2-1;return a;};
  // smooth random walk in about [-1,1]: Catmull-Rom through the table's waypoints, wrapping
  function wander(tb,x){const i0=Math.floor(x),f=x-i0;const p0=tb[(i0-1+WP*64)%WP],p1=tb[(i0+WP*64)%WP],p2=tb[(i0+1+WP*64)%WP],p3=tb[(i0+2+WP*64)%WP];
    return .5*((2*p1)+(-p0+p2)*f+(2*p0-5*p1+4*p2-p3)*f*f+(-p0+3*p1-3*p2+p3)*f*f*f);}
  for(let i=0;i<BLOB_N;i++)blobs.push({tx:rollTable(),ty:rollTable(),tx2:rollTable(),ty2:rollTable(),ts:rollTable(),ta:rollTable(),
    u:Math.random()*WP,v:Math.random()*WP,sp:.55+Math.random()*.55,spy:.6+Math.random()*.45,sz:.55+Math.random()*.45,ci:i,
    home:(i+.5)/BLOB_N});
  function rgb2hsl(r,g2,b){r/=255;g2/=255;b/=255;const mx=Math.max(r,g2,b),mn=Math.min(r,g2,b);let h=0,s2=0;const l=(mx+mn)/2;if(mx!==mn){const d=mx-mn;s2=l>.5?d/(2-mx-mn):d/(mx+mn);h=mx===r?(g2-b)/d+(g2<b?6:0):mx===g2?(b-r)/d+2:(r-g2)/d+4;h/=6;}return[h,s2,l];}
  function hsl2rgb(h,s2,l){if(!s2)return[l*255,l*255,l*255];const q=l<.5?l*(1+s2):l+s2-l*s2,p=2*l-q;const f=t=>{t=(t+1)%1;return t<1/6?p+(q-p)*6*t:t<.5?q:t<2/3?p+(q-p)*(2/3-t)*6:p;};return[f(h+1/3)*255,f(h)*255,f(h-1/3)*255];}
  // 轻柔: 柔和饱和度; 灵动: 更饱满高亮色（不闪烁）
  function modeColor(c,mode){const[h,s2,l]=rgb2hsl(c[0],c[1],c[2]);return mode==='punchy'?hsl2rgb(h,Math.min(1,Math.max(.76,s2*1.45)),Math.min(.62,Math.max(.50,l))):hsl2rgb(h,Math.min(.88,Math.max(.46,s2*1.15)),Math.min(.70,Math.max(.56,l)));}
  function buildSprites(){
    rSpriteMode=rhythmMode+'|'+rPal.map(c=>c.join(',')).join(';');
    rSprites=rPal.map(c=>{const m=modeColor(c,rhythmMode).map(v=>v|0);const S=128,cv=document.createElement('canvas');cv.width=cv.height=S;const x=cv.getContext('2d');const gr=x.createRadialGradient(S/2,S/2,0,S/2,S/2,S/2);gr.addColorStop(0,`rgba(${m},1)`);gr.addColorStop(.35,`rgba(${m},.55)`);gr.addColorStop(.7,`rgba(${m},.16)`);gr.addColorStop(1,`rgba(${m},0)`);x.fillStyle=gr;x.fillRect(0,0,S,S);return cv;});
  }
  let rPalLog='';
  const LOW_SAT_PALS=[
    [[64,214,224],[94,148,255],[162,116,255],[255,126,182]],
    [[255,154,98],[255,108,168],[156,120,255],[64,196,255]],
    [[88,228,176],[66,184,255],[138,128,255],[242,148,210]]
  ];
  function setRhythmPalette(cols,src,kind){
    let fromArt=!!(cols&&cols.length);
    if(fromArt){
      rPal=cols.slice(0,5).map(c=>c.map(v=>v|0));
      for(let k=0;rPal.length<4&&k<6;k++){const[h,s2,l]=rgb2hsl(...rPal[k%rPal.length]);const dh=[.05,-.05,.09,-.09,.03,-.03][k];rPal.push(hsl2rgb((h+dh+1)%1,Math.min(1,s2*1.1+.05),Math.min(.75,Math.max(.3,l+(k%2?.12:-.1)))).map(v=>v|0));}
      // 黑白或浅灰封面平均饱和度过低时，智能混入极光补色避免律动变灰看不清
      const avgSat=rPal.reduce((sum,c)=>sum+rgb2hsl(c[0],c[1],c[2])[1],0)/Math.max(1,rPal.length);
      if(avgSat<0.22){
        const idx=(rPal[0][0]+rPal[0][1]*3+rPal[0][2]*7)%LOW_SAT_PALS.length;
        rPal=LOW_SAT_PALS[idx].slice();
      }
    }else rPal=FALLBACK_PAL.slice();
    rSpriteMode='';
    const line='rhythm palette src='+(fromArt?(kind||'art'):'fallback')+(src?' ('+src+')':'')+' colors=['+rPal.map(c=>'#'+c.map(v=>Math.max(0,Math.min(255,v|0)).toString(16).padStart(2,'0')).join('')).join(',')+']';
    if(line!==rPalLog){rPalLog=line;console.log(line);}
  }
  function drawRhythm(now,dt){
    const w=rCanvas.clientWidth,h=rCanvas.clientHeight;if(w<8||h<8||document.hidden)return;
    const W=Math.max(8,Math.round(w*.5)),H=Math.max(8,Math.round(h*.5));
    if(rCanvas.width!==W||rCanvas.height!==H){rCanvas.width=W;rCanvas.height=H;}
    if(rSpriteMode!==rhythmMode+'|'+rPal.map(c=>c.join(',')).join(';'))buildSprites();
    const vivid=rhythmMode==='punchy';
    // 用增量积分推进轨迹，彻底消除 t*(1+beat) 导致的来回跳闪；同时让鼓点节奏显著驱动光斑膨胀与亮度呼吸
    const stepDt=Math.min(.05,Math.max(.001,dt||.016));
    const rate=vivid?.11:.065;
    rCtx.globalCompositeOperation='source-over';rCtx.clearRect(0,0,W,H);
    rCtx.globalCompositeOperation='lighter';
    const baseA=vivid?.09:.06,beatA=vivid?.56:.42;
    for(const b of blobs){
      b.u=(b.u+stepDt*rate*b.sp*(1+beat*(vivid?2.4:1.5)))%WP;
      b.v=(b.v+stepDt*rate*b.spy*(1+beat*(vivid?1.8:1.1)))%WP;
      const nx=wander(b.tx,b.u)*.52+wander(b.tx2,b.u*1.8+17)*.10;
      const ny=wander(b.ty,b.v)*.62+wander(b.ty2,b.v*1.6+29)*.14;
      const x=Math.min(1.02,Math.max(-.02,.5+nx*.45+(b.home-.5)*.38))*W;
      const y=Math.min(1.05,Math.max(-.05,.5+ny*.50))*H;
      const breathe=1+wander(b.ts,b.u*.45+5)*.10;
      const fade=.76+.24*Math.max(-1,Math.min(1,wander(b.ta,b.v*.4+11)));
      const pulse=1+beat*(vivid?.48:.34);
      const R=Math.max(W*.13,H*1.08)*b.sz*breathe*pulse;
      rCtx.globalAlpha=Math.min(vivid?.68:.52,(baseA+beat*beatA)*fade);
      rCtx.drawImage(rSprites[b.ci%rSprites.length],x-R,y-R,R*2,R*2);
    }
    rCtx.globalAlpha=1;
  }
  // 音乐律动：低音量高灵敏 AGC + 瞬态鼓点冲击 + 上升沿检测，真实贴合音乐节奏变换
  let beatAvg=.12,prevNorm=0,beatPeakCeil=.04;
  g.onAudioPeak?.(v=>{
    v=Math.max(0,Math.min(1,Number(v)||0));
    beatPeakCeil=Math.max(beatPeakCeil*.992,v,.008);
    if(v<.0012){beatTarget=0;return;}
    const norm=Math.min(1,v/beatPeakCeil);
    beatAvg=beatAvg*.88+norm*.12;
    const punch=Math.max(0,norm-beatAvg*.86);
    const rise=Math.max(0,norm-prevNorm);prevNorm=norm;
    beatTarget=Math.min(1,norm*.42+punch*1.75+rise*1.25);
    beatAt=performance.now();
  });
  let rhythmGlow=false,rhythmPlaying=false,rhythmCleared=true;
  function updateRhythmMeter(){
    let playing=false;try{playing=mediaPlaying();}catch(_){}
    rhythmPlaying=playing;
    const want=rhythmMode!=='off'&&playing;
    if(want!==meterOn){meterOn=want;g.audioMeter?.(want);}
    if(!want){beatTarget=0;}
    const glow=want;
    if(glow!==rhythmGlow){rhythmGlow=glow;dock.classList.toggle('rhythm-on',glow);}
  }
  function rhythmTick(now,dt){
    if(!rhythmGlow&&beat<.002){
      if(!rhythmCleared){
        rhythmCleared=true;
        beat=0;
        dock.style.setProperty('--beat','0');
        try{rCtx.clearRect(0,0,rCanvas.width,rCanvas.height);}catch(_){}
      }
      return;
    }
    rhythmCleared=false;
    let target=0;
    if(rhythmGlow){
      target=beatTarget;
      if(now-beatAt>900)target=rhythmPlaying?.14+.07*Math.sin(now/760):0;
    }
    const up=rhythmMode==='punchy'?20:13,down=rhythmMode==='punchy'?6.5:4.5;
    const k=target>beat?up:down;beat+=(target-beat)*(1-Math.exp(-k*dt));
    if(!rhythmGlow&&beat<.003)beat=0;
    dock.style.setProperty('--beat',beat.toFixed(3));
    try{drawRhythm(now,dt);}catch(e){console.error('[rhythm]',e);}
  }

  // small status toast (device switched, window could not be activated …)
  let toastTimer=null;
  // ---------- 7. window transitions: genie / scale / slide / fade ghosts ----------
  // Drawn on a canvas in this (full-screen, click-through) Dock window, below the Dock bar so
  // a minimizing window "pours" into its icon. Nothing is injected into other processes.
  const fxCanvas=document.createElement('canvas');fxCanvas.id='gbFx';fxCanvas.width=0;fxCanvas.height=0;document.body.appendChild(fxCanvas);
  // 0.5.4 preload: decoded snapshot images per folder window, so the Dock open/minimize ghost starts on the first frame
  // 0.5.9: app windows too — gbhelper pictures the foreground window in the background ('winfx:pre'),
  // decoded here right away; fxProcImg keeps each app's last picture for launch / tray-restore ghosts.
  // 内存优化：严格控制解码快照上限（8/6）并在淘汰时主动释放 GPU 纹理
  const fxImgCache=new Map(),fxProcImg=new Map();
  let fxRuns=[],fxRaf=0,lastSlotClick=null;
  function fxReleaseIfUnused(im){
    if(!im)return;
    for(const v of fxImgCache.values())if(v===im)return;
    for(const v of fxProcImg.values())if(v===im)return;
    for(const r of fxRuns)if(r&&r.img===im)return;
    try{im.src='';}catch(_){}
  }
  function fxImgPut(h,im){
    const prev=fxImgCache.get(h);
    fxImgCache.delete(h);fxImgCache.set(h,im);
    if(prev&&prev!==im)fxReleaseIfUnused(prev);
    while(fxImgCache.size>8){const k=fxImgCache.keys().next().value;const old=fxImgCache.get(k);fxImgCache.delete(k);fxReleaseIfUnused(old);}
  }
  g.onWinFxPre?.(d=>{if(!d||!d.u||d.h==null)return;const im=new Image();im.src=d.u;
    (im.decode?im.decode():Promise.resolve()).then(()=>{
      if(!im.naturalWidth)return;
      fxImgPut(d.h,im);
      if(d.proc){
        const prevP=fxProcImg.get(d.proc);
        fxProcImg.delete(d.proc);fxProcImg.set(d.proc,im);
        if(prevP&&prevP!==im)fxReleaseIfUnused(prevP);
        while(fxProcImg.size>6){const k=fxProcImg.keys().next().value;const old=fxProcImg.get(k);fxProcImg.delete(k);fxReleaseIfUnused(old);}
      }
    }).catch(()=>{});});
  const fxCtx=fxCanvas.getContext('2d');
  const FX_BASE={genie:520,scale:340,slide:380,fade:240},FX_SPEED={fast:.68,normal:1,slow:1.5};
  // 0.5.9 reveal: restore/open end on the exact window rect, hold there until Windows has shown
  // the real window underneath (main restores it at dur−60 ms), then dissolve into it
  const FX_HOLD=130,FX_FADE=120,FX_RAD=8;
  function fxOn(){return sysConfig.winAnim!==false;}
  function fxStyle(){return FX_BASE[sysConfig.animation]?sysConfig.animation:'genie';}
  function fxDur(){return FX_BASE[fxStyle()]*(FX_SPEED[sysConfig.animSpeed]||1);}
  function rememberSlot(el){lastSlotClick={el,t:performance.now()};}
  function fxSlotRect(d){
    if(d.morph&&d.slot&&d.slot.w)return d.slot;   // 0.7.4: morph starts on the login window, not on the Dock icon
    let el=null;
    if(d.key==='__folders'){const fz=$('fzBtn');if(fz&&fz.offsetParent)el=fz;}   // 0.5.1: folder windows fly to/from the folder zone
    else if(d.key)el=document.querySelector(`.slot[data-run-key="${CSS.escape(d.key)}"]`);
    if(!el&&d.proc)el=document.querySelector(`.slot[data-proc="${CSS.escape(String(d.proc).toLowerCase())}"]`);
    if(!el&&lastSlotClick&&performance.now()-lastSlotClick.t<4000&&lastSlotClick.el.isConnected)el=lastSlotClick.el;
    if(el){const r=el.getBoundingClientRect();if(r.width)return{x:r.left,y:r.top,w:r.width,h:r.height,el};}
    if(d.slot&&d.slot.w)return d.slot;
    const b=dockBar.getBoundingClientRect();return{x:b.left+b.width/2-24,y:b.top+b.height/2-24,w:48,h:48};
  }
  const fxOk=im=>!!(im&&im.complete&&im.naturalWidth);
  function fxSource(d,slot,cb){
    const inward=d.type==='minimize'||d.type==='close';
    const pre=d.h!=null?fxImgCache.get(d.h):null;
    // minimize/close: main sends the freshest picture; the pre-decoded one is used if it is that same picture
    if(fxOk(pre)&&(!d.thumb||pre.src===d.thumb||!inward)){cb(pre);return;}
    if(d.type==='open'&&d.proc&&!d.thumb){const pi=fxProcImg.get(d.proc);if(fxOk(pi)){cb(pi);return;}}
    if(d.thumb){const im=new Image();im.onload=()=>cb(im);im.onerror=()=>cb(fxOk(pre)?pre:fxCard(d,slot));im.src=d.thumb;return;}
    cb(fxCard(d,slot));
  }
  // 0.5.9 no picture (first launch, GPU window PrintWindow left blank): a card the size and shape
  // of the window, its backdrop the app's own icon blown up and blurred (= the app's colours),
  // a glass sheen, and the crisp icon in the middle — so even the fallback looks like that app.
  function fxCard(d,slot){
    const r=d.rect,sc=Math.min(1,640/Math.max(r.w,r.h)),w=Math.max(40,Math.round(r.w*sc)),h=Math.max(40,Math.round(r.h*sc));
    const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');
    const img=slot&&slot.el&&slot.el.querySelector('img');const has=!!(img&&img.complete&&img.naturalWidth);
    x.save();x.beginPath();x.roundRect?x.roundRect(0,0,w,h,Math.max(4,FX_RAD*sc)):x.rect(0,0,w,h);x.clip();
    x.fillStyle='rgb(34,38,48)';x.fillRect(0,0,w,h);
    try{if(has){const S=Math.max(w,h)*1.25;x.filter=`blur(${Math.round(Math.max(w,h)/9)}px) saturate(1.5)`;x.drawImage(img,(w-S)/2,(h-S)/2,S,S);x.filter='none';}}catch(_){x.filter='none';}
    x.fillStyle='rgba(14,16,22,.42)';x.fillRect(0,0,w,h);
    const sh=x.createLinearGradient(0,0,0,h);sh.addColorStop(0,'rgba(255,255,255,.20)');sh.addColorStop(.35,'rgba(255,255,255,.05)');sh.addColorStop(1,'rgba(0,0,0,.12)');x.fillStyle=sh;x.fillRect(0,0,w,h);
    x.fillStyle='rgba(255,255,255,.10)';x.fillRect(0,0,w,Math.max(10,Math.min(32*sc,h*.07)));   // title bar band
    const s=Math.min(128,w*.28,h*.32);
    try{if(has){x.shadowColor='rgba(0,0,0,.35)';x.shadowBlur=s*.25;x.shadowOffsetY=s*.06;x.drawImage(img,(w-s)/2,(h-s)/2,s,s);}}catch(_){}
    x.restore();x.strokeStyle='rgba(255,255,255,.22)';x.lineWidth=1;x.beginPath();x.roundRect?x.roundRect(.5,.5,w-1,h-1,Math.max(4,FX_RAD*sc)):x.rect(.5,.5,w-1,h-1);x.stroke();
    return c;
  }
  const ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2, smooth=(a,b,t)=>{t=Math.min(1,Math.max(0,(t-a)/(b-a)));return t*t*(3-2*t);}, lerp=(a,b,t)=>a+(b-a)*t;
  // p: 0 = window rect, 1 = collapsed into the icon.
  function drawGenie(img,W,I,p,alpha){
    const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height,N=Math.max(90,Math.min(240,Math.round(W.h/2.5)));
    const down=(I.y+I.h/2)>(W.y+W.h/2);
    const t1=smooth(0,.5,p),t2=smooth(.18,1,p),k=.65;
    fxCtx.globalAlpha=alpha;
    let prev=null;
    for(let j=0;j<=N;j++){
      const v=j/N, lead=down?v:1-v;            // rows nearest the Dock move first
      const q=Math.min(1,Math.max(0,t2*(1+k)-k*(1-lead)));
      const y=lerp(W.y+v*W.h,I.y+v*I.h,q);
      const span=Math.max(1,Math.abs((down?I.y+I.h:I.y)-(down?W.y:W.y+W.h)));
      const u=Math.min(1,Math.max(0,down?(y-W.y)/span:(W.y+W.h-y)/span));
      const a=Math.max(q,t1*smooth(0,1,u)*.92);
      const L=lerp(W.x,I.x,a),R=lerp(W.x+W.w,I.x+I.w,a);
      const cur={y,L,R,v};
      if(prev){const ya=Math.round(prev.y),yb=Math.round(cur.y),top=Math.min(ya,yb),hh=Math.abs(yb-ya);   // integer rows: no overlap seams
        if(hh>=1){const sy=prev.v*ih,sh=Math.max(1,(cur.v-prev.v)*ih),l=(prev.L+cur.L)/2,r=(prev.R+cur.R)/2;fxCtx.drawImage(img,0,sy,iw,sh,l,top,Math.max(1,r-l),hh);fxMark(l,top,Math.max(1,r-l),hh);}}
      prev=cur;
    }
    fxCtx.globalAlpha=1;
  }
  // dirty-rect bookkeeping (0.4.3): only the area painted last frame is cleared, not the whole
  // 2560×1440 canvas — the full clear was the main per-frame cost of the ghost animation.
  let fxBox=null,fxPrevBox=null;
  function fxMark(x,y,w,h){const b=fxBox;if(!b){fxBox={l:x,t:y,r:x+w,b:y+h};return;}b.l=Math.min(b.l,x);b.t=Math.min(b.t,y);b.r=Math.max(b.r,x+w);b.b=Math.max(b.b,y+h);}
  // 0.5.9: rounded like a Windows 11 window; the radius shrinks with the ghost (k = size vs window)
  function drawRect(img,R,alpha,k){
    fxCtx.globalAlpha=alpha;const rad=FX_RAD*Math.max(.5,Math.min(1,k==null?1:k));
    if(fxCtx.roundRect&&R.w>2*rad&&R.h>2*rad){fxCtx.save();fxCtx.beginPath();fxCtx.roundRect(R.x,R.y,R.w,R.h,rad);fxCtx.clip();fxCtx.drawImage(img,R.x,R.y,R.w,R.h);fxCtx.restore();}
    else fxCtx.drawImage(img,R.x,R.y,R.w,R.h);
    fxCtx.globalAlpha=1;fxMark(R.x,R.y,R.w,R.h);
  }
  // 0.5.9 retarget: a launch / tray ghost flies to where that app's window was last time; once
  // the real window is known it glides onto it (180 ms) so the ghost still ends exactly there
  function fxW(f,now){
    if(!f.Wt)return f.W;
    const k=smooth(0,1,(now-f.rt0)/180);
    f.W={x:lerp(f.Wf.x,f.Wt.x,k),y:lerp(f.Wf.y,f.Wt.y,k),w:lerp(f.Wf.w,f.Wt.w,k),h:lerp(f.Wf.h,f.Wt.h,k)};
    if(k>=1){f.W={...f.Wt};f.Wt=null;}
    return f.W;
  }
  g.onWinFxRetarget?.(d=>{
    if(!d||!d.rect)return;const now=performance.now();let hit=false;
    for(const f of fxRuns){
      if(f.type!=='open'||!(f.proc&&f.proc===d.proc||d.key&&f.key===d.key))continue;
      if(f.realH&&d.h&&f.realH!==d.h)continue;   // 0.6.2: a second This PC never pulls the first ghost over
      hit=true;
      if(d.real){f.real=true;f.realH=d.h;f.realRect={...d.rect};if(f.realAt==null)f.realAt=now;}
      if(d.settled)f.settled=true;   // 0.7.4: the window stopped moving/resizing (helper LOCATIONCHANGE follow)
      // 0.7.5: a window that could not be held (Chromium / Electron / UWP) is already visible — the ghost must not keep
      // flying over it: jump to the landing phase, glide onto it and dissolve without the hold
      if(d.shown&&f.type==='open'&&!f.quick){f.quick=true;f.settled=true;f.qT=now;f.qt=Math.min(1,(now-f.t0)/f.dur);}
      const R=fxW(f,now);if(Math.abs(R.x-d.rect.x)+Math.abs(R.y-d.rect.y)+Math.abs(R.w-d.rect.w)+Math.abs(R.h-d.rect.h)<1)continue;
      // 0.6.1: smooth mid-flight retarget — the glide keeps the current shape/velocity-free path continuous
      // and ends exactly on the window's real rect (DWM frame bounds → Dock CSS px)
      f.Wf={...R};f.Wt={...d.rect};f.rt0=now;
      if(d.h!=null){const im=fxImgCache.get(d.h);if(fxOk(im))f.img=im;}
    }
    if(!hit&&d.real&&d.h)g.fxReveal?.(d.h);   // no ghost (any more) to land on → show it right away
  });
  // one frame of a run at time `now`; returns false when finished (exported for the preview harness)
  function fxDraw(f,now){
    const el=now-f.t0,t=f.quick?Math.min(1,f.qt+(1-f.qt)*Math.min(1,(now-f.qT)/160)):Math.min(1,el/f.dur);   // 0.7.5 quick: the rest of the flight in 160 ms, continuous
    const inward=f.type==='minimize'||f.type==='close';
    const W=fxW(f,now),I=f.I;
    if(f.type==='close'){const e=ease(t),s=lerp(1,.86,e);drawRect(f.img,{x:W.x+W.w*(1-s)/2,y:W.y+W.h*(1-s)/2,w:W.w*s,h:W.h*s},1-e,s);return t<1;}
    // 0.6.1 new launches: the real window is held transparent by the helper until we reveal it
    // 0.7.4: and only once the window has settled (its final position AND size), at most 1.6 s after it showed
    const settled=f.settled||f.realAt==null||now-f.realAt>1650;
    if(f.wait&&f.realH&&!f.revealed&&settled){const land=Math.max(f.t0+f.dur,f.Wt?f.rt0+180:0);if(land-now<=60){f.revealed=true;g.fxReveal?.(f.realH);}}
    if(!inward&&t>=1){   // hold on the window rect, then dissolve into the real window
      if(f.wait&&!f.real&&now<f.t0+f.dur+1600){drawRect(f.img,W,1,1);return true;}   // window not created yet: wait on the predicted rect
      if(f.Wt){drawRect(f.img,W,1,1);return true;}                                 // still gliding onto the real rect
      if(f.wait&&f.realH&&!settled){drawRect(f.img,W,1,1);return true;}             // 0.7.4: window still resizing/moving — hold on it
      if(f.landAt==null)f.landAt=now;
      const k=now-f.landAt-(f.quick?0:FX_HOLD);if(k>=FX_FADE){if(f.realH&&!f.revealed){f.revealed=true;g.fxReveal?.(f.realH);}return false;}
      drawRect(f.img,W,k<=0?1:1-smooth(0,1,k/FX_FADE),1);return true;
    }
    const p=inward?ease(t):1-ease(t);   // restore/open play the same path backwards
    const kk=1-p+p*Math.min(1,I.w/Math.max(1,W.w));
    if(f.style==='morph'){drawRect(f.img,{x:lerp(W.x,I.x,p),y:lerp(W.y,I.y,p),w:lerp(W.w,I.w,p),h:lerp(W.h,I.h,p)},1,1);return true;}   // 0.7.4 login → main window
    if(f.style==='genie'){if(p<=0)drawRect(f.img,W,1,1);else drawGenie(f.img,W,I,p,inward?1-.25*p*p:Math.min(1,t*4));}
    else if(f.style==='scale')drawRect(f.img,{x:lerp(W.x,I.x,p),y:lerp(W.y,I.y,p),w:lerp(W.w,I.w,p),h:lerp(W.h,I.h,p)},1-.35*p,kk);
    else if(f.style==='slide'){const s=lerp(1,.55,p),cx=lerp(W.x+W.w/2,I.x+I.w/2,p*.85),cy=lerp(W.y+W.h/2,I.y+I.h/2,p);drawRect(f.img,{x:cx-W.w*s/2,y:cy-W.h*s/2,w:W.w*s,h:W.h*s},1-p,s);}
    else{const s=lerp(1,.94,p);drawRect(f.img,{x:W.x+W.w*(1-s)/2,y:W.y+W.h*(1-s)/2,w:W.w*s,h:W.h*s},1-p,s);}
    if(t>=1&&f.slot&&f.slot.el&&inward){f.slot.el.classList.add('fx-land');setTimeout(()=>f.slot.el.classList.remove('fx-land'),360);}
    return t<1||!inward;
  }
  function fxFrame(now){
    fxRaf=0;const dpr=window.devicePixelRatio||1;
    if(fxCanvas.width!==Math.round(innerWidth*dpr)||fxCanvas.height!==Math.round(innerHeight*dpr)){fxCanvas.width=Math.round(innerWidth*dpr);fxCanvas.height=Math.round(innerHeight*dpr);}
    fxCtx.setTransform(dpr,0,0,dpr,0,0);
    if(fxPrevBox)fxCtx.clearRect(fxPrevBox.l-3,fxPrevBox.t-3,fxPrevBox.r-fxPrevBox.l+6,fxPrevBox.b-fxPrevBox.t+6);else fxCtx.clearRect(0,0,innerWidth,innerHeight);
    fxBox=null;
    fxRuns=fxRuns.filter(f=>fxDraw(f,now));
    fxPrevBox=fxBox;
    if(fxRuns.length)fxRaf=requestAnimationFrame(fxFrame);else{fxCtx.clearRect(0,0,innerWidth,innerHeight);fxPrevBox=null;fxCanvas.width=0;fxCanvas.height=0;}
  }
  function runWinFx(d){
    if(!fxOn()||!d||!d.rect)return;
    // 0.6.2: one open animation per window — a folder-zone "open" for a window a launch ghost is already flying to is dropped
    if(d.type==='open'&&d.key==='__folders'&&d.h&&fxRuns.some(f=>f.type==='open'&&f.realH===d.h)){console.log('[fx] duplicate open for '+d.h+' dropped');return;}
    if(d.type==='open'&&d.proc&&fxRuns.some(f=>f.type==='open'&&f.proc===d.proc&&(performance.now()-f.t0)<1200)){return;}
    const slot=fxSlotRect(d);
    if(d.type==='open'||d.type==='restore')stopBounce(slot.el);
    fxSource(d,slot,img=>{
      fxRuns.push({type:d.type,key:d.key||'',proc:d.proc||'',style:d.type==='close'?'fade':d.morph?'morph':fxStyle(),img,W:{...d.rect},I:{x:slot.x,y:slot.y,w:slot.w,h:slot.h},slot,t0:performance.now(),dur:d.type==='close'?Math.min(260,fxDur()):fxDur(),wait:!!d.wait});
      if(!fxRaf)fxRaf=requestAnimationFrame(fxFrame);
    });
  }
  if(window.__gbFxTest)window.__gbFxTest={runWinFx,fxDraw,fxRuns:()=>fxRuns,fxCanvas,fxImgCache,fxProcImg,fxCard,FX_HOLD,FX_FADE};
  // Launch feedback: macOS-style bounce until the app shows a window (max 6 s).
  function startBounce(el){if(!fxOn()||!el)return;el.classList.add('launching');clearTimeout(el._bt);el._bt=setTimeout(()=>el.classList.remove('launching'),6000);}
  function stopBounce(el){(el?[el]:document.querySelectorAll('.slot.launching')).forEach(x=>{x.classList.remove('launching');clearTimeout(x._bt);});}
  g.onWinFx?.(runWinFx);
  function toast(msg){const t=$('gbToast');t.textContent=msg;t.classList.add('open');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('open'),3200);}
  g.onToast?.(m=>{if(m)toast(String(m));});

  // 三星实时窗（Now Bar）风格灵动胶囊：
  // 统一承载 通知 / AI / 传输与下载 / 专注计时 / 通话与录屏 / 完整音乐播放器 / 搜索栏；
  // 选中 media 时展示完整 .dock-music 播放器（绝不退化成纯文字），滚轮可在所有实时卡片间丝滑翻页。
  const liveActivity=$('liveActivity'),capsuleMap=new Map();let capsuleSelected='',capsuleLastKey='',capsuleLastTick=Date.now(),capsuleHideTimer=0,focusEndsAt=0,focusRemaining=0,focusRunning=false,focusSession=0,focusTotal=0;
  const capsulePriority={notification:4,ai:3,transfer:2,timer:2,call:2,media:1,search:0};
  function capsulePut(key,item){const old=capsuleMap.get(key),selected=capsuleSnapshot().find(x=>x.key===capsuleSelected),rank=x=>Number(x?.priority)||capsulePriority[x?.kind]||0;capsuleMap.set(key,{...old,...item,key,created:old?.created||Date.now()});if(!capsuleSelected||(!old&&(item.kind==='notification'||rank(item)>rank(selected))))capsuleSelected=key;capsuleRender();}
  function capsuleRemove(key){capsuleMap.delete(key);if(capsuleSelected===key)capsuleSelected='';capsuleRender();}
  function capsuleSetVisible(on){clearTimeout(capsuleHideTimer);if(on){liveActivity.hidden=false;liveActivity.setAttribute('aria-hidden','false');requestAnimationFrame(()=>liveActivity.classList.add('visible'));}else{liveActivity.classList.remove('visible');liveActivity.setAttribute('aria-hidden','true');capsuleHideTimer=setTimeout(()=>{if(!liveActivity.classList.contains('visible'))liveActivity.hidden=true;},180);}}
  function capsuleSnapshot(){
    const now=Date.now(),items=[...capsuleMap.values()].filter(x=>!x.expiresAt||x.expiresAt>now);
    if(focusRemaining>0||focusRunning){
      const rem=Math.max(0,focusRunning?focusEndsAt-now:focusRemaining),secs=Math.ceil(rem/1000);
      const clock=String(Math.floor(secs/60)).padStart(2,'0')+':'+String(secs%60).padStart(2,'0');
      const pct=focusTotal>0?Math.max(0,Math.min(100,Math.round((1-rem/focusTotal)*100))):null;
      items.push({key:'focus-timer',kind:'timer',priority:2,created:focusSession,title:clock,sub:focusRunning?'专注倒计时 · 点击暂停':'专注计时已暂停 · 点击继续',text:'专注计时 · '+clock,icon:'◷',actionLabel:focusRunning?'暂停':'继续',progress:pct,action:()=>capsuleToggleTimer(),dismiss:()=>{focusRunning=false;focusRemaining=0;focusEndsAt=0;focusTotal=0;capsuleRender();}});
    }
    if(typeof currentSong!=='undefined'&&currentSong){items.push({key:'media-local',kind:'media',priority:1,created:0,title:currentSong.title||currentSong.name||'正在播放',sub:currentSong.artist||'本地音乐',text:(currentSong.title||currentSong.name||'正在播放'),icon:'♫'});}
    else if(typeof smtc!=='undefined'&&smtc?.session){items.push({key:'media-smtc',kind:'media',priority:1,created:0,title:smtc.title||smtc.sourceName||'正在播放',sub:smtc.artist||'正在播放',text:(smtc.title||smtc.sourceName||'正在播放'),icon:'♫'});}
    if(typeof aiMode!=='undefined'&&aiMode){const last=typeof aiChat!=='undefined'&&aiChat.slice().reverse().find(x=>x.role==='assistant'&&x.text);items.push({key:'ai-chat',kind:'ai',priority:3,created:0,title:typeof aiBusy!=='undefined'&&aiBusy?'AI 正在思考…':'AI 助手对话中',sub:last?String(last.text).replace(/\s+/g,' ').slice(0,56):'点击返回对话',text:'AI 对话',icon:'✦',actionLabel:'查看',action:()=>aiChatEl?.querySelector('.ai-in')?.focus()});}
    if(typeof liveActivityItems==='function')items.push(...liveActivityItems());
    items.sort((a,b)=>(b.priority||capsulePriority[b.kind]||0)-(a.priority||capsulePriority[a.kind]||0)||a.created-b.created);
    // 有任意实时窗或音乐时，把“搜索”放在队尾，方便滚轮随时切回搜索栏
    if(items.length)items.push({key:'search-bar',kind:'search',priority:0,created:9e15,title:'搜索',sub:'',text:'搜索',icon:'⌕'});
    return items;
  }
  function capsuleRender(wheelDir=0){
    if(!liveActivity)return;
    const all=capsuleSnapshot(),search=document.getElementById('searchInput'),typing=!!(search&&document.activeElement===search);
    if(dockStack){dockStack.dataset.deck=all.length>=2?'1':'0';}
    let chosen=all.find(x=>x.key===capsuleSelected)||all[0]||null;
    if(typing&&chosen&&chosen.kind!=='notification'&&chosen.kind!=='ai')chosen=null;
    if(typeof noticeRender==='function')noticeRender(chosen,wheelDir);
    // 无活动或用户主动切回“搜索” → 显示搜索栏（绝不覆盖输入框）
    if(!chosen||chosen.kind==='search'){
      capsuleLastKey=chosen?chosen.key:'';
      const wv=$('capsuleWave');if(wv)wv.hidden=true;
      capsuleSetVisible(false);dockSearch.classList.remove('live-mode');
      if(chosen&&chosen.kind==='search'){searchOverride=true;if(typeof setMusicMode==='function')setMusicMode(false);}
      else if(typeof searchOverride!=='undefined'&&!searchOverride&&typeof hasSong==='function')setMusicMode(hasSong());
      updateStack();return;
    }
    // 选中音乐 → 展示完整的 .dock-music 播放器（封面 + 切歌 + 进度条 + 音量）
    if(chosen.kind==='media'){
      capsuleLastKey=chosen.key;capsuleSelected=chosen.key;capsuleSetVisible(false);dockSearch.classList.remove('live-mode');
      searchOverride=false;if(typeof setMusicMode==='function')setMusicMode(true);
      updateStack();return;
    }
    // 实时窗卡片（通知 / AI / 传输 / 下载 / 计时 / 麦克风录屏）
    const switched=capsuleLastKey&&capsuleLastKey!==chosen.key;
    capsuleLastKey=chosen.key;capsuleSelected=chosen.key;
    capsuleSetVisible(true);dockSearch.classList.add('live-mode');
    if(typeof setMusicMode==='function')dock.classList.remove('music-mode');
    updateStack();
    if(switched&&!wheelDir){liveActivity.classList.remove('nb-flip');void liveActivity.offsetWidth;liveActivity.classList.add('nb-flip');}
    const badge=liveActivity.querySelector('.nb-badge'),icon=liveActivity.querySelector('.live-activity-icon'),titleEl=liveActivity.querySelector('.nb-title'),subEl=liveActivity.querySelector('.nb-sub'),actBtn=liveActivity.querySelector('.nb-act'),act2Btn=liveActivity.querySelector('.nb-act2'),disBtn=liveActivity.querySelector('.nb-dismiss'),pager=liveActivity.querySelector('.nb-pager'),prog=liveActivity.querySelector('.nb-progress'),wave=$('capsuleWave');
    const glyph=chosen.icon||({notification:'●',ai:'✦',transfer:'⇧',timer:'◷',media:'♫',search:'⌕',call:'🎙'}[chosen.kind]||'•');
    if(icon){
      const sig=(chosen.iconUrl?'img:'+chosen.iconUrl:chosen.wave?'w:':'g:')+glyph;
      if(icon.dataset.sig!==sig){
        icon.dataset.sig=sig;
        if(chosen.iconUrl){icon.replaceChildren();const im=new Image();im.src=chosen.iconUrl;im.alt='';im.onerror=()=>{icon.textContent=glyph;};icon.appendChild(im);}
        else if(chosen.wave)icon.innerHTML='<span class="live-wave"><i></i><i></i><i></i><i></i></span>';
        else icon.textContent=glyph;
      }
    }
    liveActivity.dataset.kind=chosen.kind||'';
    if(badge)badge.dataset.kind=chosen.kind||'';
    if(titleEl)titleEl.textContent=chosen.title||chosen.text||'';
    if(subEl){const sub=chosen.sub||'';subEl.textContent=sub;subEl.hidden=!sub;}
    if(actBtn){const lbl=chosen.actionLabel||'';actBtn.textContent=lbl;actBtn.hidden=!lbl||!chosen.action;}
    if(act2Btn){const lbl2=chosen.action2Label||'';act2Btn.textContent=lbl2;act2Btn.hidden=!lbl2||!chosen.action2;}
    if(disBtn)disBtn.hidden=!(chosen.dismiss||chosen.kind==='notification');
    if(pager){const idx=all.findIndex(x=>x.key===chosen.key);pager.hidden=all.length<2;if(all.length>=2)pager.textContent=(idx+1)+'/'+all.length;}
    const hasPct=typeof chosen.progress==='number'&&Number.isFinite(chosen.progress);
    if(wave){
      wave.hidden=!hasPct;
      if(hasPct&&wave.firstElementChild){
        const p=Math.max(0,Math.min(100,chosen.progress));
        wave.firstElementChild.style.width=(p<=0?'0%':Math.min(110,p+8)+'%');
      }
    }
    if(prog){prog.hidden=true;}
    liveActivity.title=(chosen.title||chosen.text||'')+(chosen.sub?' · '+chosen.sub:'')+(all.length>1?'（滚轮切换实时窗）':'');
  }
  let focusPrevPriv=null;
  function capsuleEndFocus(doneMsg){
    focusRunning=false;focusRemaining=0;focusEndsAt=0;focusTotal=0;
    if(focusPrevPriv!==null){saveSys({presentationPrivacy:focusPrevPriv});focusPrevPriv=null;}
    if(doneMsg)toast(doneMsg);
    capsuleRender();
  }
  function capsuleToggleTimer(){if(focusRunning){focusRemaining=Math.max(0,focusEndsAt-Date.now());focusRunning=false;focusEndsAt=0;}else if(focusRemaining>0){focusRunning=true;focusEndsAt=Date.now()+focusRemaining;}capsuleRender();}
  function capsuleStartTimer(minutes){
    focusSession=Date.now();focusTotal=Math.max(1,Number(minutes)||25)*60000;focusRemaining=focusTotal;focusRunning=true;focusEndsAt=Date.now()+focusRemaining;capsuleSelected='focus-timer';
    // 专注模式自动联动：暂停通知打扰，计时结束后自动恢复
    if(sysConfig.presentationPrivacy!==true){focusPrevPriv=false;saveSys({presentationPrivacy:true});}
    toast('已开启 '+Math.round(focusTotal/60000)+' 分钟专注模式（已自动静默通知）');
    capsuleRender();
  }
  function capsuleSyncNotifications(list){
    const keep=new Set();
    for(const item of list||[]){const key='notice:'+item.id;keep.add(key);if(capsuleMap.has(key))continue;
      if(item.src==='toast'&&liveRichOk&&sysConfig.notifyCapsule!==false)continue;
      const run=typeof runningList!=='undefined'&&runningList.find(x=>x.proc===item.proc||(typeof aliasProc==='function'&&aliasProc(x.proc)===aliasProc(item.proc)));
      const known=(apps||[]).find(a=>(a.proc&&typeof aliasProc==='function'&&aliasProc(a.proc)===aliasProc(item.proc))||(item.name&&a.name===item.name));
      const rawLabel=run?.name||known?.name||item.name||item.proc||'应用';
      const label=/^weixin$/i.test(rawLabel)?'微信':rawLabel;
      const iconUrl=item.icon||run?.icon||known?.iconUrl||'';
      capsulePut(key,{kind:'notification',priority:4,id:item.id,proc:item.proc,title:label,sub:'有新消息提示',text:label+' 有新提示',icon:'●',iconUrl,actionLabel:'查看',expiresAt:Date.now()+5500,action:()=>{if(run)g.toggleApp?.(run.key);else g.attnOpen?.(item.id);}});
    }
    for(const [key,item] of capsuleMap)if(key.startsWith('notice:')&&!keep.has(key))capsuleMap.delete(key);
    capsuleRender();
  }
  liveActivity?.querySelector('.nb-act')?.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();const c=capsuleSnapshot().find(x=>x.key===capsuleSelected);if(c?.action)c.action();});
  liveActivity?.querySelector('.nb-act2')?.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();const c=capsuleSnapshot().find(x=>x.key===capsuleSelected);if(c?.action2)c.action2();});
  const nbDismissBtn=liveActivity?.querySelector('.nb-dismiss');
  nbDismissBtn?.addEventListener('pointerdown',e=>{e.stopPropagation();});
  nbDismissBtn?.addEventListener('mousedown',e=>{e.stopPropagation();});
  nbDismissBtn?.addEventListener('click',e=>{
    e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();
    const c=capsuleSnapshot().find(x=>x.key===capsuleSelected)||capsuleSnapshot()[0];
    if(!c)return;
    if(c.dismiss){c.dismiss();return;}
    if(c.kind==='notification'){
      capsuleRemove(c.key);
      if(c.rich)g.liveNotifyDismiss?.(c.id).catch?.(()=>{});
      else g.attnDismiss?.(c.id).catch?.(()=>{});
    }
  });
  liveActivity?.addEventListener('click',e=>{
    if(e.target&&e.target.closest('.nb-dismiss,.nb-act,.nb-act2,.nb-right,button'))return;
    const current=capsuleSnapshot().find(x=>x.key===capsuleSelected)||capsuleSnapshot()[0];
    if(current?.action)current.action();
    else if(current?.kind==='notification')g.attnOpen?.(current.id);
  });
  // 3D 层叠卡片滚轮翻页（已调正滚轮方向，并在播放音乐切走无操作 5 秒后自动翻回音乐播放器）
  let nbWheelAt=0,capsuleManualAt=0;
  function animateCapsuleTo(nextKey,dir){
    const list=capsuleSnapshot();
    const next=list.find(x=>x.key===nextKey);if(!next||next.key===capsuleSelected)return;
    const wasMusic=dock.classList.contains('music-mode');
    const fromFace=wasMusic?document.getElementById('dockMusic'):dockSearch;
    if(dockStack&&fromFace){
      const ghost=fromFace.cloneNode(true);
      ghost.removeAttribute('id');ghost.removeAttribute('data-dg');
      ghost.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
      ghost.classList.add('nb-card-ghost');
      dockStack.appendChild(ghost);
      // dir>0 表示向上翻（滚轮上推 deltaY<0）：旧卡上移剥离，新卡从下方弹入；dir<0 表示向下翻（滚轮下拉 deltaY>0）：旧卡下沉，新卡从上方落入
      const outY=dir>0?-26:26,outRot=dir>0?16:-16;
      ghost.animate([
        {transform:'translate3d(0,0,0) scale(1) rotateX(0deg)',opacity:1,filter:'blur(0px)'},
        {transform:`translate3d(0,${outY}px,-24px) scale(0.91) rotateX(${outRot}deg)`,opacity:0,filter:'blur(3px)'}
      ],{duration:320,easing:'cubic-bezier(.22,1,.36,1)',fill:'forwards'}).onfinish=()=>ghost.remove();
    }
    capsuleSelected=next.key;
    if(next.kind==='search'){searchOverride=true;}else if(next.kind==='media'){searchOverride=false;}
    capsuleRender(dir);
    const nowMusic=dock.classList.contains('music-mode');
    const toFace=nowMusic?document.getElementById('dockMusic'):dockSearch;
    if(toFace){
      const inY=dir>0?22:-22,inRot=dir>0?-15:15;
      toFace.animate([
        {transform:`translate3d(0,${inY}px,-20px) scale(0.90) rotateX(${inRot}deg)`,opacity:.18},
        {transform:'translate3d(0,0,0) scale(1.015) rotateX(0deg)',opacity:1,offset:.72},
        {transform:'translate3d(0,0,0) scale(1) rotateX(0deg)',opacity:1}
      ],{duration:380,easing:'cubic-bezier(.22,1.26,.36,1)'});
    }
  }
  function stepCapsuleCard(dir){
    const list=capsuleSnapshot();if(list.length<2)return;
    const i=Math.max(0,list.findIndex(x=>x.key===capsuleSelected));
    const next=list[(i+(dir>0?1:list.length-1))%list.length];
    capsuleManualAt=next.kind==='media'?0:Date.now();
    animateCapsuleTo(next.key,dir);
  }
  dockStack?.addEventListener('wheel',e=>{
    if(e.target.closest('#dmVol'))return;
    const list=capsuleSnapshot();if(list.length<2)return;
    if(document.activeElement===document.getElementById('searchInput')&&document.getElementById('searchInput').value.trim())return;
    e.preventDefault();
    const now=Date.now();if(now-nbWheelAt<160)return;nbWheelAt=now;
    stepCapsuleCard(e.deltaY<0?1:-1);
  },{passive:false});
  liveActivity?.addEventListener('contextmenu',e=>{e.preventDefault();const current=capsuleSnapshot().find(x=>x.key===capsuleSelected);const actions=[];if(current?.kind==='notification')actions.push(['忽略此条',async()=>{if(current.rich)await g.liveNotifyDismiss?.(current.id);else await g.attnDismiss?.(current.id);capsuleRemove(current.key);}]);if(current?.kind==='transfer'&&current.id)actions.push(['停止传输',()=>g.dropTransferCancel?.(current.id)]);if(current?.kind==='call'&&current.key==='act-mic')actions.push(['切换麦克风静音',()=>g.liveMic?.('toggle')]);actions.push(['开始 25 分钟专注',()=>capsuleStartTimer(25)],['开始 50 分钟专注',()=>capsuleStartTimer(50)]);if(focusRemaining||focusRunning)actions.push([focusRunning?'暂停专注计时':'继续专注计时',capsuleToggleTimer],['重置专注计时',()=>{focusRunning=false;focusRemaining=0;focusEndsAt=0;focusTotal=0;capsuleRender();}]);showMenu(e.clientX,e.clientY,actions);});
  dockSearch.addEventListener('contextmenu',e=>{if(e.target.closest('#liveActivity'))return;e.preventDefault();e.stopPropagation();const actions=[['开始 25 分钟专注',()=>capsuleStartTimer(25)],['开始 50 分钟专注',()=>capsuleStartTimer(50)]];if(focusRemaining||focusRunning)actions.push([focusRunning?'暂停专注计时':'继续专注计时',capsuleToggleTimer],['重置专注计时',()=>{focusRunning=false;focusRemaining=0;focusEndsAt=0;focusTotal=0;capsuleRender();}]);showMenu(e.clientX,e.clientY,actions);});
  liveActivity?.addEventListener('pointerenter',()=>{liveActivity.dataset.hovering='1';});liveActivity?.addEventListener('pointerleave',()=>{delete liveActivity.dataset.hovering;});
  setInterval(()=>{
    const now=Date.now(),dt=Math.min(1000,Math.max(0,now-capsuleLastTick));capsuleLastTick=now;
    const current=capsuleMap.get(capsuleSelected);if(current?.kind==='notification'&&liveActivity?.dataset.hovering==='1'&&current.expiresAt)current.expiresAt+=dt;
    for(const [key,item] of capsuleMap)if(item.expiresAt&&item.expiresAt<=now)capsuleMap.delete(key);
    if(focusRunning&&focusEndsAt<=now){capsuleEndFocus('专注计时结束，已恢复通知');return;}
    // 播放音乐时，若滚轮切到了其他胶囊，鼠标移开且无输入 5 秒后自动卡片翻回音乐播放器
    if(capsuleManualAt&&typeof mediaPlaying==='function'&&mediaPlaying()){
      const sIn=document.getElementById('searchInput');
      const busy=(sIn&&(document.activeElement===sIn||sIn.value.trim()))||(dockStack&&dockStack.matches(':hover'))||(noticeCard&&noticeCard.matches(':hover'));
      if(busy){capsuleManualAt=now;}
      else if(now-capsuleManualAt>=5000){
        const med=capsuleSnapshot().find(x=>x.kind==='media');
        if(med&&capsuleSelected!==med.key){capsuleManualAt=0;animateCapsuleTo(med.key,-1);return;}
        capsuleManualAt=0;
      }
    }
    capsuleRender();
  },250);

  // Local file drops are converted into an explicit choice; no file is copied or sent to AI until the user picks a target.
  // ---------- 0.7.8 灵动胶囊：通知展开卡片 + 实时活动源（麦克风/摄像头/录屏/下载） ----------
  const noticeCard=document.createElement('section');noticeCard.className='notice-card glass';noticeCard.id='noticeCard';noticeCard.setAttribute('role','status');noticeCard.setAttribute('aria-live','polite');
  noticeCard.innerHTML='<div class="nc-icon"></div><div class="nc-main"><div class="nc-head"><strong class="nc-app"></strong><span class="nc-time"></span><span class="nc-count"></span></div><div class="nc-title"></div><div class="nc-body"></div></div><div class="nc-actions"><button type="button" class="nc-open">打开</button><button type="button" class="nc-ignore">忽略</button></div><i class="nc-timer"><b></b></i>';
  dock.appendChild(noticeCard);
  let liveRichOk=false,liveActivityState={mic:[],cam:[],rec:[],micMuted:null},liveDownloads=[],noticeShownKey='';
  const NOTICE_MS=6500;
  function fmtBytes(n){n=Number(n)||0;return n>=1073741824?(n/1073741824).toFixed(2)+' GB':n>=1048576?(n/1048576).toFixed(1)+' MB':n>=1024?Math.round(n/1024)+' KB':n+' B';}
  function noticeTime(t){const d=new Date(Number(t)||Date.now());return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');}
  function noticeIcon(item){const box=noticeCard.querySelector('.nc-icon');box.replaceChildren();if(item.iconUrl){const im=new Image();im.src=item.iconUrl;im.alt='';im.onerror=()=>{box.textContent=(item.app||'?').slice(0,1);};box.appendChild(im);}else box.textContent=(item.app||'通').slice(0,1);}
  function noticeRender(chosen,wheelDir=0){
    const show=!!(chosen&&chosen.kind==='notification'&&chosen.rich&&sysConfig.presentationPrivacy!==true&&sysConfig.capsuleHidden!==true);
    if(!show){if(noticeCard.classList.contains('open')){noticeCard.classList.remove('open');noticeShownKey='';}return;}
    if(noticeShownKey!==chosen.key){
      const switched=!!noticeShownKey;
      noticeShownKey=chosen.key;noticeIcon(chosen);
      noticeCard.querySelector('.nc-app').textContent=chosen.app||'通知';
      noticeCard.querySelector('.nc-time').textContent=noticeTime(chosen.time);
      noticeCard.querySelector('.nc-title').textContent=chosen.title||'';
      noticeCard.querySelector('.nc-body').textContent=chosen.body||'';
      noticeCard.querySelector('.nc-body').hidden=!chosen.body;
      // 重新触发倒计时条动画
      const bar=noticeCard.querySelector('.nc-timer b');bar.style.animation='none';void bar.offsetWidth;bar.style.animation='';bar.style.animationDuration=Math.max(800,(chosen.expiresAt||Date.now()+NOTICE_MS)-Date.now())+'ms';
      if(switched&&wheelDir){
        const inY=wheelDir>0?18:-18;
        noticeCard.animate([
          {transform:`translateX(-50%) translateY(${inY}px) scale(0.93)`,opacity:.25},
          {transform:'translateX(-50%) translateY(0) scale(1)',opacity:1}
        ],{duration:320,easing:'cubic-bezier(.22,1.24,.36,1)'});
      }
    }
    const more=capsuleSnapshot().filter(x=>x.kind==='notification'&&x.key!==chosen.key).length;
    noticeCard.querySelector('.nc-count').textContent=more?'还有 '+more+' 条 · 滚轮切换':'';
    if(!noticeCard.classList.contains('open')){noticeCard.classList.add('open');}
  }
  function noticeCurrent(){const c=capsuleSnapshot().find(x=>x.key===capsuleSelected);return c&&c.kind==='notification'&&c.rich?c:null;}
  noticeCard.querySelector('.nc-open').addEventListener('click',e=>{e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();const c=noticeCurrent();if(!c)return;capsuleRemove(c.key);g.liveNotifyOpen?.(c.id);});
  noticeCard.querySelector('.nc-ignore').addEventListener('click',e=>{e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();const c=noticeCurrent();if(!c)return;capsuleRemove(c.key);g.liveNotifyDismiss?.(c.id);});
  noticeCard.addEventListener('click',e=>{if(e.target&&e.target.closest('.nc-actions,button'))return;const c=noticeCurrent();if(c){capsuleRemove(c.key);g.liveNotifyOpen?.(c.id);}});
  noticeCard.addEventListener('pointerenter',()=>{noticeCard.dataset.hovering='1';noticeCard.classList.add('paused');g.setMouseIgnore?.(false);});
  noticeCard.addEventListener('pointerleave',()=>{delete noticeCard.dataset.hovering;noticeCard.classList.remove('paused');});
  noticeCard.addEventListener('wheel',e=>{const list=capsuleSnapshot();if(list.length<2)return;e.preventDefault();const now=Date.now();if(now-nbWheelAt<160)return;nbWheelAt=now;stepCapsuleCard(e.deltaY<0?1:-1);},{passive:false});
  // 悬停卡片时暂停自动收起（与胶囊悬停共用同一计时逻辑）
  setInterval(()=>{if(noticeCard.dataset.hovering!=='1')return;const c=capsuleMap.get(capsuleSelected);if(c?.kind==='notification'&&c.expiresAt)c.expiresAt+=250;},250);
  g.onLiveStatus?.(s=>{liveRichOk=!!(s&&s.ok);});
  g.liveGet?.().then(r=>{if(r?.status)liveRichOk=!!r.status.ok;if(r?.activity){liveActivityState=r.activity;capsuleRender();}}).catch(()=>{});
  g.onLiveNotify?.(n=>{
    if(!n||sysConfig.presentationPrivacy===true||sysConfig.notifyCapsule===false)return;
    liveRichOk=true;
    if(typeof expandDockNow==='function')expandDockNow();
    const title=String(n.title||'').trim(),body=String(n.body||'').trim();
    capsulePut('toast:'+n.id,{kind:'notification',rich:true,priority:4,id:n.id,app:n.app,time:n.time,title:n.app||'通知',sub:title||body||'新通知',body,iconUrl:n.icon||'',
      text:(n.app||'通知')+' · '+(title||body||'新通知'),icon:'●',actionLabel:'打开',minUntil:Date.now()+5500,expiresAt:Date.now()+8000,
      action:()=>{capsuleRemove('toast:'+n.id);g.liveNotifyOpen?.(n.id);}});
  });
  g.onLiveNotifyRemoved?.(id=>{
    const k='toast:'+id,it=capsuleMap.get(k);
    if(!it)return;
    const rem=it.minUntil?it.minUntil-Date.now():0;
    if(rem>0){setTimeout(()=>{if(capsuleMap.get(k)===it)capsuleRemove(k);},rem);return;}
    capsuleRemove(k);
  });
  g.onLiveActivity?.(a=>{liveActivityState=a||{mic:[],cam:[],rec:[],micMuted:null};capsuleRender();});
  const DL_DONE_HOLD_MS = 10000;
  let dlHovering = false;
  liveActivity?.addEventListener('pointerenter', () => { dlHovering = true; });
  liveActivity?.addEventListener('pointerleave', () => { dlHovering = false; });
  setInterval(() => {
    if (!liveDownloads.some((d) => d.done)) return;
    const now = Date.now();
    for (const d of liveDownloads) {
      if (!d.done) continue;
      if (!d._localDoneAt) d._localDoneAt = now;
      if (dlHovering) { d._localDoneAt += 200; continue; }
      if (now - d._localDoneAt >= DL_DONE_HOLD_MS) {
        g.liveDismissDownload?.(d.path);
      }
    }
    capsuleRender();
  }, 200);
  g.onLiveDownloads?.(list=>{
    const prevMap = new Map(liveDownloads.map((x) => [x.path, x._localDoneAt || 0]));
    liveDownloads = (Array.isArray(list) ? list : []).map((d) => {
      if (d.done) d._localDoneAt = prevMap.get(d.path) || Date.now();
      return d;
    });
    capsuleRender();
  });
  // 实时活动 → 三星实时窗条目（双行结构 + 液态海浪进度条 + 下载完成 10 秒倒计时自动收起）
  function liveActivityItems(){
    const out=[],a=liveActivityState||{};
    if(sysConfig.callActivity!==false&&a.mic&&a.mic.length){const muted=a.micMuted===true;out.push({key:'act-mic',kind:'call',priority:2,created:1,wave:!muted,title:muted?'麦克风已静音':'麦克风使用中',sub:a.mic.slice(0,3).join('、'),text:(muted?'麦克风已静音':'麦克风使用中')+' · '+a.mic.slice(0,3).join('、'),icon:muted?'⊘':'🎙',actionLabel:muted?'取消静音':'静音',action:()=>g.liveMic?.('toggle')});}
    if(sysConfig.callActivity!==false&&a.cam&&a.cam.length)out.push({key:'act-cam',kind:'call',priority:2,created:2,title:'摄像头使用中',sub:a.cam.slice(0,3).join('、'),text:'摄像头使用中 · '+a.cam.slice(0,3).join('、'),icon:'◉',actionLabel:'设置',action:()=>g.liveOpenSettings?.('cam')});
    if(sysConfig.callActivity!==false&&a.rec&&a.rec.length)out.push({key:'act-rec',kind:'call',priority:2,created:3,wave:true,title:'正在录屏',sub:a.rec.join('、'),text:'录屏软件运行中 · '+a.rec.join('、'),icon:'⏺',actionLabel:'',action:null});
    if(sysConfig.downloadActivity!==false)for(const d of liveDownloads.slice(0,4)){
      const iconUrl=d.icon?'data:image/png;base64,'+d.icon:'';
      const srcTag=d.appName?d.appName+' · ':'';
      if(d.done){
        const doneAt = d._localDoneAt || Date.now();
        const leftMs = Math.max(0, DL_DONE_HOLD_MS - (Date.now() - doneAt));
        const leftSec = Math.max(1, Math.ceil(leftMs / 1000));
        const pct = Math.max(0, Math.min(100, (leftMs / DL_DONE_HOLD_MS) * 100));
        out.push({
          key:'dl:'+d.path,kind:'transfer',priority:3,created:4,icon:'✓',iconUrl,
          title:d.name,
          sub:'下载完成 · '+srcTag+fmtBytes(d.size)+' · '+leftSec+'s',
          text:'下载完成 · '+d.name,
          progress:pct,
          actionLabel:'目录',action:()=>{g.liveShowFile?.(d.path);g.liveDismissDownload?.(d.path);},
          action2Label:'打开',action2:()=>{g.liveOpenFile?.(d.path);g.liveDismissDownload?.(d.path);},
          dismiss:()=>g.liveDismissDownload?.(d.path),
        });
      }else{
        const hasTotal=d.totalBytes>0&&d.pct>=0;
        const sizeStr=hasTotal?(fmtBytes(d.size)+' / '+fmtBytes(d.totalBytes)+' ('+d.pct+'%)'):fmtBytes(d.size);
        // 即使未知总大小也不来回乱跑，改为随已下载大小平滑向右填充
        const smoothPct=hasTotal?d.pct:Math.min(92,Math.max(12,Math.round(14+78*(1-Math.exp(-(d.size||0)/(40*1024*1024))))));
        out.push({
          key:'dl:'+d.path,kind:'transfer',priority:2,created:4,icon:'⇩',iconUrl,
          title:d.name,
          sub:srcTag+sizeStr+(d.speed>0?' · '+fmtBytes(d.speed)+'/s':''),
          text:'下载中 · '+d.name,
          progress:smoothPct,
          actionLabel:'目录',action:()=>g.liveShowFile?.(d.path),
        });
      }
    }
    return out;
  }
  // 外部拖放：保持窗口原尺寸不触发 setBounds（避免中断 Windows OLE 拖放），仅解除鼠标穿透接收文件
  let dropZoneSig='';
  function reportDropZones(){const zones=[],seen=new Set();for(const el of [dockBar,dockStack.classList.contains('stack-open')?dockStack:null,dockSearch]){if(!el||seen.has(el))continue;seen.add(el);const r=el.getBoundingClientRect();if(r.width>4&&r.height>4)zones.push({x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height)});}const sig=JSON.stringify(zones);if(sig!==dropZoneSig){dropZoneSig=sig;g.setDropZones?.(zones);}}
  setInterval(reportDropZones,600);window.addEventListener('resize',()=>setTimeout(reportDropZones,30));
  g.onExternalDrag?.(on=>{dock.classList.toggle('external-drag',on);if(on){if(typeof setMousePass==='function')setMousePass(false);else g.setMouseIgnore?.(false);}else{dock.classList.remove('file-drop-hover');setTimeout(()=>{if(typeof syncMousePass==='function')syncMousePass();},120);}});
  // 阻止 #searchInput 拦截文件拖放，确保拖到灵动胶囊任何位置都弹出处理卡片
  const acceptFileDrop=(e)=>{
    if(e.target.closest('.slot'))return;
    const files=Array.from(e.dataTransfer?.files||[]);
    if(!files.length)return;
    e.preventDefault();e.stopPropagation();
    dock.classList.remove('file-drop-hover','external-drag');
    const paths=files.map(f=>g.filePath?.(f)||f.path).filter(Boolean);
    if(paths.length)dropShow(paths);
  };
  dockStack?.addEventListener('dragover',e=>{if([...((e.dataTransfer&&e.dataTransfer.types)||[])].includes('Files')){e.preventDefault();e.stopPropagation();if(e.dataTransfer)e.dataTransfer.dropEffect='copy';dock.classList.add('file-drop-hover');}},true);
  dockStack?.addEventListener('drop',acceptFileDrop,true);
  // 未落在 Dock 落点上的文件不能让窗口导航到该文件
  document.addEventListener('dragover',e=>{if(!e.defaultPrevented&&[...((e.dataTransfer&&e.dataTransfer.types)||[])].includes('Files')){e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='none';}});
  document.addEventListener('drop',e=>{if(!e.defaultPrevented)e.preventDefault();dock.classList.remove('file-drop-hover','external-drag');});
  const dropMask=document.createElement('div');dropMask.className='file-drop-mask';dropMask.innerHTML='<section class="file-drop-card glass" id="dropCard" role="dialog" aria-modal="true"><header><div><strong>处理拖入文件</strong><small class="drop-summary"></small></div><button class="drop-x" type="button" aria-label="关闭">×</button></header><div class="drop-files"></div><div class="drop-openwith"></div><div class="drop-progress"><i></i></div><div class="drop-status">选择文件的去向</div><div class="drop-actions"><button class="st-chip drop-open-file" type="button">直接打开</button><button class="st-chip drop-save" type="button">保存到指定目录</button><button class="st-chip drop-nas" type="button">直传 NAS</button><button class="st-chip drop-ai" type="button" hidden>交给 AI 处理</button><button class="st-chip drop-cancel" type="button">取消</button><button class="st-chip drop-open" type="button" hidden>打开目标目录</button></div></section>';
  document.body.appendChild(dropMask);
  const dropCard=dropMask.querySelector('.file-drop-card'),dropStatus=dropMask.querySelector('.drop-status'),dropBar=dropMask.querySelector('.drop-progress i'),dropOw=dropMask.querySelector('.drop-openwith');let droppedFiles=[],dropTransferId='';
  async function dropShow(paths){
    if(typeof expandDockNow==='function')expandDockNow();
    if(typeof setMousePass==='function')setMousePass(false);
    droppedFiles=paths.slice(0,20);dropTransferId='';dropBar.style.width='0';
    dropCard.querySelector('.drop-files').textContent=droppedFiles.map(x=>x.split(/[\\/]/).pop()).join('、');
    dropCard.querySelector('.drop-summary').textContent=droppedFiles.length+' 个文件';
    dropStatus.textContent='选择文件的去向';
    const openFileBtn=dropCard.querySelector('.drop-open-file');
    if(openFileBtn)openFileBtn.hidden=droppedFiles.length!==1;
    const nasBtn=dropCard.querySelector('.drop-nas'),aiBtn=dropCard.querySelector('.drop-ai');
    nasBtn.hidden=false; nasBtn.disabled=false;
    aiBtn.hidden=!aiConfigured; aiBtn.disabled=false;
    dropCard.querySelector('.drop-cancel').textContent='取消';
    dropCard.querySelector('.drop-open').hidden=true;
    dropOw.replaceChildren();
    if(droppedFiles.length===1){
      g.fileOpenWith?.(droppedFiles[0]).then(res=>{
        if(!res||!res.ok||!Array.isArray(res.items)||!res.items.length)return;
        dropOw.replaceChildren();
        res.items.slice(0,5).forEach(app=>{
          const b=document.createElement('button');b.type='button';b.className='drop-ow-btn';
          if(app.icon){const im=new Image();im.src='data:image/png;base64,'+app.icon;b.appendChild(im);}
          const sp=document.createElement('span');sp.textContent='用 '+app.name+' 打开';b.appendChild(sp);
          b.onclick=async()=>{const r=await g.fileOpenWithApp?.(app.exe,droppedFiles[0]);if(r&&r.ok)dropHide();else toast(r?.error||'打开失败');};
          dropOw.appendChild(b);
        });
      }).catch(()=>{});
    }
    dropMask.classList.add('open');
    glassForce=true;
  }
  function dropHide(){dropMask.classList.remove('open');droppedFiles=[];dropTransferId='';glassForce=true;}
  dropCard.querySelector('.drop-x').addEventListener('click',dropHide);
  dropCard.querySelector('.drop-open-file')?.addEventListener('click',async()=>{
    if(!droppedFiles[0])return;
    const r=await g.liveOpenFile?.(droppedFiles[0]);
    if(r&&r.ok)dropHide();else dropStatus.textContent=r?.error||'无法打开文件';
  });
  dropCard.querySelector('.drop-save').addEventListener('click',async()=>{
    const r=await g.fileSaveCopy?.(droppedFiles);
    if(r&&r.ok){toast('已保存 '+r.copied+' 个文件');dropHide();}
    else if(r&&!r.canceled)dropStatus.textContent=r.error||'保存失败';
  });
  dropCard.querySelector('.drop-cancel').addEventListener('click',async()=>{if(dropTransferId){await g.dropTransferCancel?.(dropTransferId);dropStatus.textContent='正在停止复制…';return;}dropHide();});
  dropCard.querySelector('.drop-open').addEventListener('click',()=>g.dropTransferOpenTarget?.());
  dropCard.querySelector('.drop-nas').addEventListener('click',async()=>{
    let nasTarget=await g.dropNasTargetGet?.().catch(()=>'');
    if(!nasTarget){
      const picked=await g.dropNasTargetPick?.().catch(()=>null);
      if(!picked||!picked.ok){if(picked&&picked.error)dropStatus.textContent=picked.error;return;}
      nasTarget=picked.target;
    }
    dropCard.querySelector('.drop-nas').disabled=true;dropCard.querySelector('.drop-ai').disabled=true;dropStatus.textContent='正在连接 NAS…';
    const r=await g.dropTransferStart?.(droppedFiles);if(!r?.ok){dropStatus.textContent=r?.error||'无法开始传输';dropCard.querySelector('.drop-nas').disabled=false;dropCard.querySelector('.drop-ai').disabled=false;return;}dropTransferId=r.id;dropCard.querySelector('.drop-cancel').textContent='停止';
  });
  dropCard.querySelector('.drop-ai').addEventListener('click',async()=>{
    dropCard.querySelector('.drop-nas').disabled=true;dropCard.querySelector('.drop-ai').disabled=true;dropStatus.textContent='正在读取文件…';
    const r=await g.dropAnalyze?.(droppedFiles);if(!r?.ok){capsuleRemove('drop-ai');dropStatus.textContent=r?.error||'AI 处理失败';dropCard.querySelector('.drop-nas').disabled=false;dropCard.querySelector('.drop-ai').disabled=false;return;}
    const names=(r.files||[]).join('、'),summary=String(r.text||'处理完成').replace(/\s+/g,' ').slice(0,64);dropHide();openAiChat('',false);aiChat.push({role:'user',text:'请总结我拖入的文件：'+names},{role:'assistant',text:r.text});renderAiChat();capsulePut('drop-ai',{kind:'ai',priority:3,text:'AI 已完成 · '+summary,icon:'✓',expiresAt:Date.now()+7000,action:()=>openAiChat('',false)});if(!capsuleSnapshot().some(x=>x.kind==='notification')){capsuleSelected='drop-ai';capsuleRender();}
  });
  g.onDropProgress?.(d=>{
    if(!d)return;
    if(d.phase==='analyzing'||d.phase==='ai-request')capsulePut('drop-ai',{kind:'ai',priority:3,title:d.phase==='ai-request'?'AI 正在分析文件':'正在读取文件',sub:d.name||'请稍候…',text:d.phase==='ai-request'?'AI 正在分析拖入文件…':'AI 正在读取 '+(d.name||'文件'),icon:'✦',actionLabel:'查看',action:()=>openAiChat('',false)});
    else if(d.phase==='copying'){const pct=d.totalBytes?Math.min(100,Math.floor(d.doneBytes/d.totalBytes*100)):0;capsulePut('drop-transfer',{kind:'transfer',priority:2,id:d.id,title:'正在直传 NAS · '+pct+'%',sub:d.name||'',progress:pct,text:'正在传输到 NAS · '+pct+'%',icon:'⇧',actionLabel:'目录',action:()=>g.dropTransferOpenTarget?.()});}
    else if(d.phase==='done'&&d.id){capsulePut('drop-transfer',{kind:'transfer',priority:2,id:d.id,title:d.cancelled?'NAS 传输已停止':d.ok?'NAS 传输完成':'NAS 传输部分失败',sub:'点击打开目标目录',progress:d.ok?100:null,text:d.cancelled?'NAS 传输已停止':d.ok?'NAS 传输完成':'NAS 传输部分失败',icon:d.ok?'✓':'!',actionLabel:'打开',expiresAt:Date.now()+4000,action:()=>g.dropTransferOpenTarget?.()});}
    else if(d.phase==='error')capsuleRemove('drop-transfer');
    if(!dropMask.classList.contains('open'))return;
    if(d.id&&dropTransferId&&d.id!==dropTransferId)return;
    if(d.phase==='analyzing')dropStatus.textContent='正在读取：'+(d.name||'文件')+' · '+d.current+'/'+d.totalFiles;
    else if(d.phase==='ai-request')dropStatus.textContent='文件已读取，AI 正在处理…';
    if(d.phase==='copying'){dropTransferId=d.id||dropTransferId;dropStatus.textContent='正在复制：'+(d.name||'准备文件')+' · '+d.doneFiles+'/'+d.totalFiles+' 个文件';dropBar.style.width=(d.totalBytes?Math.min(100,d.doneBytes/d.totalBytes*100):0)+'%';}
    else if(d.phase==='done'){dropStatus.textContent=d.cancelled?'已停止；已完成 '+d.doneFiles+' 个文件':d.ok?'传输完成：'+d.doneFiles+' 个文件'+(d.target?' → '+d.target:''):'传输部分失败：完成 '+d.doneFiles+' 个文件'+(d.failed?.length?'，失败 '+d.failed.length+' 个':'');dropTransferId='';dropCard.querySelector('.drop-cancel').textContent='关闭';dropCard.querySelector('.drop-open').hidden=!d.doneFiles;}
    else if(d.phase==='error'){dropStatus.textContent=d.error||'传输失败';dropTransferId='';dropCard.querySelector('.drop-nas').disabled=false;dropCard.querySelector('.drop-ai').disabled=false;}
  });
  dock.addEventListener('dragenter',e=>{if([...((e.dataTransfer&&e.dataTransfer.types)||[])].includes('Files')){e.preventDefault();dock.classList.add('file-drop-hover');}});
  dock.addEventListener('dragover',e=>{if([...((e.dataTransfer&&e.dataTransfer.types)||[])].includes('Files')){e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='copy';}});
  dock.addEventListener('dragleave',e=>{if(!dock.contains(e.relatedTarget))dock.classList.remove('file-drop-hover');});
  dock.addEventListener('drop',e=>{if(e.target.closest('.slot'))return;e.preventDefault();dock.classList.remove('file-drop-hover');const paths=Array.from(e.dataTransfer?.files||[]).map(f=>g.filePath?.(f)||f.path).filter(Boolean);if(paths.length)dropShow(paths);});

  // Accent sampled from local wallpaper preview/file.
  let accent = [91, 141, 239], targetAccent = accent.slice();
  let lastAccentKey = '', lastAccentReportKey = '', lastAccentReportAt = 0;
  function setAccent() {
    const r = accent[0] | 0, gg = accent[1] | 0, b = accent[2] | 0;
    const key = `${r},${gg},${b}`;
    if (key === lastAccentKey) return;
    lastAccentKey = key;
    document.documentElement.style.setProperty('--accent', `rgb(${r},${gg},${b})`);
    document.documentElement.style.setProperty('--accent-soft', `rgba(${r},${gg},${b},.20)`);
    document.documentElement.style.setProperty('--accent-glow', `rgba(${r},${gg},${b},.55)`);
    const luminance = (r * 299 + gg * 587 + b * 114) / 1000;
    document.documentElement.dataset.lightBackground = luminance > 158 ? 'true' : 'false';
    const now = performance.now();
    const settled = Math.abs(targetAccent[0] - accent[0]) + Math.abs(targetAccent[1] - accent[1]) + Math.abs(targetAccent[2] - accent[2]) < 2.5;
    if (key !== lastAccentReportKey && (settled || now - lastAccentReportAt > 500)) {
      lastAccentReportKey = key;
      lastAccentReportAt = now;
      g.accentReport?.([r, gg, b]);
    }
  }
  async function sampleAccent() {
    try {
      const src = await g.getAccentSource(); if (!src || !src.image) return;
      const img = new Image(); img.onload = () => {
        try {
          const c = document.createElement('canvas'); c.width = 32; c.height = 18;
          const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img,0,0,32,18);
          const px = x.getImageData(0,0,32,18).data; let r=0,gg=0,b=0,n=0;
          for(let i=0;i<px.length;i+=4){ if(px[i+3]<200)continue; r+=px[i];gg+=px[i+1];b+=px[i+2];n++; }
          if(n) targetAccent=[r/n,gg/n,b/n];
        } catch (_) {}
      }; img.src = src.image;
    } catch (_) {}
  }
  setAccent(); sampleAccent(); setInterval(sampleAccent, 12000);

  function dockIsTop() {
    const p = String((sysConfig && sysConfig.position) || dock.dataset.pos || '');
    return p.indexOf('top') === 0;
  }
  function capsuleIsTop() {
    return !dockIsTop() && !!(sysConfig && sysConfig.capsulePos === 'top');
  }
  function syncCapsuleMount() {
    const floatTop = capsuleIsTop();
    if (floatTop) {
      if (dockStack.parentElement !== document.body) document.body.appendChild(dockStack);
      dockStack.classList.add('capsule-float-top');
      if (typeof noticeCard !== 'undefined' && noticeCard) {
        if (noticeCard.parentElement !== document.body) document.body.appendChild(noticeCard);
        noticeCard.classList.add('notice-top');
      }
    } else {
      if (dockStack.parentElement !== dock) dock.insertBefore(dockStack, dockBar);
      dockStack.classList.remove('capsule-float-top');
      if (typeof noticeCard !== 'undefined' && noticeCard) {
        if (noticeCard.parentElement !== dock) dock.appendChild(noticeCard);
        noticeCard.classList.remove('notice-top');
      }
    }
  }
  // Anchor a panel beside the dock and keep it on-screen, adapting to top vs bottom dock.
  // Clamp maxHeight so a tall panel (settings 600px) fits between the dock and the screen
  // edge on both orientations — a top dock on a short screen would otherwise push it off.
  function placePanel(el, width, gap, centerX, stackR) {
    if (!el) return;
    el.style.left = Math.max(12, Math.min(window.innerWidth - width - 12, centerX - width / 2)) + 'px';
    if (dockIsTop()) {
      const top = stackR.bottom + gap;
      el.style.top = top + 'px'; el.style.bottom = 'auto';
      el.style.maxHeight = Math.max(120, window.innerHeight - top - 12) + 'px';
    } else {
      const bottom = Math.max(96, window.innerHeight - stackR.top + gap);
      el.style.bottom = bottom + 'px'; el.style.top = 'auto';
      el.style.maxHeight = Math.max(120, stackR.top - gap - 12) + 'px';
    }
  }
  function positionPanels() {
    const dockR = dock.getBoundingClientRect();
    const stackR = dockStack.getBoundingClientRect();
    // Always derive the horizontal anchor from the painted Dock bar, not from
    // whichever carousel item happens to be visible. This keeps every panel
    // locked to the Dock when search/music mode changes.
    const barRect = dockBar.getBoundingClientRect();
    const centerX = barRect.left + barRect.width / 2;
    const floatTop = capsuleIsTop();
    // 当胶囊在屏幕上方而 Dock 在下方时，开始菜单/文件夹/设置仍贴紧底部 Dock 向上展开，音乐与搜索面板从顶部胶囊向下展开
    const dockAnchor = floatTop ? barRect : stackR;
    placePanel(grid, 960, 14, centerX, dockAnchor);
    placePanel($('folderPanel'), 960, 14, centerX, dockAnchor);
    placePanel($('settingsPanel'), 820, 14, centerX, dockAnchor);
    const pp = $('playerPanel');
    if (floatTop && pp) {
      const w = Math.min(960, window.innerWidth - 24);
      const c = stackR.width ? stackR.left + stackR.width / 2 : window.innerWidth / 2;
      pp.style.left = Math.round(Math.max(12, Math.min(window.innerWidth - w - 12, c - w / 2))) + 'px';
      pp.style.top = Math.round(stackR.bottom + 10) + 'px';
      pp.style.bottom = 'auto';
      pp.style.maxHeight = Math.max(140, window.innerHeight - stackR.bottom - 24) + 'px';
    } else {
      placePanel(pp, 960, 14, centerX, stackR);
    }
    const sr = $('searchResults');
    // 0.5.5: centre the results on the search bar using the popup's real width. It used to assume a
    // 760px popup (left = centre - 380) while the CSS width is 520px, so it sat 120px left of centre.
    const srW = sr.offsetWidth || Math.min(520, window.innerWidth * 0.94);
    const srC = stackR.width ? stackR.left + stackR.width / 2 : centerX;
    sr.style.left = Math.round(Math.max(12, Math.min(window.innerWidth - srW - 12, srC - srW / 2))) + 'px';
    if (dockIsTop() || floatTop) { sr.style.top = (stackR.bottom + 8) + 'px'; sr.style.bottom = 'auto'; }
    else { sr.style.bottom = Math.max(130, window.innerHeight - stackR.top + 8) + 'px'; sr.style.top = 'auto'; }
  }

  // Drag-to-reorder pinned dock icons. Pointer-based (not HTML5 DnD): the dock is a
  // transparent always-on-top window that flips setIgnoreMouseEvents on hover, and a native
  // drag suppresses the mousemove/elementFromPoint the magnification + click-through rely on.
  // We reorder the live slots during the drag (same element keeps pointer capture) and only
  // persist to main.js on pointer-up, so the broadcast re-render never swaps the element out.
  // 丝滑 Pointer 拖拽排序引擎：支持 Dock（水平/垂直、固定栏/运行栏）与开始菜单自由排序，以及开始菜单直接拖到 Dock 固定
  let drag = null, suppressClick = false;
  function createDragGhost(sourceEl, cx, cy) {
    const ghost = document.createElement('div');
    ghost.className = 'cd-drag-ghost';
    const ic = sourceEl.querySelector('.app-icon, .app-glyph, .app-letter');
    if (ic) {
      const cl = ic.cloneNode(true);
      cl.style.width = '48px'; cl.style.height = '48px';
      ghost.appendChild(cl);
    }
    ghost.style.transform = `translate3d(${(cx - 28).toFixed(1)}px, ${(cy - 28).toFixed(1)}px, 0) scale(1.14)`;
    document.body.appendChild(ghost);
    return ghost;
  }
  function landAndRemoveGhost(ghost, targetEl, onDone) {
    if (!ghost) { onDone?.(); return; }
    const r = targetEl && targetEl.isConnected ? targetEl.getBoundingClientRect() : null;
    if (r && r.width > 0) {
      ghost.style.transition = 'transform .18s cubic-bezier(.22,1,.36,1), opacity .18s ease';
      ghost.style.transform = `translate3d(${(r.left + r.width / 2 - 28).toFixed(1)}px, ${(r.top + r.height / 2 - 28).toFixed(1)}px, 0) scale(1)`;
      ghost.style.opacity = '0.25';
      setTimeout(() => { ghost.remove(); onDone?.(); }, 185);
    } else {
      ghost.remove(); onDone?.();
    }
  }
  function isDockVertical() {
    const p = String(dock.dataset.pos || '');
    return p === 'left' || p === 'right';
  }
  function onDragMove(e) {
    if (!drag || drag.kind !== 'dock') return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
    if (!drag.moved) {
      drag.moved = true;
      drag.container = drag.el.parentElement === runningSlots ? runningSlots : appSlots;
      drag.el.classList.add('dragging-placeholder');
      drag.ghost = createDragGhost(drag.el, e.clientX, e.clientY);
      if (typeof setMousePass === 'function') setMousePass(false);
    }
    if (drag.ghost) {
      drag.ghost.style.transform = `translate3d(${(e.clientX - 28).toFixed(1)}px, ${(e.clientY - 28).toFixed(1)}px, 0) scale(1.14)`;
    }
    const cont = drag.container || appSlots;
    const vert = isDockVertical();
    const others = [...cont.querySelectorAll('.slot:not(.leaving)')].filter(el => el !== drag.el);
    let before = null;
    for (const el of others) {
      const r = el.getBoundingClientRect();
      const mid = vert ? (r.top + r.height / 2) : (r.left + r.width / 2);
      const cur = vert ? e.clientY : e.clientX;
      if (cur < mid) { before = el; break; }
    }
    const snap = flipSnapshot(); let movedNow = false;
    if (before) { if (before !== drag.el.nextElementSibling) { cont.insertBefore(drag.el, before); movedNow = true; } }
    else if (cont.lastElementChild !== drag.el) { cont.appendChild(drag.el); movedNow = true; }
    if (movedNow) { snap.delete(drag.el._key); flipPlay(snap, new Set()); }
  }
  function endDrag() {
    if (!drag || drag.kind !== 'dock') return;
    const el = drag.el, moved = drag.moved, ghost = drag.ghost;
    drag = null;
    if (moved) {
      suppressClick = true;
      const order = [
        ...appSlots.querySelectorAll('.slot:not(.leaving)'),
        ...runningSlots.querySelectorAll('.slot:not(.leaving)')
      ].map(s => s._app ? s._app.path : s._path).filter(Boolean);
      const uniq = [...new Set(order)];
      landAndRemoveGhost(ghost, el, () => {
        if (el && el.isConnected) { el.classList.remove('dragging-placeholder'); if (el._mag) el._mag.last = null; }
      });
      if (uniq.length && g.appReorder) g.appReorder(uniq);
    } else {
      if (ghost) ghost.remove();
      if (el && el.isConnected) { el.classList.remove('dragging-placeholder'); if (el._mag) el._mag.last = null; }
    }
  }
  // Apps and running windows.
  const GLYPH='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18"/></svg>';
  function iconNode(src){
    if(src){const img=new Image();img.className='app-icon';img.decoding='async';img.draggable=false;img.src=src;img.onerror=()=>{const gl=document.createElement('span');gl.className='app-glyph';gl.innerHTML=GLYPH;img.replaceWith(gl);};return img;}
    const gl=document.createElement('span');gl.className='app-glyph';gl.innerHTML=GLYPH;return gl;
  }
  // ---- pinned ↔ running matching (0.4.3): exe path first, then process name + aliases, then
  // same install folder (launcher stubs such as QQ / WeGame / Steam). No per-app hacks beyond
  // a small alias table for renamed executables.
  const PROC_ALIAS={qqsclauncher:'qq',qqnt:'qq',qqprotect:'qq',weixin:'wechat',wechatappex:'wechat',wegamelauncher:'wegame',wegame_env:'wegame',tgp_daemon:'wegame',wallpaperui:'wallpaper64',wallpaper32:'wallpaper64',ui32:'wallpaper64',steamwebhelper:'steam',cloudmusic_launcher:'cloudmusic','ollama app':'ollama'};
  const normPath=p=>String(p||'').toLowerCase().replace(/\//g,'\\').replace(/^"|"$/g,'');
  const stemOf=p=>normPath(p).split('\\').pop().replace(/\.exe$/,'');
  const launchProcOf=a=>{if(!a)return'';const ext=normPath(a.target||a.path).split('.').pop();if(a.source!=='custom')return String(a.proc||stemOf(a.target)).toLowerCase();if(a.runtime==='node')return'node';if(ext==='ps1')return'powershell';if(ext==='bat'||ext==='cmd')return'cmd';if(ext==='vbs'||ext==='js')return'wscript';if(ext==='py')return'python';if(ext==='jar')return'javaw';return String(a.proc||stemOf(a.target)).toLowerCase();};
  const dirOf=p=>{const n=normPath(p);return n.slice(0,n.lastIndexOf('\\'));};
  const aliasProc=p=>{p=String(p||'').toLowerCase().replace(/\.exe$/,'');return PROC_ALIAS[p]||p;};
  function goodDir(d){return d&&d.split('\\').length>=3&&!/\\windows(\\|$)|\\system32|\\windowsapps/.test(d)&&!/^[a-z]:\\program files( \(x86\))?$/.test(d);}
  function runningFor(app){
    if(!app)return null;
    const t=normPath(app.target);
    if(t){const r=runningList.find(r=>normPath(r.exe)===t);if(r)return r;}
    const p=aliasProc(launchProcOf(app)||app.proc||stemOf(app.target));
    if(p){const r=runningList.find(r=>aliasProc(r.proc)===p);if(r)return r;}
    if(t&&goodDir(dirOf(t))){const d=dirOf(t);const r=runningList.find(r=>r.exe&&dirOf(r.exe)===d);if(r)return r;}
    return null;
  }
  function mainWindowCount(r){if(!r)return 0;const hs=new Set();(r.windows||[]).forEach(w=>hs.add(w.h));(r.hidden||[]).forEach(w=>hs.add(w.h));return hs.size;}
  async function clickRunning(key,el,ev){
    const r=runningList.find(x=>x.key===key);
    if(ev&&(ev.shiftKey||ev.button===1)){const x=await g.appActivateWindow?.(key,'mru');if(x&&x.ok===false)toast('无法切换到该应用的窗口');return;}
    if(isWinPopFor(key)){closeWinPop();return;}
    if(r&&mainWindowCount(r)>1){openWinPop(r,el);return;}
    const x=await g.toggleApp?.(key);
    if(x&&x.ok===false)toast('无法切换到该应用的窗口');
  }
  // ---- multi-window chooser (macOS-style popover above the icon) ----
  let winPop=null,winPopKey='',winPopTimer=null,winPopCloseTimer=null;
  function isWinPopFor(key){return winPop&&winPop.classList.contains('open')&&winPopKey===key;}
  function closeWinPop(){if(!winPop)return;winPop.classList.remove('open');winPopKey='';clearInterval(winPopTimer);winPopTimer=null;liveStop('window-preview-closed');}
  function ensureWinPop(){
    if(winPop)return winPop;
    winPop=document.createElement('div');winPop.className='win-pop glass';winPop.id='winPop';document.body.appendChild(winPop);
    winPop.addEventListener('mouseenter',()=>clearTimeout(winPopCloseTimer));winPop.addEventListener('mouseleave',()=>{clearTimeout(winPopCloseTimer);winPopCloseTimer=setTimeout(()=>{if(!document.querySelector('.slot:hover'))closeWinPop();},260);});
    window.addEventListener('blur',closeWinPop);
    document.addEventListener('keydown',e=>{if(e.key==='Escape')closeWinPop();});
    document.addEventListener('pointerdown',e=>{if(winPop.classList.contains('open')&&!e.target.closest('.win-pop,.slot'))closeWinPop();},true);
    return winPop;
  }
  function placeWinPop(el){
    const b=el.getBoundingClientRect(),pw=winPop.offsetWidth,ph=winPop.offsetHeight;
    const top=dock.dataset.pos?.startsWith('top-');
    let x=Math.round(b.left+b.width/2-pw/2);x=Math.max(10,Math.min(innerWidth-pw-10,x));
    const db=dockBar.getBoundingClientRect();
    const y=top?Math.round(db.bottom+12):Math.round(db.top-ph-12);
    winPop.style.left=x+'px';winPop.style.top=y+'px';
  }
  function renderWinPop(r,list,el){
    const known=apps.find(a=>runningFor(a)===r);
    const icon=r.icon||known?.iconUrl||'';
    const name=r.name||known?.name||r.proc;
    const cards=list.map((w,i)=>{
      const c=document.createElement('button');c.className='wp-card'+(i===0?' mru':'');c.title=w.title;
      const pv=document.createElement('div');pv.className='wp-prev';
      if(w.thumb){const im=new Image();im.src=w.thumb;im.draggable=false;pv.appendChild(im);}
      else{pv.classList.add('noshot');pv.appendChild(iconNode(icon));const s=document.createElement('span');s.className='wp-acc';s.textContent=(w.hidden?'托盘实例 ':'窗口 ')+(i+1);pv.appendChild(s);}
      const t=document.createElement('div');t.className='wp-title';t.textContent=w.title||name;
      const m=document.createElement('div');m.className='wp-meta';m.textContent=(w.hidden?(w.trayIcon?'托盘中 · 点击打开':w.cloaked?'后台':'已隐藏到托盘'):(w.min?'已最小化':'窗口'))+(i===0?' · 最近使用':'')+(w.mem?` · ${w.mem>65536?Math.round(w.mem/1048576):w.mem} MB`:'');
      const close=document.createElement('span');close.className='wp-close';close.textContent='×';close.title='关闭此窗口';close.setAttribute('role','button');close.setAttribute('aria-label','关闭 '+(w.title||name));close.addEventListener('click',async ev=>{ev.preventDefault();ev.stopPropagation();const x=await g.appWindow?.(r.key,'close',w.h);if(x&&x.ok===false)toast('无法关闭此窗口');else{const l=(await g.appWindows?.(r.key,false))||[];if(winPopKey===r.key){if(l.length<2)closeWinPop();else renderWinPop(r,l,el);}}});
      c.append(pv,t,m,close);
      c.addEventListener('pointerenter',async()=>{if(w.hidden)return;const b=pv.getBoundingClientRect(),res=await g.folderLive?.({h:w.h,x:b.left,y:b.top,w:b.width,h2:b.height,r:8*b.width/Math.max(1,document.body.offsetWidth),alttab:true});if(res?.ok)liveStarted('dock-window-preview',w.h,()=>{});});
      c.addEventListener('pointerleave',()=>liveStop('window-preview-leave'));
      c.addEventListener('click',async()=>{closeWinPop();const x=await g.appActivateWindow?.(r.key,w.h);if(x&&x.ok===false)toast('无法打开该窗口');});
      return c;
    });
    const head=document.createElement('div');head.className='wp-head';head.textContent=name+' · '+list.length+' 个窗口';
    const row=document.createElement('div');row.className='wp-row';row.append(...cards);
    winPop.replaceChildren(head,row);
    placeWinPop(el);
  }
  async function openWinPop(r,el,hoverOnly=false){
    clearTimeout(winPopCloseTimer);
    ensureWinPop();
    winPopKey=r.key;
    const list0=(await g.appWindows?.(r.key,false))||[];
    if(winPopKey!==r.key)return;
    if(list0.length<2){closeWinPop();if(!hoverOnly){const x=await g.toggleApp?.(r.key);if(x&&x.ok===false)toast('无法切换到该应用的窗口');}return;}
    renderWinPop(r,list0,el);winPop.classList.add('open');g.setMouseIgnore?.(false);
    const refresh=async()=>{if(winPopKey!==r.key)return;const l=(await g.appWindows?.(r.key,true))||[];if(winPopKey===r.key&&l.length)renderWinPop(r,l,el);};
    refresh();clearInterval(winPopTimer);winPopTimer=null;
  }

  // ---- keyed slots + FLIP (0.4.3): icons are reused, not rebuilt; survivors glide to their new
  // place (WAAPI on the independent `translate` property, compositor-only), new icons scale in,
  // removed icons scale out while their neighbours close the gap.
  const slotMap=new Map();
  function slotKeyOf(el){return el._key;}
  function flipSnapshot(){const m=new Map();for(const el of document.querySelectorAll('.app-slots .slot,.running-slots .slot'))m.set(el._key,el.getBoundingClientRect().left);return m;}
  function flipPlay(before,added){
    const ease='cubic-bezier(.22,1.18,.36,1)';
    for(const el of document.querySelectorAll('.app-slots .slot,.running-slots .slot')){
      if(added.has(el)){if(fxOn())el.animate([{scale:'.2',opacity:0},{scale:'1',opacity:1}],{duration:380,easing:ease});continue;}
      const x0=before.get(el._key);if(x0==null)continue;
      const dx=x0-el.getBoundingClientRect().left;
      if(Math.abs(dx)>.5)el.animate([{translate:`${dx}px 0`},{translate:'0 0'}],{duration:420,easing:ease});
    }
  }
  function removeSlot(el){
    slotMap.delete(el._key);
    if(!fxOn()||!el.isConnected){el.remove();return;}
    const parent=el.parentElement,pr=parent.getBoundingClientRect(),r=el.getBoundingClientRect();
    el.style.position='absolute';el.style.left=(r.left-pr.left)+'px';el.style.top=(r.top-pr.top)+'px';el.style.pointerEvents='none';el.classList.add('leaving');el._key='~'+el._key;
    const a=el.animate([{scale:'1',opacity:1},{scale:'.2',opacity:0}],{duration:260,easing:'cubic-bezier(.4,0,.6,1)',fill:'forwards'});
    a.onfinish=()=>el.remove();
  }
  function setSlotIcon(el,src){if(el._src===src)return;el._src=src;const inner=el.firstChild;inner.querySelector('.app-icon,.app-glyph')?.remove();inner.prepend(iconNode(src));}
  function setRunDot(el,on,tray){
    el.classList.toggle('run',!!on);el.classList.toggle('tray',!!tray);
    let dot=el.querySelector('.run-dot');
    if(on&&!dot){dot=document.createElement('i');dot.className='run-dot';el.appendChild(dot);el.classList.add('run-new');setTimeout(()=>el.classList.remove('run-new'),500);}
    else if(!on&&dot)dot.remove();
  }
  function setWinCount(el,n){let c=el.querySelector('.win-count');if(n>1){if(!c){c=document.createElement('span');c.className='win-count';el.appendChild(c);}c.textContent=n;}else if(c)c.remove();}
  function newSlot(key){const el=document.createElement('div');el.className='slot';el._key=key;const inner=document.createElement('div');inner.className='slot-in';el.appendChild(inner);el._mag={s:1,v:0};slotMap.set(key,el);return el;}
  function makeIconSlot(app){
    const key='p:'+app.path;
    let el=slotMap.get(key);
    const fresh=!el;
    if(fresh){
      el=newSlot(key);el._app=app;
      el.addEventListener('click',(ev)=>{
        if(suppressClick){suppressClick=false;return;}
        const a=el._app;rememberSlot(el);if(a.newInstall)g.appSeen?.(a.id);
        const r=runningFor(a);
        if(r){clickRunning(r.key,el,ev);return;}
        if(a.path&&g.launchApp){startBounce(el);const b=el.getBoundingClientRect();g.launchApp(a.path,{x:b.left,y:b.top,w:b.width,h:b.height});}
      });
      el.addEventListener('dragenter',e=>{e.preventDefault();e.stopPropagation();el.classList.add('file-drop-target');});
      el.addEventListener('dragover',e=>{e.preventDefault();e.stopPropagation();if(e.dataTransfer)e.dataTransfer.dropEffect='copy';el.classList.add('file-drop-target');});
      el.addEventListener('dragleave',e=>{if(!el.contains(e.relatedTarget))el.classList.remove('file-drop-target');});
      el.addEventListener('drop',async e=>{e.preventDefault();e.stopPropagation();el.classList.remove('file-drop-target');const files=Array.from(e.dataTransfer?.files||[]).map(f=>g.filePath?.(f)||f.path).filter(Boolean);if(!files.length){toast('没有读取到拖入文件的路径');return;}const r=await g.dropOpenInApp?.(el._app.path,files);toast(r?.ok?'已将 '+files.length+' 个文件交给 '+el._app.name:r?.error||'无法在此应用中打开文件');});
      el.addEventListener('auxclick',(ev)=>{if(ev.button!==1)return;ev.preventDefault();const r=runningFor(el._app);if(r)clickRunning(r.key,el,ev);});
      el.addEventListener('contextmenu',(e)=>{e.preventDefault();e.stopPropagation();const a=el._app;const r=runningFor(a);if(r){showRunMenu(e.clientX,e.clientY,r,a);return;}showAppMenu(e.clientX,e.clientY,{...a,pinned:apps.some(x=>x.path===a.path&&x.pinned),hidden:apps.some(x=>x.path===a.path&&x.hidden)},false);});
      el.addEventListener('mouseenter',()=>{const r=runningFor(el._app);if(!r||mainWindowCount(r)<2)return;clearTimeout(el._previewTimer);el._previewTimer=setTimeout(()=>{if(el.matches(':hover'))openWinPop(r,el,true);},460);});
      el.addEventListener('mouseleave',()=>{clearTimeout(el._previewTimer);if(winPopKey===el.dataset.runKey){clearTimeout(winPopCloseTimer);winPopCloseTimer=setTimeout(()=>{if(!winPop?.matches(':hover'))closeWinPop();},520);}});
      el._path=app.path;el.style.touchAction='none';
      el.addEventListener('pointerdown',(e)=>{if(e.button!==0)return;drag={kind:'dock',path:el._app.path,el,x:e.clientX,y:e.clientY,moved:false,ghost:null,container:null};try{el.setPointerCapture(e.pointerId);}catch(_){}});
      el.addEventListener('pointermove',onDragMove);el.addEventListener('pointerup',endDrag);el.addEventListener('pointercancel',endDrag);
    }
    el._app=app;el.title=app.name+(app.newInstall?' · 新安装':'');el.classList.toggle('new-install',!!app.newInstall);
    const r=runningFor(app);
    setSlotIcon(el,app.iconUrl||(app.icon?(String(app.icon).startsWith('data:')?app.icon:'data:image/png;base64,'+app.icon):'')||r?.icon||'');
    setRunDot(el,!!r,r&&r.tray&&!(r.windows||[]).length);setWinCount(el,mainWindowCount(r));
    el.dataset.proc=launchProcOf(app);
    if(r)el.dataset.runKey=r.key;else delete el.dataset.runKey;
    return {el,fresh};
  }
  function makeRunSlot(r){
    const key='r:'+r.key;
    let el=slotMap.get(key);const fresh=!el;
    if(fresh){
      el=newSlot(key);el._r=r;
      el.addEventListener('click',(ev)=>{rememberSlot(el);clickRunning(el._r.key,el,ev);});
      el.addEventListener('mouseenter',()=>{const a=el._r;if(mainWindowCount(a)<2)return;clearTimeout(el._previewTimer);el._previewTimer=setTimeout(()=>{if(el.matches(':hover'))openWinPop(a,el,true);},460);});
      el.addEventListener('mouseleave',()=>{clearTimeout(el._previewTimer);if(winPopKey===el.dataset.runKey){clearTimeout(winPopCloseTimer);winPopCloseTimer=setTimeout(()=>{if(!winPop?.matches(':hover'))closeWinPop();},520);}});
      el.addEventListener('auxclick',(ev)=>{if(ev.button!==1)return;ev.preventDefault();clickRunning(el._r.key,el,ev);});
      el.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();showRunMenu(e.clientX,e.clientY,el._r,el._known);});
      el.addEventListener('dragenter',e=>{e.preventDefault();e.stopPropagation();el.classList.add('file-drop-target');});
      el.addEventListener('dragover',e=>{e.preventDefault();e.stopPropagation();if(e.dataTransfer)e.dataTransfer.dropEffect='copy';el.classList.add('file-drop-target');});
      el.addEventListener('dragleave',e=>{if(!el.contains(e.relatedTarget))el.classList.remove('file-drop-target');});
      el.addEventListener('drop',async e=>{e.preventDefault();e.stopPropagation();el.classList.remove('file-drop-target');const files=Array.from(e.dataTransfer?.files||[]).map(f=>g.filePath?.(f)||f.path).filter(Boolean);if(!files.length){toast('没有读取到拖入文件的路径');return;}const appTarget=el._known?.path||el._r?.exe;const appName=el._r?.name||el._known?.name||el._r?.proc||'此应用';if(!appTarget){toast('无法定位该应用路径');return;}const r=await g.dropOpenInApp?.(appTarget,files);toast(r?.ok?'已将 '+files.length+' 个文件交给 '+appName:r?.error||'无法在此应用中打开文件');});
    }
    const known=apps.find(a=>runningFor(a)===r);
    el._r=r;el._known=known;
    const name=r.name||known?.name||r.proc;const n=mainWindowCount(r);
    el.title=name+(n>1?` · ${n} 个窗口，点击选择（Shift/中键：最近使用）`:r.tray?' · 托盘运行，点击打开':'');
    setSlotIcon(el,r.icon||known?.iconUrl||'');
    setRunDot(el,true,r.tray&&!(r.windows||[]).length);setWinCount(el,n);
    el.dataset.runKey=r.key;el.dataset.proc=r.proc;
    return {el,fresh};
  }
  function reconcile(container,results,added,keepAll){
    const want=results.map(x=>x.el);
    for(const el of [...container.children])if(!el.classList.contains('leaving')&&!want.includes(el)&&(!keepAll||!keepAll.has(el)))removeSlot(el);
    let ref=null;
    for(const {el,fresh} of results){
      if(fresh)added.add(el);
      const next=ref?ref.nextSibling:container.firstChild;
      if(el!==next)container.insertBefore(el,next);
      ref=el;
    }
  }
  function renderDockApps(){
    const before=flipSnapshot(),added=new Set();
    const pinned=apps.filter(a=>a.pinned&&!a.hidden).slice(0,DOCK_COUNT);
    // 正在运行的已固定应用（含托盘常驻的 QQ/微信）滑到右侧运行栏，不重复显示；彻底退出后滑回左侧固定栏
    const idlePinned=[],runningPinned=[];
    const movedKeys=new Set();
    for(const a of pinned){
      const r=runningFor(a);
      if(r){movedKeys.add(r.key);runningPinned.push({a,r});}
      else idlePinned.push(a);
    }
    const otherRunning=runningList.filter(r=>!movedKeys.has(r.key)).slice(0,RUN_COUNT);
    const leftRes=idlePinned.map(a=>makeIconSlot(a));
    const rightRes=runningPinned.map(x=>makeIconSlot(x.a)).concat(otherRunning.map(r=>makeRunSlot(r)));
    const extras=attnItems.filter(a=>a.extra).slice(0,4).map(a=>makeAttnSlot(a));
    const rightAll=rightRes.concat(extras);
    const keepAll=new Set([...leftRes,...rightAll].map(x=>x.el));
    reconcile(appSlots,leftRes,added,keepAll);
    reconcile(runningSlots,rightAll,added,keepAll);
    runDivider.style.display=(idlePinned.length&&rightAll.length)?'':'none';
    applyAttn();
    if(before.size)flipPlay(before,added);
    scheduleMeasure();
  }
  function renderRunning(){renderDockApps();}

  // ── 0.6.3: app notifications ─────────────────────────────────────────────────────────────────
  // main pushes {items:[{proc,id,mode:'breathe'|'calm',color,extra,icon,name,src}]}. The light spot
  // under the app's icon becomes a brighter glow in the app's colour that slowly breathes (2.8 s,
  // opacity/transform only) until the user switches to that app; 勿扰 / fullscreen = calm (static,
  // dimmer). One spring bounce when a notification first arrives (main throttles it).
  var attnItems=[];var attnColorCache=new Map();
  const BELL='<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.6 2H4.4z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/></svg>';
  function makeAttnSlot(a){
    const key='attn:'+a.proc;let el=slotMap.get(key);const fresh=!el;
    if(fresh){el=newSlot(key);el.classList.add('attn-extra');
      el.addEventListener('click',()=>{g.attnOpen?.(el._attn.id);});
      el.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();showMenu(e.clientX,e.clientY,[['打开',()=>g.attnOpen?.(el._attn.id)],['此应用不再提示',()=>{const m={...(sysConfig.notifyApps||{})};m[a.proc]=false;saveSys({notifyApps:m});}],['消息提示设置…',()=>openSettings('notify')]]);});}
    el._attn=a;
    el.title=(a.name||a.proc.replace(/^toast:/,''))+(a.src==='toast'?' · 系统通知，点击打开通知中心':' · 有新消息（不在 Dock 上），点击打开');
    if(a.src==='toast'&&!a.icon){if(el._src!=='bell'){el._src='bell';const inner=el.firstChild;inner.querySelector('.app-icon,.app-glyph')?.remove();const sp=document.createElement('span');sp.className='app-glyph attn-bell';sp.innerHTML=BELL;inner.prepend(sp);}}
    else setSlotIcon(el,a.icon||'');
    el.dataset.proc=a.proc;
    return {el,fresh};
  }
  function attnColorOf(el,proc,given){
    if(given)return given;
    if(attnColorCache.has(proc))return attnColorCache.get(proc);
    const img=el.querySelector('img.app-icon');let c=null;
    if(img&&img.complete&&img.naturalWidth){try{const cv=document.createElement('canvas');cv.width=cv.height=32;const x=cv.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0,32,32);c=window.AttnColor.forApp(proc,x.getImageData(0,0,32,32).data);}catch(_){c=null;}}
    else if(img&&!img._attnWait){img._attnWait=1;img.addEventListener('load',()=>{attnColorCache.delete(proc);applyAttn();},{once:true});}
    if(!c)c=window.AttnColor.forApp(proc,null);
    if(img&&img.complete&&img.naturalWidth)attnColorCache.set(proc,c);
    return c;
  }
  function applyAttn(){
    const want=new Map(attnItems.map(a=>[a.proc,a]));
    for(const el of document.querySelectorAll('#appSlots > .slot, #runningSlots > .slot')){
      const a=el.dataset.proc&&!el.classList.contains('leaving')?(want.get(el.dataset.proc)||want.get(aliasProc(el.dataset.proc))):null;
      let gl=el.querySelector(':scope > .attn:not(.attn-out)');
      if(a){
        const col=attnColorOf(el,a.proc,a.color);
        if(!gl){gl=document.createElement('i');gl.className='attn';gl.innerHTML='<b class="attn-halo"></b><b class="attn-core"></b>';el.appendChild(gl);
          if(fxOn())gl.animate([{opacity:0,transform:'translateX(-50%) scale(.4)'},{opacity:1,transform:'translateX(-50%) scale(1)'}],{duration:420,easing:'cubic-bezier(.2,.8,.3,1)'});}
        gl.style.setProperty('--attn',col);gl.classList.toggle('calm',a.mode==='calm');el.classList.add('has-attn');
      } else if(gl){
        el.classList.remove('has-attn');gl.classList.add('attn-out');
        if(fxOn()&&el.isConnected){const an=gl.animate([{opacity:getComputedStyle(gl).opacity},{opacity:0,transform:'translateX(-50%) scale(.6)'}],{duration:520,easing:'ease-out',fill:'forwards'});an.onfinish=()=>gl.remove();}else gl.remove();
      }
    }
  }
  function attnBounce(proc){
    if(!fxOn())return;
    const top=String(dock.dataset.pos||'').startsWith('top-'),k=top?1:-1;
    for(const el of document.querySelectorAll('#appSlots > .slot, #runningSlots > .slot')){
      if((el.dataset.proc!==proc&&aliasProc(el.dataset.proc)!==proc)||el.classList.contains('leaving'))continue;
      const inner=el.firstChild;if(inner._attnAnim)inner._attnAnim.cancel();
      // spring: one high hop, a small rebound, settle — `translate` keeps the magnification transform untouched
      inner._attnAnim=inner.animate([
        {translate:'0 0',easing:'cubic-bezier(.2,.75,.35,1)'},
        {translate:'0 '+(16*k)+'px',offset:.32,easing:'cubic-bezier(.55,0,.8,.45)'},
        {translate:'0 0',offset:.6,easing:'cubic-bezier(.2,.7,.4,1)'},
        {translate:'0 '+(5*k)+'px',offset:.76,easing:'cubic-bezier(.5,0,.75,.5)'},
        {translate:'0 0',offset:.9},
        {translate:'0 '+(1.2*k)+'px',offset:.95},
        {translate:'0 0'}],{duration:980});
    }
  }
  g.onAttn?.(d=>{attnItems=Array.isArray(d&&d.items)?d.items:[];capsuleSyncNotifications(attnItems);dock.classList.toggle('attn-dnd',!!(d&&d.dnd));renderDockApps();});
  g.onAttnBounce?.(d=>{if(d&&d.proc)requestAnimationFrame(()=>attnBounce(d.proc));});
  g.attnGet?.();
  function showRunMenu(x,y,r,known){
    const items=[];
    const wins=(r.windows||[]).slice(0,8);
    if(r.tray||!wins.length) items.push(['打开 '+(r.name||r.proc),()=>g.trayActivate?.(r.key)]);
    for(const w of wins) items.push([(w.min?'▫ ':'▪ ')+(String(w.title||r.name).slice(0,40)),()=>g.appWindow?.(r.key,'activate',w.h)]);
    if(wins.length){items.push(null);items.push(['最小化',()=>g.appWindow?.(r.key,'minimize')]);items.push(['关闭窗口',()=>g.appWindow?.(r.key,'close')]);}
    items.push(null);
    if(known&&known.path)items.push(['再次打开此应用（新建实例）',()=>g.launchApp?.(known.path,{forceNew:true})]);
    if(known&&known.path)items.push([known.pinned?'从 Dock 移除':'固定到 Dock',()=>known.pinned?g.appUnpin?.(known.path):g.appPin?.(known.path)]);
    items.push(runRowHideItem(r.proc));
    if(hiddenProcs.size)items.push(['已隐藏的应用（'+hiddenProcs.size+'）…',()=>openSettings('hidden')]);
    items.push(['退出应用',()=>g.killApp?.(r.proc)]);
    showMenu(x,y,items);
  }
  let runningList=[];
  async function loadApps(){ try{apps=await g.getApps()||[];renderDockApps();renderGrid(gridSearch.value);}catch(e){console.error(e);} }
  loadApps(); g.onAppsChanged?.(list=>{apps=list||[];renderDockApps();renderGrid(gridSearch.value);});
  let prevRunning=new Set();
  function setRunning(v){runningList=Array.isArray(v)?v.map(r=>({...r,proc:String(r.proc||'').toLowerCase()})):[];renderDockApps();prevRunning=new Set(runningList.map(r=>r.proc));
    document.querySelectorAll('.slot.launching,.grid-app.launching').forEach(el=>{if(el.dataset.proc&&prevRunning.has(el.dataset.proc))setTimeout(()=>stopBounce(el),180);});}
  g.getRunning?.().then(setRunning).catch(()=>{});
  g.onRunning?.(setRunning);

  function appIcon(a) { const wrap=document.createElement('span');wrap.className='app-icon-wrap';if(a.iconUrl||a.icon){const img=new Image();img.className='app-icon';img.src=a.iconUrl||(String(a.icon).startsWith('data:')?a.icon:'data:image/png;base64,'+a.icon);img.onerror=()=>{const fallback=document.createElement('span');fallback.className='app-letter';fallback.textContent=String(a.name||'?').trim().slice(0,1).toUpperCase();img.replaceWith(fallback);};wrap.appendChild(img);}else{const fallback=document.createElement('span');fallback.className='app-letter';fallback.textContent=String(a.name||'?').trim().slice(0,1).toUpperCase();wrap.appendChild(fallback);}if(a.newInstall){const dot=document.createElement('i');dot.className='new-install-dot';dot.title='新安装';wrap.appendChild(dot);}return wrap; }
  let gridCategory='全部';
  let gridCategories=null;
  let gridSortMode=localStorage.getItem('cd.gridSort')||'freq';
  function getAppUsage(){try{return JSON.parse(localStorage.getItem('cd.appUsage')||'{}');}catch(_){return {};}}
  function bumpAppUsage(id){if(!id)return;const u=getAppUsage();const cur=u[id]||{c:0,t:0};u[id]={c:cur.c+1,t:Date.now()};localStorage.setItem('cd.appUsage',JSON.stringify(u));}
  function getGridOrder(){try{const a=JSON.parse(localStorage.getItem('cd.gridOrder')||'[]');return Array.isArray(a)?a:[];}catch(_){return [];}}
  function saveGridOrder(ids){localStorage.setItem('cd.gridOrder',JSON.stringify(ids));}

  function renderGridCategories(){
    if(!gridCategories){gridCategories=document.createElement('div');gridCategories.className='appgrid-categories';grid.insertBefore(gridCategories,gridList);}
    const available=['全部',...new Set(apps.map(a=>a.category||'其他'))];
    if(apps.some(a=>a.newInstall))available.splice(1,0,'新安装');
    if(!available.includes(gridCategory))gridCategory='全部';
    gridCategories.replaceChildren();
    for(const cat of available){const b=document.createElement('button');b.className='appgrid-category'+(gridCategory===cat?' active':'');b.textContent=cat;b.addEventListener('click',()=>{gridCategory=cat;renderGrid(gridSearch.value);});gridCategories.appendChild(b);}
    const sortBtn=document.createElement('button');
    sortBtn.className='appgrid-category';
    sortBtn.style.marginLeft='auto';
    sortBtn.textContent=gridSortMode==='custom'?'↕ 自定义排序':'★ 常用优先';
    sortBtn.title='切换开始菜单排序方式（自定义排序支持拖动调整顺序）';
    sortBtn.addEventListener('click',()=>{
      gridSortMode=gridSortMode==='custom'?'freq':'custom';
      localStorage.setItem('cd.gridSort',gridSortMode);
      renderGrid(gridSearch.value);
      toast(gridSortMode==='custom'?'已切换为自定义排序（可拖动图标换位）':'已切换为常用优先排序');
    });
    gridCategories.appendChild(sortBtn);
  }
  let gridDrag = null, suppressGridClick = false;
  function gridFlipCapture() {
    const map = new Map();
    for (const el of gridList.querySelectorAll('.grid-app[data-id]')) map.set(el, el.getBoundingClientRect());
    return map;
  }
  function gridFlipPlay(before, skipEl) {
    for (const [el, r0] of before) {
      if (el === skipEl || !el.isConnected) continue;
      const r1 = el.getBoundingClientRect();
      const dx = r0.left - r1.left, dy = r0.top - r1.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
      el.animate([
        { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)` },
        { transform: 'translate3d(0, 0, 0)' }
      ], { duration: 220, easing: 'cubic-bezier(.22,1,.36,1)' });
    }
  }
  function clearDockInsertSlot() {
    dockBar?.classList.remove('dock-drop-active');
    const old = appSlots?.querySelector('.dock-insert-slot');
    if (old) {
      const snap = flipSnapshot();
      old.remove();
      flipPlay(snap, new Set());
    }
  }
  function updateDockInsertSlot(cx, cy) {
    if (!dockBar || !appSlots) return false;
    const dr = dockBar.getBoundingClientRect();
    const pad = 28;
    const inside = cx >= dr.left - pad && cx <= dr.right + pad && cy >= dr.top - pad && cy <= dr.bottom + pad;
    if (!inside) { clearDockInsertSlot(); return false; }
    dockBar.classList.add('dock-drop-active');
    let slot = appSlots.querySelector('.dock-insert-slot');
    const snap = flipSnapshot();
    let changed = false;
    if (!slot) {
      slot = document.createElement('div');
      slot.className = 'slot dock-insert-slot';
      slot.innerHTML = '<div class="slot-inner"><span class="dock-insert-ring"></span></div>';
      changed = true;
    }
    const vert = isDockVertical();
    const others = [...appSlots.querySelectorAll('.slot:not(.leaving):not(.dock-insert-slot)')];
    let before = null;
    for (const el of others) {
      const r = el.getBoundingClientRect();
      const mid = vert ? (r.top + r.height / 2) : (r.left + r.width / 2);
      if ((vert ? cy : cx) < mid) { before = el; break; }
    }
    if (before) {
      if (slot.nextElementSibling !== before) { appSlots.insertBefore(slot, before); changed = true; }
    } else if (appSlots.lastElementChild !== slot) {
      appSlots.appendChild(slot); changed = true;
    }
    if (changed) flipPlay(snap, new Set());
    return true;
  }
  function onGridDragMove(e) {
    if (!gridDrag) return;
    if (!gridDrag.moved && Math.hypot(e.clientX - gridDrag.x, e.clientY - gridDrag.y) < 5) return;
    if (!gridDrag.moved) {
      gridDrag.moved = true;
      gridDrag.el.classList.add('dragging-placeholder');
      gridDrag.ghost = createDragGhost(gridDrag.el, e.clientX, e.clientY);
      if (typeof setMousePass === 'function') setMousePass(false);
    }
    if (gridDrag.ghost) {
      gridDrag.ghost.style.transform = `translate3d(${(e.clientX - 28).toFixed(1)}px, ${(e.clientY - 28).toFixed(1)}px, 0) scale(1.16)`;
    }
    // 优先判断是否拖到了 Dock 栏上
    const overDock = updateDockInsertSlot(e.clientX, e.clientY);
    gridDrag.overDock = overDock;
    if (gridDrag.ghost) gridDrag.ghost.classList.toggle('over-dock', overDock);
    if (overDock || gridDrag.hasQuery) return;

    // 在开始菜单内：查找最近的目标应用格并 FLIP 丝滑让位
    const cards = [...gridList.querySelectorAll('.grid-app[data-id]')].filter(x => x !== gridDrag.el);
    let target = null, after = false;
    for (const c of cards) {
      const r = c.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        target = c;
        after = e.clientX > r.left + r.width / 2;
        break;
      }
    }
    if (target) {
      const refNode = after ? target.nextElementSibling : target;
      if (refNode !== gridDrag.el && gridDrag.el.nextElementSibling !== refNode) {
        const snap = gridFlipCapture();
        gridList.insertBefore(gridDrag.el, refNode);
        gridFlipPlay(snap, gridDrag.el);
        gridDrag.reordered = true;
      }
    }
  }
  function onGridDragEnd() {
    if (!gridDrag) return;
    const st = gridDrag;
    gridDrag = null;
    if (!st.moved) return;
    suppressGridClick = true;
    const insertSlot = appSlots?.querySelector('.dock-insert-slot');
    if (st.overDock && st.app?.path) {
      const appPath = st.app.path;
      const beforePaths = [];
      for (const el of appSlots.querySelectorAll('.slot:not(.leaving)')) {
        if (el === insertSlot) { beforePaths.push(appPath); continue; }
        const p = el._app ? el._app.path : el._path;
        if (p && p !== appPath) beforePaths.push(p);
      }
      for (const el of runningSlots.querySelectorAll('.slot:not(.leaving)')) {
        const p = el._app ? el._app.path : el._path;
        if (p && !beforePaths.includes(p)) beforePaths.push(p);
      }
      if (!beforePaths.includes(appPath)) beforePaths.push(appPath);
      landAndRemoveGhost(st.ghost, insertSlot, () => {
        clearDockInsertSlot();
        st.el.classList.remove('dragging-placeholder');
      });
      g.appPin?.(appPath);
      g.appReorder?.(beforePaths);
      toast('已将「' + st.app.name + '」固定到 Dock');
      return;
    }
    clearDockInsertSlot();
    if (st.reordered) {
      if (gridSortMode !== 'custom') {
        gridSortMode = 'custom';
        localStorage.setItem('cd.gridSort', 'custom');
        renderGridCategories();
      }
      const domIds = [...gridList.querySelectorAll('.grid-app[data-id]')].map(x => x.dataset.id).filter(Boolean);
      const oldOrder = getGridOrder();
      const merged = [...domIds, ...oldOrder.filter(id => !domIds.includes(id))];
      saveGridOrder(merged);
    }
    landAndRemoveGhost(st.ghost, st.el, () => {
      st.el.classList.remove('dragging-placeholder');
    });
  }
  window.addEventListener('pointermove', onGridDragMove);
  window.addEventListener('pointerup', onGridDragEnd);
  window.addEventListener('pointercancel', onGridDragEnd);

  function renderGrid(q='') {
    if(!gridList)return;
    const query=String(q||'').toLowerCase();
    renderGridCategories();
    let list=apps.filter(a=>!a.hidden&&a.canLaunch!==false&&(!query||a.name.toLowerCase().includes(query))&&(gridCategory==='全部'||(gridCategory==='新安装'?!!a.newInstall:(a.category||'其他')===gridCategory)));
    // 兜底按规范化名称去重，彻底杜绝开始菜单出现同名重复图标
    const seenGridNames=new Set();
    list=list.filter(a=>{
      const k=String(a.name||'').replace(/\s*-\s*快捷方式$/i,'').trim().toLowerCase();
      if(!k||seenGridNames.has(k))return false;
      seenGridNames.add(k);
      return true;
    });
    const usage=getAppUsage();
    const order=getGridOrder();
    if(gridSortMode==='custom'&&order.length){
      const idxMap=new Map(order.map((id,i)=>[id,i]));
      list.sort((a,b)=>(idxMap.has(a.id)?idxMap.get(a.id):99999)-(idxMap.has(b.id)?idxMap.get(b.id):99999));
    }else if(gridSortMode==='freq'){
      list.sort((a,b)=>{
        const ua=usage[a.id]||{c:0,t:0},ub=usage[b.id]||{c:0,t:0};
        if(ub.c!==ua.c)return ub.c-ua.c;
        if(ub.t!==ua.t)return ub.t-ua.t;
        return String(a.name||'').localeCompare(String(b.name||''),'zh-Hans-CN');
      });
    }
    list=list.slice(0,600);
    gridList.replaceChildren();
    list.forEach(a=>{
      const el=document.createElement('div');el.className='grid-app'+(a.newInstall?' new-install':'')+(a.canLaunch===false?' unavailable':'');el.title=a.name+(a.canLaunch===false?'\n找不到启动文件':'\n可拖动排序，或直接拖到 Dock 栏固定');el.appendChild(appIcon(a));
      const n=document.createElement('span');n.className='app-name';n.textContent=a.name;el.appendChild(n);
      el.dataset.proc=launchProcOf(a);
      el.dataset.id=a.id;
      el.style.touchAction='none';
      el.addEventListener('pointerdown',e=>{
        if(e.button!==0)return;
        gridDrag={el,app:a,x:e.clientX,y:e.clientY,moved:false,reordered:false,overDock:false,hasQuery:!!query,ghost:null};
      });
      el.addEventListener('click',()=>{if(suppressGridClick){suppressGridClick=false;return;}if(a.canLaunch===false){toast('该程序没有可用的启动路径');return;}bumpAppUsage(a.id);g.appSeen?.(a.id);const b=el.getBoundingClientRect();startBounce(el);g.launchApp?.(a.path,{x:b.left,y:b.top,w:b.width,h:b.height});closePanel();});
      el.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();showAppMenu(e.clientX,e.clientY,a,false);});
      gridList.appendChild(el);
    });
    if(!query){
      const addEl=document.createElement('div');addEl.className='grid-app grid-add-tile';addEl.title='添加 EXE、快捷方式或绿色软件';
      addEl.innerHTML='<span class="grid-add-box">＋</span><span class="app-name">添加应用</span>';
      addEl.addEventListener('click',()=>showCustomAppEditor());
      gridList.appendChild(addEl);
    }
  }
  gridSearch.addEventListener('input',()=>renderGrid(gridSearch.value));
  function toggleGrid(){ if(gridOpen)closePanel();else{closePanel();if(typeof expandDockNow==='function')expandDockNow();gridOpen=true;panelOpen='grid';grid.classList.add('open');requestAnimationFrame(()=>{positionPanels();glassForce=true;});renderGrid('');setTimeout(()=>gridSearch.focus(),80);setTimeout(()=>pollSurfaceLuma(true),150);} }
  $('startBtn').addEventListener('click',toggleGrid);
  $('powerBtn').addEventListener('click',()=>{$('powerSub').classList.toggle('open');});
  document.querySelectorAll('.power-sub .foot-item').forEach(item=>item.addEventListener('click',()=>{
    const action=item.dataset.pow;
    g.power?.(action);$('powerSub').classList.remove('open');closePanel();
  }));
  $('appAddBtn')?.addEventListener('click',()=>showCustomAppEditor());
  function closePanel(){ const wasOpen=gridOpen||!!panelOpen; gridOpen=false; panelOpen=''; ['appGrid','folderPanel','settingsPanel'].forEach(id=>$(id)?.classList.remove('open'));if(typeof closeCustomAppEditor==='function')closeCustomAppEditor();if(document.activeElement!==searchInput&&typeof hasSong==='function'&&hasSong()&&capsuleSelected==='search-bar'){searchOverride=false;capsuleSelected='';capsuleRender();} if(wasOpen)glassForce=true; }
  function closeAll(){ closePanel(); closeSearch(); ctxMenu.classList.remove('open'); $('volPop').classList.remove('open'); closePlayerPanel(); closeFlip?.(); if(typeof closeTrayFlyout==='function')closeTrayFlyout(); }

  // Context menus: pin/unpin/hide/close process.
  function runRowHideItem(proc){ return [hiddenProcs.has(proc)?'显示在运行栏':'从运行栏隐藏',()=>{ if(hiddenProcs.has(proc)){hiddenProcs.delete(proc);g.runningShow?.(proc);}else{hiddenProcs.add(proc);g.runningHide?.(proc);} }]; }
  function showAppMenu(x,y,a,isRun){
    const items=[];
    if(a&&a.source==='custom'){items.push(['编辑应用属性',()=>showCustomAppEditor(a)]);items.push(['删除自定义应用',async()=>{if(!confirm('从澄台中移除此自定义应用？'))return;const r=await g.appCustomRemove?.(a.id);if(r&&r.ok)toast('已移除自定义应用');else toast('移除失败');}]);items.push(null);}
    const ra=runningFor(a);
    if(ra){for(const w of (ra.windows||[]).slice(0,6))items.push([(w.min?'▫ ':'▪ ')+String(w.title||a.name).slice(0,40),()=>g.appWindow?.(ra.key,'activate',w.h)]);if((ra.windows||[]).length)items.push(['最小化',()=>g.appWindow?.(ra.key,'minimize')]);items.push(['退出应用',()=>g.killApp?.(ra.proc)]);items.push(null);}
    if(a.proc)items.push(runRowHideItem(a.proc));
    if(a.path)items.push([a.pinned?'从 Dock 移除':'固定到 Dock',()=>a.pinned?g.appUnpin?.(a.path):g.appPin?.(a.path)]);
    if(a.path)items.push([a.hidden?'显示在开始菜单':'从开始菜单隐藏',()=>a.hidden?g.appShow?.(a.path):g.appHide?.(a.path)]);
    if(a.path&&a.source!=='custom')items.push(['卸载此应用…',async()=>{if(!confirm('确定要卸载「'+a.name+'」吗？'))return;const r=await g.appUninstall?.(a.path);if(r&&!r.ok)toast(r.error||'无法启动卸载程序');}]);
    {const n=hiddenProcs.size+(apps||[]).filter(x=>x.hidden).length;if(n)items.push(['已隐藏的应用（'+n+'）…',()=>openSettings('hidden')]);}
    showMenu(x,y,items);
  }
  function showMenu(x,y,items){
    ctxMenu.replaceChildren();
    items.forEach(it=>{
      if(!it){const s=document.createElement('div');s.className='ctx-sep';ctxMenu.appendChild(s);return;}
      const [label,fn]=it;const el=document.createElement('div');el.className='ctx-item';el.textContent=label;el.addEventListener('click',()=>{fn();ctxMenu.classList.remove('open');});ctxMenu.appendChild(el);
    });
    ctxMenu.classList.add('open');
    const mw=ctxMenu.offsetWidth||258,mh=ctxMenu.offsetHeight||Math.max(48,items.length*44);
    let left=Math.max(8,Math.min(x,innerWidth-mw-8));
    let top=Math.max(8,Math.min(y,innerHeight-mh-8));
    // 分别检查与 Dock 主栏和胶囊条是否水平重叠：仅在真正重叠时紧贴上方避让，避免右端右键菜单悬空远离鼠标
    const topDock=dock.dataset.pos?.startsWith('top-');
    const boxes=[dockBar.getBoundingClientRect()];
    if(dockStack.classList.contains('stack-open'))boxes.push(dockStack.getBoundingClientRect());
    for(const r of boxes){
      if(r.width<8||r.height<8)continue;
      if(left<r.right-2&&left+mw>r.left+2){
        if(!topDock&&top<r.bottom&&top+mh>r.top-4)top=Math.max(8,r.top-mh-6);
        else if(topDock&&top<r.bottom+4&&top+mh>r.top)top=Math.min(innerHeight-mh-8,r.bottom+6);
      }
    }
    ctxMenu.style.left=Math.round(left)+'px';ctxMenu.style.top=Math.round(top)+'px';
    setMousePass(false);
    glassForce=true;
    setTimeout(()=>pollSurfaceLuma(true),80);
  }
  document.addEventListener('click',e=>{if(!ctxMenu.contains(e.target))ctxMenu.classList.remove('open');});
  document.addEventListener('pointerdown',e=>{if(ctxMenu.classList.contains('open')&&!ctxMenu.contains(e.target))ctxMenu.classList.remove('open');},true);
  window.addEventListener('blur',()=>{ctxMenu.classList.remove('open');});

  // Common files panel: drill-down file browser.
  let fpCur=null,fpStack=[];
  function fileIcon(name){
    const ext=(name.includes('.')?name.split('.').pop():'').toLowerCase();
    if(['mp3','flac','wav','ape','m4a','ogg','wma','aac'].includes(ext))return '🎵';
    if(['mp4','mkv','avi','mov','wmv','flv','ts'].includes(ext))return '🎬';
    if(['jpg','jpeg','png','gif','webp','bmp','heic','svg'].includes(ext))return '🖼️';
    if(['doc','docx','wps','txt','md','pdf','xls','xlsx','csv','ppt','pptx'].includes(ext))return '📄';
    if(['zip','rar','7z','tar','gz'].includes(ext))return '📦';
    if(['exe','msi','lnk','bat','ps1'].includes(ext))return '⚙️';
    return '📄';
  }
  function fpMakeItem(name,p,isDir,icon,onClick,menu,list){
    const item=document.createElement('div');item.className='fp-item';item.title=p;
    const ic=document.createElement('span');ic.className='ic';ic.textContent=icon;
    const nm=document.createElement('span');nm.className='nm';nm.textContent=name;
    item.append(ic,nm);
    item.addEventListener('click',onClick);
    item.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();showMenu(e.clientX,e.clientY,menu);});
    list.appendChild(item);
  }
  async function fpRender(){
    const list=$('fpList');list.replaceChildren();
    const back=$('fpBack'),title=$('fpTitle'),hint=$('fpHint'),fpPath=$('fpPath');
    if(!fpCur){
      title.textContent='常用位置';hint.textContent='点文件夹进入 · 右键更多';
      fpPath.textContent='';back.classList.remove('on');
      try{
        const files=await g.commonFiles();
        if(!files||!files.length){const e=document.createElement('div');e.className='fp-empty';e.textContent='暂无常用位置，点右上角 ＋ 添加';list.appendChild(e);}
        for(const f of files||[]){
          fpMakeItem(f.name,f.path,true,'📁',
            ()=>fpEnter(f.name,f.path),
            [['在资源管理器中打开',()=>{rememberSlot($('folderBtn'));g.paletteOpenFolder?.(f.path,slotOf($('folderBtn')));}],['重命名',()=>{const name=window.prompt('常用位置名称',f.name);if(name?.trim())g.commonFileUpdate?.({path:f.path,name:name.trim()});}],null,['从常用位置移除',()=>g.commonFileRemove?.(f.path)]],
            list);
        }
      }catch(e){console.error(e);}
      return;
    }
    title.textContent=fpCur.name;hint.textContent='点文件夹进入 · 点文件打开';
    fpPath.textContent=fpCur.path;back.classList.add('on');
    try{
      const r=await g.folderList?.(fpCur.path);
      const entries=r&&r.entries?r.entries:[];
      if(!entries.length){const e=document.createElement('div');e.className='fp-empty';e.textContent='（空文件夹）';list.appendChild(e);return;}
      for(const it of entries){
        if(it.isDir){
          fpMakeItem(it.name,it.path,true,'📁',
            ()=>fpEnter(it.name,it.path),
            [['在资源管理器中打开',()=>{rememberSlot($('folderBtn'));g.paletteOpenFolder?.(it.path,slotOf($('folderBtn')));}]],
            list);
        }else{
          fpMakeItem(it.name,it.path,false,fileIcon(it.name),
            ()=>g.paletteOpen?.(it.path),
            [['打开文件',()=>g.paletteOpen?.(it.path)],['打开所在文件夹',()=>g.paletteOpenFolder?.(fpCur.path)]],
            list);
        }
      }
    }catch(e){console.error(e);}
  }
  function fpEnter(name,p){if(!p)return;fpStack.push(fpCur);fpCur={name,path:p};fpRender();}
  function fpUp(){if(fpCur){fpCur=fpStack.pop()||null;fpRender();}}
   const slotOf=el=>{const r=el&&el.getBoundingClientRect();return r&&r.width?{x:r.left,y:r.top,w:r.width,h:r.height}:null;};
   $('folderBtn').addEventListener('click',()=>{rememberSlot($('folderBtn'));closePanel();g.openThisPc?.(slotOf($('folderBtn')));});
  $('fpBack')?.addEventListener('click',fpUp);
  $('fpAdd')?.addEventListener('click',async()=>{await g.commonFilePick?.();if(!fpCur)fpRender();});
  g.onCommonFiles?.(()=>{if(!fpCur)fpRender();});

  // Universal search: apps, local files, NAS songs.
  const searchInput=$('searchInput');let searchTimer=null,searchSeq=0,clipboardItems=[];
  g.clipboardHistory?.().then(items=>{clipboardItems=Array.isArray(items)?items:[];}).catch(()=>{});
  g.onClipboardChanged?.(items=>{clipboardItems=Array.isArray(items)?items:[];});
  // 0.5.6: AI is no longer sent every debounced keystroke (that produced "打" / "打开" / "打开微…" as
  // separate turns). It runs only when asked: type "?" (or "？") first, press Tab, or pick the
  // 「问 AI」 row. The answer opens a chat panel with a follow-up box; history is kept until 新对话.
  function closeSearch(){searchResults.classList.remove('open','ai-mode');dockSearch.classList.remove('active');searchInput.value='';try{searchInput.blur();}catch(_){}allSearch=[];searchSelection=0;searchOverride=false;searchSeq++;aiMode=false;setMusicMode(hasSong());}
  const aiPrefix=q=>/^[?？]/.test(q);
  // 0.7.9 搜索栏内置计算器 + 常用单位换算 + 快捷网页前缀（b/g/bd/gh/zh）
  function evalQuickCalc(q){
    const s=String(q||'').trim();
    const u=/^(\d+(?:\.\d+)?)\s*(gb|mb|kb|tb|c|f|km|mi|m|cm|kg|lb)\s*(?:to|转|换)\s*(gb|mb|kb|tb|c|f|km|mi|m|cm|kg|lb)$/i.exec(s);
    if(u){
      const v=parseFloat(u[1]),a=u[2].toLowerCase(),b=u[3].toLowerCase();let out=null;
      const bytes={kb:1024,mb:1048576,gb:1073741824,tb:1099511627776};
      if(bytes[a]&&bytes[b])out=v*bytes[a]/bytes[b];
      else if(a==='c'&&b==='f')out=v*9/5+32;else if(a==='f'&&b==='c')out=(v-32)*5/9;
      else if(a==='km'&&b==='mi')out=v*0.621371;else if(a==='mi'&&b==='km')out=v*1.60934;
      else if(a==='m'&&b==='cm')out=v*100;else if(a==='cm'&&b==='m')out=v/100;
      else if(a==='kg'&&b==='lb')out=v*2.20462;else if(a==='lb'&&b==='kg')out=v/2.20462;
      if(out!=null&&Number.isFinite(out)){const txt=Number(out.toFixed(4)).toString()+' '+b.toUpperCase();return{val:txt,expr:s};}
    }
    if(/^[0-9\s.+\-*/()%^]+$/.test(s)&&/[+\-*/%^]/.test(s)&&/\d/.test(s)){
      try{
        const expr=s.replace(/\^/g,'**');
        const res=Function('"use strict";return ('+expr+')')();
        if(typeof res==='number'&&Number.isFinite(res)){const txt=Number(res.toFixed(8)).toString();return{val:txt,expr:s};}
      }catch(_){}
    }
    return null;
  }
  const WEB_SHORTCUTS={b:['B站搜索','https://search.bilibili.com/all?keyword='],g:['Google 搜索','https://www.google.com/search?q='],bd:['百度搜索','https://www.baidu.com/s?wd='],gh:['GitHub 搜索','https://github.com/search?q='],zh:['知乎搜索','https://www.zhihu.com/search?type=content&q=']};
  async function runSearch(){
    const raw=searchInput.value,q=raw.trim(),seq=++searchSeq;
    if(!q){if(!aiMode){searchResults.classList.remove('open','ai-mode');allSearch=[];searchSelection=0;}return;}
    if(aiPrefix(q)){openAiChat(q.replace(/^[?？]\s*/,''),false);return;}
    if(aiMode){aiMode=false;searchResults.classList.remove('ai-mode');}
    if(typeof expandDockNow==='function')expandDockNow();
    searchResults.classList.add('open');requestAnimationFrame(()=>{positionPanels();glassForce=true;});renderSearchResults();setTimeout(()=>pollSurfaceLuma(true),140);
    const clipMatch=/^(?:clipboard|剪贴板)(?:\s*:\s*|\s+)?(.*)$/i.exec(q);
    if(clipMatch){
      clipboardItems=(await g.clipboardHistory?.())||clipboardItems;
      if(seq!==searchSeq)return;
      const needle=String(clipMatch[1]||'').trim().toLowerCase();
      const matched=clipboardItems.filter(x=>!needle||String(x.text||'').toLowerCase().includes(needle)).map(x=>({type:x.pinned?'已置顶':'剪贴板',clipId:x.id,pinned:!!x.pinned,name:x.kind==='image'?'剪贴板图片':String(x.text||'').replace(/\s+/g,' ').slice(0,100)||'剪贴板内容',hint:new Date(x.at||Date.now()).toLocaleString()+(x.kind==='image'?' · 图片':x.kind==='link'?' · 链接':' · 文字'),icon:x.icon,run:async()=>{const r=await g.clipboardRestore?.(x.id);toast(r?.ok?'已放回剪贴板，可以粘贴':'恢复剪贴板失败');}}));
      allSearch=matched.length?matched:[{type:'剪贴板',name:needle?'没有匹配记录':'剪贴板历史为空',hint:needle?'试试其他文字':'复制文字、链接或图片后会出现在这里',run:()=>{}}];
      searchSelection=0;renderSearchResults();return;
    }
    const calc=evalQuickCalc(q);
    const shortcut=/^([a-z]{1,2})\s+(.+)$/i.exec(q);
    const scMeta=shortcut&&WEB_SHORTCUTS[shortcut[1].toLowerCase()];
    try{
      const r=(await g.searchAll(q))||{};if(seq!==searchSeq)return;
      const instant=[];
      if(calc)instant.push({type:'计算',name:'= '+calc.val,hint:calc.expr+' · 回车复制结果',run:async()=>{await g.clipboardWriteText?.(calc.val);toast('已复制结果：'+calc.val);}});
      if(scMeta)instant.push({type:'快捷',name:scMeta[0]+'「'+shortcut[2]+'」',hint:'回车直接在浏览器打开',run:()=>g.openUrl?.(scMeta[1]+encodeURIComponent(shortcut[2]))});
      const web=[
        {type:'网络',name:'网页搜索「'+q+'」',hint:'使用默认搜索引擎打开',run:()=>g.openUrl?.('https://www.bing.com/search?q='+encodeURIComponent(q))},
      ];
      if(/^https?:\/\//i.test(q)) web.unshift({type:'网络',name:'打开 '+q,hint:'在浏览器中打开',run:()=>g.openUrl?.(q)});
      else if(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:\d+)?(\/\S*)?$/i.test(q)) web.unshift({type:'网络',name:'打开网站 '+q,hint:'在浏览器中打开',run:()=>g.openUrl?.('https://'+q)});
      const local=[...(r.apps||[]).map(a=>({type:'应用',name:a.name,hint:a.path,icon:a.iconUrl,run:()=>g.launchApp?.(a.path)})),
         ...(r.files||[]).map(f=>({type:f.isDir?'文件夹':'文件',name:f.name,hint:f.path,run:()=>f.isDir?g.paletteOpenFolder?.(f.path):g.paletteOpen?.(f.path)})),
        ...(r.songs||[]).map(s=>({type:'歌曲',name:s.title||s.name,hint:[s.artist,s.album].filter(Boolean).join(' · '),song:s,run:()=>playSong(s)}))];
      if(r.foldersOnly){
        allSearch=local.length?local:[{type:'文件夹',name:'未找到匹配文件夹',hint:'试试输入「文件夹 关键词」或「dir 关键词」搜索本地目录',run:()=>{}}];
        searchSelection=0;
        renderSearchResults();return;
      }
      const askRow={type:'AI',name:'问 AI：「'+q+'」',hint:aiConfigured?'让 AI 直接完成（Tab）· 可输入「文件夹 名称」专搜目录，或说“打开微信”“播放许嵩”':'AI 未配置 · 点这里打开设置 → AI',ai:true,run:()=>aiConfigured?openAiChat(q,true):openSettings()};
      allSearch=[...instant,askRow,...local,...web];
      searchSelection=instant.length?0:(local.length?1:0);
      renderSearchResults();
    }catch(e){console.error('search',e);}
  }
  function renderSearchResults(){
    if(aiMode){renderAiChat();return;}
    searchResults.replaceChildren();
    if(/^(?:clipboard|剪贴板)/i.test(searchInput.value.trim())){
      const head=document.createElement('div');head.className='sr-clip-head';const title=document.createElement('span');title.textContent='剪贴板历史 · 点击条目立即复制（随后 Ctrl+V 粘贴）';const clear=document.createElement('button');clear.type='button';clear.textContent='清空未置顶';clear.addEventListener('click',async e=>{e.stopPropagation();await g.clipboardClear?.();clipboardItems=(await g.clipboardHistory?.())||[];runSearch();toast('已清空未置顶记录');});head.append(title,clear);searchResults.appendChild(head);
    }
    const list=document.createElement('div');list.className='sr-list';
    if(!allSearch.length){const empty=document.createElement('div');empty.className='sr-empty';empty.textContent='搜索中…';list.appendChild(empty);}
     allSearch.forEach((r,i)=>{const row=document.createElement('div');row.className='sr-row'+(i===searchSelection?' sel':'')+(r.ai?' sr-ask':'');const ic=document.createElement('div');ic.className='sr-ic';if(r.icon){const im=new Image();im.src=r.icon;ic.appendChild(im);}else ic.textContent=r.ai?'AI':r.type==='计算'?'=':r.type==='快捷'?'/':r.type==='歌曲'?'♪':r.type==='应用'?'APP':r.type==='网络'?'WEB':r.type==='文件夹'?'DIR':r.type==='剪贴板'||r.type==='已置顶'?'TXT':'FILE';
       const tx=document.createElement('div');tx.className='sr-tx';const t=document.createElement('div');t.className='t';t.textContent=r.name;const h=document.createElement('div');h.className='h';h.textContent=r.hint||'';tx.append(t,h);row.append(ic,tx);
       if(r.clipId){
         const pin=document.createElement('button');pin.type='button';pin.className='sr-pin'+(r.pinned?' on':'');pin.textContent=r.pinned?'已置顶':'置顶';pin.onclick=async e=>{e.stopPropagation();await g.clipboardPin?.(r.clipId);runSearch();};
         const del=document.createElement('button');del.type='button';del.className='sr-pin';del.textContent='删除';del.onclick=async e=>{e.stopPropagation();await g.clipboardDelete?.(r.clipId);runSearch();};
         row.append(pin,del);
       }
       const tag=document.createElement('span');tag.className='sr-tag';tag.textContent=r.type;row.appendChild(tag);row.addEventListener('click',()=>{runResult(r);});row.addEventListener('mouseenter',()=>{if(searchSelection!==i){searchSelection=i;searchResults.querySelectorAll('.sr-row.sel').forEach(x=>x.classList.remove('sel'));row.classList.add('sel');}});list.appendChild(row);});searchResults.appendChild(list);
  }
  function runResult(r){if(r.ai){r.run();return;}r.run();searchInput.value='';if(r.type!=='歌曲'&&r.type!=='网络')closeSearch();}

  // ---- AI chat panel ----
  let aiChatEl=null;
  function openAiChat(text,send){
    aiMode=true;if(!capsuleSnapshot().some(x=>x.kind==='notification'))capsuleSelected='ai-chat';searchSeq++;searchResults.classList.add('open','ai-mode');dockSearch.classList.add('active');capsuleRender();
    renderAiChat(true);positionPanels();
    const inp=aiChatEl.querySelector('.ai-in');
    if(send&&text){searchInput.value='';aiSend(text);}
    else if(text){inp.value=text;}
    requestAnimationFrame(()=>{try{inp.focus();inp.setSelectionRange(inp.value.length,inp.value.length);}catch(_){}});
    if(!send&&aiPrefix(searchInput.value.trim()))searchInput.value='';
  }
  function aiNewChat(){if(aiBusy)g.aiCancel?.('new chat');aiChat=[];aiBusy=false;aiChatSeq++;aiTurnFiles=null;renderAiChat();aiChatEl?.querySelector('.ai-in')?.focus();}
  function buildAiChat(){
    const el=document.createElement('div');el.className='ai-chat';
    const head=document.createElement('div');head.className='ai-chat-head';
    const tl=document.createElement('span');tl.className='ai-title';tl.textContent='✦ AI 助理';
    const md=document.createElement('span');md.className='ai-model';
    const nw=document.createElement('button');nw.className='ai-btn';nw.textContent='新对话';nw.title='清空上下文，开始新对话';nw.onclick=aiNewChat;
    const cl=document.createElement('button');cl.className='ai-btn ai-x';cl.textContent='✕';cl.title='关闭（Esc）· 对话会保留';cl.onclick=()=>{if(aiBusy)g.aiCancel?.('panel closed');closeSearch();};
    head.append(tl,md,nw,cl);
    const log=document.createElement('div');log.className='ai-log';
    const bar=document.createElement('div');bar.className='ai-bar';
    const inp=document.createElement('input');inp.className='ai-in';inp.type='text';inp.autocomplete='off';inp.spellcheck=false;inp.placeholder='继续对话… Enter 发送 · Esc 关闭';
    const go=document.createElement('button');go.className='ai-send';go.textContent='发送';
    const send=()=>{const v=inp.value.trim();if(!v||aiBusy)return;inp.value='';aiSend(v);};
    go.onclick=send;
    inp.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();send();}else if(e.key==='Escape'){e.preventDefault();if(aiBusy)g.aiCancel?.('panel closed');closeSearch();}e.stopPropagation();});
    bar.append(inp,go);el.append(head,log,bar);return el;
  }
  function renderAiChat(force){
    if(!aiChatEl)aiChatEl=buildAiChat();
    if(searchResults.firstChild!==aiChatEl||searchResults.childNodes.length!==1)searchResults.replaceChildren(aiChatEl);
    aiChatEl.querySelector('.ai-model').textContent=aiModelName?'· '+aiModelName:'';
    aiChatEl.querySelector('.ai-send').disabled=aiBusy;
    const log=aiChatEl.querySelector('.ai-log');log.replaceChildren();
    if(!aiConfigured){const m=document.createElement('div');m.className='ai-empty';m.textContent='还没有配置 AI。打开 设置 → AI，填写接口地址、密钥和模型后再来。';const b=document.createElement('button');b.className='ai-btn';b.textContent='打开设置';b.onclick=()=>{closeSearch();openSettings();};m.appendChild(b);log.appendChild(m);return;}
    if(!aiChat.length){const m=document.createElement('div');m.className='ai-empty';
      const t=document.createElement('div');t.textContent='直接说你想做什么，我会帮你完成：';m.appendChild(t);
      const ex=document.createElement('div');ex.className='ai-ex';
      ['打开微信','关闭微信','播放许嵩的歌','暂停音乐','音量调到 30','打开下载文件夹','清空回收站','10 分钟后提醒我喝水'].forEach(x=>{const c=document.createElement('span');c.textContent=x;c.onclick=()=>aiSend(x);ex.appendChild(c);});
      m.appendChild(ex);log.appendChild(m);}
    for(const m of aiChat){
      const b=document.createElement('div');b.className='ai-msg '+(m.role==='user'?'me':'bot')+(m.err?' err':'');
      if(m.actions&&m.actions.length){const acts=document.createElement('div');acts.className='ai-acts';m.actions.forEach(a=>{const sp=document.createElement('span');sp.textContent=(/^(未找到|没有|操作失败|出于安全|只能|未知|界面不可用|当前没有|「|已存在|这台显示器|名称无效|无效|缺少|读取回收站失败|时长)|只在托盘/.test(a.result)?'⚠ ':'✓ ')+(AI_TOOL_LABEL[a.name]||a.name)+(a.result&&a.result.length<60&&!/^\[|^\d+\./.test(a.result)?' · '+a.result:'');sp.title=a.result||'';acts.appendChild(sp);});b.appendChild(acts);}
      if(m.text){const tx=document.createElement('div');tx.className='ai-tx';tx.textContent=m.text;b.appendChild(tx);}
      if(m.files&&m.files.length){const fl=document.createElement('div');fl.className='ai-files';m.files.forEach(f=>{const r=document.createElement('div');r.className='ai-file';r.title=f.path;const n=document.createElement('span');n.className='ai-fn';n.textContent=f.name;const h=document.createElement('span');h.className='ai-fp';h.textContent=f.path;r.append(n,h);r.onclick=()=>{g.paletteOpen?.(f.path);};fl.appendChild(r);});b.appendChild(fl);}
      if(m.confirm)b.appendChild(aiConfirmCard(m));
      log.appendChild(b);}
    if(aiBusy){const th=document.createElement('div');th.className='ai-msg bot';const t2=document.createElement('div');t2.className='sr-ai-think';const dot=document.createElement('span');dot.className='sr-ai-dot';t2.append(dot,'正在思考并操作…');th.appendChild(t2);log.appendChild(th);}
    requestAnimationFrame(()=>{log.scrollTop=log.scrollHeight;});
  }
  let aiTurnFiles=null;
  function aiConfirmCard(m){const c=m.confirm;const el=document.createElement('div');el.className='ai-confirm'+(c.state!=='ask'?' done':'');
    const t=document.createElement('div');t.className='ai-cf-t';t.textContent=c.title||'确认操作？';const d=document.createElement('div');d.className='ai-cf-d';d.textContent=c.detail||'';el.append(t,d);
    if(c.state==='ask'){const row=document.createElement('div');row.className='ai-cf-row';
      const ok=document.createElement('button');ok.className='ai-cf-ok';ok.textContent=c.ok||'确认';
      const no=document.createElement('button');no.className='ai-btn';no.textContent='取消';
      const go=async yes=>{if(c.state!=='ask')return;c.state='busy';renderAiChat();let r;try{r=await g.aiConfirm?.(c.token,yes);}catch(e){r={ok:false,text:'操作失败: '+e.message};}
        c.state=yes?(r&&r.ok?'ok':'fail'):'no';aiChat.push({role:'assistant',text:(r&&r.text)||'完成',actions:[],err:!(r&&r.ok)});if(aiMode)renderAiChat();};
      ok.onclick=()=>go(true);no.onclick=()=>go(false);row.append(ok,no);el.appendChild(row);}
    else{const s2=document.createElement('div');s2.className='ai-cf-s';s2.textContent=c.state==='busy'?'正在清空…':c.state==='ok'?'✓ 已确认':c.state==='no'?'已取消':'未完成';el.appendChild(s2);}
    return el;}
  async function aiSend(text){
    if(aiBusy||!text)return;
    if(!aiMode)openAiChat('',false);
    aiChat.push({role:'user',text});aiBusy=true;const seq=++aiChatSeq;renderAiChat();
    const turns=aiChat.filter(m=>!m.err&&m.text).slice(-10).map(m=>({role:m.role==='user'?'user':'assistant',content:m.text}));
    aiTurnFiles=null;
    let res;try{res=await g.aiAskTools?.(turns);}catch(e){res={ok:false,error:e.message};}
    if(seq!==aiChatSeq)return;
    aiBusy=false;
    if(res&&res.model)aiModelName=res.model;
    if(res&&res.ok)aiChat.push({role:'assistant',text:res.text||(res.actions&&res.actions.length?'':'（没有回复）'),actions:res.actions||[],files:aiTurnFiles,confirm:res.confirm?{...res.confirm,state:'ask'}:null});
    else aiChat.push({role:'assistant',err:true,text:'（'+((res&&res.error)||'AI 请求失败')+'）',actions:(res&&res.actions)||[]});
    const latest=String(aiChat[aiChat.length-1]?.text||'处理完成').replace(/\s+/g,' ').slice(0,64);capsulePut('ai-result',{kind:'ai',priority:3,text:(res&&res.ok?'AI 已完成 · ':'AI 处理失败 · ')+latest,icon:res&&res.ok?'✓':'!',expiresAt:Date.now()+7000,action:()=>openAiChat('',false)});if(!capsuleSnapshot().some(x=>x.kind==='notification')){capsuleSelected='ai-result';capsuleRender();}if(aiMode)renderAiChat();
  }
  // actions the AI runs inside the Dock (main → renderer → result back)
  g.onAiUi?.(async d=>{let r='完成';const a=(d&&d.args)||{};
    try{switch(d&&d.name){
      case 'play': if(a.song){const q=Array.isArray(a.queue)&&a.queue.length?a.queue:[a.song];if(a.shuffle){sysConfig.playMode='shuffle';g.configSet?.('sys',{playMode:'shuffle'});try{showMode();}catch(_){}}shuffleHist=[];playSong(a.song,{queue:q});r='已开始播放';}else r='没有找到歌曲';break;
      case 'files': aiTurnFiles=Array.isArray(a.items)?a.items.slice(0,8):null;r='已列出';break;
      case 'music':{const act=String(a.action||'toggle');
        if(act==='mode'){const m2=['seq','shuffle','one'].includes(a.mode)?a.mode:'seq';sysConfig.playMode=m2;g.configSet?.('sys',{playMode:m2});shuffleHist=[];try{showMode();}catch(_){}r='播放模式：'+({seq:'顺序播放',shuffle:'随机播放',one:'单曲循环'}[m2]);break;}
        if(!hasSong()&&!smtcActive()){r='当前没有在播放的音乐';break;}
        if(act==='stop'){if(smtcActive())g.smtcCommand?.('pause');else if(!audio.paused)togglePlay();r='已停止播放';break;}
        if(act==='next'){dmNext?.click();r='已切到下一首';}else if(act==='prev'){dmPrev?.click();r='已切到上一首';}
        else{const playing=smtcActive()?!!smtc.playing:!audio.paused;if(act==='toggle'||(act==='play'&&!playing)||(act==='pause'&&playing))togglePlay();r=act==='pause'?'已暂停':act==='play'?'已继续播放':(playing?'已暂停':'已继续播放');}break;}
      case 'volume':{if(typeof a.mute==='boolean'){const s2=await g.audioSetMuted?.(a.mute);if(s2)applyVolState(s2);r=a.mute?'已静音':'已取消静音';}
        if(a.percent!=null&&isFinite(Number(a.percent))){const v=Math.max(0,Math.min(100,Math.round(Number(a.percent))));const s2=await g.audioSet?.(v);if(s2)applyVolState(s2);r='音量已设为 '+v+'%';}break;}
      case 'settings': closeSearch();openSettings();r='已打开 ClearDock 设置';break;
      default: r='未知操作';
    }}catch(e){r='操作失败: '+e.message;}
    g.aiUiDone?.(d&&d.id,r);});
  let searchFocusAt = 0;
  function focusSearch(){
    searchFocusAt = Date.now();
    closePanel();
    if(typeof expandDockNow==='function') expandDockNow();
    searchOverride = true;
    capsuleSelected = 'search-bar';
    dockSearch.classList.add('active');
    setMusicMode(false);
    updateStack();
    if(typeof setMousePass==='function') setMousePass(false); else g.setMouseIgnore?.(false);
    requestAnimationFrame(() => { positionPanels(); if (dockSearch.classList.contains('active')) searchInput.focus(); });
    searchInput.focus();
  }
  $('searchBtn')?.addEventListener('click',()=>{if(dockSearch.classList.contains('active'))closeSearch();else focusSearch();});
  window.addEventListener('blur',()=>{if(Date.now()-searchFocusAt<320)return;if(dockSearch.classList.contains('active')&&!searchInput.value.trim()&&!aiMode)closeSearch();});
  // geometry: keep a constant margin above the real work area (taskbar visible) or screen edge
  function applyGeom(gm){if(!gm)return;const rs=document.documentElement.style;const hid=!!gm.taskbarHidden;
    rs.setProperty('--inset-b',(hid?0:gm.insetBottom||0)+'px');rs.setProperty('--inset-t',(hid?0:gm.insetTop||0)+'px');
    rs.setProperty('--inset-l',(gm.insetLeft||0)+'px');rs.setProperty('--inset-r',(gm.insetRight||0)+'px');glassForce=true;requestAnimationFrame(()=>{try{positionPanels();}catch(_){}scheduleMeasure();});}
  g.onDockGeom?.(applyGeom);g.dockGeom?.().then(applyGeom).catch(()=>{});
  searchInput.addEventListener('focus',()=>{dockSearch.classList.add('active');});
  $('clipboardBtn')?.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();searchInput.value='clipboard:';runSearch();searchInput.focus();searchInput.setSelectionRange(searchInput.value.length,searchInput.value.length);});
  searchInput.addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(runSearch,240);});
  searchInput.addEventListener('keydown',e=>{
    if(e.key==='ArrowDown'){e.preventDefault();searchSelection=Math.min(searchSelection+1,allSearch.length-1);renderSearchResults();}
    else if(e.key==='ArrowUp'){e.preventDefault();searchSelection=Math.max(0,searchSelection-1);renderSearchResults();}
     else if(e.key==='Enter'){e.preventDefault();const q=searchInput.value.trim();if(aiPrefix(q)){openAiChat(q.replace(/^[?？]\s*/,''),true);return;}const sel=allSearch[searchSelection];if(sel)runResult(sel);}
    else if(e.key==='Tab'){e.preventDefault();const q=searchInput.value.trim().replace(/^[?？]\s*/,'');if(aiConfigured&&q)openAiChat(q,true);else openAiChat('',false);}
    else if(e.key==='Escape'){closeSearch();searchInput.blur();}
    e.stopPropagation();
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){closePanel();closeSearch();ctxMenu.classList.remove('open');closePlayerPanel();}});
  g.onHotkeyStart?.(()=>toggleGrid());g.onHotkeySearch?.(()=>{if(dockSearch.classList.contains('active'))closeSearch();else focusSearch();});   // 0.5.6: press again = close
  g.onHotkeyClipboard?.(()=>{focusSearch();searchInput.value='剪贴板 ';runSearch();});
  // 0.5.6: show the active search shortcut (default Alt+Space; falls back to Ctrl+Alt+K if taken)
  let searchHotkeyLabel='Alt + 空格';
  function applySearchHotkeyLabel(d){if(!d||!d.label)return;searchHotkeyLabel=d.label;const k=document.querySelector('.search-key');if(k)k.textContent=d.label.replace(/ /g,'').replace('空格','Space');
    const b=$('searchBtn');if(b)b.title='搜索（'+d.label+'）· 输入 ? 问 AI';if(d.fallback)console.warn('[hotkey] '+d.wanted+' unavailable, using '+d.label);}
  g.onSearchHotkey?.(applySearchHotkeyLabel);g.searchHotkeyGet?.().then(applySearchHotkeyLabel).catch(()=>{});
  g.onWinBlur?.(()=>closeAll());

  // System tray clock (bigger, with optional date) + global volume on the music/search bar.
  function tick(){const d=new Date(),time=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');if($('trayClock'))$('trayClock').textContent=time;if($('trayDate'))$('trayDate').textContent=String(d.getMonth()+1).padStart(2,'0')+'/'+String(d.getDate()).padStart(2,'0')+' 周'+'日一二三四五六'[d.getDay()];}
  tick();setInterval(tick,1000);
  const CC_SVG={
    wifi:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><circle cx="12" cy="20" r="1" fill="currentColor"/></svg>',
    bt:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6.5 6.5 17.5 17.5 12 23 12 1 17.5 6.5 6.5 17.5"/></svg>',
    mic:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="2" width="6" height="11" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="17" x2="12" y2="22"/></svg>',
    micOff:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="2" y1="2" x2="22" y2="22"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M19 10a7 7 0 0 1-11.9 4.95"/><line x1="12" y1="17" x2="12" y2="22"/></svg>',
    dnd:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
    kbd:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/></svg>',
    widget:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
    clip:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2"/><line x1="9" y1="10" x2="15" y2="10"/><line x1="9" y1="14" x2="13" y2="14"/></svg>',
    gear:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
    vol:'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>',
    volMute:'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
  };
  const trayFlyout=document.createElement('section');trayFlyout.className='tray-flyout glass';trayFlyout.id='trayFlyout';trayFlyout.setAttribute('role','dialog');trayFlyout.setAttribute('aria-label','托盘与控制中心');trayFlyout.innerHTML='<header><strong id="ccHeadTitle">控制中心</strong><button type="button" id="ccCloseBtn" aria-label="关闭">×</button></header><div id="ccMainView"><div class="tray-status-grid"></div><div class="tray-vol-wave" role="slider" aria-label="系统音量" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" tabindex="0" title="左键拖动调音量 · 右键切换音频输出设备"><div class="tvw-fill"><i class="tvw-crest"></i></div><button type="button" class="tray-vol-btn" title="点击静音 / 取消静音"></button><span class="tvw-lbl">声音</span><span class="tray-vol-val">--%</span></div><div class="tray-sec-lbl">系统托盘</div><div class="tray-flyout-list"></div></div><div id="ccSubView" hidden></div>';document.body.appendChild(trayFlyout);
  const trayVolWave=trayFlyout.querySelector('.tray-vol-wave'),trayVolFill=trayFlyout.querySelector('.tvw-fill'),trayVolBtn=trayFlyout.querySelector('.tray-vol-btn'),trayVolVal=trayFlyout.querySelector('.tray-vol-val');
  const ccMainView=trayFlyout.querySelector('#ccMainView'),ccSubView=trayFlyout.querySelector('#ccSubView'),ccHeadTitle=trayFlyout.querySelector('#ccHeadTitle');
  let trayVolMuted=false,trayVolLevel=50,trayVolDragging=false,trayAudioDevs=[];
  function showCcMain(){ccSubView.hidden=true;ccMainView.hidden=false;ccHeadTitle.textContent='控制中心';requestAnimationFrame(()=>{placeTrayFlyout();glassForce=true;});}
  function showCcSub(title, renderFn){
    ccMainView.hidden=true;ccSubView.hidden=false;ccHeadTitle.textContent=title;
    ccSubView.replaceChildren();
    const bar=document.createElement('div');bar.className='cc-sub-bar';
    const back=document.createElement('button');back.type='button';back.className='cc-sub-back';back.textContent='← 返回控制中心';back.onclick=showCcMain;
    bar.appendChild(back);ccSubView.appendChild(bar);
    const body=document.createElement('div');body.className='cc-sub-body';ccSubView.appendChild(body);
    Promise.resolve(renderFn(body)).finally(()=>requestAnimationFrame(()=>{placeTrayFlyout();glassForce=true;}));
  }
  function syncTrayVolUi(level,muted){
    trayVolMuted=!!muted;trayVolLevel=Math.max(0,Math.min(100,Math.round(Number(level)||0)));
    const pct=trayVolMuted?0:trayVolLevel;
    trayVolFill.style.width=pct<=0?'0%':Math.min(112,pct+10)+'%';
    trayVolWave.classList.toggle('muted',trayVolMuted||pct===0);
    trayVolWave.setAttribute('aria-valuenow',String(trayVolLevel));
    trayVolBtn.innerHTML=(trayVolMuted||trayVolLevel===0)?CC_SVG.volMute:CC_SVG.vol;
    trayVolVal.textContent=trayVolMuted?'静音':trayVolLevel+'%';
  }
  function trayVolFromClientX(clientX){
    const r=trayVolWave.getBoundingClientRect();
    return Math.max(0,Math.min(100,Math.round(((clientX-r.left)/Math.max(1,r.width))*100)));
  }
  trayVolBtn.addEventListener('pointerdown',e=>e.stopPropagation());
  trayVolBtn.addEventListener('click',async e=>{e.stopPropagation();const r=await g.audioSetMuted?.(!trayVolMuted);if(r?.ok)syncTrayVolUi(r.level,r.muted);});
  // 右键声音胶囊条：在控制中心最顶层弹出音频输出设备选择
  trayVolWave.addEventListener('contextmenu',async e=>{
    e.preventDefault();e.stopPropagation();
    const devs=(await g.audioDevices?.().catch(()=>[]))||trayAudioDevs;
    if(!devs.length){toast('未检测到音频输出设备');return;}
    showMenu(e.clientX,e.clientY,[
      ...devs.map(d=>[(d.default?'✓ ':'')+d.name,async()=>{await g.audioSetDevice?.(d.id);setTimeout(()=>refreshTrayStatus(true),250);toast('已切换音频输出：'+d.name);}]),
      null,
      ['打开系统声音设置',()=>g.audioOpenSettings?.()],
    ]);
  });
  trayVolWave.addEventListener('pointerdown',e=>{
    if(e.button!==0||e.target.closest('.tray-vol-btn'))return;
    e.preventDefault();trayVolDragging=true;trayVolWave.classList.add('dragging');
    try{trayVolWave.setPointerCapture(e.pointerId);}catch(_){}
    const v=trayVolFromClientX(e.clientX);syncTrayVolUi(v,false);g.audioSet?.(v);
  });
  trayVolWave.addEventListener('pointermove',e=>{
    if(!trayVolDragging)return;
    const v=trayVolFromClientX(e.clientX);if(v!==trayVolLevel||trayVolMuted){syncTrayVolUi(v,false);g.audioSet?.(v);}
  });
  const endTrayVolDrag=()=>{if(!trayVolDragging)return;trayVolDragging=false;trayVolWave.classList.remove('dragging');};
  trayVolWave.addEventListener('pointerup',endTrayVolDrag);trayVolWave.addEventListener('pointercancel',endTrayVolDrag);
  trayVolWave.addEventListener('wheel',e=>{e.preventDefault();const next=Math.max(0,Math.min(100,trayVolLevel+(e.deltaY<0?3:-3)));syncTrayVolUi(next,false);g.audioSet?.(next);},{passive:false});
  let trayFlyoutOpen=false;
  let trayStatusAt=0,trayStatusBusy=false;
  function trayStatusButton(svgHtml,label,value,title,action,onRightClick,active=false){
    const b=document.createElement('button');b.type='button';b.className='tray-status tray-tile'+(active?' active':'');b.title=title||label;
    const i=document.createElement('span');i.className='tray-status-icon';i.innerHTML=svgHtml;
    const n=document.createElement('strong');n.textContent=label;
    const v=document.createElement('small');v.textContent=value||'';
    b.append(i,n,v);
    if(action)b.addEventListener('click',action);
    if(onRightClick)b.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();onRightClick(e);});
    return b;
  }
  async function openWifiSubPage(){
    showCcSub('网络与 Wi-Fi',async body=>{
      body.innerHTML='<div class="cc-sub-tip">正在检测可用网络…</div>';
      const r=await g.hwWifiList?.().catch(()=>({ok:false,items:[]}));
      body.replaceChildren();
      if(r&&r.ok&&r.items&&r.items.length){
        if(r.mode==='adapters'){
          const tip=document.createElement('div');tip.className='cc-sub-tip';tip.style.padding='4px 4px 6px';tip.style.textAlign='left';tip.textContent='当前未启用无线网卡，已列出活动网络连接：';body.appendChild(tip);
        }
        r.items.forEach(net=>{
          const row=document.createElement('button');row.type='button';row.className='cc-sub-item'+(net.wired?' active':'');
          row.innerHTML=`<span>${net.ssid}</span><small>${net.signal||''}</small>`;
          row.onclick=async()=>{
            if(net.wired){closeTrayFlyout();g.power?.('net');return;}
            toast('正在连接 '+net.ssid+'…');const c=await g.hwWifiConnect?.(net.ssid);toast(c?.ok?'已请求连接 '+net.ssid:'连接失败，请在系统设置中输入密码');
          };
          body.appendChild(row);
        });
      }else{
        const emp=document.createElement('div');emp.className='cc-sub-tip';emp.textContent='未检测到可用 Wi-Fi 或活动网络';body.appendChild(emp);
      }
      const more=document.createElement('button');more.type='button';more.className='cc-sub-item cc-sub-action';more.textContent='打开 Windows 网络与 Wi-Fi 设置';more.onclick=()=>{closeTrayFlyout();g.power?.('net');};
      body.appendChild(more);
    });
  }
  function openBtSubPage(hasBt,btOn){
    showCcSub('蓝牙管理',async body=>{
      if(hasBt){
        const tog=document.createElement('button');tog.type='button';tog.className='cc-sub-item'+(btOn?' active':'');
        tog.innerHTML=`<span>蓝牙开关</span><small>${btOn?'已开启 · 点击关闭':'已关闭 · 点击开启'}</small>`;
        tog.onclick=async()=>{await g.hwBt?.(!btOn);refreshTrayStatus(true);openBtSubPage(hasBt,!btOn);};
        body.appendChild(tog);
      }
      const loading=document.createElement('div');loading.className='cc-sub-tip';loading.textContent='正在读取已配对蓝牙设备…';body.appendChild(loading);
      const res=await g.hwBtDevices?.().catch(()=>({ok:false,items:[]}));
      loading.remove();
      if(res&&res.ok&&res.items&&res.items.length){
        res.items.forEach(dev=>{
          const row=document.createElement('button');row.type='button';row.className='cc-sub-item'+(dev.status==='OK'?' active':'');
          row.innerHTML=`<span>${dev.name}</span><small>${dev.status==='OK'?'已连接/就绪':'未连接'}</small>`;
          row.onclick=()=>{closeTrayFlyout();g.openExternal?.('ms-settings:bluetooth');};
          body.appendChild(row);
        });
      }else{
        const emp=document.createElement('div');emp.className='cc-sub-tip';emp.textContent='暂无已配对蓝牙设备';body.appendChild(emp);
      }
      const pair=document.createElement('button');pair.type='button';pair.className='cc-sub-item cc-sub-action';pair.textContent='在 Windows 设置中配对或连接设备';pair.onclick=()=>{closeTrayFlyout();g.openExternal?.('ms-settings:bluetooth');};
      body.appendChild(pair);
    });
  }
  async function refreshTrayStatus(force=false){
    if(trayStatusBusy||(!force&&Date.now()-trayStatusAt<15000))return;
    trayStatusBusy=true;
    const safe=async f=>{try{return await f();}catch(_){return null;}};
    const [keyboard,battery,stats,audio,hw,devs]=await Promise.all([safe(()=>g.sys?.('keyboard')),safe(()=>g.sys?.('batt')),safe(()=>g.sys?.('stats')),safe(()=>g.audioGet?.()),safe(()=>g.hwStatus?.()),safe(()=>g.audioDevices?.())]);
    trayStatusBusy=false;trayStatusAt=Date.now();
    const box=trayFlyout.querySelector('.tray-status-grid');box.replaceChildren();
    if(audio?.ok)syncTrayVolUi(audio.level,audio.muted);
    if(Array.isArray(devs)&&devs.length)trayAudioDevs=devs;
    const hasWifi=hw&&hw.ok&&hw.wifi!==null;
    box.appendChild(trayStatusButton(CC_SVG.wifi,'Wi-Fi',hasWifi?(hw.wifi?'已开启':'已关闭'):'网络','左键开关 · 右键选择 Wi-Fi 连接',async()=>{if(hasWifi){const r=await g.hwWifi?.(!hw.wifi);if(r?.ok)refreshTrayStatus(true);else openWifiSubPage();}else openWifiSubPage();},()=>openWifiSubPage(),hasWifi&&hw.wifi===true));
    const hasBt=hw&&hw.ok&&hw.bt!==null;
    box.appendChild(trayStatusButton(CC_SVG.bt,'蓝牙',hasBt?(hw.bt?'已开启':'已关闭'):'设置','左键开关 · 右键进入蓝牙管理',async()=>{if(hasBt){const r=await g.hwBt?.(!hw.bt);if(r?.ok)refreshTrayStatus(true);else openBtSubPage(hasBt,false);}else openBtSubPage(false,false);},()=>openBtSubPage(hasBt,hasBt&&hw.bt===true),hasBt&&hw.bt===true));
    const hasMic=hw&&hw.ok&&typeof hw.micMuted==='boolean';
    const muted=hasMic&&hw.micMuted===true;
    box.appendChild(trayStatusButton(muted?CC_SVG.micOff:CC_SVG.mic,'麦克风',hasMic?(muted?'已静音':'已开启'):'未检测','左键静音 · 右键麦克风设置',async()=>{const r=await g.hwMic?.('toggle');if(r&&typeof r.micMuted==='boolean'){setTimeout(()=>refreshTrayStatus(true),200);}else{g.openExternal?.('ms-settings:sound');toast('未检测到可用麦克风，已打开声音设置');}},e=>showMenu(e.clientX,e.clientY,[[muted?'取消麦克风静音':'静音麦克风',()=>g.hwMic?.('toggle')],['打开系统麦克风权限',()=>g.liveOpenSettings?.('mic')],['打开系统声音设置',()=>g.audioOpenSettings?.()]]),hasMic&&!muted));
    const privOn=sysConfig.presentationPrivacy===true;
    box.appendChild(trayStatusButton(CC_SVG.dnd,'勿扰',privOn?'已开启':'已关闭','左键开关勿扰 · 右键通知设置',()=>{const on=sysConfig.presentationPrivacy!==true;sysConfig={...sysConfig,presentationPrivacy:on};g.configSet?.('sys',{presentationPrivacy:on});if(on){for(const [k,v] of capsuleMap)if(v.kind==='notification')capsuleMap.delete(k);capsuleRender();}refreshTrayStatus(true);toast(on?'已开启勿扰模式':'已关闭勿扰模式');},e=>showMenu(e.clientX,e.clientY,[['打开澄台通知设置',()=>{closeTrayFlyout();openSettings('apps');}],['打开系统通知权限',()=>g.liveOpenSettings?.('notify')]]),privOn));
    box.appendChild(trayStatusButton(CC_SVG.kbd,'输入法',keyboard?.ok?(keyboard.label==='中'?'中文':'英文'):'切换','左键切换输入法 · 右键语言设置',async()=>{const r=await g.sys?.('keyboard-next');if(r?.ok)setTimeout(()=>refreshTrayStatus(true),500);},e=>showMenu(e.clientX,e.clientY,[['切换下一个输入法',()=>g.sys?.('keyboard-next')],['打开系统语言与输入法设置',()=>g.openExternal?.('ms-settings:regionlanguage')]]),false));
    box.appendChild(trayStatusButton(CC_SVG.widget,'小组件','工作室','左键打开小组件工作室 · 右键管理',()=>{closeTrayFlyout();g.openWidgetStudio?.('');},e=>showMenu(e.clientX,e.clientY,[['打开小组件工作室',()=>{closeTrayFlyout();g.openWidgetStudio?.('');}]]),false));
    box.appendChild(trayStatusButton(CC_SVG.clip,'剪贴板','历史','左键打开剪贴板 · 右键清空未置顶',()=>{closeTrayFlyout();focusSearch();searchInput.value='剪贴板 ';runSearch();},e=>showMenu(e.clientX,e.clientY,[['打开剪贴板历史',()=>{closeTrayFlyout();focusSearch();searchInput.value='剪贴板 ';runSearch();}],['清空未置顶记录',async()=>{await g.clipboardClear?.();toast('已清空未置顶记录');}]]),false));
    box.appendChild(trayStatusButton(CC_SVG.gear,'设置','澄台','左键打开澄台设置 · 右键系统设置',()=>{closeTrayFlyout();openSettings('appearance');},e=>showMenu(e.clientX,e.clientY,[['打开澄台设置',()=>{closeTrayFlyout();openSettings('appearance');}],['打开 Windows 系统设置',()=>{closeTrayFlyout();g.power?.('settings');}]]),false));
  }
  async function refreshTrayFlyout(){const list=trayFlyout.querySelector('.tray-flyout-list');list.replaceChildren();const appsList=await g.trayGet?.()||[];if(!appsList.length){const empty=document.createElement('div');empty.className='tray-flyout-empty';empty.textContent='暂无运行中的托盘应用';list.appendChild(empty);return;}for(const a of appsList){const b=document.createElement('button');b.type='button';b.className='tray-flyout-app';if(a.icon){const im=new Image();im.src=String(a.icon).startsWith('data:')?a.icon:'data:image/png;base64,'+a.icon;im.alt='';b.appendChild(im);}else{const glyph=document.createElement('i');glyph.textContent=(a.name||'?').slice(0,1);b.appendChild(glyph);}const label=document.createElement('span');label.textContent=a.name||a.proc;b.appendChild(label);b.title=(a.tip||a.name||a.proc)+' · 左键打开 / 右键菜单';b.addEventListener('click',async()=>{const r=await g.trayActivate?.(a.key);if(r&&r.ok===false)toast('无法打开 '+(a.name||a.proc));closeTrayFlyout();});b.addEventListener('contextmenu',async e=>{e.preventDefault();e.stopPropagation();const acts=[['打开 '+(a.name||a.proc),async()=>{await g.trayActivate?.(a.key);closeTrayFlyout();}]];if(String(a.key).startsWith('reg:'))acts.push(['原生托盘右键菜单',async()=>{closeTrayFlyout();const r=await g.trayRightClick?.(a.key);if(!r?.ok)toast('系统任务栏当前隐藏，无法弹出原生托盘右键');}]);if(a.proc)acts.push(['退出 '+(a.name||a.proc),()=>{g.killApp?.(a.proc);closeTrayFlyout();}]);showMenu(e.clientX,e.clientY,acts);});list.appendChild(b);}}
  function placeTrayFlyout(){
    const db=dockBar.getBoundingClientRect(),sb=dockStack.getBoundingClientRect(),stackOpen=dockStack.classList.contains('stack-open');
    const w=trayFlyout.offsetWidth,h=trayFlyout.offsetHeight,top=dock.dataset.pos?.startsWith('top-');
    // 与灵动胶囊保持完全一致的 Dock 间距（齐平底边）
    const gap=(stackOpen&&!top&&db.top-sb.bottom>2&&db.top-sb.bottom<32)?Math.round(db.top-sb.bottom)
      :(stackOpen&&top&&sb.top-db.bottom>2&&sb.top-db.bottom<32)?Math.round(sb.top-db.bottom):10;
    let left=Math.max(8,Math.min(innerWidth-w-8,db.right-w));
    let ty=top?Math.min(innerHeight-h-8,db.bottom+gap):Math.max(8,db.top-h-gap);
    // 若水平方向与展开中的胶囊有接触，优先略微向右错开保持与胶囊齐平；仅窄屏实在放不下时才抬到胶囊上方
    if(stackOpen&&left<sb.right+10){
      const shifted=Math.min(innerWidth-w-8,sb.right+10);
      if(shifted>=sb.right+8)left=shifted;
      else ty=top?Math.min(innerHeight-h-8,sb.bottom+10):Math.max(8,sb.top-h-10);
    }
    trayFlyout.style.left=Math.round(left)+'px';
    trayFlyout.style.top=Math.round(ty)+'px';
    glassForce=true;
  }
  function closeTrayFlyout(){trayFlyoutOpen=false;trayFlyout.classList.remove('open');}
  function updateTrayPrivacy(){if(trayFlyoutOpen)refreshTrayStatus(true);}
  $('trayClockWrap').setAttribute('role','button');$('trayClockWrap').tabIndex=0;$('trayClockWrap').title='打开控制中心与托盘';
  async function toggleTrayFlyout(){if(trayFlyoutOpen){closeTrayFlyout();return;}closeAll();if(typeof expandDockNow==='function')expandDockNow();showCcMain();trayFlyoutOpen=true;trayFlyout.classList.add('open');setMousePass(false);await Promise.all([refreshTrayFlyout(),refreshTrayStatus(true)]);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));placeTrayFlyout();glassForce=true;setMousePass(false);setTimeout(()=>pollSurfaceLuma(true),140);}
  trayFlyout.addEventListener('pointerenter',()=>setMousePass(false));
  $('trayClockWrap').addEventListener('click',toggleTrayFlyout);$('trayClockWrap').addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggleTrayFlyout();}});trayFlyout.querySelector('header button').addEventListener('click',closeTrayFlyout);
  document.addEventListener('pointerdown',e=>{if(trayFlyoutOpen&&!e.target.closest('.tray-flyout,#trayClockWrap'))closeTrayFlyout();},true);window.addEventListener('resize',()=>{if(trayFlyoutOpen)placeTrayFlyout();});g.onRunning?.(()=>{if(trayFlyoutOpen)refreshTrayFlyout();});

  // Global volume (Core Audio via gbhelper). Click the speaker → popover (mute, slider,
  // percentage, current output device). Wheel over the speaker nudges ±2. Right-click →
  // real output devices; picking one makes it the Windows default (IPolicyConfig).
  let volState={ok:false,level:0,muted:false,deviceId:''},volDragging=false,volSendTimer=null,volPending=null,volLastSend=0,volHoldUntil=0,volDevices=[];
  function setVolIcon(muted){$('dmVol')?.classList.toggle('muted',!!muted);$('vpMute')?.classList.toggle('muted',!!muted);}
  function applyVolState(s,remote){
    if(!s)return;
    if(remote&&(volDragging||Date.now()<volHoldUntil))return;
    volState={...volState,...s};
    if(!volState.ok){$('volPct').textContent='--';$('vpDev').textContent='未检测到音频输出设备';return;}
    $('volSlider').value=volState.level;const pv=$('ppVol');if(pv)pv.value=volState.level;
    $('volPct').textContent=(volState.muted?'静音':volState.level+'%');setVolIcon(volState.muted);
    $('dmVol').title=`音量 ${volState.level}%${volState.muted?'（静音）':''} · 点击调节 · 滚轮微调 · 右键切换输出设备`;
  }
  g.audioGet?.().then(s=>applyVolState(s)).catch(()=>{});
  g.onAudioChanged?.(s=>applyVolState(s,true));
  function sendVolume(v){
    volPending=v;const now=Date.now();
    const flush=()=>{volSendTimer=null;volLastSend=Date.now();const x=volPending;volPending=null;g.audioSet?.(x).then(s=>{if(s&&s.ok){volState={...volState,...s};setVolIcon(s.muted);}});};
    if(volSendTimer)return;
    const wait=Math.max(0,45-(now-volLastSend));volSendTimer=setTimeout(flush,wait);
  }
  async function refreshDeviceName(){
    try{volDevices=(await g.audioDevices?.())||[];}catch(_){volDevices=[];}
    const d=volDevices.find(x=>x.def)||volDevices.find(x=>x.id===volState.deviceId);
    $('vpDev').textContent='输出设备：'+(d?d.name:(volDevices.length?'—':'未检测到'));
  }
  function placeVolPop(anchor){const r=anchor.getBoundingClientRect();const pop=$('volPop');const pw=pop.offsetWidth||270;pop.style.left=Math.max(8,Math.min(innerWidth-pw-8,r.left+r.width/2-pw/2))+'px';const below=dockIsTop()||(capsuleIsTop()&&!!(anchor&&anchor.closest&&anchor.closest('#dockStack')))||(r.top<140);if(below){pop.style.top=(r.bottom+12)+'px';pop.style.bottom='auto';}else{pop.style.top='auto';pop.style.bottom=(innerHeight-r.top+12)+'px';}}
  function toggleVolPop(anchor){
    const pop=$('volPop');
    if(pop.classList.contains('open')){pop.classList.remove('open');return;}
    ctxMenu.classList.remove('open');pop.classList.add('open');placeVolPop(anchor);
    g.audioGet?.().then(s=>applyVolState(s));refreshDeviceName();
  }
  async function showDeviceMenu(x,y){
    const items=[];
    try{volDevices=(await g.audioDevices?.())||[];}catch(_){volDevices=[];}
    for(const d of volDevices.slice(0,10))items.push([(d.def?'✓  ':'     ')+d.name+(d.desc&&d.desc!==d.name?'':''),async()=>{
      if(d.def)return;
      const r=await g.audioSetDevice?.(d.id);
      toast(r&&r.ok?('已切换到 '+d.name):'切换输出设备失败');
      setTimeout(()=>{g.audioGet?.().then(s=>applyVolState(s));refreshDeviceName();},300);
    }]);
    if(!items.length)items.push(['未检测到可用的输出设备',()=>{}]);
    items.push(null);
    items.push(['应用音量与设备偏好…',()=>g.audioOpenFlyout?.()]);
    items.push(['打开声音设置',()=>g.audioOpenSettings?.()]);
    showMenu(x,y,items);
  }
  const dmVol=$('dmVol');
  dmVol.addEventListener('click',e=>{e.stopPropagation();toggleVolPop(dmVol);});
  dmVol.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();$('volPop').classList.remove('open');showDeviceMenu(e.clientX,e.clientY);});
  dmVol.addEventListener('wheel',e=>{e.preventDefault();if(!volState.ok)return;const v=Math.max(0,Math.min(100,volState.level+(e.deltaY<0?2:-2)));volState.level=v;volHoldUntil=Date.now()+600;$('volSlider').value=v;$('volPct').textContent=v+'%';sendVolume(v);},{passive:false});
  $('vpMute').addEventListener('click',async e=>{e.stopPropagation();const s=await g.audioSetMuted?.(!volState.muted);if(s)applyVolState(s);});
  $('vpDev').addEventListener('click',e=>{e.stopPropagation();const r=e.currentTarget.getBoundingClientRect();showDeviceMenu(r.left,r.top);});
  $('volPop').addEventListener('wheel',e=>{if(e.target.id==='volSlider'||!volState.ok)return;e.preventDefault();const v=Math.max(0,Math.min(100,volState.level+(e.deltaY<0?2:-2)));volState.level=v;$('volSlider').value=v;$('volPct').textContent=v+'%';volHoldUntil=Date.now()+600;sendVolume(v);},{passive:false});
  const volSlider=$('volSlider');
  volSlider.addEventListener('pointerdown',()=>{volDragging=true;});
  volSlider.addEventListener('input',e=>{const v=Number(e.target.value);volState.level=v;$('volPct').textContent=v+'%';volHoldUntil=Date.now()+600;sendVolume(v);});
  volSlider.addEventListener('change',e=>{volDragging=false;volHoldUntil=Date.now()+400;const v=Number(e.target.value);setTimeout(()=>g.audioSet?.(v).then(s=>applyVolState(s)),60);});
  window.addEventListener('pointerup',()=>{if(volDragging){volDragging=false;volHoldUntil=Date.now()+400;}});
  document.addEventListener('click',e=>{const pop=$('volPop');if(pop.classList.contains('open')&&!pop.contains(e.target)&&!dmVol.contains(e.target))pop.classList.remove('open');});
  async function updateBattery(){const b=await g.sys?.('batt');$('trayBatt').style.display=b?.present?'flex':'none';if(b?.present){$('battPct').textContent=b.level+'%';$('trayBatt').title=b.online?'电池充电中':`电池 ${b.level}%`;}}updateBattery();setInterval(updateBattery,30000);

  // Dock media: while a track plays, the top pill morphs into a control bar (vertical carousel over search).
  const audio=$('plAudio');let queue=[],playingIndex=-1,currentSong=null,searchOverride=false,playSeq=0;
  let smtc={session:false};
   const dmTitle=$('dmTitle'),dmSub=$('dmSub'),dmArt=$('dmArt'),dmBar=$('dmBar'),dmPlay=$('dmPlay'),dmPrev=$('dmPrev'),dmNext=$('dmNext');
  // 0.5.6: no cover art (or a cover that fails to load) → a generated vinyl record instead of an
  // empty <img> (Chromium draws a removed/failed src as a broken-image box). Colour comes from a
  // curated palette, picked by a hash of the track so the same song always gets the same disc;
  // the dock light spots then use the disc's colours (log: rhythm palette src=disc).
  const ART_BLANK='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const DISC_PAL=[['#ff6b6b','#ffd6a5'],['#ff9f43','#fff3c4'],['#f9c74f','#e76f51'],['#2ec4b6','#ffbf69'],['#06d6a0','#0b3d4c'],['#4cc9f0','#f72585'],
    ['#4361ee','#ffd166'],['#8e6cff','#ffc6ff'],['#f72585','#ffe5f1'],['#ef476f','#ffd166'],['#00b4d8','#caf0f8'],['#b5179e','#f9c74f']];
  const discCache=new Map();
  const hexRgb=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
  function discKeyOf(song){if(!song)return'';return [song.artist,song.title||song.name,song.album].filter(Boolean).join('|')||String(song.id||'');}
  function discIndex(key){let h=2166136261;for(const ch of key){h^=ch.codePointAt(0);h=Math.imul(h,16777619);}return (h>>>0)%DISC_PAL.length;}
  function discFor(song){
    const key=discKeyOf(song),i=discIndex(key||'♪');
    if(discCache.has(i))return discCache.get(i);
    const [vh,lh]=DISC_PAL[i],v=hexRgb(vh),l=hexRgb(lh),[hh,ss,ll]=rgb2hsl(...v),H=Math.round(hh*360);
    const rgba=(c,a)=>`rgba(${c[0]|0},${c[1]|0},${c[2]|0},${a})`,shade=(c,dl,ds=0)=>hsl2rgb(rgb2hsl(...c)[0],Math.min(1,rgb2hsl(...c)[1]+ds),Math.max(0,Math.min(1,rgb2hsl(...c)[2]+dl)));
    const S=512,cv=document.createElement('canvas');cv.width=cv.height=S;const x=cv.getContext('2d'),cx=S/2,cy=S/2,R=S*.41,TAU=Math.PI*2;
    const circ=r=>{x.beginPath();x.arc(cx,cy,r,0,TAU);};
    let gr=x.createLinearGradient(0,0,S,S);gr.addColorStop(0,`hsl(${H},34%,24%)`);gr.addColorStop(1,`hsl(${(H+28)%360},42%,10%)`);x.fillStyle=gr;x.fillRect(0,0,S,S);
    gr=x.createRadialGradient(cx,cy,R*.3,cx,cy,S*.7);gr.addColorStop(0,rgba(v,.38));gr.addColorStop(1,rgba(v,0));x.fillStyle=gr;x.fillRect(0,0,S,S);
    x.save();x.shadowColor='rgba(0,0,0,.5)';x.shadowBlur=S*.07;x.shadowOffsetY=S*.025;circ(R);x.fillStyle=rgba(shade(v,-.12),1);x.fill();x.restore();
    gr=x.createRadialGradient(cx,cy,R*.3,cx,cy,R);gr.addColorStop(0,rgba(shade(v,.06),1));gr.addColorStop(.75,rgba(v,1));gr.addColorStop(1,rgba(shade(v,-.16),1));circ(R);x.fillStyle=gr;x.fill();
    for(let r=R*.4,k=0;r<R*.975;r+=S*.0062,k++){circ(r);x.strokeStyle=`rgba(0,0,0,${k%3?.07:.13})`;x.lineWidth=1;x.stroke();}
    for(const f of[.56,.71,.85]){circ(R*f);x.strokeStyle='rgba(0,0,0,.2)';x.lineWidth=2.4;x.stroke();circ(R*f+2);x.strokeStyle='rgba(255,255,255,.08)';x.lineWidth=1;x.stroke();}
    if(x.createConicGradient){gr=x.createConicGradient(-Math.PI*.3,cx,cy);
      for(const[o,a]of[[0,0],[.06,.3],[.13,0],[.5,0],[.56,.22],[.63,0],[1,0]])gr.addColorStop(o,`rgba(255,255,255,${a})`);
      circ(R);x.fillStyle=gr;x.fill();}
    circ(R-1.5);x.strokeStyle='rgba(255,255,255,.22)';x.lineWidth=2;x.stroke();
    const LR=R*.34;gr=x.createRadialGradient(cx-LR*.3,cy-LR*.3,LR*.1,cx,cy,LR);gr.addColorStop(0,rgba(shade(l,.08),1));gr.addColorStop(1,rgba(shade(l,-.06),1));circ(LR);x.fillStyle=gr;x.fill();
    circ(LR);x.strokeStyle='rgba(0,0,0,.18)';x.lineWidth=3;x.stroke();circ(LR*.72);x.strokeStyle=rgba(v,.55);x.lineWidth=2;x.stroke();
    circ(S*.02);x.fillStyle=`hsl(${H},35%,11%)`;x.fill();
    const pal=[v,shade(hsl2rgb((hh+.06)%1,ss,ll),0),shade(hsl2rgb((hh+.94)%1,ss,ll),0),shade(v,.12,.05),rgb2hsl(...l)[1]>.35?l:shade(v,-.1)].map(c=>c.map(n=>n|0));
    const d={url:cv.toDataURL('image/png'),pal,i,name:vh};discCache.set(i,d);return d;
  }
  const isDiscUrl=u=>!!u&&[...discCache.values()].some(d=>d.url===u);
  const artSrc=()=>{const u=dmArt.getAttribute('src');return u&&u!==ART_BLANK?u:'';};
  // put the disc on every album-art spot for this song and drive the dock colours from it
  function showDisc(song,why){
    const d=discFor(song);dmArt.src=d.url;const pa=$('ppArt');if(pa)pa.src=d.url;
    const[a,b]=[d.pal[0],d.pal[1]];
    document.documentElement.style.setProperty('--album-a',`rgba(${a[0]},${a[1]},${a[2]},.6)`);
    document.documentElement.style.setProperty('--album-b',`rgba(${b[0]},${b[1]},${b[2]},.55)`);
    dock.classList.add('album-glow');
    setRhythmPalette(d.pal,(why||'no cover')+', '+d.name,'disc');
    try{if(listOpen())plRender(true);}catch(_){}
    return d;
  }
  const discSong=()=>currentSong||(smtc&&smtc.session?{title:smtc.title,artist:smtc.artist,album:smtc.album,id:smtc.sourceName}:null);
  function artFailed(ev){const el=ev.target,u=el.getAttribute('src');if(!u||u===ART_BLANK||isDiscUrl(u))return;
    const s=discSong();console.warn('[cover] image failed to load → disc');if(s)showDisc(s,'art load failed');else el.src=ART_BLANK;}
  dmArt.addEventListener('error',artFailed);if(!dmArt.getAttribute('src'))dmArt.src=ART_BLANK;
  { const pa=document.getElementById('ppArt'); if(pa){pa.addEventListener('error',artFailed);if(!pa.getAttribute('src'))pa.src=ART_BLANK;} }
   function smtcActive(){return smtc.session && !audio.src;} // a local NAS track (audio.src set) wins over SMTC
  function hasSong(){return !!currentSong || smtc.session;}
  function setMusicMode(on){const m=!!(on&&!searchOverride);dock.classList.toggle('music-mode',m);dockStack.classList.toggle('music-mode',m);updateStack();}
  // 0.4.3: the search/music pill stack is hidden until invoked (Ctrl+Alt+K, 搜索 button) or
  // while music plays; it leaves again on Esc or when GlassBar loses focus.
  // 0.4.6: the original always-visible search bar is back (user asked for it); "按需" keeps the
  // 0.4.3 behaviour as an option (设置 → 工作栏 → 搜索栏).
  function updateStack(){
    const hidden=sysConfig.capsuleHidden===true;
    const searchOpen=dockSearch.classList.contains('active')||aiMode;
    const open=hidden?searchOpen:(sysConfig.searchBar!=='ondemand'||searchOpen||dockSearch.classList.contains('live-mode')||dock.classList.contains('music-mode'));
    if(open!==dockStack.classList.contains('stack-open')){dockStack.classList.toggle('stack-open',open);glassForce=true;}
  }
  function updatePlayIcons(){const p=smtcActive()?(smtc.playing?'⏸':'▶'):(audio.paused?'▶':'⏸');if(dmPlay)dmPlay.textContent=p;const pp=$('ppPlay');if(pp)pp.textContent=p;}
  function songSub(s){const parts=[s.isLocal?'本机音乐':null,s.artist,s.album].filter(Boolean);return parts.join(' · ')||'正在播放';}
  // Mirror a third-party player (Spotify, media apps, browsers) into the pill when no local
  // track is playing; a local NAS track always takes precedence over the SMTC session.
   function clearExternalMusic(){
    if(currentSong) return;
     smtc={session:false};lastSmtcThumb='';
    dmTitle.textContent='未在播放';
    dmSub.textContent='点击搜索歌曲';
    dmArt.src=ART_BLANK;
    dmBar.style.width='0';
    dock.classList.remove('album-glow');
    setMusicMode(false);
    closePlayerPanel();
    updatePlayIcons();
    lyricKey='';lyricLines=[];lyricIdx=-2;syncDeskLyric(null,null);
  }
  function exitMusicMode(){
    clearTimeout(pauseTimer);
    pauseTimer=null;
    searchOverride=true;
    currentSong=null;
    queue=[];
    playingIndex=-1;
    playSeq++;
    try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (_) {}
    smtc={session:false};
    dmTitle.textContent='未在播放';
    dmSub.textContent='点击搜索歌曲';
    dmArt.src=ART_BLANK;
    dmBar.style.width='0';
    dock.classList.remove('album-glow');
    setMusicMode(false);
    closePlayerPanel();
    updatePlayIcons();
    lyricKey='';lyricLines=[];lyricIdx=-2;syncDeskLyric(null,null);
  }
   let lastSmtcThumb='', lastSmtcKey='', lastSmtcPlaying=false;
   function renderSmtcPill(){
    if(!smtc.session){ clearExternalMusic(); return; }
    if(currentSong) return;
     dmTitle.textContent=smtc.title||smtc.sourceName||'正在播放';
     dmSub.textContent=[smtc.artist,smtc.sourceName].filter(Boolean).join(' · ')||'外部播放器';
    if (smtc.status && dmSub) dmSub.title=smtc.status;
    if(smtc.thumb){ if(smtc.thumb!==lastSmtcThumb){lastSmtcThumb=smtc.thumb;dmArt.src=smtc.thumb;const pa=$('ppArt');if(pa)pa.src=smtc.thumb;sampleAlbumColors(smtc.thumb,'smtc');} }
    else { const k='disc:'+discKeyOf(discSong()); if(lastSmtcThumb!==k){lastSmtcThumb=k;showDisc(discSong(),'smtc: no thumbnail');} }
    const typing=dockSearch.classList.contains('active')||aiMode;
    const smtcKey=(smtc.source||'')+'|'+(smtc.title||'')+'|'+(smtc.artist||'');
    const becamePlaying=!!smtc.playing&&(!lastSmtcPlaying||smtcKey!==lastSmtcKey);
    lastSmtcKey=smtcKey; lastSmtcPlaying=!!smtc.playing;
    if(!typing && becamePlaying){
      searchOverride=false;
      capsuleSelected='media-smtc';
    }
    setMusicMode(true); updatePlayIcons(); onMediaChanged();
    if(typeof capsuleRender==='function') capsuleRender();
  }
  // 0.4.9: the queue is only replaced when a song is picked from search results or the song list.
  // Before, every call (also next/prev) rebuilt it from the *current* search results — once the
  // search was closed/changed that list was empty, so after one track change next/prev did nothing.
  async function playSong(song,opts){
    if(!song?.id)return;
    opts=opts||{};
    if(Array.isArray(opts.queue))queue=opts.queue.slice();
    else if(!opts.keep){const q=allSearch.filter(x=>x.type==='歌曲').map(x=>x.song);if(q.some(x=>x.id===song.id))queue=q;}
    playingIndex=queue.findIndex(s=>s.id===song.id);
    if(playingIndex<0){queue=queue.length?[...queue,song]:[song];playingIndex=queue.length-1;}
    trackErrors=0;
    // Re-picking the same already-loaded track: resume without resetting src — re-loading the
    // same URL restarts the media pipeline and can kill a healthy stream (double-click race).
    if(currentSong&&currentSong.id===song.id&&audio.src&&!audio.error){
      audio.play().catch(()=>{});
      currentSong=song;
      dmTitle.textContent=song.title||song.name||'播放中';
      dmSub.textContent=songSub(song);
    searchOverride=false;setMusicMode(true);updatePlayIcons();
    refreshPlayerPanel(song);
    return;
  }
    const url= song.isLocal ? await g.localStreamUrl?.(song.id) : await g.nasStreamUrl?.(song.id);
    if(!url){console.error('[play] no stream url for',song.id);return;}
    currentSong=song;
    const attempt=++playSeq;
    let retried=false;
    audio.onerror=()=>{
      if(attempt!==playSeq||currentSong!==song)return;
      console.error('[play] audio error code=',audio.error&&audio.error.code,'msg=',audio.error&&audio.error.message,'src=',audio.src);
      if(song.isLocal){ recoverLocal(song,attempt); return; }   // 0.4.9: SMB/file read hiccup → resume, then skip
      if(retried)return;
      retried=true;
      // native format failed to play (unsupported codec / stream error) → retry as mp3 once
      g.nasStreamUrl?.(song.id,true).then(t=>{
        if(attempt!==playSeq||currentSong!==song||!t)return;
        console.error('[play] retry transcode url');
        audio.src=t;audio.play().catch(e=>console.error('[play] retry play rejected:',e.message));
      }).catch(e=>console.error('[play] retry url failed:',e.message));
    };
    audio.src=url;
    audio.play().then(()=>console.error('[play] started:',song.title||song.name)).catch(e=>console.error('[play] play() rejected:',e.message));
    dmTitle.textContent=song.title||song.name||'播放中';
    dmSub.textContent=songSub(song);
    searchOverride=false;setMusicMode(true);updatePlayIcons();
    refreshPlayerPanel(song);
    loadAlbumArt(song);
    if(listOpen())setTimeout(()=>plRender(true),0);
    onMediaChanged();
  }
  // 0.4.9: next / previous, robust: falls back to the song list when the queue is empty and
  // honours the play mode (顺序 / 随机 / 单曲循环).
  let trackErrors=0,shuffleHist=[];
  function playMode(){return ['seq','shuffle','one'].includes(sysConfig.playMode)?sysConfig.playMode:'seq';}
  function seekTo(i){if(queue.length)playSong(queue[((i%queue.length)+queue.length)%queue.length],{keep:true});}
  async function stepTrack(dir,auto){
    if(!queue.length&&currentSong){const lib=await ensureLibrary();if(lib.length){queue=lib.slice();playingIndex=queue.findIndex(x=>x.id===currentSong.id);}}
    if(!queue.length){console.warn('[queue] '+(dir>0?'next':'prev')+': queue empty');return;}
    if(playingIndex<0&&currentSong)playingIndex=queue.findIndex(x=>x.id===currentSong.id);
    const mode=playMode();
    if(auto&&mode==='one'&&currentSong){audio.currentTime=0;audio.play().catch(()=>{});return;}
    let i;
    if(mode==='shuffle'&&queue.length>1){
      if(dir<0&&shuffleHist.length){const id=shuffleHist.pop();i=queue.findIndex(x=>x.id===id);}
      if(i==null||i<0){do{i=Math.floor(Math.random()*queue.length);}while(i===playingIndex);if(dir>0&&currentSong)shuffleHist.push(currentSong.id);if(shuffleHist.length>200)shuffleHist.shift();}
    }else i=playingIndex+(dir>0?1:-1);
    i=((i%queue.length)+queue.length)%queue.length;
    console.log('[queue] '+(auto?'auto ':'')+(dir>0?'next':'prev')+' → '+(i+1)+'/'+queue.length+' ('+mode+')');
    playSong(queue[i],{keep:true});
  }
  function recoverLocal(song,attempt){
    const at=audio.currentTime||0;
    if(++trackErrors<=2){
      console.warn('[play] read error — reopening at '+at.toFixed(1)+'s (try '+trackErrors+')');
      setTimeout(()=>{if(attempt!==playSeq||currentSong!==song)return;const src=audio.src;audio.src=src;audio.addEventListener('loadedmetadata',()=>{try{audio.currentTime=at;}catch(_){}} ,{once:true});audio.play().catch(e=>console.error('[play] resume rejected:',e.message));},600*trackErrors);
    }else{console.error('[play] giving up on this track, skipping');trackErrors=0;stepTrack(1,true);}
  }
  function togglePlay(){
    if(smtcActive()){ const next=!smtc.playing; smtc.pos=mediaPos(); smtc.posAt=Date.now(); g.smtcCommand?.(next?'play':'pause'); smtc.playing=next; updatePlayIcons(); armPauseTimer(); updateRhythmMeter(); return; }
    if(!audio.src){focusSearch();return;}
    if(audio.paused)audio.play().catch(()=>{});else audio.pause();
  }
  dmPlay?.addEventListener('click',togglePlay);
  dmPrev?.addEventListener('click',()=>{ if(smtcActive()){ g.smtcCommand?.('prev'); return; } stepTrack(-1); });
  dmNext?.addEventListener('click',()=>{ if(smtcActive()){ g.smtcCommand?.('next'); return; } stepTrack(1); });
  $('dmMeta')?.addEventListener('click',e=>{e.stopPropagation();openPlayerPanel();});
  $('dockMusic')?.addEventListener('click',e=>{
    if(e.target.closest('button, input, .dm-ctl, .dm-vol, .dm-progress'))return;
    e.stopPropagation();
    openPlayerPanel();
  });
  audio.addEventListener('play',()=>{updatePlayIcons();armPauseTimer();updateRhythmMeter();});
  audio.addEventListener('pause',()=>{updatePlayIcons();armPauseTimer();updateRhythmMeter();});
  audio.addEventListener('ended',()=>stepTrack(1,true));
  audio.addEventListener('playing',()=>{trackErrors=0;});
  audio.addEventListener('timeupdate',()=>updateProgress());
  // Third-party players: mirror the OS media session into the pill when no local track plays.
  g.smtcState?.().then(s=>{smtc=s||{session:false};if(smtc.session&&smtc.playing&&(!currentSong||audio.paused)){currentSong=null;try{audio.pause();audio.removeAttribute('src');}catch(_){}}renderSmtcPill();armPauseTimer();}).catch(()=>{});
   g.onSmtc?.(s=>{
     smtc=s||{session:false};
     // 若内置音乐已暂停而外部播放器/网页视频开始播放，自动让出接管权给外部 SMTC
     if(smtc.session&&smtc.playing&&currentSong&&audio.paused){
       currentSong=null;
       try{audio.pause();audio.removeAttribute('src');audio.load();}catch(_){}
     }
     if(!currentSong)renderSmtcPill();else updatePlayIcons();
     armPauseTimer();updateRhythmMeter();
   });

  // Pause-timeout: after the music is paused for a configurable delay, exit play mode
  // and rotate the dock back to the search bar (设置 → 播放模式 → 暂停后自动退出).
  let pauseTimer=null;
  function pauseExitMinutes(){const m=Number(sysConfig.pauseExitDelay);return isFinite(m)&&m>0?m:0;}
  function armPauseTimer(){
    clearTimeout(pauseTimer);pauseTimer=null;
    const m=pauseExitMinutes();if(!m)return;
    const playingNow=smtcActive()?smtc.playing:(!audio.paused);
    if(playingNow)return;
    pauseTimer=setTimeout(()=>{
      if(searchOverride)return;
      if(!hasSong())return;
      const stillPaused=smtcActive()?(!smtc.playing):(audio.src?audio.paused:true);
      if(!stillPaused)return;
       exitMusicMode();
    },m*60*1000);
  }

  // Right-click the music pill: transport, third-party players, device settings.
  function musicPillMenu(x,y){
    const items=[];
    if(smtc.session){
      items.push([smtc.playing?'暂停':'播放',()=>g.smtcCommand?.(smtc.playing?'pause':'play')]);
      if(smtc.canPrev)items.push(['上一首',()=>g.smtcCommand?.('prev')]);
      if(smtc.canNext)items.push(['下一首',()=>g.smtcCommand?.('next')]);
      items.push(null);
    } else if(audio.src&&currentSong){
      items.push([audio.paused?'播放':'暂停',()=>togglePlay()]);
      items.push(['上一首',()=>seekTo(playingIndex-1)]);
      items.push(['下一首',()=>seekTo(playingIndex+1)]);
      items.push(null);
    }
    const players=window._gbPlayers||[];
    for(const p of players.slice(0,4))items.push([(p.running?'激活':'打开')+' '+p.name,()=>g.smtcLaunchPlayer?.(p.path)]);
    if(players.length)items.push(null);
    items.push(['切换声音输出设备…',()=>g.audioOpenFlyout?.()]);
    items.push(['打开系统声音设置',()=>g.audioOpenSettings?.()]);
     if(hasSong())items.push(null,['退出播放模式',exitMusicMode]);
    showMenu(x,y,items);
  }
  $('dockMusic')?.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();musicPillMenu(e.clientX,e.clientY);});
  g.smtcPlayers?.().then(p=>window._gbPlayers=p||[]).catch(()=>{});

  // Album art: fetched as a same-origin data URL (no canvas taint) so its colors can drive the dock glow.
  let artSeq=0;
  function setMediaMeta(song,art){
    // Windows' media flyout reads ClearDock's own Chromium session — give it a real title/cover
    try{ if(!('mediaSession' in navigator))return;
      navigator.mediaSession.metadata=new MediaMetadata({title:song.title||song.name||'',artist:song.artist||'',album:song.album||'',artwork:art?[{src:art,sizes:'512x512'}]:[]});
    }catch(_){}
  }
  async function loadAlbumArt(song){
    const seq=++artSeq;
    dmArt.src=ART_BLANK;dmBar.style.width='0';
    const ppA=$('ppArt');if(ppA)ppA.src=ART_BLANK;
    setMediaMeta(song,null);
    let dataUrl=null;
    try{
      if(song.isLocal){ dataUrl=await g.localCover?.(song.id); }
      else { const coverId=song.coverArt||song.id; if(!coverId){showDisc(song,'no cover id');return;} dataUrl=await g.nasCoverData?.(coverId); }
    }catch(e){ console.warn('[cover] load failed',e&&e.message); }
    if(seq!==artSeq)return;            // a newer track started meanwhile
    if(!dataUrl){ console.log('[cover] none for',song.title||song.id,'→ disc'); const d=showDisc(song,'no cover'); setMediaMeta(song,d.url); return; }
    dmArt.src=dataUrl;const ppArt=$('ppArt');if(ppArt)ppArt.src=dataUrl;if(listOpen())plRender(true);sampleAlbumColors(dataUrl,song.isLocal?'local':'navidrome');
    setMediaMeta(song,dataUrl);
  }
  function sampleAlbumColors(dataUrl,src){
    const img=new Image();img.onerror=()=>{console.warn('album sample: image decode failed ('+(src||'')+')');const s=discSong();if(s)showDisc(s,'art decode failed');else setRhythmPalette(null,'art decode failed');};img.onload=()=>{try{
      const S=48,c=document.createElement('canvas');c.width=S;c.height=S;
      const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0,S,S);
      const px=x.getImageData(0,0,S,S).data,buckets={};
      for(let i=0;i<px.length;i+=4){if(px[i+3]<200)continue;const k=((px[i]>>5)<<6)|((px[i+1]>>5)<<3)|(px[i+2]>>5);(buckets[k]=buckets[k]||{n:0,r:0,g:0,b:0});const B=buckets[k];B.n++;B.r+=px[i];B.g+=px[i+1];B.b+=px[i+2];}
      const arr=Object.values(buckets).sort((a,b)=>b.n-a.n);if(!arr.length){setRhythmPalette(null,'art fully transparent');return;}
      const avg=o=>[o.r/o.n|0,o.g/o.n|0,o.b/o.n|0];
      const a1=avg(arr[0]);let second=arr[0];
      for(const o of arr){const a2=avg(o);if(Math.abs(a2[0]-a1[0])+Math.abs(a2[1]-a1[1])+Math.abs(a2[2]-a1[2])>60){second=o;break;}}
      const a2=avg(second);
      // 忠实采集专辑封面主色调（优先面积与中等饱和度，过滤极小噪点避免浅色封面偏紫）
      {const cand=arr.filter(o=>o.n>=10).slice(0,40).map(o=>{const c=avg(o);const[,sat,l]=rgb2hsl(c[0],c[1],c[2]);return{c,score:o.n*(0.65+sat*0.55)*(l>0.06&&l<0.94?1:0.25)};}).sort((p,q)=>q.score-p.score);
       const pal=[];for(const o of cand){if(pal.every(p=>Math.abs(p[0]-o.c[0])+Math.abs(p[1]-o.c[1])+Math.abs(p[2]-o.c[2])>55))pal.push(o.c);if(pal.length>=4)break;}
       if(!pal.length&&arr.length)pal.push(avg(arr[0]));
       setRhythmPalette(pal.length?pal:null,src||'art');}
      document.documentElement.style.setProperty('--album-a',`rgba(${a1[0]},${a1[1]},${a1[2]},.6)`);
      document.documentElement.style.setProperty('--album-b',`rgba(${a2[0]},${a2[1]},${a2[2]},.55)`);
      dock.classList.add('album-glow');
    }catch(e){console.error('album sample',e);setRhythmPalette(null,'art sample failed');}};
    img.src=dataUrl;
  }

  // Expanded player (cover click): works for both local/NAS tracks and third-party players.
  let seeking=false;
  const fmtTime=s=>{if(!s||!isFinite(s))return'0:00';const m=Math.floor(s/60),x=Math.floor(s%60);return m+':'+String(x).padStart(2,'0');};
  // Third-party position: SMTC reports {pos, posAt}; interpolate while playing.
  function mediaPos(){
    if(smtcActive()){let p=Number(smtc.pos)||0;if(smtc.playing)p+=(Date.now()-(Number(smtc.posAt)||Date.now()))/1000;const d=Number(smtc.dur)||0;if(d>0)p=Math.min(p,d);return Math.max(0,p);}
    return audio.currentTime||0;
  }
  function mediaDur(){return smtcActive()?(Number(smtc.dur)||0):(audio.duration&&isFinite(audio.duration)?audio.duration:0);}
  function mediaPlaying(){return smtcActive()?!!smtc.playing:(!!audio.src&&!audio.paused);}
  function mediaInfo(){
    if(smtcActive())return smtc.title?{title:smtc.title,artist:smtc.artist||'',album:smtc.album||'',dur:Number(smtc.dur)||0}:null;
    if(currentSong)return{title:currentSong.title||currentSong.name||'',artist:currentSong.artist||'',album:currentSong.album||'',dur:mediaDur()||Number(currentSong.duration)||0,nasId:currentSong.isLocal?null:currentSong.id,localId:currentSong.isLocal?currentSong.id:null};
    return null;
  }
  function mediaSeek(sec){
    if(smtcActive()){if(smtc.canSeek){g.smtcCommand?.('seek',Math.round(sec*1000));smtc.pos=sec;smtc.posAt=Date.now();}return;}
    const d=audio.duration;if(d&&isFinite(d))audio.currentTime=Math.max(0,Math.min(d,sec));
  }
  function updateProgress(){
    const d=mediaDur(),p=mediaPos();
    dmBar.style.width=(d?Math.min(100,p/d*100):0)+'%';
    if(!$('playerPanel').classList.contains('open'))return;
    if(!seeking)$('ppSeek').value=d?String(Math.round(p/d*1000)):'0';
    $('ppCur').textContent=fmtTime(p);$('ppTot').textContent=fmtTime(d);
  }
  function refreshPlayerPanel(song){
    if(smtcActive()){
      $('ppSong').textContent=smtc.title||'—';
      $('ppArtist').textContent=[smtc.artist,smtc.album,smtc.sourceName].filter(Boolean).join(' · ')||'外部播放器';
      if(smtc.thumb)$('ppArt').src=smtc.thumb;else if(artSrc())$('ppArt').src=artSrc();
      const canSeek=!!smtc.canSeek&&Number(smtc.dur)>0;
      $('ppSeek').disabled=!canSeek;
      $('ppSeek').style.visibility=Number(smtc.dur)>0?'':'hidden';
      const times=document.querySelector('.pp-times'); if(times) times.style.visibility=Number(smtc.dur)>0?'':'hidden';
      return;
    }
    const s=song||currentSong;if(!s)return;
    $('ppSeek').disabled=false;$('ppSeek').style.visibility='';
    const times=document.querySelector('.pp-times'); if(times) times.style.visibility='';
    $('ppSong').textContent=s.title||s.name||'—';
    $('ppArtist').textContent=[s.artist,s.album].filter(Boolean).join(' · ')||'—';
  }
  function openPlayerPanel(mode){
    if(mode!=='list'&&!hasSong())return;
    const p=$('playerPanel');setListMode(mode==='list');
    closePanel();p.classList.add('open');positionPanels();
    refreshPlayerPanel();
    if(!smtcActive()&&artSrc())$('ppArt').src=artSrc();
    updateProgress();updatePlayIcons();
    loadLyrics(true);
    setTimeout(()=>pollSurfaceLuma(true),140);
  }
  function closePlayerPanel(){$('playerPanel').classList.remove('open');}
  // ---------- 0.4.9: 歌曲列表 ----------
  // NAS music folders + local music; virtualised rows; its own search box (never the global
  // search); picking a song makes the (filtered) list the play queue.
  const PL_ROW=46;let library=[],libraryAt=0,libLoading=null,plFiltered=[],plScrollMem=0,plStale=true;
  const pyColl=new Intl.Collator('zh-Hans-CN-u-co-pinyin'),PY_B='阿八嚓哒妸发旮哈讥咔垃妈拏噢妑七呥仨他穵夕丫帀',PY_L='abcdefghjklmnopqrstwxyz';
  const pyCache=new Map();
  function pyInitial(ch){if(!/[\u4e00-\u9fff]/.test(ch))return /[a-z0-9]/i.test(ch)?ch.toLowerCase():'';let r=pyCache.get(ch);if(r!=null)return r;r='';for(let i=0;i<PY_B.length;i++){if(pyColl.compare(ch,PY_B[i])>=0)r=PY_L[i];else break;}pyCache.set(ch,r);return r;}
  const pyInitials=t=>[...String(t||'')].map(pyInitial).join('');
  function ensureLibrary(force){
    if(!force&&!plStale&&library.length)return Promise.resolve(library);
    if(libLoading)return libLoading;
    libLoading=(g.libraryList?.()||Promise.resolve({songs:[]})).then(r=>{
      library=(r&&r.songs||[]).map(x=>Object.assign(x,{_h:[x.title,x.artist,x.album].join(' ').toLowerCase(),_py:pyInitials(x.title)+' '+pyInitials(x.artist)+' '+pyInitials(x.album)}));
      libraryAt=Date.now();plStale=!!(r&&r.scanning);return library;
    }).catch(e=>{console.error('[library]',e);return library;}).finally(()=>{libLoading=null;});
    return libLoading;
  }
  g.onNasMusicStatus?.(r=>{if(r&&!r.running){plStale=true;if(listOpen())ensureLibrary(true).then(()=>plFilter(true));}});
  const plScroll=$('plScroll'),plSpacer=$('plSpacer'),plSearch=$('plSearch');
  const listOpen=()=>$('playerPanel').classList.contains('open')&&$('playerPanel').classList.contains('list-mode');
  function setListMode(on){
    $('playerPanel').classList.toggle('list-mode',on);$('ppList').hidden=!on;$('ppListBtn').classList.toggle('on',on);
    $('ppTitle').textContent=on?'歌曲列表':'正在播放';
    if(on){plCount('加载中…');ensureLibrary().then(()=>{plFilter(false);plScrollToCurrent();});}
  }
  function plCount(t){$('plCount').textContent=t;}
  function plFilter(keepScroll){
    const q=plSearch.value.trim().toLowerCase();$('plClear').hidden=!q;
    const terms=q.split(/\s+/).filter(Boolean);
    plFiltered=terms.length?library.filter(x=>terms.every(t=>x._h.includes(t)||(/^[a-z]+$/.test(t)&&x._py.includes(t)))):library;
    plSpacer.style.height=(plFiltered.length*PL_ROW)+'px';
    plCount(q?(plFiltered.length+' / '+library.length+' 首'):(library.length+' 首'));
    if(!keepScroll)plScroll.scrollTop=q?0:plScrollMem;
    plRender(true);
  }
  const hueOf=t=>{let h=0;for(const c of String(t||''))h=(h*31+c.charCodeAt(0))%360;return h;};
  let plRaf=0,plLast='';
  function plRender(force){
    const st=plScroll.scrollTop,h=plScroll.clientHeight||400;
    const a=Math.max(0,Math.floor(st/PL_ROW)-6),b=Math.min(plFiltered.length,Math.ceil((st+h)/PL_ROW)+6);
    const key=a+':'+b+':'+(currentSong&&currentSong.id)+':'+plFiltered.length;
    if(!force&&key===plLast)return;plLast=key;
    if(!plFiltered.length){const e=document.createElement('div');e.className='pl-empty';e.textContent=library.length?'没有匹配的歌曲':'还没有歌曲 — 在 设置 → NAS 音乐文件夹 添加文件夹，或把音乐放进「音乐」文件夹';plSpacer.replaceChildren(e);return;}
    const frag=document.createDocumentFragment();
    for(let i=a;i<b;i++){
      const x=plFiltered[i],r=document.createElement('div');r.className='pl-row'+(currentSong&&currentSong.id===x.id?' cur':'');r.style.top=(i*PL_ROW)+'px';r.dataset.i=i;
      let tile;
      if(currentSong&&currentSong.id===x.id&&artSrc()){tile=document.createElement('img');tile.src=artSrc();}
      else{tile=document.createElement('div');const hu=hueOf(x.album||x.artist||x.title);tile.style.background=`linear-gradient(135deg,hsla(${hu},55%,55%,.55),hsla(${(hu+40)%360},60%,40%,.45))`;tile.textContent=[...(x.title||'♪')][0];}
      tile.className='pl-tile';
      const m=document.createElement('div');m.className='pl-main';const t=document.createElement('div');t.className='pl-t';t.textContent=x.title||'—';const ar=document.createElement('div');ar.className='pl-a';ar.textContent=[x.artist,x.album].filter(Boolean).join(' · ')||'—';m.append(t,ar);
      const src=document.createElement('span');src.className='pl-src';src.textContent=x.nasFile?'NAS':'本机';
      const d=document.createElement('span');d.className='pl-d';d.textContent=x.dur?fmtTime(x.dur):'';
      r.append(tile,m,src,d);frag.appendChild(r);
    }
    plSpacer.replaceChildren(frag);
  }
  function plScrollToCurrent(){
    const i=currentSong?plFiltered.findIndex(x=>x.id===currentSong.id):-1;
    if(i>=0)plScroll.scrollTop=Math.max(0,i*PL_ROW-(plScroll.clientHeight-PL_ROW)/2);else plScroll.scrollTop=plScrollMem;
    plRender(true);
  }
  plScroll.addEventListener('scroll',()=>{if(!plSearch.value.trim())plScrollMem=plScroll.scrollTop;if(!plRaf)plRaf=requestAnimationFrame(()=>{plRaf=0;plRender(false);});},{passive:true});
  plSpacer.addEventListener('click',e=>{const r=e.target.closest('.pl-row');if(!r)return;const x=plFiltered[Number(r.dataset.i)];if(!x)return;
    console.log('[queue] list pick '+(Number(r.dataset.i)+1)+'/'+plFiltered.length);shuffleHist=[];playSong(x,{queue:plFiltered});setTimeout(()=>plRender(true),50);});
  plSearch.addEventListener('input',()=>plFilter(false));
  plSearch.addEventListener('mousedown',()=>g.setMouseIgnore?.(false));
  plSearch.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'&&plSearch.value){e.preventDefault();plSearch.value='';plFilter(false);}else if(e.key==='Escape'){closePlayerPanel();}});
  $('plClear').addEventListener('click',()=>{plSearch.value='';plFilter(false);plSearch.focus();});
  $('ppListBtn').addEventListener('click',()=>{const on=!$('playerPanel').classList.contains('list-mode');if(!on&&!hasSong()){closePlayerPanel();return;}setListMode(on);if(!on){refreshPlayerPanel();updateProgress();}});
  $('dmList')?.addEventListener('click',e=>{e.stopPropagation();if(listOpen()){closePlayerPanel();return;}openPlayerPanel('list');});
  const PM_LABEL={seq:'顺序播放',shuffle:'随机播放',one:'单曲循环'};
  function showMode(){$('plMode').textContent=PM_LABEL[playMode()];}
  $('plMode').addEventListener('click',()=>{const order=['seq','shuffle','one'];const m=order[(order.indexOf(playMode())+1)%3];sysConfig.playMode=m;g.configSet?.('sys',{playMode:m});shuffleHist=[];showMode();});
  showMode();
  dmArt?.addEventListener('click',e=>{e.stopPropagation();openPlayerPanel();});
  $('ppClose')?.addEventListener('click',closePlayerPanel);
  $('ppPlay')?.addEventListener('click',togglePlay);
  $('ppPrev')?.addEventListener('click',()=>{ if(smtcActive()){ g.smtcCommand?.('prev'); return; } stepTrack(-1); });
  $('ppNext')?.addEventListener('click',()=>{ if(smtcActive()){ g.smtcCommand?.('next'); return; } stepTrack(1); });
  $('ppSeek')?.addEventListener('input',()=>{seeking=true;$('ppCur').textContent=fmtTime($('ppSeek').value/1000*mediaDur());});
  $('ppSeek')?.addEventListener('change',()=>{const d=mediaDur();if(d)mediaSeek($('ppSeek').value/1000*d);seeking=false;});
  $('ppVol')?.addEventListener('input',e=>{volDragging=true;$('volSlider').value=e.target.value;$('volPct').textContent=e.target.value+'%';sendVolume(Number(e.target.value));});
  $('ppVol')?.addEventListener('change',()=>{volDragging=false;g.audioGet?.().then(s=>applyVolState(s));});

  // Lyrics: NAS → lrclib.net → 网易云 (main.js `lyrics:fetch`, cached). Synced LRC scrolls with
  // the song: the sung line is sharp and centred, the rest are softly blurred and dimmed.
  let lyricSeq=0,lyricLines=[],lyricSynced=false,lyricKey='',lyricIdx=-2,lyricFreeUntil=0,lyricFreeOffset=0;
  function parseLRC(text){
    const out=[],re=/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;let offset=0;
    const om=/\[offset:\s*([+-]?\d+)\]/i.exec(text);if(om)offset=Number(om[1])||0;
    for(const raw of String(text||'').split(/\r?\n/)){
      const txt=raw.replace(/\[[^\]]*\]/g,'').trim();let m,any=false;re.lastIndex=0;
      while((m=re.exec(raw))){any=true;out.push({t:(Number(m[1])*60+Number(m[2]))*1000+(m[3]!=null?Number(m[3].padEnd(3,'0')):0)-offset,txt});}
      if(!any&&txt&&!/^\[[a-z]+:/i.test(raw.trim()))out.push({t:null,txt});
    }
    const timed=out.filter(l=>l.t!=null).sort((a,b)=>a.t-b.t);
    return timed.length?timed.filter(l=>l.txt):out.filter(l=>l.txt);
  }
  function lyricsEmpty(t){const box=$('ppLyrics');box.className='pp-lyrics';box.replaceChildren();const e=document.createElement('div');e.className='pp-lyric-empty';e.textContent=t;box.appendChild(e);$('ppSrc').textContent='';}
  async function loadLyrics(force){
    const info=mediaInfo();const key=info?(info.title+'|'+info.artist):'';
    if(!force&&key===lyricKey)return;
    if(key===lyricKey&&lyricLines.length)return;
    lyricKey=key;lyricLines=[];lyricIdx=-2;
    syncDeskLyric(null,null);
    if(!info){lyricsEmpty('未在播放');return;}
    const seq=++lyricSeq;lyricsEmpty('正在查找歌词…');
    let r=null;try{r=await g.lyricsFetch?.(info);}catch(_){r=null;}
    if(seq!==lyricSeq||lyricKey!==key)return;
    if(!r||!r.ok||!r.text){lyricsEmpty('暂无歌词');syncDeskLyric(null,null);return;}
    const lines=parseLRC(r.text);
    if(!lines.length){lyricsEmpty('暂无歌词');syncDeskLyric(null,null);return;}
    // merge translation (网易云 tlyric) by timestamp
    if(r.trans){const tr=new Map(parseLRC(r.trans).filter(l=>l.t!=null).map(l=>[l.t,l.txt]));lines.forEach(l=>{if(l.t!=null&&tr.has(l.t)&&tr.get(l.t)!==l.txt)l.tr=tr.get(l.t);});}
    lyricLines=lines;lyricSynced=lines.some(l=>l.t!=null);
    try { pushDesktopMedia(true); } catch (_) {}
    const box=$('ppLyrics');box.className='pp-lyrics'+(lyricSynced?'':' plain');box.replaceChildren();
    const track=document.createElement('div');track.className='pp-ly-track';track.id='ppLyTrack';
    lines.forEach(l=>{const d=document.createElement('div');d.className='pp-line';d.textContent=l.txt;if(l.tr){const s=document.createElement('small');s.textContent=l.tr;d.appendChild(s);}
      if(l.t!=null)d.addEventListener('click',()=>mediaSeek(l.t/1000));track.appendChild(d);});
    box.appendChild(track);$('ppSrc').textContent=r.source?('歌词来源：'+r.source):'';
    lyricIdx=-2;
    if(lyricSynced)syncLyrics(true);
    else syncDeskLyric(lines[0]||null,lines[1]||null);
  }
  // free-scroll with the wheel for a moment, then snap back to the sung line
  $('ppLyrics')?.addEventListener('wheel',e=>{
    if(!lyricSynced)return;e.preventDefault();
    lyricFreeUntil=Date.now()+2500;lyricFreeOffset-=e.deltaY*.6;$('ppLyrics').classList.add('free');syncLyrics(true);
  },{passive:false});
  function syncLyrics(forcePos){
    if(!lyricSynced||!lyricLines.length)return;
    const box=$('ppLyrics'),track=$('ppLyTrack');
    const t=mediaPos()*1000+250; // sing-ahead so the line lights as it starts
    let idx=-1;for(let i=0;i<lyricLines.length;i++){if(lyricLines[i].t<=t)idx=i;else break;}
    const panelOpen=$('playerPanel')?.classList.contains('open');
    const free=Date.now()<lyricFreeUntil;
    if(box&&!free&&box.classList.contains('free')){box.classList.remove('free');lyricFreeOffset=0;forcePos=true;}
    if(idx!==lyricIdx){
      if(track){
        const kids=track.children;
        if(lyricIdx>=0&&kids[lyricIdx])kids[lyricIdx].classList.remove('now');
        for(const k of track.querySelectorAll('.pp-line.near'))k.classList.remove('near');
        if(idx>=0&&kids[idx]){kids[idx].classList.add('now');kids[idx-1]?.classList.add('near');kids[idx+1]?.classList.add('near');}
      }
      lyricIdx=idx;forcePos=true;
      syncDeskLyric(idx>=0?lyricLines[idx]:null, idx>=0&&lyricLines[idx+1]?lyricLines[idx+1]:null);
    }
    if(forcePos&&panelOpen&&box&&track){
      const node=track.children[Math.max(0,idx)];if(!node)return;
      const y=box.clientHeight/2-(node.offsetTop+node.offsetHeight/2)+(free?lyricFreeOffset:0);
      track.style.transform=`translate3d(0,${y.toFixed(1)}px,0)`;
    }
  }
  // 0.8.7 桌面悬浮歌词小组件（自由调大小 · 自动增减行数/列数 · 横/竖排切换 · 置顶全屏上方显示）
  const deskLyrics=$('deskLyrics'),dlList=$('dlList'),dlResize=$('dlResize');
  let deskLyricsOn=localStorage.getItem('cdx.deskLyrics')==='1';
  let dlRenderSig='';
  function loadDlCfg(){
    const def={x:null,y:null,w:null,h:null,orient:'h',bg:'glass',pin:false};
    try{
      const s=JSON.parse(localStorage.getItem('cdx.dlCfg')||'null');
      if(s&&typeof s==='object')return Object.assign(def,s);
      const old=JSON.parse(localStorage.getItem('cdx.dlPos2')||'null');
      if(old&&Number.isFinite(old.x)&&Number.isFinite(old.y))return Object.assign(def,{x:old.x,y:old.y});
    }catch(_){}
    return def;
  }
  let dlCfg=loadDlCfg();
  function saveDlCfg(){try{localStorage.setItem('cdx.dlCfg',JSON.stringify(dlCfg));}catch(_){}}
  function syncLyricsPinState(){g.setLyricsPin?.(!!(deskLyricsOn&&dlCfg.pin));}
  function calcDlFontSize(){
    if(!deskLyrics)return 16;
    const orient=dlCfg.orient==='v'?'v':'h';
    if(orient==='v'){
      const w=dlCfg.w||deskLyrics.clientWidth||116;
      const h=dlCfg.h||deskLyrics.clientHeight||360;
      return Math.max(15,Math.min(34,Math.round(Math.min((h-24)/22,w*0.36+8))));
    }
    if(dlCfg.w==null||dlCfg.h==null)return 16;
    const w=dlCfg.w||deskLyrics.clientWidth||460;
    const h=dlCfg.h||deskLyrics.clientHeight||148;
    // 紧凑单行模式（高度 < 96px）：字号完全按净高度约束，绝不出现上下半行截断
    if(h<96){
      const innerH=Math.max(22,h-16);
      return Math.max(13,Math.min(22,Math.round(Math.min((w-28)/22,innerH*0.44))));
    }
    return Math.max(15,Math.min(28,Math.round(Math.min((w-28)/24,(h-24)/5.2))));
  }
  function calcDlVisibleCount(){
    if(!deskLyrics)return 1;
    const fs=calcDlFontSize();
    deskLyrics.style.setProperty('--dl-fs',fs+'px');
    const step=Math.max(30,Math.round(fs*2.05));
    if(dlCfg.orient==='v'){
      const w=dlCfg.w||deskLyrics.clientWidth||112;
      let cols=Math.max(1,Math.min(9,Math.floor((w-28)/step)));
      if(cols>=3&&cols%2===0)cols--;
      return cols;
    }
    if(dlCfg.w==null||dlCfg.h==null)return 1;
    const h=dlCfg.h||deskLyrics.clientHeight||50;
    if(h<96)return 1;
    let rows=Math.max(2,Math.min(13,Math.floor((h-28)/step)));
    if(rows>=3&&rows%2===0)rows--;
    return rows;
  }
  function renderDeskLyricsList(animateNow){
    if(!deskLyrics||!dlList)return;
    const count=calcDlVisibleCount();
    const orient=dlCfg.orient==='v'?'v':'h';
    const compact=(orient==='h'&&dlCfg.h!=null&&dlCfg.h<96);
    deskLyrics.classList.toggle('dl-compact',compact);
    const cur=lyricLines.length?(lyricIdx>=0?lyricIdx:0):-1;
    const info=typeof mediaInfo==='function'?mediaInfo():null;
    const songSig=info?(info.title+'|'+info.artist):'none';
    const sig=cur+'|'+count+'|'+orient+'|'+compact+'|'+lyricKey+'|'+songSig+'|'+(dlCfg.w||'')+'|'+(dlCfg.h||'');
    if(!animateNow&&sig===dlRenderSig)return;
    dlRenderSig=sig;
    dlList.classList.toggle('dl-multi',count>1);
    dlList.replaceChildren();
    if(lyricLines.length){
      if(count<=1){
        const line=lyricLines[Math.max(0,cur)];
        const d=document.createElement('div');
        d.className='dl-line now'+(animateNow?' dl-enter':'')+(line&&line.t!=null?' seekable':'');
        d.dataset.dist='0';
        d.textContent=(line&&line.txt)?line.txt.trim():'';
        if(line&&line.t!=null)d.dataset.t=String(line.t);
        dlList.appendChild(d);
        // 缩小成紧凑矮框时严格只保留居中单行，不再塞入第二行导致文字被裁切一半
        const subTxt=(!compact&&orient==='h'&&dlCfg.h==null&&line&&line.tr)?line.tr:'';
        if(subTxt){
          const tr=document.createElement('div');tr.className='dl-tr';tr.textContent=subTxt;
          dlList.appendChild(tr);
        }
      }else{
        const half=Math.floor(count/2);
        let start=Math.max(0,cur-half);
        let end=Math.min(lyricLines.length-1,start+count-1);
        start=Math.max(0,end-count+1);
        for(let i=start;i<=end;i++){
          const ln=lyricLines[i];if(!ln)continue;
          const d=document.createElement('div');
          const dist=Math.abs(i-cur);
          const cls=['dl-line'];
          if(i===cur){cls.push('now');if(animateNow)cls.push('dl-enter');}
          else if(dist===1)cls.push('near');
          if(ln.t!=null){cls.push('seekable');d.dataset.t=String(ln.t);}
          d.className=cls.join(' ');
          d.dataset.dist=String(Math.min(3,dist));
          d.textContent=ln.txt||'';
          dlList.appendChild(d);
        }
      }
      fitDeskLyricsOverflow();
      return;
    }
    const main=document.createElement('div');
    main.className='dl-line now';
    main.dataset.dist='0';
    main.textContent=info?(info.title||'正在播放'):'暂无歌词';
    dlList.appendChild(main);
    if(info&&info.artist&&!compact&&count>=2){
      const sub=document.createElement('div');sub.className='dl-tr';sub.textContent=info.artist;
      dlList.appendChild(sub);
    }
    fitDeskLyricsOverflow();
  }
  function fitDeskLyricsOverflow(){
    if(!deskLyrics||!dlList||dlCfg.orient==='v')return;
    requestAnimationFrame(()=>{
      const maxW=Math.max(120,(dlList.clientWidth||deskLyrics.clientWidth-56||380));
      dlList.querySelectorAll('.dl-line.now').forEach(el=>{
        el.style.fontSize='';
        el.classList.remove('dl-marquee');
        const txt=el.textContent||'';
        const sw=el.scrollWidth;
        if(sw<=maxW)return;
        const shift=Math.ceil(sw-maxW+18);
        const dur=Math.max(4.5,Math.min(14,shift/32));
        el.innerHTML=`<span class="dl-scroll-inner" style="--dl-shift:${shift}px;--dl-dur:${dur.toFixed(1)}s">${txt.replace(/&/g,'&amp;').replace(/</g,'&lt;')}</span>`;
        el.classList.add('dl-marquee');
      });
    });
  }
  function applyDeskLyricsBox(){
    if(!deskLyrics)return;
    if(dlCfg.w!=null&&dlCfg.h!=null){
      if(dlCfg.h>=140&&dlCfg.w*1.2<dlCfg.h)dlCfg.orient='v';
      else if(dlCfg.w>dlCfg.h*1.15)dlCfg.orient='h';
    }
    const orient=dlCfg.orient==='v'?'v':'h';
    deskLyrics.dataset.orient=orient;
    deskLyrics.classList.toggle('dl-clear',dlCfg.bg==='clear');
    const sized=(dlCfg.w!=null&&dlCfg.h!=null)||orient==='v';
    deskLyrics.classList.toggle('dl-sized',sized);
    if(sized){
      const dw=orient==='v'&&dlCfg.w==null?116:(dlCfg.w||440);
      const dh=orient==='v'&&dlCfg.h==null?360:(dlCfg.h||148);
      const cw=Math.max(68,Math.min(innerWidth-24,Math.round(dw)));
      const ch=Math.max(48,Math.min(innerHeight-24,Math.round(dh)));
      dlCfg.w=cw;dlCfg.h=ch;
      deskLyrics.style.width=cw+'px';
      deskLyrics.style.height=ch+'px';
    }else{
      // 默认单行胶囊固定 440px 宽度，不再随歌词长短忽宽忽窄，超长歌词在安全区内平滑横向滚动
      deskLyrics.style.width='440px';
      deskLyrics.style.height='auto';
    }
    if(Number.isFinite(dlCfg.x)&&Number.isFinite(dlCfg.y)&&dlCfg.y>=4&&dlCfg.y<innerHeight-40){
      const cw=deskLyrics.offsetWidth||dlCfg.w||260;
      const ch=deskLyrics.offsetHeight||dlCfg.h||50;
      const nx=Math.max(8,Math.min(innerWidth-cw-8,Math.round(dlCfg.x)));
      const ny=Math.max(8,Math.min(innerHeight-ch-8,Math.round(dlCfg.y)));
      deskLyrics.style.left=nx+'px';
      deskLyrics.style.top=ny+'px';
      deskLyrics.style.bottom='auto';
      deskLyrics.style.transform='none';
    }else{
      deskLyrics.style.left='50%';
      deskLyrics.style.top='auto';
      deskLyrics.style.bottom='138px';
      deskLyrics.style.transform='translateX(-50%)';
    }
    dlRenderSig='';
    renderDeskLyricsList(false);
    syncLyricsPinState();
  }
  function syncDeskLyric(line, nextLine){
    const txt=(line&&line.txt)?line.txt.trim():'';
    // 1. 音乐播放器歌名后方内联歌词轮播/滚动
    const inBox=$('dmLyricInline'),inTxt=$('dmLyricTxt');
    if(inBox&&inTxt){
      if(txt){
        inBox.hidden=false;
        if(inTxt.textContent!==txt){
          inTxt.textContent=txt;
          inTxt.classList.remove('dm-ly-in','dm-ly-marquee');
          void inTxt.offsetWidth;
          inTxt.classList.add('dm-ly-in');
          requestAnimationFrame(()=>{
            const over=inTxt.scrollWidth-inBox.clientWidth;
            if(over>6){inTxt.style.setProperty('--dm-shift',`-${over+14}px`);inTxt.classList.add('dm-ly-marquee');}
          });
        }
      }else{
        inBox.hidden=true;inTxt.textContent='';
      }
    }
    // 2. 桌面悬浮歌词渲染（支持自动增减行/列 & 横竖排）
    renderDeskLyricsList(true);
  }
  function resetDeskLyricsCenter(){
    dlCfg={x:null,y:null,w:null,h:null,orient:'h',bg:dlCfg.bg||'glass',pin:!!dlCfg.pin};
    saveDlCfg();
    try{localStorage.removeItem('cdx.dlPos');localStorage.removeItem('cdx.dlPos2');}catch(_){}
    applyDeskLyricsBox();
    glassForce=true;
    setTimeout(()=>pollSurfaceLuma(true),100);
  }
  function setDeskLyrics(on){
    deskLyricsOn=!!on;try{localStorage.setItem('cdx.deskLyrics',deskLyricsOn?'1':'0');}catch(_){}
    $('dmLyric')?.classList.toggle('active',deskLyricsOn);
    if(!deskLyrics)return;
    deskLyrics.hidden=!deskLyricsOn;deskLyrics.classList.toggle('open',deskLyricsOn);
    if(deskLyricsOn){
      applyDeskLyricsBox();
      if(!lyricLines.length)loadLyrics?.(false);
      renderDeskLyricsList(false);
      setTimeout(()=>pollSurfaceLuma(true),120);
    }
    syncLyricsPinState();
    glassForce=true;
  }
  $('dmLyric')?.addEventListener('click',e=>{e.stopPropagation();setDeskLyrics(!deskLyricsOn);});
  deskLyrics?.addEventListener('contextmenu',e=>{
    e.preventDefault();e.stopPropagation();
    const isV=dlCfg.orient==='v';
    const isClear=dlCfg.bg==='clear';
    showMenu(e.clientX,e.clientY,[
      [isV?'切换为横排展示':'切换为竖排展示',()=>{
        const next=isV?'h':'v';
        const r=deskLyrics.getBoundingClientRect();
        dlCfg.x=Math.round(r.left);dlCfg.y=Math.round(r.top);
        if(next==='v'){
          const nw=dlCfg.w&&dlCfg.w<220?dlCfg.w:118;
          const nh=dlCfg.h&&dlCfg.h>220?dlCfg.h:360;
          dlCfg.w=nw;dlCfg.h=nh;
        }else{
          dlCfg.w=460;dlCfg.h=148;
        }
        dlCfg.orient=next;
        // 防止切换方向后超出屏幕底部/右侧
        dlCfg.x=Math.max(8,Math.min(innerWidth-dlCfg.w-8,dlCfg.x));
        dlCfg.y=Math.max(8,Math.min(innerHeight-dlCfg.h-8,dlCfg.y));
        saveDlCfg();applyDeskLyricsBox();glassForce=true;setTimeout(()=>pollSurfaceLuma(true),100);
      }],
      [(dlCfg.pin?'✓ ':'')+'置顶显示（最大化/全屏上方保持可见）',()=>{
        dlCfg.pin=!dlCfg.pin;saveDlCfg();syncLyricsPinState();
        toast(dlCfg.pin?'已开启桌面歌词置顶：最大化或全屏应用上方也将保持显示':'已取消桌面歌词置顶');
      }],
      [isClear?'切换为液态玻璃背景':'切换为透明无底',()=>{
        dlCfg.bg=isClear?'glass':'clear';saveDlCfg();applyDeskLyricsBox();glassForce=true;setTimeout(()=>pollSurfaceLuma(true),100);
      }],
      null,
      ['重置为默认居中胶囊',()=>{resetDeskLyricsCenter();}],
      ['关闭桌面歌词',()=>setDeskLyrics(false)]
    ]);
  });
  // 左键拖动移动桌面歌词（点击单行且未拖动时支持按歌词时间戳跳转进度）
  deskLyrics?.addEventListener('pointerdown',e=>{
    if(e.button!==0||e.target.closest('#dlResize'))return;
    e.preventDefault();
    const r=deskLyrics.getBoundingClientRect(),w=r.width,h=r.height,dx=e.clientX-r.left,dy=e.clientY-r.top;
    const startX=e.clientX,startY=e.clientY;let moved=false;
    const lineEl=e.target.closest('.dl-line.seekable');
    deskLyrics.style.bottom='auto';
    if(dlCfg.w==null&&dlCfg.orient!=='v')deskLyrics.style.height='auto';
    deskLyrics.style.left=Math.round(r.left)+'px';
    deskLyrics.style.top=Math.round(r.top)+'px';
    deskLyrics.style.transform='none';
    const move=ev=>{
      if(Math.abs(ev.clientX-startX)>4||Math.abs(ev.clientY-startY)>4)moved=true;
      if(!moved)return;
      const cw=deskLyrics.offsetWidth||w,ch=deskLyrics.offsetHeight||h;
      const nx=Math.max(8,Math.min(innerWidth-cw-8,Math.round(ev.clientX-dx)));
      const ny=Math.max(8,Math.min(innerHeight-ch-8,Math.round(ev.clientY-dy)));
      dlCfg.x=nx;dlCfg.y=ny;
      deskLyrics.style.left=nx+'px';
      deskLyrics.style.top=ny+'px';
      deskLyrics.style.bottom='auto';
      deskLyrics.style.transform='none';
    };
    const up=()=>{
      window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);
      if(moved){saveDlCfg();glassForce=true;setTimeout(()=>pollSurfaceLuma(true),100);}
      else if(lineEl&&lineEl.dataset.t!=null){mediaSeek(Number(lineEl.dataset.t)/1000);}
    };
    window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);
  });
  // 右下角手柄自由缩放大小并实时重算显示歌词条数
  dlResize?.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    e.preventDefault();e.stopPropagation();
    const r=deskLyrics.getBoundingClientRect();
    const startX=e.clientX,startY=e.clientY;
    const baseW=Math.round(r.width),baseH=Math.round(r.height);
    dlCfg.x=Math.round(r.left);dlCfg.y=Math.round(r.top);
    dlCfg.w=baseW;dlCfg.h=baseH;
    deskLyrics.classList.add('dl-sized','dl-resizing');
    deskLyrics.style.left=dlCfg.x+'px';
    deskLyrics.style.top=dlCfg.y+'px';
    deskLyrics.style.bottom='auto';
    deskLyrics.style.transform='none';
    deskLyrics.style.width=baseW+'px';
    deskLyrics.style.height=baseH+'px';
    const move=ev=>{
      const maxW=Math.max(160,Math.round(innerWidth*0.88)-dlCfg.x);
      const maxH=Math.max(120,Math.round(innerHeight*0.86)-dlCfg.y);
      const nw=Math.max(68,Math.min(maxW,Math.round(baseW+(ev.clientX-startX))));
      const nh=Math.max(48,Math.min(maxH,Math.round(baseH+(ev.clientY-startY))));
      dlCfg.w=nw;dlCfg.h=nh;
      if(nh>=140&&nw*1.2<nh)dlCfg.orient='v';
      else if(nw>nh*1.15)dlCfg.orient='h';
      deskLyrics.dataset.orient=dlCfg.orient;
      deskLyrics.style.width=nw+'px';
      deskLyrics.style.height=nh+'px';
      renderDeskLyricsList(false);
    };
    const up=()=>{
      window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);
      deskLyrics.classList.remove('dl-resizing');
      saveDlCfg();glassForce=true;setTimeout(()=>pollSurfaceLuma(true),100);
    };
    window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);
  });
  if(deskLyricsOn)setTimeout(()=>setDeskLyrics(true),600);
  else syncLyricsPinState();

  // 有机液态玻璃涟漪 + 每次点击各具微差别的果冻弹性反馈（不呆板重复）
  document.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    const surf=e.target.closest('.dock-bar,.dock-search,.dock-music,.tray-flyout,.widget:not(.w-clear)');
    if(surf){
      const r=surf.getBoundingClientRect(),rip=document.createElement('span');
      rip.className='cdx-ripple';
      rip.style.left=(e.clientX-r.left)+'px';rip.style.top=(e.clientY-r.top)+'px';
      surf.appendChild(rip);setTimeout(()=>rip.remove(),560);
    }
    const slot=e.target.closest('.slot,.dock-ico,.start');
    if(slot&&fxOn()){
      const target=slot.querySelector('.slot-in')||slot;
      const tilt=(Math.random()*5-2.5).toFixed(2);
      const lift=-(5+Math.random()*4).toFixed(1);
      const sx=(1.08+Math.random()*0.06).toFixed(3),sy=(0.87-Math.random()*0.04).toFixed(3);
      target.animate([
        {transform:'scale(1,1) translateY(0) rotate(0deg)'},
        {transform:`scale(${sx},${sy}) translateY(2px) rotate(${tilt}deg)`,offset:.22},
        {transform:`scale(0.93,1.09) translateY(${lift}px) rotate(${(-tilt*0.7).toFixed(2)}deg)`,offset:.56},
        {transform:'scale(1.03,0.98) translateY(-1px) rotate(0deg)',offset:.82},
        {transform:'scale(1,1) translateY(0) rotate(0deg)'}
      ],{duration:420+Math.round(Math.random()*90),easing:'cubic-bezier(.22,1.28,.36,1)'});
    }
  },true);

  window.__cdxToast=toast;window.__cdxShowMenu=showMenu;window.__cdxSetMousePass=setMousePass;window.__cdxGlassForce=()=>{glassForce=true;};
  window.__cdxDropShow=dropShow;window.__cdxSaveSys=saveSys;window.__cdxAskAi=t=>openAiChat(t,true);window.__cdxStartFocus=m=>capsuleStartTimer(m);

  function onMediaChanged(){
    const info=mediaInfo();const key=info?(info.title+'|'+info.artist):'';
    if(key&&key!==lyricKey)loadLyrics(false);
    else if(!key){lyricKey='';lyricLines=[];lyricIdx=-2;syncDeskLyric(null,null);}
    if($('playerPanel').classList.contains('open'))refreshPlayerPanel();
    updateRhythmMeter();
  }
  // one rAF loop drives progress + lyric sync for local and third-party playback
  (function mediaLoop(){
    if(hasSong()){updateProgress();syncLyrics(false);}
    requestAnimationFrame(mediaLoop);
  })();

  // AI is integrated into the search box (with tool-calling to act on the computer). No separate panel.
  let aiConfigured=false, aiMode=false, aiChat=[], aiBusy=false, aiChatSeq=0, aiModelName='';
  const AI_TOOL_LABEL={search_files:'搜索文件',search_apps:'搜索应用',search_songs:'搜索歌曲',web_search:'联网搜索',web_fetch:'读取网页',open_path:'打开',launch_app:'启动应用',open_settings:'Windows 设置',list_common_files:'常用位置',open_url:'打开网址',play_music:'播放音乐',music_control:'播放控制',set_volume:'音量',open_cleardock_settings:'ClearDock 设置',window_control:'窗口',list_running_apps:'运行中的应用',open_folder:'打开文件夹',create_folder:'新建文件夹',create_note:'新建笔记',recycle_bin_info:'回收站',empty_recycle_bin:'清空回收站',open_web_search:'网页搜索',set_brightness:'亮度',set_timer:'提醒',copy_text:'复制'};
  async function loadConfig(){
    const c=await g.configGet?.();if(!c)return;
    sysConfig=c.sys||{};aiConfigured=!!c.aiConfigured;aiModelName=(c.ai&&c.ai.model)||'';
    applySettings(sysConfig);renderSettings(c);if(!fpCur)fpRender();
    setTimeout(maybeTaskbarPrompt,1800);
  }

  // Settings UI is generated from live config; no manual JSON editing required.
  function row(label,control,help=''){const r=document.createElement('div');r.className='st-row';const l=document.createElement('div');l.className='lbl';l.textContent=label;if(help){const s=document.createElement('small');s.textContent=help;l.appendChild(s);}r.append(l,control);return r;}
  function toggle(value,cb){const t=document.createElement('div');t.className='tgl'+(value?' on':'');t.addEventListener('click',()=>{t.classList.toggle('on');cb(t.classList.contains('on'));});return t;}
  function section(text){const s=document.createElement('div');s.className='st-sec';s.textContent=text;$('stBody').appendChild(s);}
  function input(value,placeholder,type='text'){const x=document.createElement('input');x.className='st-input';x.value=value||'';x.placeholder=placeholder||'';x.type=type;return x;}
  function sel0(pairs,val,cb){const x=document.createElement('select');x.className='st-input sm';pairs.forEach(([v,n])=>{const o=document.createElement('option');o.value=v;o.textContent=n;x.appendChild(o);});x.value=val;x.onchange=()=>cb(x.value);return x;}
  function renderSettings(c={}){
    const body=$('stBody');body.replaceChildren();
    section('工作栏');
    body.appendChild(row('开机自动启动',toggle(!!sysConfig.autostart,v=>saveSys({autostart:v})),'登录 Windows 后自动运行澄台 ClearDock（也可在系统「任务管理器 → 启动应用」中查看）。'));
    const pos=document.createElement('select');pos.className='st-input sm';[['bottom-center','底部居中'],['bottom-left','左下'],['bottom-right','右下'],['top-center','顶部居中'],['top-left','左上'],['top-right','右上']].forEach(([v,n])=>{const o=document.createElement('option');o.value=v;o.textContent=n;pos.appendChild(o);});pos.value=sysConfig.position||'bottom-center';pos.onchange=()=>saveSys({position:pos.value});body.appendChild(row('Dock 位置',pos));
    const size=document.createElement('div');size.className='seg';[['sm','小'],['md','中'],['lg','大']].forEach(([v,n])=>{const b=document.createElement('button');b.textContent=n;b.className=(sysConfig.size||'md')===v?'on':'';b.onclick=()=>{size.querySelectorAll('button').forEach(x=>x.classList.remove('on'));b.classList.add('on');saveSys({size:v});};size.appendChild(b);});body.appendChild(row('图标尺寸',size));
    const gap=document.createElement('input');gap.type='range';gap.min='0';gap.max='16';gap.step='1';gap.value=sysConfig.dockGap!=null?String(sysConfig.dockGap):'6';const gapWrap=document.createElement('div');gapWrap.className='st-range';const gapVal=document.createElement('span');gapVal.textContent=gap.value+'px';gap.oninput=()=>{gapVal.textContent=gap.value+'px';dock.style.setProperty('--dock-gap',gap.value+'px');};gap.onchange=()=>saveSys({dockGap:Number(gap.value)});gapWrap.append(gap,gapVal);body.appendChild(row('图标间距',gapWrap));
    const tint=document.createElement('input');tint.type='range';tint.min='0';tint.max='0.6';tint.step='0.02';tint.value=String(sysConfig.tint!=null?sysConfig.tint:0.22);const tWrap=document.createElement('div');tWrap.className='st-range';const tVal=document.createElement('span');tVal.textContent=Math.round(tint.value*100)+'%';tint.oninput=()=>{tVal.textContent=Math.round(tint.value*100)+'%';document.documentElement.style.setProperty('--tint',tint.value);};tint.onchange=()=>saveSys({tint:Number(tint.value)});tWrap.append(tint,tVal);body.appendChild(row('玻璃着色浓度',tWrap,'越高越暗、越不透；Dock 与所有面板统一。'));
    body.appendChild(row('单按 Win 键打开开始菜单',sel0([['on','开启（推荐）'],['off','关闭（Win 键交给 Windows）']],sysConfig.winKeyStart===false?'off':'on',v=>saveSys({winKeyStart:v==='on'})),'只拦截“单独按一下 Win 键”；Win+E、Win+D、Win+Shift+S 等组合键照常给 Windows。Ctrl+Alt+Space 始终可用。'));
    body.appendChild(row('搜索栏快捷键',sel0([['alt-space','Alt + 空格（推荐）'],['ctrl-space','Ctrl + 空格'],['ctrl2','双击 Ctrl'],['ctrl-alt-k','Ctrl + Alt + K（旧版）']],sysConfig.searchHotkey||'alt-space',v=>saveSys({searchHotkey:v})),'按一下打开搜索，再按一下或按 Esc 关闭。Ctrl + 空格 可能与输入法中英文切换冲突；所选组合被其他软件占用时自动改用 Ctrl + Alt + K。'));
    body.appendChild(row('搜索栏',sel0([['always','常驻显示（原来的样子）'],['ondemand','按需出现（'+searchHotkeyLabel+' / 搜索按钮）']],sysConfig.searchBar==='ondemand'?'ondemand':'always',v=>saveSys({searchBar:v})),'常驻：Dock 上方一直显示搜索栏，播放音乐时切换成音乐控制条。'));
    {const cur=['slide','hide','show'].includes(sysConfig.fsDock)?sysConfig.fsDock:(sysConfig.hideOnFullscreen===false?'show':'slide');body.appendChild(row('全屏或最大化时 Dock',sel0([['slide','自动滑出（鼠标碰到屏幕边缘时滑上来）'],['hide','完全隐藏（退出全屏/最大化后再出现）'],['show','不隐藏']],cur,v=>saveSys({fsDock:v})),'全屏游戏、全屏视频和普通最大化窗口都会自动避让；Dock 不改变工作区。游戏锁定/隐藏鼠标时不会触发边缘呼出。'));}
    body.appendChild(row('显示日期',toggle(sysConfig.showDate!==false,v=>saveSys({showDate:v}))));
    body.appendChild(row('隐藏 Windows 任务栏',toggle(sysConfig.taskbarHide===true,v=>{if(confirm('此操作会隐藏 Windows 任务栏，退出 澄台 ClearDock 时恢复。继续？'))saveSys({taskbarHide:v});else renderSettings(c);}),'仅在明确开启时隐藏；异常退出后下次启动会尝试恢复。'));
     const idle=document.createElement('select');idle.className='st-input sm';[[0,'不自动返回'],[1,'1 分钟'],[5,'5 分钟'],[10,'10 分钟'],[15,'15 分钟'],[30,'30 分钟']].forEach(([v,n])=>{const o=document.createElement('option');o.value=v;o.textContent=n;idle.appendChild(o);});idle.value=String(sysConfig.pauseExitDelay||0);idle.onchange=()=>saveSys({pauseExitDelay:Number(idle.value)});body.appendChild(row('音乐模式无操作返回搜索',idle,'暂停或停止后自动返回搜索栏。'));
     body.appendChild(row('禁用 Windows 窗口动画',toggle(sysConfig.disableWinAnim!==false,v=>saveSys({disableWinAnim:v})),'澄台 ClearDock 运行时关闭系统自带的窗口最小化/还原动画，只保留 Dock 的过渡；退出、卸载或关闭此项时恢复原设置。'));
     body.appendChild(row('窗口过渡动画',toggle(sysConfig.winAnim!==false,v=>saveSys({winAnim:v})),'从 Dock 打开、切换、最小化、关闭应用时播放类似 macOS 的过渡。'));
    body.appendChild(row('接管 Alt+Tab',toggle(sysConfig.altTab!==false,v=>saveSys({altTab:v})),'按 Alt+Tab 时用澄台的翻阅卡片（与文件夹视图相同）选择窗口：Tab / Shift+Tab / 方向键 / 滚轮切换，松开 Alt 切换，Esc 取消。关闭后立即恢复 Windows 自带的 Alt+Tab；全屏独占游戏中始终使用系统 Alt+Tab。'));
    body.appendChild(row('前卡实时画面（悬停摆正）',toggle(sysConfig.folderLiveHover!==false,v=>saveSys({folderLiveHover:v})),'文件夹翻阅视图中，鼠标停在最前面的卡片上时把它摆正并显示实时画面；移开即恢复 45° 倾斜。'));
     const motion=document.createElement('select');motion.className='st-input sm';[['genie','神奇效果（Genie）'],['scale','缩放'],['slide','滑入滑出'],['fade','淡入淡出']].forEach(([v,n])=>{const o=document.createElement('option');o.value=v;o.textContent=n;motion.appendChild(o);});motion.value=FX_BASE[sysConfig.animation]?sysConfig.animation:'genie';motion.onchange=()=>saveSys({animation:motion.value});body.appendChild(row('过渡样式',motion));
     const spd=document.createElement('select');spd.className='st-input sm';[['fast','快'],['normal','标准'],['slow','慢']].forEach(([v,n])=>{const o=document.createElement('option');o.value=v;o.textContent=n;spd.appendChild(o);});spd.value=FX_SPEED[sysConfig.animSpeed]?sysConfig.animSpeed:'normal';spd.onchange=()=>saveSys({animSpeed:spd.value});body.appendChild(row('动画速度',spd));
    const sel=(pairs,val,cb)=>{const x=document.createElement('select');x.className='st-input sm';pairs.forEach(([v,n])=>{const o=document.createElement('option');o.value=v;o.textContent=n;x.appendChild(o);});x.value=val;x.onchange=()=>cb(x.value);return x;};
    section('玻璃材质');
    body.appendChild(row('材质',sel([['liquid','液态玻璃（柔雾模糊 + 折射）'],['frosted','毛玻璃（柔雾模糊 + 玻璃边）']],sysConfig.material==='frosted'?'frosted':'liquid',v=>saveSys({material:v})),'液态玻璃：DWM 实时液态玻璃折射叠加柔雾模糊；毛玻璃：Windows 合成柔雾模糊配液态玻璃边缘高光。统一应用到 Dock、面板与小组件。'));
    body.appendChild(row('液态玻璃背景模糊',sel([['off','原生微柔焦（推荐，与 0.8.4/0.8.6 一致）'],['panels','仅弹出面板加重模糊'],['all','全部加重模糊']],['off','panels','all'].includes(sysConfig.liquidBlurMode)?sysConfig.liquidBlurMode:'off',v=>saveSys({liquidBlurMode:v})),'默认保持原汁原味的 DWM 实时液态玻璃微柔焦质感；如需更强虚化遮蔽背景文字，可开启面板或全部加重模糊。'));
    {const dp=document.createElement('input');dp.type='range';dp.min='0';dp.max='0.3';dp.step='0.01';dp.value=String(sysConfig.liquidDeep!=null?sysConfig.liquidDeep:0.10);const w=document.createElement('div');w.className='st-range';const v=document.createElement('span');v.textContent=Math.round(dp.value*100)+'%';dp.oninput=()=>{v.textContent=Math.round(dp.value*100)+'%';document.documentElement.style.setProperty('--lg-deep',dp.value);};dp.onchange=()=>saveSys({liquidDeep:Number(dp.value)});w.append(dp,v);body.appendChild(row('液态玻璃加深',w,'只作用于液态玻璃：给通透的玻璃加一层很淡的冷色烟熏，看起来更像玻璃、在亮色壁纸上更清楚；中心依旧清晰不模糊。0% 为原来的完全透明，默认 10%。'));}
    {// 0.7.0: real-time liquid glass drawn by DWM itself (Dock first); status line + one-time authorisation
      {const gs=document.createElement('input');gs.type='range';gs.min='0.5';gs.max='1.5';gs.step='0.05';gs.value=String(sysConfig.dglassStrength!=null?sysConfig.dglassStrength:1);const w=document.createElement('div');w.className='st-range';const v=document.createElement('span');v.textContent=Math.round(Number(gs.value)*100)+'%';gs.oninput=()=>{v.textContent=Math.round(Number(gs.value)*100)+'%';};gs.onchange=()=>saveSys({dglassStrength:Number(gs.value)});w.append(gs,v);
       window.__dglassStrengthRow=row('液态玻璃效果强度',w,'实时液态玻璃的边缘折射、色散、边缘光带和跟随鼠标的光的强度。100% 为默认；中间区域始终 1:1 清晰。');}
      body.appendChild(row('实时液态玻璃（实验）',toggle(sysConfig.dwmGlass!==false,v=>saveSys({dwmGlass:v})),'Dock 的背景直接由 Windows 合成器（DWM）实时画成液态玻璃：清晰透出后面的内容，边缘折射、色散、高光，跟随鼠标的光、按下回弹。DWM 玻璃不可用时自动换回普通背景，不会出现空框。Ctrl+Alt+Shift+T 立即停止。'));
      const st=document.createElement('div');st.className='st-dglass';const tx=document.createElement('span');const btn=document.createElement('button');btn.className='st-btn';btn.textContent='授权';btn.hidden=true;
      btn.onclick=async()=>{btn.disabled=true;tx.textContent='等待管理员授权…';try{const r=await glassbar.dglassAuthorize?.();if(r!=='ok')tx.textContent=r==='cancelled'?'已取消授权':('授权失败：'+r);}finally{btn.disabled=false;}};
      const LBL={active:'● 运行中：Dock 背景由 DWM 实时绘制',starting:'○ 正在启动…',fallback:'○ 已换回普通背景',paused:'◐ 暂停中（会自动恢复）',off:'○ 已关闭','crash-disabled':'⚠ 已停用（DWM 连续异常）',unauthorized:'○ 需要一次管理员授权才能启用'};
      const show=(d)=>{if(!d)return;tx.textContent=(LBL[d.state]||d.state)+(d.detail?'：'+d.detail:'');btn.hidden=d.state!=='unauthorized';};
      st.append(tx,btn);body.appendChild(row('玻璃状态',st));if(window.__dglassStrengthRow)body.appendChild(window.__dglassStrengthRow);
      glassbar.dglassStatus?.().then(show).catch(()=>{});if(!window.__dglassStatusHook){window.__dglassStatusHook=true;glassbar.onDglassStatus?.((d)=>{window.__dglassStatusShow?.(d);});}window.__dglassStatusShow=show;
    }
    body.appendChild(row('玻璃实现方式',sel([['auto','自动（推荐）'],['comp','合成背景（真模糊 + 任意圆角）'],['acrylic','Acrylic 亚克力'],['blur','Blur 模糊'],['sbt','系统背景材质（Win11 DWM）'],['css','安全模式（纯 CSS，不会变黑）']],['auto','comp','acrylic','blur','sbt','css'].includes(sysConfig.glassBlur)?sysConfig.glassBlur:'auto',v=>saveSys({glassBlur:v})),'自动：依次尝试 合成背景 / Acrylic / Blur / 系统背景材质（后三种在 Win11 上只能是 8px 圆角），检测到显示成黑色就自动换下一种，最后退到安全模式。Ctrl+Alt+Shift+G 随时切换。玻璃后面是真实窗口，不截图。'));
    body.appendChild(row('黑屏自检',toggle(sysConfig.glassProbe!==false,v=>saveSys({glassProbe:v})),'切换玻璃方式后读取 Dock 边缘内外 4 个像素的颜色，判断玻璃是否变黑（只读像素、不保存、不截图）。'));
    body.appendChild(row('音乐律动效果',sel([['soft','轻柔（光斑缓慢漂移，颜色柔和）'],['punchy','灵动（光斑更快，颜色更鲜艳）'],['off','关闭']],sysConfig.rhythm||'soft',v=>saveSys({rhythm:v})),'光斑只在 Dock 玻璃内部，颜色取自当前歌曲封面（没有封面时用默认配色），亮度和大小跟随系统输出音量峰值。'));
    section('运行中的应用');
    body.appendChild(row('显示托盘常驻应用',toggle(sysConfig.trayApps!==false,v=>saveSys({trayApps:v})),'QQ、微信、WeGame 等只在托盘运行的应用也显示在 Dock 第三区，点击即打开主界面。'));
    body.appendChild(row('运行栏显示已固定的应用',sel([['tray','只显示托盘中的（推荐）'],['all','全部显示'],['none','不重复显示']],['tray','all','none'].includes(sysConfig.runShowPinned)?sysConfig.runShowPinned:'tray',v=>saveSys({runShowPinned:v})),'已固定在 Dock 的应用运行时是否也在第三区显示。默认：QQ 等关到托盘的应用也出现在运行栏。'));
    { const anchor=document.createElement('div');anchor.id='stNotify';body.appendChild(anchor); }
    section('通知与灵动胶囊');
    body.appendChild(row('胶囊通知接管',toggle(sysConfig.notifyCapsule!==false,v=>saveSys({notifyCapsule:v})),'通过 Windows 原生通知接口接管微信、邮件等应用通知，在灵动胶囊上方展开标题与摘要，支持一键打开或忽略。'));
    body.appendChild(row('演示隐私保护',toggle(sysConfig.presentationPrivacy===true,v=>{saveSys({presentationPrivacy:v});if(v){for(const [k,it] of capsuleMap)if(it.kind==='notification')capsuleMap.delete(k);capsuleRender();}updateTrayPrivacy?.();}),'投屏或共享屏幕时暂停通知展开与图标提醒，防止弹出私人消息（也可在右下角时钟弹窗一键开关）。'));
    body.appendChild(row('通话 / 录屏实时状态',toggle(sysConfig.callActivity!==false,v=>saveSys({callActivity:v})),'检测到麦克风、摄像头或录屏软件活跃时，在灵动胶囊显示极简音波与一键静音入口。'));
    body.appendChild(row('下载进度监控',toggle(sysConfig.downloadActivity!==false,v=>saveSys({downloadActivity:v})),'实时监听“下载”目录的活动下载文件，在灵动胶囊展示大小、速率与打开目录按钮。'));
    body.appendChild(row('Dock 图标消息光点',toggle(sysConfig.notify!==false,v=>saveSys({notify:v})),'应用任务栏闪烁时在 Dock 图标下方显示呼吸光点。'));
    body.appendChild(row('勿扰模式',toggle(sysConfig.dnd===true,v=>saveSys({dnd:v})),'开启后不弹跳、不弹出通知卡片；全屏游戏/视频时自动勿扰。'));
    body.appendChild(row('系统通知来源（实验）',toggle(sysConfig.notifyToast===true,v=>saveSys({notifyToast:v})),'旧版通知图标回退选项（未开启胶囊通知接管时生效）。'));
    { const seen=sysConfig.notifySeen||{},off=sysConfig.notifyApps||{},list=new Map();
      for(const a of apps.filter(a=>a.pinned&&!a.hidden)){const p=aliasProc(a.proc||stemOf(a.target));if(p)list.set(p,{name:a.name||p,icon:a.iconUrl||''});}
      for(const r of runningList){const p=aliasProc(r.proc);if(p&&!list.has(p))list.set(p,{name:r.name||r.proc,icon:r.icon||''});}
      for(const [p,n] of Object.entries(seen)){if(!list.has(p))list.set(p,{name:String(n||p).replace(/^toast:/,''),icon:''});}
      for(const p of Object.keys(off)){if(!list.has(p))list.set(p,{name:p,icon:''});}
      const wrap=document.createElement('div');wrap.className='st-notify-apps';
      const hd=document.createElement('div');hd.className='st-notify-hd';hd.textContent='按应用开关（Dock 上的应用和发过提示的应用；默认全部开启）';wrap.appendChild(hd);
      for(const [p,info] of [...list.entries()].sort((x,y)=>(seen[y[0]]?1:0)-(seen[x[0]]?1:0)).slice(0,40)){
        const r=row(info.name,toggle(off[p]!==false,v=>{const m={...(sysConfig.notifyApps||{})};if(v)delete m[p];else m[p]=false;saveSys({notifyApps:m});}),seen[p]?'最近发过提示':'');
        if(info.icon){const ic=new Image();ic.className='st-app-ic';ic.src=info.icon;ic.onerror=()=>ic.remove();r.firstChild.prepend(ic);}
        r.dataset.proc=p;wrap.appendChild(r);}
      body.appendChild(wrap); }
    section('小组件与雨滴皮肤');
    { const openWg=document.createElement('button');openWg.className='st-chip';openWg.textContent='打开小组件库与雨滴皮肤…';openWg.onclick=()=>{closePanel();window.__cdxWidgetsToggle?.();};body.appendChild(row('独立桌面小组件（Ctrl+Alt+W）',openWg,'每个小组件独立悬浮、自由拖拽与缩放，支持内置多样式与导入 Rainmeter (.ini / .rmskin) 皮肤。')); }
    section('AI 服务');
    const ai=c.ai||{};const base=input(ai.baseUrl,'https://api.deepseek.com/v1'),key=input(ai.apiKey,'API Key','password'),model=input(ai.model,'deepseek-chat');
    body.appendChild(row('接口地址',base));body.appendChild(row('API 密钥',key));body.appendChild(row('模型',model));const aiLocal=u=>/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/i.test(String(u||'').trim());
    const aiRow=document.createElement('div');aiRow.className='st-row';const aiSt=document.createElement('span');aiSt.className='st-status';aiSt.style.cssText='flex:1;text-align:right;font-size:12px;color:rgba(236,240,248,.8)';
    const aiSave=document.createElement('button');aiSave.className='st-chip';aiSave.textContent='保存 AI 设置';aiSave.onclick=()=>{g.configSet?.('ai',{baseUrl:base.value.trim(),apiKey:key.value.trim(),model:model.value.trim()});aiConfigured=!!(base.value.trim()&&model.value.trim()&&(key.value.trim()||aiLocal(base.value)));aiSt.textContent=aiConfigured?'✓ 已保存':'接口地址、模型必填；非本机接口还需要 API 密钥';};
    const olBtn=document.createElement('button');olBtn.className='st-chip';olBtn.textContent='一键填写本机 Ollama';olBtn.title='检测 http://127.0.0.1:11434 并填入地址、密钥 ollama 和第一个模型';
    olBtn.onclick=async()=>{aiSt.textContent='正在检测本机 Ollama…';const r=await g.aiDetectOllama?.();if(!r||!r.ok){aiSt.textContent='✗ 未检测到 Ollama（127.0.0.1:11434）'+(r&&r.error?'：'+r.error:'');return;}
      base.value=r.baseUrl;key.value=r.apiKey;if(r.models&&r.models.length){if(!r.models.includes(model.value))model.value=r.models[0];}
      let dl=document.getElementById('olModels');if(!dl){dl=document.createElement('datalist');dl.id='olModels';document.body.appendChild(dl);}dl.replaceChildren(...(r.models||[]).map(m=>{const o=document.createElement('option');o.value=m;return o;}));model.setAttribute('list','olModels');
      aiSave.onclick();aiSt.textContent=r.models&&r.models.length?('✓ 已填入并保存 · '+r.models.length+' 个模型：'+r.models.slice(0,4).join('、')):'✓ 已连接，但 Ollama 里还没有模型（ollama pull …）';};
    aiRow.append(aiSt,olBtn,aiSave);body.appendChild(aiRow);
    body.appendChild(row('AI 自动分类冷门应用',toggle(sysConfig.aiAutoCategorize===true,v=>{saveSys({aiAutoCategorize:v});if(v)g.appCategorize?.();}),'仅对本地关键词无法判断的应用发送名称和发布者给已配置的 AI；不发送程序文件或完整路径。每轮最多处理 5 个，关闭后只保留已保存分类。'));
    // 0.4.7 (t519u): NAS 音乐文件夹 — SMB folders indexed in the background, played like local files
    section('NAS 音乐文件夹');{
      const ta=document.createElement('textarea');ta.className='st-input';ta.rows=2;ta.style.width='100%';ta.style.resize='vertical';ta.placeholder='每行一个，例如 \\\\NAS主机\\共享目录\\音乐 或 Z:\\音乐';
      const fr=document.createElement('div');fr.className='st-row';fr.style.flexDirection='column';fr.style.alignItems='stretch';const fl=document.createElement('div');fl.className='lbl';fl.textContent='文件夹（UNC 共享路径或映射盘）';const fs2=document.createElement('small');fs2.textContent='使用 Windows 已保存的凭据访问；首次无权限时请先在资源管理器打开一次该共享并勾选「记住凭据」。ClearDock 不保存密码。';fl.appendChild(fs2);fr.append(fl,ta);body.appendChild(fr);
      const st=document.createElement('span');st.className='st-status';st.style.flex='1';st.style.fontSize='12px';st.style.color='rgba(255,255,255,0.55)';
      const show=(r)=>{if(!r)return;if(document.activeElement!==ta)ta.value=(r.folders||[]).join('\n');st.style.color=r.error?'#ff9b9b':'rgba(255,255,255,0.55)';st.textContent=(r.running?'扫描中… ':'')+'已索引 '+(r.count||0)+' 首'+(r.at&&!r.running?' · '+new Date(r.at).toLocaleTimeString():'')+(r.error?' · '+r.error:'');sug.hidden=!!(r.folders||[]).length||!r.suggest;sug.textContent='使用建议路径 '+(r.suggest||'');sug.onclick=()=>{ta.value=r.suggest;save.onclick();};};
      const sug=document.createElement('button');sug.className='st-chip';sug.hidden=true;
      const save=document.createElement('button');save.className='st-chip';save.textContent='保存并扫描';save.onclick=async()=>show(await g.nasMusicSet?.(ta.value.split(/\r?\n/)));
      const re=document.createElement('button');re.className='st-chip';re.textContent='重新扫描';re.onclick=async()=>show(await g.nasMusicRescan?.());
      const ar=document.createElement('div');ar.className='st-row';ar.append(st,sug,save,re);body.appendChild(ar);
      g.nasMusicStatus?.().then(show);if(!window.__nasMusicHooked){window.__nasMusicHooked=true;g.onNasMusicStatus?.((r)=>window.__nasMusicShow?.(r));}window.__nasMusicShow=show;
    }
    section('文件投递到 NAS');{
      const dest=input(sysConfig.dropNasTarget||'','选择可写的 NAS 文件夹');dest.readOnly=true;
      const pick=document.createElement('button');pick.className='st-chip';pick.textContent='选择目录…';
      const status=document.createElement('span');status.className='st-status';status.textContent=sysConfig.dropNasTarget?'已配置':'未配置';
      pick.onclick=async()=>{const r=await g.dropNasTargetPick?.();if(r?.ok){dest.value=r.target;status.textContent='已配置';status.style.color='#75e0b2';sysConfig.dropNasTarget=r.target;}else if(!r?.canceled){status.textContent=r?.error||'选择失败';status.style.color='#ff9b9b';}};
      const controls=document.createElement('div');controls.className='st-inline-actions';controls.append(status,pick);
      body.appendChild(row('投递目标目录',dest,'拖入 Dock 的文件会复制到这里；使用当前 Windows 账号已保存的 NAS 凭据。'));
      body.appendChild(controls);
    }
    // Navidrome / Subsonic → optional advanced source, collapsed and off by default
    const navStart=body.childElementCount;
    section('NAS / Navidrome');const nas=c.nas||{};const url=input(nas.url,'http://NAS 地址:4533'),user=input(nas.username,'用户名'),token=input(nas.token||nas.password,'Subsonic token / 密码','password');body.appendChild(row('服务地址',url));body.appendChild(row('用户名',user));body.appendChild(row('令牌 / 密码',token));
    const nsRow=document.createElement('div');nsRow.className='st-row';
    const nsStatus=document.createElement('span');nsStatus.className='st-status';nsStatus.style.flex='1';nsStatus.style.textAlign='right';nsStatus.style.fontSize='12px';nsStatus.style.color='rgba(255,255,255,0.5)';
    const nsSave=document.createElement('button');nsSave.className='st-chip';nsSave.textContent='保存 NAS 设置';nsSave.onclick=()=>g.configSet?.('nas',{url:url.value.trim(),username:user.value.trim(),token:token.value.trim()});
    const nsTest=document.createElement('button');nsTest.className='st-chip';nsTest.textContent='测试连接';nsTest.onclick=async()=>{g.configSet?.('nas',{url:url.value.trim(),username:user.value.trim(),token:token.value.trim()});nsStatus.textContent='连接中…';nsStatus.style.color='rgba(255,255,255,0.6)';const r=await g.nasStatus?.();if(r?.ok){nsStatus.textContent='✓ 已连接 '+(r.server||'');nsStatus.style.color='#4ade80';}else{nsStatus.textContent='✗ '+(r?.error||'连接失败');nsStatus.style.color='#ff9b9b';}};
    nsRow.append(nsStatus,nsSave,nsTest);body.appendChild(nsRow);
    {const det=document.createElement('details');det.className='st-adv';const sm=document.createElement('summary');sm.textContent='高级：Navidrome / Subsonic（可选，默认关闭）';sm.style.cssText='cursor:pointer;padding:8px 2px;color:rgba(255,255,255,0.6);font-size:12.5px';det.appendChild(sm);
      const moved=[...body.children].slice(navStart);body.appendChild(det);for(const n of moved)if(n.classList.contains('st-sec'))n.remove();else det.appendChild(n);
      det.insertBefore(row('启用 Navidrome 搜索',toggle(sysConfig.navidromeOn===true,v=>{sysConfig.navidromeOn=v;g.configSet?.('sys',{navidromeOn:v});}),'关闭时只用本地与 NAS 音乐文件夹'),sm.nextSibling);}
    // 0.4.7: 已隐藏的应用 — undo 「从运行栏隐藏」 / 「从开始菜单隐藏」
    section('已隐藏的应用');{const sec=body.lastElementChild;sec.id='stHiddenApps';
      const runH=[...hiddenProcs],menuH=(apps||[]).filter(a=>a.hidden);
      const mk=(label,sub,fn)=>{const b=document.createElement('button');b.className='st-chip';b.textContent='恢复显示';b.onclick=()=>{fn();b.disabled=true;b.textContent='✓ 已恢复';};body.appendChild(row(label,b,sub));};
      if(!runH.length&&!menuH.length){const r=document.createElement('div');r.className='st-row';const l=document.createElement('div');l.className='lbl';l.textContent='没有隐藏的应用';const s2=document.createElement('small');s2.textContent='在运行栏或开始菜单里右键应用 →「从运行栏隐藏 / 从开始菜单隐藏」后会出现在这里。';l.appendChild(s2);r.appendChild(l);body.appendChild(r);}
      for(const proc of runH){const known=(apps||[]).find(a=>a.path&&a.path.toLowerCase().endsWith('\\'+proc.toLowerCase()+'.exe'));mk(known?known.name:proc,'运行栏 · '+proc+'.exe',()=>{hiddenProcs.delete(proc);g.runningShow?.(proc);});}
      for(const a of menuH)mk(a.name,'开始菜单',()=>g.appShow?.(a.path));
      if(runH.length+menuH.length>1){const all=document.createElement('button');all.className='st-chip';all.textContent='全部恢复';all.onclick=()=>{for(const proc of runH){hiddenProcs.delete(proc);g.runningShow?.(proc);}for(const a of menuH)g.appShow?.(a.path);setTimeout(()=>renderSettings(c),300);};body.appendChild(row('全部恢复显示',all));}
    }
    section('常用文件夹');const addName=input('','显示名称'),addPath=input('','完整路径');const add=document.createElement('button');add.className='st-chip';add.textContent='添加';add.onclick=()=>{if(addPath.value)g.commonFileAdd?.({name:addName.value,path:addPath.value});};const cr=document.createElement('div');cr.className='st-row';cr.append(addName,addPath,add);body.appendChild(cr);
    section('应用显示管理');const addCustom=document.createElement('button');addCustom.className='st-chip';addCustom.textContent='＋ 添加自定义应用';addCustom.addEventListener('click',()=>showCustomAppEditor());body.appendChild(row('自定义应用',addCustom,'添加 EXE、LNK、脚本或绿色免安装程序；右键应用可编辑属性或移除。'));const filter=input('','筛选应用名称');body.appendChild(row('在开始菜单中显示的应用',filter));const appBox=document.createElement('div');appBox.className='st-apps';body.appendChild(appBox);
    const renderManage=()=>{appBox.replaceChildren();apps.filter(a=>!filter.value||a.name.toLowerCase().includes(filter.value.toLowerCase())).slice(0,120).forEach(a=>{const r=document.createElement('div');r.className='st-row';const n=document.createElement('span');n.className='lbl';n.textContent=a.name;const t=toggle(!a.hidden,v=>{v?g.appShow?.(a.path):g.appHide?.(a.path);});r.append(n,t);appBox.appendChild(r);});};filter.addEventListener('input',renderManage);renderManage();
    section('诊断');const dRow=document.createElement('div');dRow.className='st-row';const dSt=document.createElement('span');dSt.className='st-status';dSt.style.cssText='flex:1;font-size:12px;color:rgba(236,240,248,.8)';dSt.textContent='日志：%APPDATA%\\ClearDock\\logs\\glassbar.log（快捷键 Ctrl+Alt+Shift+D 也可复制）';
    const dCopy=document.createElement('button');dCopy.className='st-chip';dCopy.textContent='复制诊断信息';dCopy.onclick=async()=>{dSt.textContent='正在收集…';const r=await g.diagCopy?.();dSt.textContent=r&&r.ok?'✓ 已复制到剪贴板（同时保存为 logs\\diagnostics.txt）':'✗ 复制失败';};
    const dOpen=document.createElement('button');dOpen.className='st-chip';dOpen.textContent='打开日志文件夹';dOpen.onclick=()=>g.diagOpenLogs?.();
    dRow.append(dSt,dOpen,dCopy);body.appendChild(dRow);
    const tabs=['外观与行为','应用与通知','AI 与 NAS','文件与诊断'];
    const tabFor=(title)=>title==='工作栏'||title==='玻璃材质'||title==='小组件与雨滴皮肤'?'外观与行为':title==='运行中的应用'||title==='通知与灵动胶囊'||title==='已隐藏的应用'||title==='应用显示管理'?'应用与通知':title==='AI 服务'||title==='NAS 音乐文件夹'||title==='文件投递到 NAS'||title==='NAS / Navidrome'?'AI 与 NAS':'文件与诊断';
    const headers=[...body.children].filter(x=>x.classList.contains('st-sec'));
    const groups=[];
    for(const h of headers){
      const title=h.textContent.trim(),group=document.createElement('details'),summary=document.createElement('summary'),content=document.createElement('div');
      group.className='st-group';group.dataset.tab=tabFor(title);summary.className='st-group-title';summary.textContent=title;content.className='st-group-content';
      let node=h.nextSibling;while(node&&!node.classList.contains('st-sec')){const next=node.nextSibling;content.appendChild(node);node=next;}
      const disclosure=(label,items)=>{if(!items.length)return;const more=document.createElement('details');more.className='st-subgroup';const head=document.createElement('summary');head.textContent=label;const inner=document.createElement('div');inner.className='st-subgroup-content';items.forEach(x=>inner.appendChild(x));more.append(head,inner);content.appendChild(more);};
      if(title==='工作栏'){const advanced=new Set(['单按 Win 键打开开始菜单','显示日期','隐藏 Windows 任务栏','音乐模式无操作返回搜索','禁用 Windows 窗口动画','接管 Alt+Tab','前卡实时画面（悬停摆正）','过渡样式','动画速度']);const moved=[...content.children].filter(x=>x.classList.contains('st-row')&&advanced.has((x.querySelector('.lbl')?.childNodes[0]?.textContent||'').trim()));disclosure('更多行为与动画细节',moved);}
      if(title==='玻璃材质'){const advanced=new Set(['实时液态玻璃（实验）','玻璃状态','液态玻璃效果强度','玻璃实现方式','黑屏自检']);const moved=[...content.children].filter(x=>x.classList.contains('st-row')&&advanced.has((x.querySelector('.lbl')?.childNodes[0]?.textContent||'').trim()));disclosure('玻璃引擎与诊断（高级）',moved);}
      if(title==='通知与灵动胶囊'){const moved=[...content.children].filter(x=>x.classList.contains('st-row')&&(['系统通知来源（实验）','Dock 图标消息光点'].includes((x.querySelector('.lbl')?.childNodes[0]?.textContent||'').trim())));const list=content.querySelector('.st-notify-apps');if(list)moved.push(list);disclosure('高级通知与单应用开关',moved);}
      group.append(summary,content);h.replaceWith(group);groups.push(group);
    }
    const nav=document.createElement('div');nav.className='st-tabs';
    const activate=(tab,anchor)=>{
      settingsTab=tab;nav.querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
      groups.forEach(group=>{group.hidden=group.dataset.tab!==tab;});
      const first=groups.find(group=>group.dataset.tab===tab);if(first&&!groups.some(group=>group.dataset.tab===tab&&group.open))first.open=true;
      if(anchor){const parent=anchor.closest('.st-group');if(parent)parent.open=true;requestAnimationFrame(()=>anchor.scrollIntoView({block:'start',behavior:'smooth'}));}
      else body.scrollTop=0;
    };
    for(const tab of tabs){const b=document.createElement('button');b.className='st-tab';b.dataset.tab=tab;b.textContent=tab;b.addEventListener('click',()=>activate(tab));nav.appendChild(b);}
    body.prepend(nav);activate(settingsTab||'外观与行为');
  }
  function applySettings(s){
     sysConfig=s||{};if(s&&Array.isArray(s.dockHide))hiddenProcs=new Set(s.dockHide);{const sb=$('searchBtn');if(sb){const hide=sysConfig.searchBar!=='ondemand';if(sb.hidden!==hide){sb.hidden=hide;glassForce=true;try{scheduleMeasure();}catch(_){}}}}dock.dataset.pos=sysConfig.position||'bottom-center';dock.dataset.size=sysConfig.size||'md';dock.dataset.animation=sysConfig.animation||'genie';const mat=sysConfig.material==='frosted'?'frosted':'liquid';dock.dataset.material=mat;document.documentElement.dataset.material=mat;const rs=document.documentElement.style;rs.setProperty('--tint',String(sysConfig.tint!=null?sysConfig.tint:0.22));rs.setProperty('--lg-deep',String(sysConfig.liquidDeep!=null?Math.max(0,Math.min(0.3,Number(sysConfig.liquidDeep)||0)):0.10));rs.setProperty('--frost-blur',(Number(sysConfig.blur)||26)+'px');rhythmMode=['soft','punchy','off'].includes(sysConfig.rhythm)?sysConfig.rhythm:'soft';dock.dataset.rhythm=rhythmMode;updateRhythmMeter();if(sysConfig.dockGap!=null)dock.style.setProperty('--dock-gap',Number(sysConfig.dockGap)+'px');
    $('trayDate').style.display=s.showDate===false?'none':'';
    // 小组件的独立显示/隐藏完全交由 widgets.js 管理，不再由旧版 widgetHidden 覆盖
    try{syncCapsuleMount();updateStack();capsuleRender();}catch(_){}
    glassForce=true;
    requestAnimationFrame(()=>{positionPanels();try{scheduleMeasure();}catch(_){}});dock.classList.add('ready');
  }
  // 0.4.3: first run asks — the taskbar is never hidden automatically.
  function maybeTaskbarPrompt(){
    if(sysConfig.taskbarPromptShown||sysConfig.taskbarHide===true||document.getElementById('gbPrompt'))return;
    const p=document.createElement('div');p.className='gb-prompt glass open';p.id='gbPrompt';
    const t=document.createElement('div');t.className='gp-t';t.textContent='要隐藏 Windows 任务栏吗？';
    const d=document.createElement('div');d.className='gp-d';d.textContent='澄台 ClearDock 可以代替任务栏。随时可在 设置 → 工作栏 改回；退出 ClearDock 或按 Ctrl+Alt+Shift+T 立即恢复任务栏。';
    const b=document.createElement('div');b.className='gp-b';
    const yes=document.createElement('button');yes.className='st-chip';yes.textContent='隐藏任务栏';
    const no=document.createElement('button');no.className='st-chip';no.textContent='保持显示';
    const done=(hide)=>{p.classList.remove('open');setTimeout(()=>p.remove(),300);saveSys(hide?{taskbarPromptShown:true,taskbarHide:true}:{taskbarPromptShown:true});};
    yes.onclick=()=>done(true);no.onclick=()=>done(false);
    b.append(no,yes);p.append(t,d,b);document.body.appendChild(p);g.setMouseIgnore?.(false);
  }
  function saveSys(patch){sysConfig={...sysConfig,...patch};g.configSet?.('sys',patch);applySettings(sysConfig);if(document.activeElement!==searchInput&&typeof hasSong==='function'&&hasSong()&&capsuleSelected==='search-bar'){searchOverride=false;capsuleSelected='';capsuleRender();}}
  let settingsTab='外观与行为';
  async function openSettings(focus){ closePanel(); g.openSettingsWindow?.(focus || ''); }
  g.onTraySettings?.(()=>openSettings());
  // 0.4.7: fullscreen auto-slide — the Dock slides off / back over a fullscreen app
  g.onFsSlide?.(d=>{const away=!!(d&&d.away);const lyricsOnly=!!(away&&d&&d.lyricsOnly);if(d&&d.instant){dock.classList.add('fs-instant');requestAnimationFrame(()=>requestAnimationFrame(()=>dock.classList.remove('fs-instant')));}document.body.classList.toggle('fs-lyrics-only',lyricsOnly);dock.classList.toggle('fs-away',away);if(away){closeAll();}glassForce=true;if(lyricsOnly)setTimeout(()=>pollSurfaceLuma(true),120);});
  const customMask=document.createElement('div');customMask.className='custom-app-mask';customMask.innerHTML='<section class="custom-app-dialog glass" role="dialog" aria-modal="true"><header class="cad-head"><div><div class="cad-title">自定义应用</div><div class="cad-sub">添加程序、快捷方式或绿色软件</div></div><button id="cadClose" class="cad-close" type="button" aria-label="关闭">×</button></header><div class="cad-body"><div class="cad-icon" id="cadIcon"></div><button class="st-chip" id="cadIconPick" type="button">更换图标</button><label class="cad-field"><span>名称</span><input id="cadName" maxlength="80" autocomplete="off"></label><label class="cad-field"><span>启动文件</span><div class="cad-path"><input id="cadTarget" readonly><button class="st-chip" id="cadTargetPick" type="button">选择…</button></div></label><label class="cad-field"><span>分类</span><select id="cadCategory" class="st-input"><option>AI 助理</option><option>办公</option><option>开发</option><option>设计</option><option>影音</option><option>游戏</option><option>网络</option><option>系统工具</option><option>其他</option></select></label><label class="cad-field"><span>启动参数</span><input id="cadArgs" placeholder="例如：--profile work"></label><label class="cad-field"><span>工作目录</span><div class="cad-path"><input id="cadCwd"><button class="st-chip" id="cadCwdPick" type="button">选择…</button></div></label><label class="cad-field"><span>脚本运行方式</span><select id="cadRuntime" class="st-input"><option value="system">系统默认（EXE / LNK）</option><option value="powershell">PowerShell 脚本</option><option value="command">BAT / CMD 脚本</option><option value="wscript">Windows Script Host（VBS / JS）</option><option value="python">Python</option><option value="node">Node.js</option><option value="java">Java JAR</option></select></label><div class="cad-error" id="cadError" role="status"></div></div><footer class="cad-foot"><button class="st-chip" id="cadCancel" type="button">取消</button><button class="st-chip cad-save" id="cadSave" type="button">保存应用</button></footer></section>';
  document.body.appendChild(customMask);
  let customDraft=null,customIconUrl='',customSaving=false;
  function closeCustomAppEditor(){customMask.classList.remove('open');customDraft=null;customIconUrl='';customSaving=false;}
  function fillCustomEditor(d){customDraft=Object.assign({},d);customIconUrl=d.iconUrl||'';$('cadName').value=d.name||'';$('cadTarget').value=d.shortcutPath||d.target||'';$('cadCategory').value=d.category||'其他';$('cadArgs').value=d.args||'';$('cadCwd').value=d.workingDirectory||'';$('cadRuntime').value=d.runtime||'system';$('cadError').textContent='';const box=$('cadIcon');box.replaceChildren();if(customIconUrl){const img=new Image();img.src=customIconUrl;img.alt='应用图标';box.appendChild(img);}else{const ph=document.createElement('span');ph.textContent=String(d.name||'?').slice(0,1).toUpperCase();box.appendChild(ph);}}
  async function showCustomAppEditor(existing){let data=existing;if(!data){const result=await g.appCustomPick?.();if(!result||result.canceled)return;if(!result.app){toast('无法读取所选应用');return;}data=result.app;}fillCustomEditor(data);customMask.classList.add('open');g.setMouseIgnore?.(false);requestAnimationFrame(()=>$('cadName').focus());}
  $('cadClose')?.addEventListener('click',closeCustomAppEditor);$('cadCancel')?.addEventListener('click',closeCustomAppEditor);customMask.addEventListener('pointerdown',e=>{if(e.target===customMask)closeCustomAppEditor();});
  $('cadTargetPick')?.addEventListener('click',async()=>{const result=await g.appCustomPick?.();if(!result||result.canceled||!result.app)return;const previous=customDraft||{};fillCustomEditor(Object.assign({},previous,result.app,{id:previous.id||result.app.id,path:previous.path||result.app.path}));});
  $('cadIconPick')?.addEventListener('click',async()=>{const r=await g.appCustomPickIcon?.();if(r&&r.ok){customIconUrl=r.dataUrl;customDraft.iconSource=r.path;fillCustomEditor(Object.assign({},customDraft,{iconUrl:customIconUrl}));}});
  $('cadCwdPick')?.addEventListener('click',async()=>{const p=await g.appCustomPickFolder?.();if(p)$('cadCwd').value=p;});
  $('cadSave')?.addEventListener('click',async()=>{if(customSaving||!customDraft)return;customSaving=true;$('cadSave').disabled=true;$('cadError').textContent='正在保存…';const data=Object.assign({},customDraft,{name:$('cadName').value.trim(),args:$('cadArgs').value,workingDirectory:$('cadCwd').value,runtime:$('cadRuntime').value,category:$('cadCategory').value,iconUrl:customIconUrl});let r;try{r=await g.appCustomSave?.(data);}catch(e){r={ok:false,error:e.message};}customSaving=false;$('cadSave').disabled=false;if(!r||!r.ok){$('cadError').textContent=(r&&r.error)||'保存失败';return;}closeCustomAppEditor();closePanel();toast('应用已保存');});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&customMask.classList.contains('open'))closeCustomAppEditor();});
  $('stClose')?.addEventListener('click',closePanel);
  // Right-click on the dock body → Dock properties (settings) + quit. App slots stop propagation and show their own menu.
  dock.addEventListener('contextmenu',(e)=>{
    if(e.target.closest('.dock-search'))return;
    e.preventDefault();e.stopPropagation();
    showMenu(e.clientX,e.clientY,[['打开 Dock 属性',()=>openSettings()],null,['退出 澄台 ClearDock',()=>g.quit?.()]]);
  });
  // 开始菜单左下角「设置」：打开 Windows 系统设置
  const ws=$('winSettingsBtn'); if(ws) ws.addEventListener('click',()=>{ closePanel(); g.power?.('settings'); });
  // 动态收缩/展开 Dock 窗口边界：覆盖所有浮层与拖放态，防止截断控制中心/拖放卡片，同时空闲时收缩避免微信/QQ 截图误吸
  const OVERLAY_EXPAND_SEL = '.panel.open,.menu.open,.pop.open,.pop-open,.appgrid.open,#appGrid.open,#winMenu.open,#trayFlyout.open,.tray-flyout.open,#searchResults.open,.search-results.open,#noticeCard.open,.notice-card.open,#ctxMenu.open,.ctxmenu.open,#volPop.open,.vol-pop.open,#playerPanel.open,.player-panel.open,#folderPanel.open,.folder-panel.open,.file-drop-mask.open,.custom-app-mask.open,.flip-view.open,#deskLyrics.open,.gb-toast.open,.win-pop.open,.gb-prompt.open,.cdw-modal-mask:not([hidden])';
  let _dockModeLast = null, _dockShrinkTimer = 0;
  function expandDockNow(){
    clearTimeout(_dockShrinkTimer);
    if(_dockModeLast !== '1:0'){
      _dockModeLast = '1:0';
      g.dockWindowMode?.({ expanded: true, force: true });
      glassForce = true;
    }
  }
  window.__cdxExpandDockNow = () => { expandDockNow(); if (typeof setMousePass === 'function') setMousePass(false); glassForce = true; };
  function syncDockWindowMode(){
    // 外部 OLE 文件拖放期间严禁调用 expandDockNow() / setBounds()，否则会改变窗口坐标系并中断 Windows 拖放！
    if (dock.classList.contains('external-drag') || dock.classList.contains('file-drop-hover')) {
      clearTimeout(_dockShrinkTimer);
      return;
    }
    const hasOverlay = !!(
      panelOpen || gridOpen || trayFlyoutOpen || fxRuns.length ||
      document.querySelector(OVERLAY_EXPAND_SEL)
    );
    if (hasOverlay) { expandDockNow(); return; }
    const bar = $('dockBar'), stack = $('dockStack');
    let h = 196, w = 200;
    if (bar) {
      const br = bar.getBoundingClientRect();
      const sr = stack ? stack.getBoundingClientRect() : null;
      const topY = sr && sr.height > 2 ? Math.min(br.top, sr.top) : br.top;
      const botY = sr && sr.height > 2 ? Math.max(br.bottom, sr.bottom) : br.bottom;
      h = Math.max(196, Math.ceil((botY - topY) + 64));
      w = Math.max(200, Math.ceil(br.width + 64));
    }
    const sig = '0:' + Math.round(h / 16);
    if (sig === _dockModeLast) return;
    clearTimeout(_dockShrinkTimer);
    _dockShrinkTimer = setTimeout(() => {
      if (dock.classList.contains('external-drag') || dock.classList.contains('file-drop-hover') || document.querySelector(OVERLAY_EXPAND_SEL) || panelOpen || gridOpen || trayFlyoutOpen || fxRuns.length) return;
      _dockModeLast = sig;
      g.dockWindowMode?.({ expanded: false, h, w });
      glassForce = true;
    }, 520);
  }
  setInterval(syncDockWindowMode, 180);
  setTimeout(syncDockWindowMode, 1500);

  // Widgets persist locally and remain interactive only on each card, not the gaps.
  async function pollStats(){const s=await g.sys?.('stats');if(s){window.__cdxWidgetStats?.(s);g.desktopStats?.(s);}}pollStats();setInterval(pollStats,3500);
// 0.9.3: 同步媒体状态、进度、播放模式、实时歌词与当前播放列表到壁纸层桌面小组件窗口（增量发送避免冗余序列化）
let _lastDesktopMediaSig = '';
let _lastDesktopLyricSig = '';
let _lastDesktopQueueSig = '';
function pushDesktopMedia(force = false) {
  const title = $('dmTitle')?.textContent || '未在播放';
  const sub = $('dmSub')?.textContent || '';
  const art = $('dmArt')?.src || '';
  const playing = $('dmPlay')?.textContent === '⏸';
  const pos = Math.max(0, Number(mediaPos()) || 0);
  const dur = Math.max(0, Number(mediaDur()) || 0);
  const mode = playMode();
  const lKey = String(lyricKey || '');
  const lIdx = typeof lyricIdx === 'number' ? lyricIdx : -1;
  const lSig = `${lKey}:${lyricLines.length}`;
  const qLen = Array.isArray(queue) ? queue.length : 0;
  const qFirst = qLen ? String(queue[0]?.path || queue[0]?.title || '') : '';
  const qLast = qLen ? String(queue[qLen - 1]?.path || queue[qLen - 1]?.title || '') : '';
  const qSig = `${qLen}:${qFirst}:${qLast}`;
  const sig = `${title}|${sub}|${art}|${playing ? 1 : 0}|${Math.floor(pos * 2)}|${Math.round(dur)}|${mode}|${lSig}|${lIdx}|${qSig}|${playingIndex}`;
  if (!force && sig === _lastDesktopMediaSig) return;
  _lastDesktopMediaSig = sig;
  const payload = { title, sub, art, playing, pos, dur, mode, lyricIdx: lIdx, lyricsKey: lKey, playingIndex };
  if (force || lSig !== _lastDesktopLyricSig) {
    _lastDesktopLyricSig = lSig;
    payload.lyrics = Array.isArray(lyricLines) ? lyricLines.slice(0, 260).map((x) => ({
      t: x && x.t != null ? Number(x.t) / 1000 : -1,
      text: String((x && (x.txt || x.text)) || ''),
      tr: String((x && x.tr) || ''),
    })) : [];
  }
  if (force || qSig !== _lastDesktopQueueSig) {
    _lastDesktopQueueSig = qSig;
    const srcList = (Array.isArray(queue) && queue.length) ? queue : (Array.isArray(library) ? library : []);
    payload.queue = srcList.slice(0, 300).map((s, idx) => ({
      idx,
      id: String(s?.id || (s?.path ? 'local:' + s.path : '')),
      isLocal: s?.isLocal !== false,
      title: String(s?.title || s?.name || '未知歌曲'),
      artist: String(s?.artist || ''),
      album: String(s?.album || ''),
      path: String(s?.path || ''),
      source: String(s?.source || ''),
    }));
  }
  g.desktopMedia?.(payload);
}
setInterval(() => pushDesktopMedia(false), 400);
g.onDesktopAction?.((act) => {
  if (!act || typeof act !== 'object') return;
  if (act.type === 'media-prev') { $('dmPrev')?.click(); setTimeout(() => pushDesktopMedia(true), 120); }
  else if (act.type === 'media-play') { $('dmPlay')?.click(); setTimeout(() => pushDesktopMedia(true), 120); }
  else if (act.type === 'media-next') { $('dmNext')?.click(); setTimeout(() => pushDesktopMedia(true), 120); }
  else if (act.type === 'media-seek') {
    const sec = Math.max(0, Number(act.sec) || 0);
    if (smtcActive()) {
      g.smtcCommand?.('seek', Math.round(sec * 1000));
      smtc.pos = sec; smtc.posAt = Date.now();
    } else if (audio.src && isFinite(audio.duration) && audio.duration > 0) {
      audio.currentTime = Math.min(audio.duration, sec);
    }
    setTimeout(() => pushDesktopMedia(false), 60);
  }
  else if (act.type === 'media-mode') { $('plMode')?.click(); setTimeout(() => pushDesktopMedia(true), 60); }
  else if (act.type === 'media-play-song' && act.song) {
    const normSong = (raw) => {
      if (!raw) return null;
      let t = Object.assign({}, raw);
      if (!t.id && t.path) { t.id = 'local:' + t.path; t.isLocal = true; }
      if (typeof t.isLocal !== 'boolean' && String(t.id || '').startsWith('local:')) t.isLocal = true;
      const m = (Array.isArray(library) && library.find((x) => x && (x.id === t.id || (t.path && x.path === t.path))))
        || (Array.isArray(queue) && queue.find((x) => x && (x.id === t.id || (t.path && x.path === t.path))));
      return m || t;
    };
    const toPlay = normSong(act.song);
    if (toPlay) {
      let nextQueue = undefined;
      if (Array.isArray(act.queue) && act.queue.length) {
        const list = act.queue.map(normSong).filter((x) => x && x.id);
        if (list.length) {
          if (!list.some((x) => x.id === toPlay.id)) list.unshift(toPlay);
          nextQueue = list;
        }
      } else if (Array.isArray(library) && library.length) {
        nextQueue = library;
      }
      playSong(toPlay, nextQueue ? { queue: nextQueue } : undefined);
      setTimeout(() => pushDesktopMedia(true), 220);
    }
  }
  else if (act.type === 'media-play-index' && typeof act.index === 'number') {
    const srcList = (Array.isArray(queue) && queue.length) ? queue : (Array.isArray(library) ? library : []);
    if (srcList[act.index]) {
      playSong(srcList[act.index], { queue: srcList });
      setTimeout(() => pushDesktopMedia(true), 220);
    }
  }
  else if (act.type === 'media-open-panel') { openPlayerPanel(); }
  else if (act.type === 'media-sync') { pushDesktopMedia(true); }
  else if (act.type === 'toast' && act.msg) toast(String(act.msg));
  else if (act.type === 'drop-show' && Array.isArray(act.files)) dropShow(act.files);
  else if (act.type === 'ask-ai' && act.prompt) openAiChat(String(act.prompt), true);
  else if (act.type === 'focus') capsuleStartTimer(Number(act.minutes) || 25);
  else if (act.type === 'save-sys' && act.patch) saveSys(act.patch);
});

  // Panel interactions; compute hit target from actual painted element so transparent gaps click through.
  // Panels stay open while the mouse merely wanders off; they close on window blur (click empty
  // desktop / focus another app) or Esc — never on hover-out.
  function overInteractive(x,y){const el=document.elementFromPoint(x,y);return !!el?.closest(interactiveSelectors);}
  let ignore=true, mouseX=-10000, mouseY=-10000, measureQueued=false, centers=[];
  function setMousePass(val){ignore=!!val;g.setMouseIgnore?.(ignore);}
  function syncMousePass(){const next=!overInteractive(mouseX,mouseY);setMousePass(next);}
  function measure(){measureQueued=false;centers=[...document.querySelectorAll('.app-slots .slot:not(.leaving),.running-slots .slot:not(.leaving)')].map(el=>({el,mag:el._mag||(el._mag={s:1,v:0})}));}
  function scheduleMeasure(){if(measureQueued)return;measureQueued=true;requestAnimationFrame(measure);}
  window.addEventListener('resize',()=>{positionPanels();scheduleMeasure();});
  const searchRect=()=>dockBar.getBoundingClientRect();
  document.addEventListener('mousemove',e=>{
    mouseX=e.clientX;mouseY=e.clientY;
    if(drag || dock.classList.contains('external-drag')){scheduleMeasure();return;} // dragging: never flip click-through, it would break the drag
    const shouldIgnore=!overInteractive(mouseX,mouseY);
    if(shouldIgnore!==ignore){ignore=shouldIgnore;g.setMouseIgnore?.(ignore);}
    scheduleMeasure();
  });
  document.addEventListener('mouseleave',()=>{if(!ignore){ignore=true;g.setMouseIgnore?.(true);}});
  // Magnification (0.4.3): critically-damped spring per icon (no CSS transition fighting the
  // JS), layout read once per frame from offsetLeft (no per-icon getBoundingClientRect during
  // the write phase), transform-only writes, idle icons skipped.
  const MAG_MAX=.5,MAG_SIGMA=60,MAG_REACH=100,MAG_K=420,MAG_C=2*Math.sqrt(420)*.86;
  function magTick(dt){
    if(!centers.length)return;
    const top=dock.dataset.pos?.startsWith('top-');
    const rects=centers.map(c=>c.el.getBoundingClientRect());
    for(let i=0;i<centers.length;i++){
      const c=centers[i],m=c.mag,r=rects[i];
      if(drag&&c.el===drag.el)continue;
      const dx=mouseX-(r.left+r.width/2/(m.s||1)*(m.s||1));const cy=r.top+r.height/2;const dy=mouseY-cy;
      const v=Math.abs(dy)<MAG_REACH?Math.exp(-(dx*dx)/(2*MAG_SIGMA*MAG_SIGMA))*Math.max(0,1-Math.abs(dy)/MAG_REACH):0;
      const target=1+MAG_MAX*v;
      const a=MAG_K*(target-m.s)-MAG_C*m.v;m.v+=a*dt;m.s+=m.v*dt;
      if(Math.abs(target-m.s)<.0008&&Math.abs(m.v)<.002){m.s=target;m.v=0;}
      const key=m.s.toFixed(3);
      if(key===m.last)continue;m.last=key;
      if(m.s<1.002){c.el.style.transform='';continue;}
      const lift=(top?1:-1)*(m.s-1)*22;
      c.el.style.transform=`translate3d(0,${lift.toFixed(2)}px,0) scale(${key})`;
    }
  }
  let last=performance.now();
  function frame(now){const dt=Math.min((now-last)/1000,.04);last=now;
    magTick(dt);
    if(Math.abs(targetAccent[0]-accent[0])+Math.abs(targetAccent[1]-accent[1])+Math.abs(targetAccent[2]-accent[2])>0.25){for(let i=0;i<3;i++){accent[i]+=(targetAccent[i]-accent[i])*(1-Math.exp(-5*dt));}setAccent();}
    try{glassTick();}catch(e){console.error('[glass]',e);}rhythmTick(now,dt);
    requestAnimationFrame(frame);
  }requestAnimationFrame(frame);

  // ── 0.5.0: folder zone + Flip-3D viewer ──────────────────────────────────────────────────────
  // Explorer folder windows come from gbhelper (CabinetWClass). Card images are PrintWindow
  // snapshots taken when the viewer opens (minimized windows can't render → styled card, or the
  // last snapshot we took of that window). Pure CSS 3D transforms + one rAF spring → 60 fps.
  let folders=[], flipOpen=false, fvPos=0, fvVel=0, fvTarget=0, fvRaf=0, fvLast=0, fvCards=new Map(), fvDrag=null, fvWheelAcc=0;
  let fvMoving=false, fvLiveRetryAt=0;   // 0.7.4: no restart loop (0.7.3 restarted the live view every 4 ms)
  let fvHover=false, fvHoverOut=0, fvFlat=0, fvStill=0, fvLiveH=null, fvLiveBusy=false, fvLiveDx=0, fvFps=null;   // 0.5.1: front card straightens + live DWM thumbnail
  const snapCache=new Map();
  let fvLabelSig=null, fzPrefetchAt=0;
  // 0.6.1: shared live-view lifetime (folder viewer + Alt+Tab). The helper-hosted DWM thumbnail only lives
  // while its owner pings it (150 ms); the helper drops it on its own after 500 ms without a ping, when
  // the source is minimized / cloaked / closed — so it can never be left on the desktop as a dark box.
  const liveCtl={h:null,timer:0,owner:'',onLost:null};
  function liveStarted(owner,h,onLost){
    liveCtl.h=h;liveCtl.owner=owner;liveCtl.onLost=onLost;clearInterval(liveCtl.timer);
    liveCtl.timer=setInterval(async()=>{const r=await g.livePing?.(h);if(liveCtl.h===h&&r&&r.ok===false){clearInterval(liveCtl.timer);liveCtl.timer=0;liveCtl.h=null;console.log('[live] '+owner+' view dropped by helper ('+r.why+')');const f=liveCtl.onLost;liveCtl.onLost=null;f&&f();}},150);
  }
  function liveStop(why){clearInterval(liveCtl.timer);liveCtl.timer=0;liveCtl.h=null;liveCtl.owner='';liveCtl.onLost=null;g.folderLive?.({why:why||'off'});}
  // 1:1 sharpness: the window's real size (physical px → CSS px) so the straightened card can be sized to it
  const natSize=new Map();
  // 0.7.4: the VISIBLE frame (extended frame bounds), which is what the live view now shows — not the window rect with its
  // invisible resize borders (that made the 1:1 body ~14 px bigger than the picture → a frame around a smaller window)
  async function fetchNat(h){const r=await g.liveSize?.(h);if(r&&r.ok&&r.w>40&&r.h>40){const dpr=window.devicePixelRatio||1;const fw=r.fw>40?r.fw:r.w,fh=r.fh>40?r.fh:r.h;natSize.set(h,{w:fw/dpr,h:fh/dpr});}return natSize.get(h);}
  function sharpScale(h,bw,bh,cardW,cardH,maxW,maxH,dflt){
    const n=natSize.get(h);if(!n||!bw||!bh)return dflt;
    const s=Math.max(n.w/bw,n.h/bh)*1.0015;    // body ≥ window in both directions → DWM shows it 1:1
    return Math.min(s,maxW/cardW,maxH/cardH);   // too big for the screen → the only case DWM scales it down
  }
  // 0.6.1: the straightened card's picture ends at exactly its natural size (1 CSS px = 1 window px ⇒ 1:1 on
  // screen) through a composited scale, and the body is nudged onto whole pixels — no resampling blur
  function sharpImg(c,h,e,S){   // S = the card's on-screen scale when straight (scale × perspective)
    const img=c.img||(c.img=c.el.querySelector('.fv-img')),n=natSize.get(h);
    if(!n||e<=0||!c.bw||!S){if(c.imgK!=null){c.imgK=null;img.style.width=img.style.height=img.style.transform=img.style.transformOrigin=img.style.objectFit='';}return;}
    if(c.imgK==null){img.style.width=n.w+'px';img.style.height=n.h+'px';img.style.objectFit='fill';img.style.transformOrigin='0 0';}
    const k0=Math.max(c.bw/n.w,c.bh/n.h),k=lerp(k0,Math.min(k0,1/S),e).toFixed(5);   // fits on screen → 1:1, else plain cover (DWM downscales)
    if(c.imgK!==k){c.imgK=k;img.style.transform=`scale(${k})`;}
  }
  // straight + settled: the same placement as a plain 2D transform (perspective folded in: origin 50% 38%,
  // 1700 px) without will-change, so Chromium re-rasterises the card at its final scale → crisp pixels
  function flatTf(c,tx,ty,tz,sc){
    const W=innerWidth,H=innerHeight,ox=W*0.5,oy=H*0.38,k=1700/(1700-tz);
    const X=ox+(W*0.42+tx-ox)*k-W*0.42,Y=oy+(H*0.43+ty-oy)*k-H*0.43;
    if(c.wc!=='auto'){c.wc='auto';c.el.style.willChange='auto';}
    return `translate(-50%,-50%) translate(${X.toFixed(3)}px,${Y.toFixed(3)}px) scale(${(sc*k).toFixed(6)})`;
  }
  function liveTf(c){if(c.wc){c.wc='';c.el.style.willChange='';}}
  // the settled straight card's picture is finally shown by a plain, untransformed <img> on whole pixels
  // (outside the 3D stage): the same picture in the same place, just never resampled → 1:1 crisp
  function sharpPicFor(view){const d=document.createElement('div');d.className='sharp-pic';d.appendChild(document.createElement('img'));view.appendChild(d);return d;}
  function sharpShow(sp,c,h){
    const n=natSize.get(h),src=c.img&&c.img.getAttribute('src');
    if(!n||!src||!c.el.classList.contains('has-img')){sharpHide(sp);return;}
    if(sp._c===c&&sp._src===src)return;
    const b=(c.body||(c.body=c.el.querySelector('.fv-body'))).getBoundingClientRect();
    const x=Math.round(b.left),y=Math.round(b.top),w=Math.round(b.width),hh=Math.round(b.height),k=Math.min(1,Math.max(w/n.w,hh/n.h));
    const im=sp.firstChild;if(im.getAttribute('src')!==src)im.src=src;
    im.style.width=Math.round(n.w*k)+'px';im.style.height=Math.round(n.h*k)+'px';
    sp.style.left=x+'px';sp.style.top=y+'px';sp.style.width=w+'px';sp.style.height=hh+'px';
    sp._c=c;sp._src=src;sp.classList.add('on');
  }
  function sharpHide(sp){if(sp._c){sp._c=null;sp._src=null;sp.classList.remove('on');}}
  function pixFix(c,pz){const b=(c.body||(c.body=c.el.querySelector('.fv-body'))).getBoundingClientRect();c.fix={dx:(c.fix?c.fix.dx:0)+(Math.round(b.left)-b.left)/pz,dy:(c.fix?c.fix.dy:0)+(Math.round(b.top)-b.top)/pz};}
  const folderZone=$('folderZone'), fzDivider=$('fzDivider'), fzBadge=$('fzBadge'), flipView=$('flipView'), fvStage=$('fvStage');
  const fvSharp=sharpPicFor(flipView);
  const FOLDER_SVG='<svg viewBox="0 0 64 52"><defs><linearGradient id="fvg1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd76a"/><stop offset="1" stop-color="#f3b33d"/></linearGradient><linearGradient id="fvg2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a6"/><stop offset="1" stop-color="#ffc94d"/></linearGradient></defs><path d="M4 8a4 4 0 014-4h14l5 5h29a4 4 0 014 4v31a4 4 0 01-4 4H8a4 4 0 01-4-4z" fill="url(#fvg1)"/><path d="M4 18a4 4 0 014-4h48a4 4 0 014 4v26a4 4 0 01-4 4H8a4 4 0 01-4-4z" fill="url(#fvg2)"/></svg>';
  const fName=f=>f.title||(f.path||'').split('\\').filter(Boolean).pop()||'文件夹';
  const fPath=f=>!f.path?'':(f.path.startsWith('::')?'系统位置':f.path);
  function renderFolderZone(){
    const n=folders.length;
    folderZone.style.display=fzDivider.style.display=n?'':'none';
    fzBadge.textContent=n>99?'99+':String(n);fzBadge.style.display=n>1?'':'none';
    $('fzBtn').title=n?('打开的文件夹（'+n+'）\n'+folders.slice(0,8).map(fName).join('\n')+(n>8?'\n…':'')):'打开的文件夹';
    $('fzBtn').classList.toggle('stack2',n>1);
    scheduleMeasure();
  }
  function fvCardFor(f){
    let c=fvCards.get(f.h);
    if(!c){
      const el=document.createElement('div');el.className='fv-card entering';
      const head=document.createElement('div');head.className='fv-head';
      const ic=document.createElement('span');ic.className='fv-hic';ic.innerHTML=FOLDER_SVG;
      const t=document.createElement('span');t.className='fv-title';
      const x=document.createElement('button');x.className='fv-x';x.title='关闭此文件夹窗口（中键也可）';x.textContent='×';
      head.append(ic,t,x);
      const body=document.createElement('div');body.className='fv-body';
      const img=document.createElement('img');img.className='fv-img';img.draggable=false;img.alt='';
      const fb=document.createElement('div');fb.className='fv-fallback';
      const big=document.createElement('div');big.className='fv-big';big.innerHTML=FOLDER_SVG;
      const fn=document.createElement('div');fn.className='fv-fname';const fp=document.createElement('div');fp.className='fv-fpath';const fm=document.createElement('div');fm.className='fv-fmin';
      fb.append(big,fn,fp,fm);body.append(fb,img);el.append(head,body);
      c={el,t,img,fn,fp,fm,h:f.h,f};
      x.addEventListener('click',e=>{e.stopPropagation();fvCloseWin(c.h);});
      el.addEventListener('auxclick',e=>{if(e.button===1){e.preventDefault();e.stopPropagation();fvCloseWin(c.h);}});
      el.addEventListener('mousedown',e=>{if(e.button===1)e.preventDefault();});
      el.addEventListener('mouseenter',()=>{if(el.classList.contains('front')){clearTimeout(fvHoverOut);if(!c.f.min)fetchNat(c.h).then(()=>fvKick());if(!fvHover){fvHover=true;fvStill=0;fvKick();}}});
      el.addEventListener('mousemove',()=>{if(el.classList.contains('front')){clearTimeout(fvHoverOut);if(!fvHover){fvHover=true;fvStill=0;fvKick();}}});
      el.addEventListener('mouseleave',()=>{   /* 0.7.4: the live view is click-through, so this is a real leave */
        clearTimeout(fvHoverOut);fvHoverOut=setTimeout(()=>{fvHover=false;fvKick();},90);});
      el.addEventListener('click',e=>{e.stopPropagation();if(fvDrag&&fvDrag.moved)return;fvActivate(c.h);});
      fvStage.appendChild(el);fvCards.set(f.h,c);
      requestAnimationFrame(()=>el.classList.remove('entering'));
    }
    c.f=f;c.t.textContent=fName(f);c.fn.textContent=fName(f);c.fp.textContent=fPath(f);c.fm.textContent=f.min?'已最小化':'';
    const sn=snapCache.get(f.h);
    // 0.5.4: snapshots are decoded off the frame path (img.decode) before they are shown, so a
    // refreshed snapshot never stalls an animation frame
    if(sn&&c.want!==sn){c.want=sn;const im=new Image();im.decoding='async';im.src=sn;
      im.decode().catch(()=>{}).then(()=>{if(c.want!==sn)return;c.img.src=sn;c.el.classList.add('has-img');fxImgPut(f.h,im);});}
    else if(!sn&&c.want){c.want=null;c.el.classList.remove('has-img');}
    return c;
  }
  function fvLayout(){
    const W=innerWidth,H=innerHeight,CW=Math.min(W*0.46,820),CH=Math.round(CW*0.64),list=folders;
    if(fvStage._cw!==CW){fvStage._cw=CW;fvStage.style.setProperty('--cw',CW+'px');fvStage.style.setProperty('--ch',CH+'px');for(const c of fvCards.values())c.bw=null;}
    list.forEach((f,i)=>{
      const c=fvCards.get(f.h);if(!c||c.closing)return;const d=i-fvPos;
      let tx,ty,tz,ry,sc,op;
      if(d>=0){ // the stack recedes up-right, each card turned ~45° (Win7 Flip 3D)
        // 0.5.4: geometry restored exactly from 0.5.0 (the user's preferred first version)
        tx=d*CW*0.2;ty=-d*CH*0.075;tz=-d*CW*0.3;ry=-46+Math.max(0,1-d)*8;sc=1+0.16*Math.max(0,1-d);op=d>7?Math.max(0,1-(d-7)):1;
        if(d<0.5&&fvFlat>0){const e=fvFlat*(1-d*2),pz=1700/(1700-CW*0.42);
          if(c.bw==null){const b=c.el.querySelector('.fv-body');c.bw=b.offsetWidth;c.bh=b.offsetHeight;}
          const sf=sharpScale(f.h,c.bw,c.bh,CW,CH,W*0.94,H*0.8,0.98*pz)/pz;   /* 0.6.1: straightened card = the window's real size */
          tx=lerp(tx,W*0.08,e);ty=lerp(ty,-H*0.02,e);tz=lerp(tz,CW*0.42,e);ry=lerp(ry,0,e);sc=lerp(sc,sf,e);   /* lifted toward you so the tilted stack never cuts through it */
          if(c.fix){tx+=c.fix.dx*e;ty+=c.fix.dy*e;}sharpImg(c,f.h,e,sf*pz);
          if(e>0.999&&!c.fixed&&natSize.has(f.h)){c.fixed=1;c.pz=pz;}}   // settled front card faces you
        else{if(c.imgK!=null)sharpImg(c,f.h,0);c.fix=null;c.fixed=0;}
      }else{ // flipped-past cards fly forward-left and fade
        tx=d*CW*0.95;ty=-d*CH*0.06;tz=-d*CW*0.25;ry=-38+d*10;sc=1.16;op=Math.max(0,1+d*1.3);
      }
      // 0.5.4: only transform/opacity change per frame; z-index/visibility/class are written only when they change
      const sharp=c.fixed===2&&d>-1e-3&&d<1e-3&&fvFlat>0.999;if(!sharp){liveTf(c);if(fvSharp._c===c)sharpHide(fvSharp);}
      const tf=sharp?flatTf(c,tx,ty,tz,sc):`translate(-50%,-50%) translate3d(${tx.toFixed(3)}px,${ty.toFixed(3)}px,${tz.toFixed(2)}px) rotateY(${ry.toFixed(3)}deg) scale(${sc.toFixed(4)})`;
      if(c.tf!==tf){c.tf=tf;c.el.style.transform=tf;}
      const os=op.toFixed(3);if(c.os!==os){c.os=os;c.el.style.opacity=os;}
      const zi=1000-Math.round(d*10);if(c.zi!==zi){c.zi=zi;c.el.style.zIndex=String(zi);}
      const vis=op>0.01;if(c.vis!==vis){c.vis=vis;c.el.style.visibility=vis?'visible':'hidden';}
      const fr=Math.abs(d)<0.5;if(c.fr!==fr){c.fr=fr;c.el.classList.toggle('front',fr);}
      if(c.fixed===1){c.fixed=2;pixFix(c,c.pz);fvLayout();}
      else if(sharp)sharpShow(fvSharp,c,f.h);
    });
    const fi=Math.max(0,Math.min(list.length-1,Math.round(fvPos))),f=list[fi];
    const lsig=f?f.h+'|'+fName(f)+'|'+fPath(f)+'|'+fi+'/'+list.length:'';
    if(fvLabelSig!==lsig){fvLabelSig=lsig;
      $('fvName').textContent=f?fName(f):'';$('fvPath').textContent=f?fPath(f):'';
      $('fvHint').textContent=list.length?`${fi+1} / ${list.length} · 滚轮/方向键/拖动切换 · 回车或单击打开 · 中键或 × 关闭 · Esc 退出`:'';}
  }
  function fvTick(t){
    const dt=Math.min(0.05,(t-(fvLast||t))/1000||0.016);fvLast=t;
    const k=190,cd=2*Math.sqrt(k)*0.92;
    if(!fvDrag){fvVel+=(k*(fvTarget-fvPos)-cd*fvVel)*dt;fvPos+=fvVel*dt;}
    const moving=!!fvDrag||Math.abs(fvTarget-fvPos)>0.0005||Math.abs(fvVel)>0.0005;
    fvMoving=moving;
    if(moving){fvStill=0;if(fvLiveH!=null)fvLiveOff();}else fvStill+=dt;
    const flatGoal=fvHover&&sysConfig.folderLiveHover!==false&&!moving&&fvStill>0.15?1:0;   // straighten only while the pointer rests on the front card
    if(!flatGoal&&fvLiveH!=null)fvLiveOff();
    fvFlat+= (flatGoal-fvFlat)*Math.min(1,dt*(flatGoal?11:22));if(Math.abs(flatGoal-fvFlat)<0.003)fvFlat=flatGoal;
    if(fvFps){fvFps.n++;if(t-fvFps.t0>600){console.log('[folders] open anim '+Math.round(fvFps.n*1000/(t-fvFps.t0))+'fps reducedMotion='+matchMedia('(prefers-reduced-motion: reduce)').matches);fvFps=null;}}
    fvLayout();
    if(moving||fvFlat!==flatGoal||fvFps||(fvHover&&!flatGoal&&fvStill<=0.15))fvRaf=requestAnimationFrame(fvTick);
    else{if(!fvDrag){fvPos=fvTarget;fvVel=0;fvLayout();}fvRaf=0;fvLast=0;if(flatGoal===1)fvLiveOn();}
  }
  function fvKick(){if(!fvRaf&&flipOpen){fvLast=0;fvRaf=requestAnimationFrame(fvTick);}}
  // live DWM thumbnail over the settled, straightened front card (helper-hosted top-most popup)
  function fvLiveOff(why,force){if(fvLiveH==null&&!fvLiveBusy&&!force)return;fvLiveH=null;fvStage.classList.remove('live');liveStop('folders: '+(why||'hover ended'));}
  async function fvLiveOn(){
    if(!flipOpen||fvLiveBusy||performance.now()<fvLiveRetryAt)return;const f=folders[Math.round(fvTarget)];if(!f){return;}
    const c=fvCards.get(f.h);if(!c)return;
    if(f.min){fvLiveOff();return;}   // a minimized window has no live frame — keep the snapshot
    const body=c.el.querySelector('.fv-body');const r=body.getBoundingClientRect();
    fvLiveBusy=true;
    const res=await g.folderLive?.({h:f.h,x:r.left,y:r.top,w:r.width,h2:r.height,r:9*r.width/Math.max(1,body.offsetWidth)});
    fvLiveBusy=false;
    if(!flipOpen||fvMoving||!fvHover||folders[Math.round(fvTarget)]?.h!==f.h||f.min){fvLiveRetryAt=performance.now()+350;liveStop('folders: changed while starting');return;}
    if(res&&res.ok){fvLiveH=f.h;fvStage.classList.add('live');liveStarted('folders',f.h,()=>{fvLiveH=null;fvStage.classList.remove('live');});}else fvLiveH=null;
  }
  g.onFolderLiveIn?.(d=>{
    if(!flipOpen||!d||liveCtl.owner==='alttab')return;const f=folders[Math.round(fvTarget)];
    if(d.act==='click'){if(f)fvActivate(f.h);}
    else if(d.act==='middle'){if(f)fvCloseWin(f.h);}
    else if(d.act==='leave'){clearTimeout(fvHoverOut);fvHoverOut=setTimeout(()=>{fvHover=false;fvKick();},120);}
    else if(d.act==='wheel'){fvGo(Math.round(fvTarget)+(d.v<0?1:-1));}
    else if(d.act==='drag'){const unit=Math.min(innerWidth*0.46,820)*0.32*(window.devicePixelRatio||1);if(!fvDrag)fvDrag={x:0,p:fvPos,moved:true,lt:performance.now(),v:0,remote:true};fvPos=Math.max(-0.6,Math.min(folders.length-0.4,fvDrag.p-d.v/unit));fvKick();}
    else if(d.act==='dragend'){if(fvDrag&&fvDrag.remote){fvTarget=Math.max(0,Math.min(folders.length-1,Math.round(fvPos)));fvDrag=null;fvKick();}}
  });
  g.onFolderSnap?.(d=>{if(!d||!d.u)return;snapCache.set(d.h,d.u);const f=folders.find(x=>x.h===d.h);if(f)fvCardFor(f);});   // 0.5.4: refreshed in the background, decoded before use
  function fvGo(i){if(!folders.length)return;fvLiveOff();fvStill=0;fvHover=false;fvTarget=Math.max(0,Math.min(folders.length-1,i));fvKick();}
  function fvSync(){
    const keep=new Set(folders.map(f=>f.h));
    for(const [h,c] of fvCards)if(!keep.has(h)&&!c.closing){c.closing=true;c.el.classList.add('leaving');setTimeout(()=>{c.el.remove();fvCards.delete(h);},260);}
    folders.forEach(fvCardFor);
    fvTarget=Math.max(0,Math.min(folders.length-1,fvTarget));
    fvKick();fvLayout();
  }
  async function fvSnap(hs){
    hs=hs.filter(h=>{const f=folders.find(x=>x.h===h);return f&&!f.min;});
    if(!hs.length)return;
    const r=await g.foldersSnap?.(hs);if(!r)return;
    for(const h of hs){const u=r[String(h)];if(u){snapCache.set(h,u);const f=folders.find(x=>x.h===h);if(f)fvCardFor(f);}}
  }
  function openFlip(){
    if(!folders.length||flipOpen)return;
    closePanel();closeSearch();ctxMenu.classList.remove('open');closePlayerPanel();
    flipOpen=true;fvPos=-0.9;fvVel=0;fvTarget=0;fvFlat=0;fvStill=0;fvHover=false;fvFps={n:0,t0:performance.now()};
    {const b=$('fzBtn').getBoundingClientRect();flipView.style.setProperty('--fz-x',(b.left+b.width/2-innerWidth/2)+'px');flipView.style.setProperty('--fz-y',(b.top+b.height/2-innerHeight/2)+'px');}
    g.foldersCached?.().then(o=>{if(!o)return;for(const k in o){const h=Number(k);if(!snapCache.has(h))snapCache.set(h,o[k]);}if(flipOpen)folders.forEach(fvCardFor);});
    fvSync();fvLayout();flipView.classList.add('open');g.setMouseIgnore?.(false);ignore=false;
    try{window.focus();flipView.focus({preventScroll:true});}catch(_){}
    console.log('[folders] viewer open n='+folders.length);
    fvKick();fvSnap(folders.map(f=>f.h));
  }
  function closeFlip(){
    sharpHide(fvSharp);
    if(!flipOpen)return;flipOpen=false;fvLiveOff('viewer closed',true);fvLiveBusy=false;flipView.classList.remove('open');
    if(fvRaf)cancelAnimationFrame(fvRaf);fvRaf=0;fvDrag=null;
    // 0.5.4: the cards stay built (hidden with the overlay) so the next open is instant
  }
  function fvActivate(h){
    const f=folders.find(x=>x.h===h);console.log('[folders] activate '+(f?fName(f):h));
    closeFlip();g.folderActivate?.(h);
  }
  function fvCloseWin(h){
    const i=folders.findIndex(x=>x.h===h);if(i<0)return;
    fvLiveOff();g.foldersClose?.([h]);snapCache.delete(h);
    folders=folders.filter(x=>x.h!==h);renderFolderZone();
    if(i<fvTarget||fvTarget>folders.length-1)fvTarget=Math.max(0,fvTarget-1);
    if(i<fvPos)fvPos=Math.max(-0.5,fvPos-1);
    if(!folders.length){closeFlip();return;}
    fvSync();
  }
  flipView.addEventListener('click',e=>{if(!e.target.closest('.fv-card,.fv-info'))closeFlip();});
  flipView.addEventListener('wheel',e=>{e.preventDefault();fvWheelAcc+=(Math.abs(e.deltaY)>=Math.abs(e.deltaX)?e.deltaY:e.deltaX);
    const step=Math.abs(fvWheelAcc)>=40?Math.sign(fvWheelAcc):0;if(step){fvWheelAcc=0;fvGo(Math.round(fvTarget)+step);}},{passive:false});
  flipView.addEventListener('keydown',e=>{
    if(!flipOpen)return;
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeFlip();}
    else if(e.key==='ArrowRight'||e.key==='ArrowDown'||e.key==='Tab'&&!e.shiftKey){e.preventDefault();fvGo(Math.round(fvTarget)+1);}
    else if(e.key==='ArrowLeft'||e.key==='ArrowUp'||e.key==='Tab'&&e.shiftKey){e.preventDefault();fvGo(Math.round(fvTarget)-1);}
    else if(e.key==='Home'){fvGo(0);}else if(e.key==='End'){fvGo(folders.length-1);}
    else if(e.key==='Enter'){e.preventDefault();const f=folders[Math.round(fvTarget)];if(f)fvActivate(f.h);}
    else if(e.key==='Delete'){const f=folders[Math.round(fvTarget)];if(f)fvCloseWin(f.h);}
  });
  fvStage.addEventListener('pointerdown',e=>{if(e.button!==0)return;fvLiveOff();fvDrag={x:e.clientX,p:fvPos,moved:false,lx:e.clientX,lt:performance.now(),v:0};});
  window.addEventListener('pointermove',e=>{
    if(!fvDrag||!flipOpen)return;const dx=e.clientX-fvDrag.x;if(Math.abs(dx)>6)fvDrag.moved=true;
    const unit=Math.min(innerWidth*0.46,820)*0.32,now=performance.now();
    const np=Math.max(-0.6,Math.min(folders.length-0.4,fvDrag.p-dx/unit));
    if(now>fvDrag.lt)fvDrag.v=(np-fvPos)/((now-fvDrag.lt)/1000);fvDrag.lt=now;fvPos=np;fvKick();
  });
  window.addEventListener('pointerup',()=>{
    if(!fvDrag)return;const d=fvDrag;
    if(d.moved){fvVel=Math.max(-25,Math.min(25,d.v));fvTarget=Math.max(0,Math.min(folders.length-1,Math.round(fvPos+fvVel*0.12)));setTimeout(()=>{if(fvDrag===d)fvDrag=null;},0);}else fvDrag=null;
    fvKick();
  });
  window.addEventListener('blur',()=>{if(flipOpen)closeFlip();});
  window.addEventListener('resize',()=>{if(flipOpen)fvLayout();});
  $('fzBtn').addEventListener('click',e=>{e.stopPropagation();flipOpen?closeFlip():openFlip();});
  folderZone.addEventListener('contextmenu',e=>{
    e.preventDefault();e.stopPropagation();
    const items=folders.slice(0,14).map(f=>[(f.min?'▫ ':'▪ ')+fName(f).slice(0,40),()=>g.folderActivate?.(f.h)]);
    if(folders.length>14)items.push(['… 还有 '+(folders.length-14)+' 个（单击图标查看全部）',()=>openFlip()]);
    items.push(null,['全部关闭（'+folders.length+'）',()=>{const hs=folders.map(f=>f.h);console.log('[folders] close all '+hs.length);g.foldersClose?.(hs);folders=[];renderFolderZone();closeFlip();}]);
    showMenu(e.clientX,e.clientY-(items.length*44+16),items);
  });
  function onFoldersUpdate(list){
    const before=new Set(folders.map(f=>f.h)),frontH=flipOpen?folders[Math.round(fvTarget)]?.h:null;
    folders=Array.isArray(list)?list:[];
    if(frontH!=null){const ni=folders.findIndex(f=>f.h===frontH);if(ni>=0){const dlt=ni-fvTarget;fvTarget=ni;fvPos+=dlt;}}   // keep the card you're looking at in front
    for(const h of snapCache.keys())if(!folders.some(f=>f.h===h))snapCache.delete(h);
    renderFolderZone();
    if(flipOpen){
      if(!folders.length){closeFlip();return;}
      if(fvLiveH!=null&&(folders[Math.round(fvTarget)]?.h!==fvLiveH||folders.find(x=>x.h===fvLiveH)?.min))fvLiveOff('source changed / minimized');
      fvSync();
      const added=folders.filter(f=>!before.has(f.h)).map(f=>f.h);if(added.length)setTimeout(()=>fvSnap(added),350);
    }else{
      // 0.5.4 preload: keep the card DOM built and newly opened folders pre-captured while the viewer is closed
      fvPreSync();
      const added=folders.filter(f=>!before.has(f.h)).map(f=>f.h);if(added.length)setTimeout(()=>fvSnap(added),foldersBooted?600:1500);
    }
    foldersBooted=true;
  }
  let foldersBooted=false;
  function fvPreSync(){
    const keep=new Set(folders.map(f=>f.h));
    for(const [h,c] of fvCards)if(!keep.has(h)){c.el.remove();fvCards.delete(h);}
    folders.forEach(fvCardFor);
    if(!fvRaf){fvPos=-0.9;fvTarget=0;fvFlat=0;fvLayout();}
  }
  // 0.5.4 preload: pointing at the folder zone refreshes snapshots and wakes the live-thumbnail path before the click
  $('fzBtn').addEventListener('pointerenter',()=>{
    if(flipOpen||!folders.length)return;const now=performance.now();if(now-fzPrefetchAt<4000)return;fzPrefetchAt=now;
    g.foldersCached?.().then(o=>{if(!o)return;for(const k in o){const h=Number(k);if(!snapCache.has(h)){snapCache.set(h,o[k]);const f=folders.find(x=>x.h===h);if(f)fvCardFor(f);}}});
    fvPreSync();fvSnap(folders.slice(0,12).map(f=>f.h));folders.slice(0,3).forEach(f=>{if(!f.min)fetchNat(f.h);});
  });
  g.onFolders?.(onFoldersUpdate);g.foldersList?.().then(onFoldersUpdate);

  // ── 0.6.1: Alt+Tab switcher (Flip-3D, same geometry / spring as the folder viewer) ─────────────
  // gbhelper's keyboard hook owns Alt+Tab (AltTab.cs); this only draws. Every open is acknowledged at
  // once (the helper falls back to Windows' own Alt+Tab after 150 ms without it). The helper also
  // activates the chosen window itself — the card then lands exactly on that window's rect and dissolves.
  // Cards are pre-built from the running windows (and decoded snapshots), so an open is one layout pass.
  const atView=document.createElement('div');atView.className='flip-view alttab-view';atView.id='altTabView';
  const atStage=document.createElement('div');atStage.className='fv-stage at-stage';
  const atInfo=document.createElement('div');atInfo.className='fv-info at-info';
  atInfo.innerHTML='<div class="fv-name" id="atName"></div><div class="fv-path" id="atPath"></div><div class="fv-hint" id="atHint"></div>';
  atView.append(atStage,atInfo);document.body.appendChild(atView);
  const atSharp=sharpPicFor(atView);
  let atOpen=false,atList=[],atSeq=0,atPos=0,atVel=0,atTarget=0,atRaf=0,atLast=0,atStill=0,atFlat=0,atLiveH=null,atLiveBusy=false,atFps=null,atLand=null,atKeyT=0,atLabelSig='',atWheelAcc=0;
  const atCards=new Map();
  const AT_LAND=260,AT_HOLD=60,AT_FADE=130;
  function atRun(it){return runningList.find(r=>(r.windows||[]).some(w=>w.h===it.h))||(it.key&&runningList.find(r=>r.key===it.key))||(it.proc&&runningList.find(r=>r.proc===it.proc));}
  function atIcon(it){
    if(it.folder)return null;const r=atRun(it);if(r&&r.icon)return String(r.icon).startsWith('data:')?r.icon:'data:image/png;base64,'+r.icon;
    const a=apps.find(x=>x.proc&&String(x.proc).toLowerCase()===it.proc);return a&&a.iconUrl||null;
  }
  function atName(it){const r=atRun(it);return it.name||(r&&r.name)||it.proc||'';}
  function atPic(it){const im=fxImgCache.get(it.h);if(im&&im.naturalWidth)return im.src;const s=snapCache.get(it.h);return s||null;}
  function atCardFor(it){
    let c=atCards.get(it.h);
    if(!c){
      const el=document.createElement('div');el.className='fv-card at-card';
      const head=document.createElement('div');head.className='fv-head';
      const ic=document.createElement('span');ic.className='fv-hic at-hic';
      const t=document.createElement('span');t.className='fv-title';
      head.append(ic,t);
      const body=document.createElement('div');body.className='fv-body';
      const img=document.createElement('img');img.className='fv-img';img.draggable=false;img.alt='';
      const fb=document.createElement('div');fb.className='fv-fallback';
      const big=document.createElement('div');big.className='fv-big at-big';
      const fn=document.createElement('div');fn.className='fv-fname';const fm=document.createElement('div');fm.className='fv-fmin';
      fb.append(big,fn,fm);body.append(fb,img);el.append(head,body);
      c={el,ic,t,img,big,fn,fm,body,h:it.h,it};
      el.addEventListener('click',e=>{e.stopPropagation();const i=atList.findIndex(x=>x.h===c.h);if(i>=0)atPick(i);});
      atStage.appendChild(el);atCards.set(it.h,c);
    }
    c.it=it;
    const title=it.title||atName(it)||'窗口';if(c.t.textContent!==title){c.t.textContent=title;c.fn.textContent=title;}
    c.fm.textContent=it.min?'已最小化':'';
    const icon=atIcon(it),isig=it.folder?'folder':icon||'';
    if(c.isig!==isig){c.isig=isig;
      if(it.folder){c.ic.innerHTML=FOLDER_SVG;c.big.innerHTML=FOLDER_SVG;}
      else if(icon){c.ic.replaceChildren(Object.assign(new Image(),{src:icon,draggable:false}));c.big.replaceChildren(Object.assign(new Image(),{src:icon,draggable:false}));}
      else{c.ic.textContent='▣';c.big.textContent='';}}
    // the card's body has the window's own aspect, so the landing ends exactly on the window
    const r=it.rect,asp=r&&r.w>40?Math.max(.42,Math.min(1.05,r.h/r.w)):.62;
    if(c.asp!==asp){c.asp=asp;c.bw=null;}
    const pic=atPic(it);
    if(pic&&c.want!==pic){c.want=pic;const im=new Image();im.decoding='async';im.src=pic;
      im.decode().catch(()=>{}).then(()=>{if(c.want!==pic)return;c.img.src=pic;c.el.classList.add('has-img');});}
    return c;
  }
  // warm: keep a card per running window built (and its picture decoded) before any Alt+Tab
  function atWarm(){
    if(atOpen)return;
    const seen=new Set();
    for(const r of runningList)for(const w of (r.windows||[])){seen.add(w.h);atCardFor({h:w.h,title:w.title||'',exe:r.exe||'',proc:r.proc,min:!!w.min,key:r.key,rect:atCards.get(w.h)?.it?.rect||null});}
    for(const f of folders){seen.add(f.h);atCardFor({h:f.h,title:fName(f),proc:'explorer',min:!!f.min,folder:true,rect:atCards.get(f.h)?.it?.rect||null});}
    for(const [h,c] of atCards)if(!seen.has(h)){c.el.remove();atCards.delete(h);}
    for(const c of atCards.values()){c.el.style.visibility='hidden';c.vis=false;}
  }
  g.onRunning?.(()=>setTimeout(atWarm,0));
  function atLayout(){
    const W=innerWidth,H=innerHeight;
    // 确保 Alt+Tab 主窗口卡片至少占屏幕面积的 1/5（约 48% 宽 × 48%+ 高，文字清晰可读）
    const CW=Math.round(Math.max(640,Math.min(W*0.50,1120)));
    const CH=Math.round(Math.max(400,Math.min(H*0.58,CW*0.625)));
    if(atStage._cw!==CW||atStage._ch!==CH){
      atStage._cw=CW;atStage._ch=CH;
      atStage.style.setProperty('--cw',CW+'px');
      atStage.style.setProperty('--ch',CH+'px');
      for(const c of atCards.values())c.bw=null;
    }
    const now=performance.now();
    atList.forEach((it,i)=>{
      const c=atCards.get(it.h);if(!c)return;
      if(c.ch!==CH){c.ch=CH;c.el.style.height=CH+'px';c.bw=null;}
      const d=i-atPos;let tx,ty,tz,ry,sc,op,sx=null,sy=null;
      if(d>=0){tx=d*CW*0.2;ty=-d*CH*0.075;tz=-d*CW*0.3;ry=-46+Math.max(0,1-d)*8;sc=1+0.12*Math.max(0,1-d);op=d>7?Math.max(0,1-(d-7)):1;
        if(d<0.5&&atFlat>0){const e=atFlat*(1-d*2),pz=1700/(1700-CW*0.36);
          if(c.bw==null){c.bw=c.body.offsetWidth;c.bh=c.body.offsetHeight;}
          // 放宽清晰缩放上限，使主卡片清晰占据屏幕 1/5 以上
          const sf=sharpScale(it.h,c.bw,c.bh,CW,CH,W*0.72,H*0.72,1.02*pz)/pz;
          tx=lerp(tx,-W*0.02,e);ty=lerp(ty,-H*0.02,e);tz=lerp(tz,CW*0.36,e);ry=lerp(ry,0,e);sc=lerp(sc,sf,e);
          if(c.fix){tx+=c.fix.dx*e;ty+=c.fix.dy*e;}if(!atLand)sharpImg(c,it.h,e,sf*pz);
          if(e>0.999&&!c.fixed&&natSize.has(it.h)){c.fixed=1;c.pz=pz;}}
        else if(!(atLand&&atLand.h===it.h)){if(c.imgK!=null)sharpImg(c,it.h,0);c.fix=null;c.fixed=0;}
      }else{tx=d*CW*0.95;ty=-d*CH*0.06;tz=-d*CW*0.25;ry=-38+d*10;sc=1.16;op=Math.max(0,1+d*1.3);}
      // landing: from wherever the card is right now onto the window's real rect (flat, z = 0 → exact)
      if(atLand&&atLand.h===it.h&&atLand.R){
        const L=atLand,k=Math.min(1,(now-L.t0)/AT_LAND),e=1-Math.pow(1-k,3);
        if(!L.from)L.from={tx,ty,tz,ry,sc};const F=L.from,R=L.R;
        if(c.bw==null){c.bw=c.body.offsetWidth;c.bh=c.body.offsetHeight;}
        const tsx=R.w/c.bw,tsy=R.h/c.bh,bodyDy=(CH-c.bh)/2-4;   // body centre sits below the card centre (head 30, margin 4)
        const lx=R.x+R.w/2-W*0.42,ly=R.y+R.h/2-H*0.43-bodyDy*tsy;
        tx=lerp(F.tx,lx,e);ty=lerp(F.ty,ly,e);tz=lerp(F.tz,0,e);ry=lerp(F.ry,0,e);sx=lerp(F.sc,tsx,e);sy=lerp(F.sc,tsy,e);
        const fe=now-L.t0-AT_LAND-AT_HOLD;op=fe<=0?1:Math.max(0,1-fe/AT_FADE);
      }else if(atLand){op*=Math.max(0,1-(now-atLand.t0)/180);}
      const scs=sx!=null?`scale(${sx.toFixed(5)},${sy.toFixed(5)})`:`scale(${sc.toFixed(4)})`;
      const sharp=!atLand&&c.fixed===2&&d>-1e-3&&d<1e-3&&atFlat>0.999;if(!sharp){liveTf(c);if(atSharp._c===c)sharpHide(atSharp);}
      const tf=sharp?flatTf(c,tx,ty,tz,sc):`translate(-50%,-50%) translate3d(${tx.toFixed(3)}px,${ty.toFixed(3)}px,${tz.toFixed(2)}px) rotateY(${ry.toFixed(3)}deg) ${scs}`;
      if(c.tf!==tf){c.tf=tf;c.el.style.transform=tf;}
      const os=op.toFixed(3);if(c.os!==os){c.os=os;c.el.style.opacity=os;}
      const zi=atLand&&atLand.h===it.h?2000:1000-Math.round(d*10);if(c.zi!==zi){c.zi=zi;c.el.style.zIndex=String(zi);}
      const vis=op>0.01;if(c.vis!==vis){c.vis=vis;c.el.style.visibility=vis?'visible':'hidden';}
      const fr=Math.abs(d)<0.5;if(c.fr!==fr){c.fr=fr;c.el.classList.toggle('front',fr);}
      if(c.fixed===1&&!atLand){c.fixed=2;pixFix(c,c.pz);atLayout();}
      else if(sharp)sharpShow(atSharp,c,it.h);
    });
    const fi=Math.max(0,Math.min(atList.length-1,Math.round(atTarget))),it=atList[fi];
    const sig=it?it.h+'|'+fi+'/'+atList.length+'|'+(it.title||''):'';
    if(atLabelSig!==sig){atLabelSig=sig;
      $('atName').textContent=it?(it.title||atName(it)):'';$('atPath').textContent=it?(it.folder?'文件夹':atName(it))+(it.min?' · 已最小化':''):'';
      $('atHint').textContent=atList.length?`${fi+1} / ${atList.length} · Tab / Shift+Tab / 方向键 / 滚轮切换 · 松开 Alt 切换 · Esc 取消`:'';}
  }
  function atTick(t){
    const dt=Math.min(0.05,(t-(atLast||t))/1000||0.016);atLast=t;
    if(atFps&&!atFps.done){atFps.n++;if(atFps.first==null)atFps.first=Math.round(t-atFps.key);
      if(t-atFps.t0>600){atFps.fps=Math.round(atFps.n*1000/(t-atFps.t0));console.log('[alttab] open anim '+atFps.fps+'fps · first frame '+atFps.first+'ms after the key event · n='+atList.length);atFps.done=true;}}
    const k=190,cd=2*Math.sqrt(k)*0.92;   // the folder viewer's spring — retargets mid-flight on every Tab
    atVel+=(k*(atTarget-atPos)-cd*atVel)*dt;atPos+=atVel*dt;
    const moving=Math.abs(atTarget-atPos)>0.0005||Math.abs(atVel)>0.0005;
    atMoving=moving;
    if(moving){atStill=0;if(atLiveH!=null)atLiveOff('stepping');}else atStill+=dt;
    const cur=atList[Math.round(atTarget)];
    const flatGoal=!atLand&&!moving&&atStill>0.12&&sysConfig.altTabLive!==false&&cur&&!cur.min?1:0;
    if(!flatGoal&&atLiveH!=null)atLiveOff('front changed');
    atFlat+=(flatGoal-atFlat)*Math.min(1,dt*(flatGoal?11:22));if(Math.abs(flatGoal-atFlat)<0.003)atFlat=flatGoal;
    atLayout();
    if(atLand&&t-atLand.t0>AT_LAND+AT_HOLD+AT_FADE){atFinish(atLand.how);return;}
    const busy=atLand||moving||atFlat!==flatGoal||(atFps&&!atFps.done)||(!flatGoal&&atStill<=0.12&&cur&&!cur.min);
    if(busy&&atOpen)atRaf=requestAnimationFrame(atTick);
    else{atRaf=0;atLast=0;if(atOpen&&flatGoal===1)atLiveOn();}
  }
  let atMoving=false, atLiveRetryAt=0;
  function atKick(){if(!atRaf&&atOpen){atLast=0;atRaf=requestAnimationFrame(atTick);}}
  function atLiveOff(why){if(atLiveH==null&&!atLiveBusy)return;atLiveH=null;atStage.classList.remove('live');liveStop('alttab: '+(why||'off'));}
  async function atLiveOn(){
    if(!atOpen||atLiveBusy||atLand||performance.now()<atLiveRetryAt)return;const it=atList[Math.round(atTarget)];if(!it||it.min)return;
    const c=atCards.get(it.h);if(!c)return;
    if(!natSize.has(it.h)){await fetchNat(it.h);if(atOpen&&!atLand){atFlat=Math.min(atFlat,0.999);atKick();}return;}   // resize to 1:1 first, then live
    const r=c.body.getBoundingClientRect();atLiveBusy=true;
    const res=await g.folderLive?.({h:it.h,x:r.left,y:r.top,w:r.width,h2:r.height,r:9*r.width/Math.max(1,c.body.offsetWidth),alttab:true});
    atLiveBusy=false;
    if(!atOpen||atLand||atMoving||atList[Math.round(atTarget)]?.h!==it.h){atLiveRetryAt=performance.now()+350;liveStop('alttab: changed while starting');return;}
    if(res&&res.ok){atLiveH=it.h;atStage.classList.add('live');liveStarted('alttab',it.h,()=>{atLiveH=null;atStage.classList.remove('live');});}
  }
  function atShow(d,keyT){
    atSeq=d.seq;atList=Array.isArray(d.list)?d.list:[];
    if(!atList.length){g.altTabClosed?.({how:'empty'});return;}
    const wasOpen=atOpen;atOpen=true;atLand=null;
    if(flipOpen)closeFlip();
    const sel=Math.max(0,Math.min(atList.length-1,d.sel|0));
    const keep=new Set(atList.map(x=>x.h));
    for(const it of atList)atCardFor(it);
    for(const [h,c] of atCards)if(!keep.has(h)){c.el.style.visibility='hidden';c.vis=false;}
    for(const it of atList){if(it.rect)natSize.delete(it.h);}
    if(!wasOpen){atPos=sel-0.45;atVel=0;atFlat=0;atStill=0;atFps={n:0,t0:performance.now(),key:keyT};}
    atTarget=sel;atLayout();
    atView.classList.remove('landing','cancel');atView.classList.add('open');
    g.setMouseIgnore?.(false);ignore=false;
    atKick();
    // pictures for windows that have none yet (background, never blocks the open)
    const need=atList.filter(it=>!it.min&&!atPic(it)).slice(0,8).map(it=>it.h);
    if(need.length)g.altTabSnap?.(need).then(r=>{if(!r)return;for(const h of need){const u=r[String(h)];if(u){snapCache.set(h,u);const it=atList.find(x=>x.h===h);if(it&&atOpen)atCardFor(it);}}}).catch(()=>{});
  }
  function atSelect(i,tell){if(!atList.length)return;atTarget=((i%atList.length)+atList.length)%atList.length;atStill=0;if(tell)g.altTabSel?.(atSeq,atTarget);atKick();}
  function atBeginLand(i,how){
    const it=atList[i];if(!it){atFinish(how);return;}
    atLiveOff('switching');sharpHide(atSharp);atTarget=i;
    const R=it.rect&&it.rect.w>40?it.rect:null;
    if(!R||!fxOn()){atFinish(how);return;}
    atLand={h:it.h,R,t0:performance.now(),how};atView.classList.add('landing');atKick();
  }
  function atPick(i){const it=atList[i];if(!it)return;g.altTabPick?.(atSeq,it.h,it.exe);atBeginLand(i,'click');}
  function atFinish(how){
    if(!atOpen)return;atOpen=false;atLiveOff(how);sharpHide(atSharp);
    if(atRaf)cancelAnimationFrame(atRaf);atRaf=0;atLast=0;
    atView.classList.remove('open','landing');
    if(how!=='cancel'){for(const c of atCards.values()){c.el.style.visibility='hidden';c.vis=false;}}
    atLand=null;ignore=true;g.setMouseIgnore?.(true);
    g.altTabClosed?.({how,fps:atFps&&atFps.fps||null,firstMs:atFps&&atFps.first,n:atList.length});
    atFps=null;setTimeout(atWarm,300);
  }
  g.onAltTab?.(d=>{
    if(!d)return;const keyT=performance.now();
    if(d.act==='open'){g.altTabAck?.(d.seq);atShow(d,keyT);return;}   // ack first: proves the Dock is alive
    if(d.seq!=null&&d.seq!==atSeq)return;
    if(d.act==='step'){if(atOpen&&!atLand)atSelect(d.sel,false);}
    else if(d.act==='cancel'){if(atOpen){atLiveOff('cancel');sharpHide(atSharp);atView.classList.add('cancel');atView.classList.remove('open');setTimeout(()=>{if(!atView.classList.contains('open'))atFinish('cancel');},170);}}
    else if(d.act==='commit'){if(atOpen&&!atLand){const i=atList.findIndex(x=>x.h===d.h);atBeginLand(i>=0?i:d.sel,'commit');}}
    else if(d.act==='fallback'){if(atOpen){atView.classList.remove('open');atFinish('fallback');}}
  });
  atView.addEventListener('wheel',e=>{if(!atOpen||atLand)return;e.preventDefault();atWheelAcc+=(Math.abs(e.deltaY)>=Math.abs(e.deltaX)?e.deltaY:e.deltaX);
    const st=Math.abs(atWheelAcc)>=40?Math.sign(atWheelAcc):0;if(st){atWheelAcc=0;atSelect(Math.round(atTarget)+st,true);}},{passive:false});
  atView.addEventListener('click',e=>{if(!atOpen||atLand)return;if(!e.target.closest('.fv-card')){const i=Math.round(atTarget);atPick(i);}});
  // the live view (helper window) forwards its mouse input here while Alt+Tab owns it
  g.onFolderLiveIn?.(d=>{if(!atOpen||!d||atLand)return;
    if(d.act==='click')atPick(Math.round(atTarget));
    else if(d.act==='wheel')atSelect(Math.round(atTarget)+(d.v<0?1:-1),true);});
  g.onFolders?.(()=>setTimeout(atWarm,0));
  if(window.__gbAtTest)window.__gbAtTest={show:atShow,step:i=>atSelect(i,false),commit:i=>atBeginLand(i,'commit'),cancel:()=>{atView.classList.add('cancel');atView.classList.remove('open');setTimeout(()=>atFinish('cancel'),170);},flip:()=>openFlip(),hover:v=>{fvHover=v;fvStill=0;fvKick();},fvState:()=>({flipOpen,fvFlat,fvTarget}),state:()=>({atOpen,atPos,atTarget,atFlat,atLand:!!atLand,fps:atFps&&atFps.fps}),cards:atCards,natSize,setFlat:v=>{atFlat=v;atLayout();},layout:atLayout};

  // 全局浅色/白色背景自适应反色：
  // 关键设计：绝不采样控件内部（否则会把 Dock 白色图标/歌词白字/律动光斑算进去导致深蓝壁纸下误判浅色），
  // 而是只采样每个界面紧邻外侧（特别是 Dock 下方及左右两侧、弹窗上方与左右两侧）的纯背景像素！
  const LUMA_SURFACE_IDS=['dockBar','dockStack','deskLyrics','appGrid','trayFlyout','settingsPanel','playerPanel','searchResults','noticeCard','ctxMenu'];
  let lumaPollBusy=false,lumaLastAt=0;
  function pushBgStrip(probes,el,x,y,w,h,weight){
    const cx=Math.round(Math.max(2,Math.min(innerWidth-6,x)));
    const cy=Math.round(Math.max(2,Math.min(innerHeight-6,y)));
    const cw=Math.round(Math.min(w,innerWidth-cx-2));
    const ch=Math.round(Math.min(h,innerHeight-cy-2));
    if(cw<4||ch<4)return;
    probes.push({el,weight:weight||1,rect:{x:cx,y:cy,w:cw,h:ch}});
  }
  async function pollSurfaceLuma(force){
    if(lumaPollBusy||document.hidden||!dock.classList.contains('ready'))return;
    const now=Date.now();
    if(!force&&now-lumaLastAt<900)return;
    const fsOnly=document.body.classList.contains('fs-lyrics-only');
    const topDock=dock.dataset.pos?.startsWith('top-');
    const probes=[];
    for(const id of LUMA_SURFACE_IDS){
      if(fsOnly&&id!=='deskLyrics')continue;
      const el=$(id);if(!el||el.hidden||el.offsetWidth<12)continue;
      if(id==='dockStack'&&!el.classList.contains('stack-open'))continue;
      if(['appGrid','trayFlyout','settingsPanel','playerPanel','searchResults','noticeCard','deskLyrics','ctxMenu'].includes(id)&&!el.classList.contains('open'))continue;
      const cs=getComputedStyle(el);if(cs.visibility==='hidden'||Number(cs.opacity)<.08)continue;
      const r=el.getBoundingClientRect();if(r.width<10||r.height<10)continue;
      if(id==='dockBar'){
        // 只采 Dock 栏下方的真实背景（顶部停靠则采上方）以及左右两侧背景，彻底避开自身图标
        if(!topDock&&r.bottom+5<=innerHeight){
          pushBgStrip(probes,el,r.left+12,r.bottom+2,Math.max(24,r.width-24),4,1.6);
        }else if(topDock&&r.top>=7){
          pushBgStrip(probes,el,r.left+12,r.top-6,Math.max(24,r.width-24),4,1.6);
        }
        if(r.left>=18)pushBgStrip(probes,el,r.left-14,r.top+10,8,Math.max(12,r.height-20),0.8);
        if(r.right+18<=innerWidth)pushBgStrip(probes,el,r.right+6,r.top+10,8,Math.max(12,r.height-20),0.8);
      }else if(id==='dockStack'){
        if(!topDock&&r.top>=14)pushBgStrip(probes,el,r.left+16,r.top-10,Math.max(24,r.width-32),5,1.2);
        else if(topDock&&r.bottom+14<=innerHeight)pushBgStrip(probes,el,r.left+16,r.bottom+4,Math.max(24,r.width-32),5,1.2);
        if(r.left>=18)pushBgStrip(probes,el,r.left-14,r.top+8,8,Math.max(12,r.height-16),0.9);
        if(r.right+18<=innerWidth)pushBgStrip(probes,el,r.right+6,r.top+8,8,Math.max(12,r.height-16),0.9);
      }else{
        // 所有弹窗与桌面歌词：采上方、左外侧、右外侧纯背景像素
        const before=probes.length;
        if(r.top>=14)pushBgStrip(probes,el,r.left+20,r.top-10,Math.max(24,r.width-40),5,1.3);
        if(r.left>=18)pushBgStrip(probes,el,r.left-14,r.top+18,8,Math.max(16,r.height*0.45),0.9);
        if(r.right+18<=innerWidth)pushBgStrip(probes,el,r.right+6,r.top+18,8,Math.max(16,r.height*0.45),0.9);
        if(probes.length===before&&r.bottom+14<=innerHeight)pushBgStrip(probes,el,r.left+20,r.bottom+4,Math.max(24,r.width-40),5,1.0);
      }
    }
    if(!probes.length)return;
    lumaPollBusy=true;lumaLastAt=now;
    try{
      const res=await g.sysLuma?.(probes.map(p=>p.rect));
      if(res&&res.ok&&Array.isArray(res.values)){
        const acc=new Map();
        for(let i=0;i<probes.length;i++){
          const v=Number(res.values[i]);if(!Number.isFinite(v)||v<0)continue;
          const el=probes[i].el,w=probes[i].weight;
          let s=acc.get(el);if(!s){s={sum:0,wt:0,max:0};acc.set(el,s);}
          s.sum+=v*w;s.wt+=w;if(v>s.max)s.max=v;
        }
        for(const [el,s] of acc){
          if(!s.wt)continue;
          const avg=s.sum/s.wt;
          const bigPanel=['settingsPanel','appGrid','playerPanel','trayFlyout','ctxMenu'].includes(el.id);
          const v=bigPanel?Math.max(avg,s.max*0.92):avg;
          const was=el.dataset.bgLight==='1';
          const hi=bigPanel?152:160,lo=bigPanel?130:136;
          const light=was?(v>=lo):(v>hi);
          if(light!==was){if(light)el.dataset.bgLight='1';else delete el.dataset.bgLight;}
        }
      }
    }catch(_){}
    finally{lumaPollBusy=false;}
  }
  setInterval(()=>pollSurfaceLuma(false),1200);
  setTimeout(()=>pollSurfaceLuma(true),900);

  g.onDesktopIcons?.(s=>desktopIconsHidden=!!s.hidden);g.getDesktopIcons?.().then(s=>desktopIconsHidden=!!s.hidden);
  g.configChanged?.(applySettings);
  loadConfig();
})();
