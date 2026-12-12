(() => {
  document.body.classList.add('js-ready');
  document.querySelectorAll('[data-project-name]').forEach(el=>el.textContent=document.getElementById('project-name').textContent);
  const sticky=document.querySelector('.sticky-nav'), hero=document.getElementById('top');
  const supplementary=document.getElementById('supplementary-video');
  const supplementaryPlay=document.getElementById('supplementary-play');
  // Keep native controls as the HTML fallback. Show them once playback starts.
  supplementary.controls = false;
  let filmPlaying=false;
  // Also catch play requests already in flight when the film starts.
  document.addEventListener('play',event=>{if(filmPlaying&&event.target instanceof HTMLVideoElement&&event.target!==supplementary)event.target.pause()},true);
  const navScroller=sticky.querySelector('.sticky-links'),navWrap=sticky.querySelector('.sticky-links-wrap');
  function updateNavFade(){navWrap.classList.toggle('has-more',navScroller.scrollWidth-navScroller.clientWidth-navScroller.scrollLeft>2)}
  navScroller.addEventListener('scroll',updateNavFade,{passive:true});new ResizeObserver(updateNavFade).observe(navScroller);updateNavFade();
  const navObserver=new IntersectionObserver(([entry])=>{const show=!entry.isIntersecting&&entry.boundingClientRect.bottom<=0;sticky.classList.toggle('visible',show);sticky.inert=!show;sticky.setAttribute('aria-hidden',String(!show))},{threshold:0});navObserver.observe(hero);
  const navRanges=[['results','results'],['conflict','results'],['method','method'],['skills','skills'],['retraining','skills'],['response','skills'],['bibtex','bibtex']];
  let lastSection='';
  function markSection(){let current='';for(const [id,link] of navRanges)if(document.getElementById(id).getBoundingClientRect().top<=Math.max(110,innerHeight*.2))current=link;const links=sticky.querySelector('.sticky-links');links.querySelectorAll('a').forEach(a=>{let active=a.hash==='#'+current;a.classList.toggle('active',active);if(active){a.setAttribute('aria-current','location');if(current!==lastSection){const box=links.getBoundingClientRect(),item=a.getBoundingClientRect();if(item.left<box.left||item.right>box.right)links.scrollBy({left:item.left<box.left?item.left-box.left-12:item.right-box.right+12,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}}else a.removeAttribute('aria-current')});lastSection=current}
  addEventListener('scroll',markSection,{passive:true});markSection();
  const abstractToggle=document.querySelector('.abstract-toggle');abstractToggle.addEventListener('click',()=>{let expanded=abstractToggle.getAttribute('aria-expanded')!=='true';abstractToggle.setAttribute('aria-expanded',String(expanded));abstractToggle.textContent=expanded?'Show less':'Read the full abstract';document.querySelector('.abstract').classList.toggle('is-expanded',expanded)});

  // Blob URLs make the short local clips seekable even on a basic local server.
  const blobCache=new Map();
  function movieUrl(path){
    if(!blobCache.has(path))blobCache.set(path,fetch(path).then(r=>{if(!r.ok)throw Error('Video unavailable');return r.blob()}).then(blob=>URL.createObjectURL(blob)));
    return blobCache.get(path);
  }
  const heroVariant = new URLSearchParams(location.search).get('hero');
  const gridHero = heroVariant === 'grid', v7Hero = heroVariant === 'v7';
  if (gridHero) {
    document.body.classList.add('grid-mode');
    document.querySelector('.v5-footnote').textContent = 'Independent recordings; grid uniformly dimmed. Background and overhead safety rig defocused; the robot, cue, table and balls are unaltered.';
  }
  if (v7Hero) document.querySelector('.v5-footnote').textContent = 'Three separate hardware strokes. Background and overhead safety rig defocused; the robot, cue, table and balls are unaltered.';
  const mobileView=matchMedia('(max-width: 600px), (max-width: 900px) and (orientation: portrait)'), reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  const mobileHero=[document.getElementById('hero-rear'),document.getElementById('hero-front')];
  const rearHero=document.getElementById('v5-rear'),frontHero=document.getElementById('v5-front'),gridMovie=document.getElementById('v5-grid'),headOnHero=document.getElementById('v7-head-on');
  const allHero=[...mobileHero,rearHero,frontHero,gridMovie,headOnHero],segmentLabel=document.querySelector('.v5-segment-label');
  const sequence = v7Hero ? [rearHero, frontHero, headOnHero] : [rearHero, frontHero];
  const labels = ['Rear three-quarter · stroke', 'Front · pocket', 'Head-on · cue-ball stroke'];
  const starts = [1.8, 0, 6.9];
  const takes = document.getElementById('takes'), toggle = document.getElementById('film-toggle');
  const swap = document.querySelector('.swap-angle');
  let heroGeneration = 0, heroFrame = 0, heroVisible = true, userPaused = false;
  let takeIndex = 0, insetFront = true;

  function markTake(index) {
    segmentLabel.textContent = labels[index];
    [...takes.children].forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
    sequence.forEach((video, i) => video.classList.toggle('active', i === index));
  }
  function showInset() {
    hero.classList.toggle('front-view', !insetFront);
    segmentLabel.textContent = labels[insetFront ? 0 : 1];
    swap.setAttribute('aria-label', insetFront ? 'Switch to front view' : 'Switch to rear view');
  }
  swap.addEventListener('click', () => { insetFront = !insetFront; showInset(); });
  sequence.forEach((video, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', labels[index]);
    button.addEventListener('click', () => {
      takeIndex = index;
      if (video.readyState) video.currentTime = starts[index];
      window.heroReady = startHero();
    });
    takes.append(button);
  });
  toggle.addEventListener('click', () => {
    userPaused = !userPaused;
    toggle.setAttribute('aria-label', userPaused ? 'Play background video' : 'Pause background video');
    toggle.classList.toggle('paused', userPaused);
    window.heroReady = startHero();
  });

  // Stream the fast-start files directly. The first view can play while the next one buffers.
  function prepareHero(video, start = 0) {
    if (video.readyState >= 1) return Promise.resolve();
    return new Promise((resolve, reject) => {
      video.addEventListener('loadedmetadata', () => {
        if (start) video.currentTime = start;
        resolve();
      }, {once:true});
      video.addEventListener('error', reject, {once:true});
      video.preload = 'auto';
      video.src = video.dataset.heroSrc;
    });
  }

  async function startHero() {
    const generation = ++heroGeneration;
    cancelAnimationFrame(heroFrame);
    allHero.forEach(video => video.pause());
    const mobile = mobileView.matches;
    const visible = mobile ? mobileHero : gridHero ? [gridMovie] : sequence;
    visible.forEach(video => { if (video.dataset.heroPoster) video.poster = video.dataset.heroPoster; });
    if (mobile) showInset();
    else if (!gridHero) markTake(takeIndex);
    if (reducedMotion.matches) {
      allHero.forEach(video => {
        if (video.hasAttribute('src')) { video.removeAttribute('src'); video.load(); }
      });
      return;
    }
    if (!heroVisible || document.hidden || filmPlaying || userPaused) return;
    try {
      if (mobile || gridHero) {
        await Promise.all(visible.map(async (video, i) => {
          await prepareHero(video, mobile && !i ? 3.1 : 0);
          if (generation === heroGeneration && inView(video)) await video.play();
        }));
        return;
      }
      await Promise.all(sequence.map(async (video, i) => {
        await prepareHero(video, starts[i]);
        if (generation === heroGeneration && i === takeIndex) await video.play();
      }));
      if (generation !== heroGeneration) return;
      let changing = false;
      function tick() {
        if (generation !== heroGeneration) return;
        const active = sequence[takeIndex];
        const end = takeIndex === 2 ? 14.2 : active.duration;
        const progress = (active.currentTime - starts[takeIndex]) / (end - starts[takeIndex]);
        takes.children[takeIndex].style.setProperty('--progress', Math.min(1, progress));
        if (!changing && active.currentTime >= end - .36) {
          changing = true;
          const next = (takeIndex + 1) % sequence.length, standby = sequence[next];
          standby.currentTime = starts[next];
          standby.play().then(() => {
            if (generation !== heroGeneration) return;
            takeIndex = next;
            markTake(next);
            setTimeout(() => {
              if (generation !== heroGeneration) return;
              active.pause();
              changing = false;
            }, 360);
          }).catch(() => { changing = false; });
        }
        heroFrame = requestAnimationFrame(tick);
      }
      heroFrame = requestAnimationFrame(tick);
    } catch (_) { /* A blocked autoplay leaves the processed frame in place. */ }
  }
  window.heroReady = startHero();
  for (const preference of [mobileView, reducedMotion]) preference.addEventListener('change', () => { window.heroReady = startHero(); });
  new IntersectionObserver(([entry]) => {
    if (heroVisible === entry.isIntersecting) return;
    heroVisible = entry.isIntersecting;
    window.heroReady = startHero();
  }).observe(hero);
  const mobileHeroObserver = new IntersectionObserver(entries => {
    if (!mobileView.matches) return;
    entries.forEach(({target, isIntersecting}) => {
      if (isIntersecting && heroVisible && !document.hidden && !userPaused && !filmPlaying && !reducedMotion.matches && target.readyState) target.play().catch(() => {});
      else if (!isIntersecting) target.pause();
    });
  });
  mobileHero.forEach(video => mobileHeroObserver.observe(video));
  document.addEventListener('visibilitychange', () => { window.heroReady = startHero(); });
  const simCards = [
    {id:'drawing', title:'Squat drawing', note:'Selected raw-fall example', stop:3.36, recorded:'10.86 s'},
    {id:'reach', title:'Standing reach', note:'Same initial condition', stop:5.76, recorded:'9.76 s'},
    {id:'hold', title:'Push-resistant holding', note:'Turning with lateral pushes', stop:5.34, recorded:'11.34 s'}
  ];
  function simCard(item, left='OnCue', right='Naive Override') {
    const panels = ['ours','comparison'].map((side,index) => `<div class="sim-panel ${index?'raw-panel':''}"><video data-src="assets/videos/${item.id}-${side}.mp4" poster="assets/videos/${item.id}-${side}.jpg" data-pair="${item.id}" ${index && item.stop!==undefined?`data-stop="${item.stop}"`:''} muted loop playsinline preload="none" width="720" height="720" aria-label="${item.title}: ${index?right:left}"></video><span class="sim-label">${index?right:left}</span>${index && item.recorded?`<span class="stop-label" hidden>Recording ends at ${item.recorded} · final frame held</span>`:''}</div>`).join('');
    return `<article class="sim-card"><div class="sim-card-head"><h3>${item.title}</h3><span>${item.note}</span></div><div class="sim-pair">${panels}</div></article>`;
  }
  document.getElementById('skills-videos').innerHTML=simCards.map((c,i)=>simCard(c).replace('<article class="sim-card">',`<article class="sim-card" id="task-panel-${i}" role="tabpanel" aria-labelledby="task-tab-${i}" ${i?'hidden':''}>`)).join('');
  const taskTabs=[...document.querySelectorAll('[data-task]')];
  function selectTask(index){taskTabs.forEach((tab,i)=>{const active=i===index;tab.id=`task-tab-${i}`;tab.setAttribute('aria-selected',String(active));tab.setAttribute('aria-controls',`task-panel-${i}`);tab.tabIndex=active?0:-1;const panel=document.getElementById(`task-panel-${i}`);panel.hidden=!active;if(!active)panel.querySelectorAll('video').forEach(video=>video.pause())})}
  taskTabs.forEach((tab,i)=>{tab.addEventListener('click',()=>selectTask(i));tab.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();let next=event.key==='Home'?0:event.key==='End'?taskTabs.length-1:(i+(event.key==='ArrowRight'?1:-1)+taskTabs.length)%taskTabs.length;selectTask(next);taskTabs[next].focus()})});selectTask(0);
  document.getElementById('retrain-video').innerHTML=simCard({id:'retrained-reach',title:'Reach beyond the training range',note:'Selected retrained-body fall',stop:5.4,recorded:'20.90 s'},'OnCue','Retrained body')+'<p class="caption">A selected beyond-range reaching example; the retrained body falls in this run.</p>';
  document.getElementById('response-video').innerHTML=simCard({id:'response',title:'A response-time comparison',note:'Development squat drawing'},'Faster response','Slower response')+'<p class="caption">Noise-free trace; 30 fps aliases 25 Hz physical movement. The traces show policy targets, not joint motion.</p>';

  const misses = new Set([8302,8305,8307,8314,8319,8320]);
  const shots = Array.from({length:24},(_,i)=>{const id=8298+i, speed=id<=8309?'0.9':id<=8315?'0.8':'1.0', number=id-(id<=8309?8297:id<=8315?8309:8315);return {id,speed,number,miss:misses.has(id)}});
  const tiles=document.getElementById('wall-tiles');
  shots.forEach((shot,i)=>{
    const button=document.createElement('button');button.type='button';button.className='shot-tile';button.dataset.index=i;
    const outcome=shot.miss?'Missed':'Pocketed';button.setAttribute('aria-label',`${shot.speed} metres per second, shot ${shot.number}, ${outcome}`);
    button.innerHTML=`<span class="shot-id">${shot.speed} m/s · ${String(shot.number).padStart(2,'0')}</span><span class="outcome ${shot.miss?'miss':''}">${outcome}</span>`;
    tiles.appendChild(button);
  });
  const dialog=document.getElementById('shot-dialog'), shotVideo=document.getElementById('shot-video');
  tiles.addEventListener('click',async e=>{const tile=e.target.closest('.shot-tile');if(!tile)return;const shot=shots[+tile.dataset.index],outcome=shot.miss?'Missed':'Pocketed',path=`assets/videos/shot-${shot.id}.mp4`;document.getElementById('shot-dialog-title').textContent=`${shot.speed} m/s · shot ${shot.number} · ${outcome.toLowerCase()}`;document.getElementById('shot-dialog-caption').textContent=shot.id===8319?'Impact timing is approximate.':'Outcome scored by the operator.';shotVideo.poster=`assets/videos/shot-${shot.id}.jpg`;shotVideo.dataset.request=path;dialog.showModal();try{const source=await movieUrl(path);if(!dialog.open||shotVideo.dataset.request!==path)return;shotVideo.src=source;shotVideo.load();if(!reducedMotion.matches)shotVideo.play().catch(()=>{})}catch(_){document.getElementById('shot-dialog-caption').textContent='The shot could not be loaded.'}});
  document.getElementById('close-shot').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});
  dialog.addEventListener('close',()=>{shotVideo.pause();delete shotVideo.dataset.request;shotVideo.removeAttribute('src');shotVideo.load()});

  const canvas=document.getElementById('wall-canvas'), ctx=canvas.getContext('2d'), mosaic=document.getElementById('wall-video');
  const poster=new Image();poster.src='assets/videos/acceptance-wall.jpg';let layout;
  function fitWall(){
    const cols=matchMedia('(max-width: 600px)').matches?3:6,rows=24/cols,gap=6,w=canvas.parentElement.clientWidth,cell=(w-gap*(cols-1))/cols,h=cell*126/320,totalH=rows*h+(rows-1)*gap,dpr=Math.min(devicePixelRatio||1,2);
    canvas.style.height=`${totalH}px`;canvas.width=Math.round(w*dpr);canvas.height=Math.round(totalH*dpr);layout={cols,gap,cell,h,dpr};paintWall();
  }
  function paintWall(){if(!layout)return;const source=mosaic.readyState>=2?mosaic:poster;if(!source.videoWidth&&!source.naturalWidth)return;const {cols,gap,cell,h,dpr}=layout;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,canvas.width/dpr,canvas.height/dpr);shots.forEach((_,i)=>{const sx=(i%6)*320,sy=Math.floor(i/6)*126,dx=(i%cols)*(cell+gap),dy=Math.floor(i/cols)*(h+gap);ctx.save();ctx.beginPath();ctx.roundRect(dx,dy,cell,h,8);ctx.clip();ctx.drawImage(source,sx,sy,320,126,dx,dy,cell,h);ctx.restore()});}
  poster.addEventListener('load',fitWall);mosaic.addEventListener('loadeddata',paintWall);window.addEventListener('resize',fitWall);fitWall();
  // Decode once for all 24 tiles, and repaint only when a new frame arrives.
  let wallFrame;
  function stopWall(){
    if(mosaic.cancelVideoFrameCallback)mosaic.cancelVideoFrameCallback(wallFrame);
    else cancelAnimationFrame(wallFrame);
  }
  function animateWall(){
    if(mosaic.paused || mosaic.ended || reducedMotion.matches)return;
    paintWall();
    wallFrame=mosaic.requestVideoFrameCallback ? mosaic.requestVideoFrameCallback(animateWall) : requestAnimationFrame(animateWall);
  }
  mosaic.addEventListener('pause',stopWall);
  mosaic.addEventListener('play',animateWall);

  const views={
    side:{label:'Side',src:'assets/videos/cycle-side-v7.mp4',poster:'assets/videos/cycle-side-v7.jpg',times:[[0,5.6],[5.6,11.5],[11.5,16],[16,23.6]]},
    'front-left':{label:'Front-left',src:'assets/videos/cycle-front-left-v7.mp4',poster:'assets/videos/cycle-front-left-v7.jpg',times:[[0,5.3],[5.3,10.7],[10.7,15.5],[15.5,20.1]]},
    'head-on':{label:'Head-on',src:'assets/videos/cycle-head-on-v7.mp4',poster:'assets/videos/cycle-head-on-v7.jpg',times:[[0,5.6],[5.6,11.2],[11.2,16],[16,23.0]]},
    rear:{label:'Rear',src:'assets/videos/cycle-rear-v7.mp4',poster:'assets/videos/cycle-rear-v7.jpg',times:[[0,5.6],[5.6,11.2],[11.2,16],[16,24.6]]}
  };
  const phases=[
    {chips:[['policy','π']],text:'The fixed policy holds the standing posture and balance.'},
    {chips:[['policy','π'],['analytic','P']],text:'The policy bends into the shot. The head camera locks the grip origin and cue axis before the stroke.'},
    {chips:[['phi','Φ'],['analytic','P'],['analytic','A'],['analytic','B'],['policy','π']],text:'The gate hands the right arm to the precision controller. Feedback correction removes predicted self-motion and support steadies the torso.'},
    {chips:[['policy','π'],['phi','Φ (decay)']],text:'After handback, feedback correction decays while the fixed policy stands the robot up.'}
  ];
  const tabs=[...document.querySelectorAll('[data-step]')],viewButtons=[...document.querySelectorAll('[data-view]')],cycle=document.getElementById('cycle-video');let selected=2,selectedView='front-left',cycleVisible=false,cycleRequest=0;
  async function showCycle(){
    if(filmPlaying)return;
    const request=++cycleRequest,view=views[selectedView],start=view.times[selected][0];
    try{
      const url=await movieUrl(view.src);if(request!==cycleRequest||!cycleVisible)return;
      if(cycle.getAttribute('src')!==url){cycle.pause();cycle.poster=view.poster;cycle.src=url;cycle.load()}
      if(cycle.readyState<1)await new Promise((resolve,reject)=>{cycle.addEventListener('loadedmetadata',resolve,{once:true});cycle.addEventListener('error',reject,{once:true})});
      if(request!==cycleRequest||!cycleVisible)return;
      cycle.currentTime=start;
      if(!reducedMotion.matches)await cycle.play();
    }catch(_){/* Keep the processed poster visible on a local playback failure. */}
  }
  function selectPhase(i){selected=i;tabs.forEach((tab,j)=>{tab.id=`cycle-tab-${j}`;tab.setAttribute('aria-controls','cycle-panel');tab.setAttribute('aria-selected',String(i===j));tab.tabIndex=i===j?0:-1});document.getElementById('cycle-panel').setAttribute('aria-labelledby',`cycle-tab-${i}`);document.getElementById('cycle-chips').innerHTML=phases[i].chips.map(([cls,label])=>`<span class="chip ${cls}">${label}</span>`).join('');document.getElementById('cycle-description').textContent=phases[i].text;if(cycleVisible)showCycle()}
  function selectView(key){if(!views[key])return;selectedView=key;const view=views[key];viewButtons.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.view===key)));document.getElementById('cycle-view-label').textContent=`${view.label.toUpperCase()} VIEW`;cycleRequest++;cycle.pause();cycle.removeAttribute('src');cycle.poster=view.poster;cycle.dataset.src=view.src;cycle.load();if(cycleVisible)showCycle()}
  cycle.addEventListener('timeupdate',()=>{const [start,end]=views[selectedView].times[selected];if(cycle.currentTime>=end)cycle.currentTime=start});
  tabs.forEach((tab,i)=>{tab.addEventListener('click',()=>selectPhase(i));tab.addEventListener('keydown',event=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;event.preventDefault();const next=(i+(['ArrowRight','ArrowDown'].includes(event.key)?1:-1)+tabs.length)%tabs.length;selectPhase(next);tabs[next].focus()})});selectPhase(2);
  viewButtons.forEach(button=>button.addEventListener('click',()=>selectView(button.dataset.view)));selectView('front-left');

  const movies=document.querySelectorAll('video[data-src]');
  function inView(element){const r=element.getBoundingClientRect();return !document.hidden&&!element.closest('[hidden]')&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth}
  async function startMovie(video) {
    if(filmPlaying || reducedMotion.matches) return;
    if(!video.getAttribute('src')){
      if(video.dataset.loading)return;
      video.dataset.loading='true';
      try { video.src=video.dataset.pair?await movieUrl(video.dataset.src):video.dataset.src;video.load(); }
      catch(_) { return; }
      finally { delete video.dataset.loading; }
    }
    if(filmPlaying || reducedMotion.matches || !inView(video===mosaic?canvas.parentElement:video))return;
    video.muted=true;
    video.play().catch(()=>{});
  }
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) shotVideo.pause();
    movies.forEach(video => {
      if (reducedMotion.matches) video.pause();
      else if (inView(video === mosaic ? canvas.parentElement : video)) {
        if (video === cycle) showCycle();
        else startMovie(video);
      }
    });
  });
  if('IntersectionObserver' in window){const observer=new IntersectionObserver(entries=>entries.forEach(e=>{const video=e.target===canvas.parentElement?mosaic:e.target;if(video===cycle){cycleVisible=e.isIntersecting&&!document.hidden;if(cycleVisible)showCycle();else{cycleRequest++;cycle.pause()}}else if(e.isIntersecting&&!document.hidden)startMovie(video);else video.pause()}));movies.forEach(v=>observer.observe(v===mosaic?canvas.parentElement:v))}else{cycleVisible=true;showCycle();movies.forEach(v=>{if(v!==cycle)startMovie(v)})}
  document.addEventListener('visibilitychange',()=>{if(document.hidden){movies.forEach(v=>v.pause());cycleVisible=false;cycleRequest++}else{movies.forEach(v=>{if(inView(v===mosaic?canvas.parentElement:v)){if(v===cycle){cycleVisible=true;showCycle()}else startMovie(v)}})}});
  supplementary.addEventListener('play',()=>{
    supplementary.controls=true;
    supplementaryPlay.hidden=true;
    if(filmPlaying)return;
    filmPlaying=true;heroGeneration++;cancelAnimationFrame(heroFrame);cycleRequest++;
    document.querySelectorAll('video').forEach(video=>{if(video!==supplementary)video.pause()});
  });
  function resumeBackground(){
    if(!filmPlaying)return;
    filmPlaying=false;window.heroReady=startHero();
    movies.forEach(video=>{if(inView(video===mosaic?canvas.parentElement:video)){if(video===cycle){cycleVisible=true;showCycle()}else startMovie(video)}});
  }
  supplementary.addEventListener('pause',resumeBackground);
  supplementary.addEventListener('ended',()=>{supplementary.controls=false;supplementaryPlay.hidden=false;resumeBackground()});
  supplementaryPlay.addEventListener('click',()=>supplementary.play().catch(()=>{
    supplementary.controls=true;
    supplementaryPlay.hidden=true;
    resumeBackground();
  }));
  document.querySelectorAll('video[data-stop]').forEach(video=>video.addEventListener('timeupdate',()=>{video.parentElement.querySelector('.stop-label').hidden=video.currentTime<Number(video.dataset.stop)}));
  setInterval(()=>{
    for(const id of ['drawing','reach','hold','retrained-reach','response']){const pair=[...document.querySelectorAll(`video[data-pair="${id}"]`)];if(pair.length===2&&pair.every(v=>!v.paused)&&Math.abs(pair[0].currentTime-pair[1].currentTime)>.08)pair[1].currentTime=pair[0].currentTime;}
  },500);
  document.getElementById('copy').addEventListener('click',async event=>{const button=event.currentTarget;try{await navigator.clipboard.writeText(document.getElementById('bibtex-text').textContent);button.textContent='Copied'}catch(_){button.textContent='Select the citation above to copy'}});
  const NS='http://www.w3.org/2000/svg';
  function node(parent, tag, attrs, content) {
    const el=document.createElementNS(NS,tag);
    Object.entries(attrs).forEach(([key,value]) => el.setAttribute(key,value));
    if (content!==undefined) el.textContent=content;
    parent.appendChild(el); return el;
  }
  function axes(svg, yTicks, xTicks, X, Y, xLabel, yLabel, L, R, T, B) {
    yTicks.forEach(value => {node(svg,'line',{x1:L,x2:R,y1:Y(value),y2:Y(value),stroke:'#dce4df','stroke-width':1});node(svg,'text',{x:L-9,y:Y(value)+4,'text-anchor':'end',fill:'#43564b','font-size':12},value)});
    xTicks.forEach(value=>node(svg,'text',{x:X(value),y:B+22,'text-anchor':'middle',fill:'#43564b','font-size':12},value));
    node(svg,'text',{x:(L+R)/2,y:B+49,'text-anchor':'middle',fill:'#43564b','font-size':13},xLabel);
    node(svg,'text',{x:14,y:(T+B)/2,'text-anchor':'middle',fill:'#43564b','font-size':13,transform:`rotate(-90 14 ${(T+B)/2})`},yLabel);
  }
  let data, chartMode='phi';
  function bounds(svg){const W=Math.max(290,Math.round(svg.parentElement.clientWidth));svg.setAttribute('viewBox',`0 0 ${W} 330`);return {L:55,R:W-112,T:20,B:260}}
  function pelvis(mode) {
    const svg=document.getElementById('pelvis');svg.replaceChildren();const {L,R,T,B}=bounds(svg);
    const X=t=>L+(R-L)*t/4.3,Y=v=>B-(B-T)*v/50;
    axes(svg,[0,10,20,30,40,50],[0,1,2,3,4],X,Y,'Time after stroke onset (s)','Pelvis displacement (mm)',L,R,T,B);
    [['O0','raw','#293e35','Naive Override'],['O3','phi','#a83842','OnCue']].forEach(([key,name,color,label])=>{
      const points=data.pelvis[key],selected=mode===name,last=points.at(-1);
      const area=points.map(p=>`${X(p[0])},${Y(p[1]+p[2])}`).concat(points.slice().reverse().map(p=>`${X(p[0])},${Y(Math.max(0,p[1]-p[2]))}`)).join(' ');
      node(svg,'polygon',{points:area,fill:color,opacity:selected?.14:.035});
      node(svg,'polyline',{points:points.map(p=>`${X(p[0])},${Y(p[1])}`).join(' '),fill:'none',stroke:color,'stroke-width':selected?3.5:1.5,opacity:selected?1:.45,'stroke-linejoin':'round'});
      node(svg,'text',{x:R+8,y:Y(last[1])+4,'font-size':12,fill:color,'font-weight':selected?800:600},label);
    });
  }
  function tau() {
    const svg=document.getElementById('tau');svg.replaceChildren();const {L,R,T,B}=bounds(svg);
    const X=v=>L+(R-L)*(Math.log(v)-Math.log(8))/(Math.log(200)-Math.log(8)),Y=v=>B-(B-T)*v/50;
    axes(svg,[0,10,20,30,40,50],[10,20,40,80,160],X,Y,'Response time τᵣ (ms, log scale)','Peak pelvis excursion (mm)',L,R,T,B);
    const raw=data.tau.find(row=>row[0]==='raw'),points=data.tau.filter(row=>row[0]!=='raw');
    node(svg,'line',{x1:L,x2:R,y1:Y(raw[1]),y2:Y(raw[1]),stroke:'#31483c','stroke-width':1.5,'stroke-dasharray':'6 5'});
    node(svg,'text',{x:R+8,y:Y(raw[1])+4,'font-size':12,fill:'#31483c','font-weight':700},'Naive Override');
    node(svg,'polyline',{points:points.map(row=>`${X(+row[0])},${Y(row[1])}`).join(' '),fill:'none',stroke:'#315e81','stroke-width':2.5});
    points.forEach(row=>{const x=X(+row[0]),y=Y(row[1]);node(svg,'line',{x1:x,x2:x,y1:Y(row[1]-row[2]),y2:Y(row[1]+row[2]),stroke:'#315e81','stroke-width':1.5});node(svg,'circle',{cx:x,cy:y,r:row[0]==='20'?6:4.5,fill:row[0]==='20'?'#a83842':'#fff',stroke:row[0]==='20'?'#a83842':'#315e81','stroke-width':2})});
    node(svg,'text',{x:R+8,y:Y(points.at(-1)[1])+4,'font-size':12,fill:'#315e81','font-weight':700},'OnCue');
    node(svg,'text',{x:X(20)+9,y:Y(7.4743)+22,'font-size':12,fill:'#a83842','font-weight':700},'20 ms');
  }
  fetch('assets/data/results.json').then(response => {
    if (!response.ok) throw new Error('Could not load chart data');
    return response.json();
  }).then(result => {
    data=result; pelvis(chartMode); tau();
    const chartResize=new ResizeObserver(()=>{if(data){pelvis(chartMode);tau()}});document.querySelectorAll('.chart').forEach(el=>chartResize.observe(el));
    document.querySelectorAll('[data-mode]').forEach(button => button.addEventListener('click',() => {
      const mode=button.dataset.mode;chartMode=mode;
      document.querySelectorAll('[data-mode]').forEach(item => item.setAttribute('aria-pressed',String(item===button)));
      document.getElementById('peak-value').textContent=mode==='phi'?'7.1 mm':'42.9 mm';
      pelvis(mode);
    }));
  }).catch(() => document.querySelectorAll('.chart').forEach(chart => chart.insertAdjacentText('beforeend','Chart data unavailable.')));
  const fwDialog=document.getElementById('framework-dialog'),fwOpen=document.getElementById('framework-open'),fwClose=document.getElementById('framework-close'),zoomViewport=document.getElementById('zoom-viewport'),zoomImage=document.getElementById('zoom-image');
  let zoom=1,panX=0,panY=0,gesture=null;const pointers=new Map();
  function renderZoom(){zoomImage.style.transform=`translate(${panX}px,${panY}px) scale(${zoom})`}
  function setZoom(value){zoom=Math.max(1,Math.min(4,value));if(zoom===1){panX=0;panY=0}renderZoom()}
  fwOpen.addEventListener('click',()=>{setZoom(1);fwDialog.showModal();fwClose.focus()});fwClose.addEventListener('click',()=>fwDialog.close());fwDialog.addEventListener('close',()=>{pointers.clear();fwOpen.focus()});fwDialog.addEventListener('click',e=>{if(e.target===fwDialog)fwDialog.close()});
  document.getElementById('zoom-in').addEventListener('click',()=>setZoom(zoom*1.3));document.getElementById('zoom-out').addEventListener('click',()=>setZoom(zoom/1.3));document.getElementById('zoom-reset').addEventListener('click',()=>setZoom(1));
  fwDialog.addEventListener('keydown',e=>{if(e.key!=='Tab')return;const controls=[...fwDialog.querySelectorAll('button,[tabindex="0"]')];const first=controls[0],last=controls.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}});
  function touchState(){const a=[...pointers.values()];return a.length===2?{distance:Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y),zoom}:a.length===1?{x:a[0].x,y:a[0].y,panX,panY}:null}
  zoomViewport.addEventListener('pointerdown',e=>{zoomViewport.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});gesture=touchState()});
  zoomViewport.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});const a=[...pointers.values()];if(a.length===2&&gesture?.distance)setZoom(gesture.zoom*Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y)/gesture.distance);else if(a.length===1&&gesture&&zoom>1){panX=gesture.panX+a[0].x-gesture.x;panY=gesture.panY+a[0].y-gesture.y;renderZoom()}});
  for(const type of ['pointerup','pointercancel'])zoomViewport.addEventListener(type,e=>{pointers.delete(e.pointerId);gesture=touchState()});
})();
