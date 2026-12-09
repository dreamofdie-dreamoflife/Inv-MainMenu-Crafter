'use strict';
const $ = id => document.getElementById(id);
const preview = $('preview');
const stage = $('stage');
const status = $('status');
const enc = new TextEncoder();
const containerPath = 'assets/minecraft/textures/gui/container/inventory.png';
const panoramaPath = 'assets/minecraft/textures/gui/title/background';
const templates = ['default','1','2','3','4','5','6','7','8','extra-default','extra-1','extra-2','extra-3','extra-4','extra-11','extra-22','extra-33','extra-44'];
const projects = { inventory: {name:'Packtext',frames:[]}, menu: {name:'Packtext Main Menu',frames:[],layout:'cover'} };
const canvas = (width,height) => Object.assign(document.createElement('canvas'), {width,height});
const context = image => image.getContext('2d');
const imageWidth = image => image.displayWidth || image.width;
const imageHeight = image => image.displayHeight || image.height;
let mode = 'inventory', selected = 0, overlay, templateRequest = 0, busy = false;

function cover(ctx, image, width, height, x=.5, y=.5) {
  const iw=imageWidth(image), ih=imageHeight(image);
  const scale=Math.max(width/iw,height/ih), sw=width/scale, sh=height/scale;
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(image,(iw-sw)*x,(ih-sh)*y,sw,sh,0,0,width,height);
}

function inventoryFrame(frame, template, size) {
  const result=canvas(size,size), ctx=context(result);
  const width=size*176/256, height=size*166/256;
  if(frame) cover(ctx,frame,width,height);
  if(frame && [templates[0], templates[9]].some(name=>template.src.endsWith('/'+name+'.png'))) ctx.globalAlpha=.66;
  if(template.width === template.height) {
    ctx.drawImage(template,0,0,size,size);
  } else {
    ctx.drawImage(template,0,0,width,height);
  }
  return result;
}

function photoDimensions(frame) {
  const units=Math.max(1,Math.min(128,Math.ceil(Math.max(imageWidth(frame)/16,imageHeight(frame)/9))));
  return [units*16,units*9];
}

function menuBackdrop(frame) {
  const image=canvas(352,198),ctx=context(image);
  ctx.fillStyle='#101b2e';
  ctx.fillRect(0,0,image.width,image.height);
  ctx.filter='blur(12px)';
  ctx.translate(-18,-10);
  cover(ctx,frame,388,218);
  return image;
}

function fitPhoto(frame,width,height,sharp,backdrop) {
  const result=canvas(width,height),ctx=context(result);
  const sourceWidth=imageWidth(frame),sourceHeight=imageHeight(frame);
  const scale=Math.min(width/sourceWidth,height/sourceHeight);
  const fittedWidth=Math.round(sourceWidth*scale),fittedHeight=Math.round(sourceHeight*scale);
  if(backdrop) {
    ctx.fillStyle='#111d32';
    ctx.fillRect(0,0,width,height);
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(backdrop,0,0,width,height);
    const shade=ctx.createRadialGradient(width*.5,height*.5,height*.12,width*.5,height*.5,width*.58);
    shade.addColorStop(0,'rgba(8,15,30,.20)');
    shade.addColorStop(1,'rgba(8,15,30,.66)');
    ctx.fillStyle=shade;
    ctx.fillRect(0,0,width,height);
  }
  const foreground=canvas(fittedWidth,fittedHeight),foregroundCtx=context(foreground);
  foregroundCtx.imageSmoothingQuality='high';
  foregroundCtx.drawImage(frame,0,0,fittedWidth,fittedHeight);
  if(sharp) sharpen(foreground);
  ctx.drawImage(foreground,Math.floor((width-fittedWidth)/2),Math.floor((height-fittedHeight)/2));
  return result;
}

function sharpen(image) {
  const ctx=context(image), {width,height}=image;
  const pixels=ctx.getImageData(0,0,width,height);
  const source=pixels.data.slice(), stride=width*4;
  for(let y=1;y<height-1;y++) for(let x=1;x<width-1;x++){
    const index=y*stride+x*4;
    if(source[index+3]!==255 || source[index-1]!==255 || source[index+7]!==255 ||
       source[index+3-stride]!==255 || source[index+3+stride]!==255) continue;
    for(let c=0;c<3;c++){
      const i=index+c;
      const detail=source[i]-(source[i-4]+source[i+4]+source[i-stride]+source[i+stride])/4;
      if(Math.abs(detail)>2) pixels.data[i]=source[i]+Math.max(-16,Math.min(16,detail*.6));
    }
  }
  ctx.putImageData(pixels,0,0);
}

function menuImages(project) {
  const frame=project.frames[0];
  if(project.images) return project.images;
  const [width,height]=photoDimensions(frame);
  return project.images={
    original:composeMenu(frame,width,height,false,project,true),
    enhanced:composeMenu(frame,width*2,height*2,true,project)
  };
}

function composeMenu(frame,width,height,sharp,project,compare=false) {
  if(project.layout==='contain') {
    return fitPhoto(frame,width,height,sharp,compare?null:project.backdrop);
  }
  const image=canvas(width,height);
  cover(context(image),frame,width,height);
  if(sharp) sharpen(image);
  return image;
}

function animationLayout(count) {
  const units=Math.min(64,Math.floor(16384/(9*count)));
  return {width:16*units,height:9*units};
}

function menuAnimationFrame(project,index) {
  const {width,height}=animationLayout(project.frames.length);
  return composeMenu(project.frames[index],width,height,true,project);
}

function activeFrame(project,time) {
  if(project.frameTicks){
    const tick=Math.floor(Math.max(0,time-project.start)/50)%project.cycleTicks;
    let end=0;
    for(let i=0;i<project.frameTicks.length;i++){
      end+=project.frameTicks[i];
      if(tick<end) return i;
    }
  }
  return Math.max(0,Math.floor((time-project.start)/project.interval))%project.frames.length;
}

function paintCanvas(target, source) {
  target.width=source.width;
  target.height=source.height;
  context(target).drawImage(source,0,0);
}

function reveal(element) {
  element.classList.remove('reveal');
  void element.offsetWidth;
  element.classList.add('reveal');
}

function redraw(time=performance.now()) {
  const project=projects[mode];
  const frames=project.frames;
  if(mode==='inventory') {
    if (!overlay) return;
    const active=frames.length ? frames[activeFrame(project,time)] : null;
    const result=inventoryFrame(active,overlay,512);
    if(preview.width!==352 || preview.height!==332) {preview.width=352;preview.height=332;}
    context(preview).drawImage(result,0,0,352,332,0,0,352,332);
    $('size').textContent=frames.length>1 ? `GIF · ${frames.length} кадров` : '176 × 166 · GUI';
    return;
  }
  $('comparison').hidden=!frames.length;
  $('menuEmpty').hidden=Boolean(frames.length);
  if(frames.length) {
    if(frames.length>1) {
      paintCanvas($('enhanced'),menuAnimationFrame(project,activeFrame(project,time)));
      $('enhancedSize').textContent='';
      $('size').textContent=`GIF · ${frames.length} кадров · 16:9`;
      return;
    }
    const {original,enhanced}=menuImages(project);
    paintCanvas($('original'),original);
    paintCanvas($('enhanced'),enhanced);
    $('originalSize').textContent=`${original.width} × ${original.height}`;
    $('enhancedSize').textContent=`${enhanced.width} × ${enhanced.height}`;
    $('size').textContent='16:9 · увеличение 2×';
  } else {
    $('size').textContent='16:9 · увеличение 2×';
  }
}

async function chooseTemplate(index) {
  const request=++templateRequest;
  const img=new Image();
  img.src=`templates/inventory/${templates[index]}.png`;
  try {
    await img.decode();
    if(request!==templateRequest) return;
    overlay=img;selected=index;
    $('templateName').textContent=index===0?'Стандартный':`Шаблон ${index}`;
    document.querySelectorAll('#templates button').forEach((el,i)=>el.setAttribute('aria-pressed',String(i===selected)));
    syncButtons();
    redraw();
    if(mode==='inventory') reveal(preview);
  } catch {status.textContent='Не удалось открыть шаблон.';}
}

function buildTemplateList() {
  templates.forEach((name,index)=>{
    const button=document.createElement('button');
    button.type='button';
    button.title=index===0?'Стандартный':`Шаблон ${index}`;
    button.setAttribute('aria-label',button.title);
    button.setAttribute('aria-pressed',String(index===0));
    const img=new Image();
    img.src=`templates/inventory/${name}.png`;img.alt='';
    button.append(img);
    button.onclick=()=>chooseTemplate(index);
    $('templates').append(button);
  });
}

function syncButtons() {
  const ready=mode==='inventory' ? Boolean(overlay) : Boolean(projects.menu.frames.length);
  $('png').disabled=$('zip').disabled=busy || !ready;
  $('zip').textContent=mode==='inventory' && !projects.inventory.frames.length
    ? 'Скачать шаблон (ZIP)' : 'Скачать ZIP для Minecraft';
  $('combined').hidden=!(overlay && projects.menu.frames.length);
  $('combined').disabled=busy;
}

function showMode(next) {
  projects[mode].name=$('packName').value;
  mode=next;
  const inventory=mode==='inventory';
  const project=projects[mode];
  $('inventoryTab').setAttribute('aria-pressed',String(inventory));
  $('menuTab').setAttribute('aria-pressed',String(!inventory));
  $('templatesSection').hidden=inventory===false;
  $('inventoryExtras').hidden=!inventory;
  $('animationHelp').hidden=inventory;
  $('menuLayout').hidden=inventory;
  stage.classList.toggle('inventory',inventory);
  $('comparison').hidden=true;
  $('compareToggle').hidden=true;
  $('menuEmpty').hidden=true;
  $('title').textContent=inventory?'Фон инвентаря':'Фон главного меню';
  $('intro').textContent=inventory?'Выбери расположение слотов и добавь свою картинку. Сайт сам соберёт ресурспак.':'Добавь фото или GIF, посмотри результат и скачай готовый ресурспак.';
  $('previewTitle').textContent='Предпросмотр';
  $('uploadTitle').textContent=project.file?'Заменить файл':'Выбрать файл';
  $('filename').textContent=project.file || 'PNG, JPG, WebP или GIF';
  $('png').textContent=inventory?'Только картинка (PNG)':project.frames.length>1?'Только кадр (PNG)':'Только фото 200% (PNG)';
  $('packName').value=project.name;
  if(!inventory) setMenuPreviewKind(project.frames.length>1);
  $('file').value='';
  status.textContent='';
  syncButtons();
  redraw();
  reveal($('heading'));
  reveal(stage);
}

function setMenuPreviewKind(animated) {
  $('png').textContent=animated?'Только кадр (PNG)':'Только фото 200% (PNG)';
  $('afterLabel').textContent=animated?'Анимация':'После · 200%';
  $('comparison').classList.toggle('animated',animated);
  $('compareToggle').hidden=animated || !projects.menu.frames.length;
  showComparison(false);
}

function showComparison(enabled) {
  $('comparison').classList.toggle('show-split',enabled);
  $('compareToggle').setAttribute('aria-pressed',String(enabled));
  $('previewTitle').textContent=enabled?'До и после':'Готовый фон';
}

async function decodeFrames(file, target) {
  const isGif=file.type==='image/gif' || /\.gif$/i.test(file.name);
  if(!isGif) return {frames:[await createImageBitmap(file)],interval:100};
  if(!('ImageDecoder' in window)) throw Error('Для GIF открой редактор в актуальном Chrome или Edge.');
  const decoder=new ImageDecoder({type:'image/gif',data:await file.arrayBuffer()});
  const decoded=[];
  try {
    await decoder.tracks.ready;
    const count=decoder.tracks.selectedTrack.frameCount;
    if(count>240) throw Error('GIF должен содержать не больше 240 исходных кадров.');
    let duration=0;
    for(let i=0;i<count;i++){
      const {image}=await decoder.decode({frameIndex:i});
      try{
        const scale=Math.min(1,1024/image.displayWidth,1024/image.displayHeight,
          Math.sqrt(16000000/(count*image.displayWidth*image.displayHeight)));
        const scaled=target==='inventory'?canvas(352,332):
          canvas(Math.max(1,Math.round(image.displayWidth*scale)),Math.max(1,Math.round(image.displayHeight*scale)));
        if(target==='inventory') cover(context(scaled),image,352,332);
        else context(scaled).drawImage(image,0,0,scaled.width,scaled.height);
        const delay=Math.max(20,(image.duration || 100000)/1000);
        decoded.push({image:scaled,start:duration,delay});
        duration+=delay;
      }finally{image.close();}
    }
    if(target==='menu' && count<=64){
      const frameTicks=decoded.map(({start,delay})=>
        Math.max(1,Math.round((start+delay)/50)-Math.round(start/50)));
      return {frames:decoded.map(frame=>frame.image),interval:50,frameTicks,
        cycleTicks:frameTicks.reduce((sum,ticks)=>sum+ticks,0)};
    }
    const frameCount=Math.ceil(duration/Math.max(75,duration/64));
    const interval=Math.ceil(duration/frameCount);
    let index=0;
    const frames=Array.from({length:frameCount},(_,i)=>{
      while (index+1<decoded.length && decoded[index+1].start<=i*interval) index++;
      return decoded[index].image;
    });
    return {frames,interval};
  }finally{decoder.close();}
}

async function upload(file) {
  if(!file || busy) return;
  const target=mode;
  busy=true;syncButtons();status.textContent='Открываю файл…';
  try{
    if(file.size>32*1024*1024) throw Error('Выбери файл до 32 МБ.');
    const decoded=await decodeFrames(file,target);
    setSource(target,decoded,file.name);
  }catch(error){status.textContent=error.message;}
  finally{busy=false;syncButtons();}
}

function setSource(target,decoded,filename) {
  const project=projects[target];
  project.frames.forEach(frame=>frame.close?.());
  Object.assign(project,{frameTicks:null,cycleTicks:0},decoded,{file:filename,start:performance.now(),images:null});
  if(target==='menu') project.backdrop=menuBackdrop(project.frames[0]);
  if(mode!==target) return;
  $('filename').textContent=filename;
  $('uploadTitle').textContent='Заменить файл';
  const animated=target==='menu' && decoded.frames.length>1;
  if(target==='menu') setMenuPreviewKind(animated);
  status.textContent=target==='menu'?(animated?'Анимация готова к экспорту в ZIP для Animatica.':'Фото готово к экспорту.'):'Текстура собрана из фона и выбранного шаблона.';
  redraw();
  reveal(target==='menu'?$('comparison'):preview);
}

function pngBytes(image) {
  return new Promise((resolve,reject)=>image.toBlob(async blob=>{
    if(blob) resolve(new Uint8Array(await blob.arrayBuffer()));
    else reject(Error('Не удалось создать PNG.'));
  },'image/png'));
}

async function addHiddenInventorySprites(entries,hideRecipeBook,hideArmorSlots) {
  const root='assets/minecraft/textures/gui/sprites';
  if(hideRecipeBook){
    const transparent=await pngBytes(canvas(20,18));
    for(const state of ['button','button_highlighted']){
      entries[`${root}/recipe_book/${state}.png`]=transparent;
    }
  }
  if(hideArmorSlots){
    const transparent=await pngBytes(canvas(16,16));
    for(const slot of ['helmet','chestplate','leggings','boots']){
      entries[`${root}/container/slot/${slot}.png`]=transparent;
    }
  }
}

function download(data,name,type) {
  const url=URL.createObjectURL(new Blob([data],{type}));
  const a=document.createElement('a');
  a.href=url;a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

const crcTable=Uint32Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++) n=n&1 ? 0xedb88320^(n>>>1) : n>>>1;
  return n>>>0;
});
function crc32(data){
  let n=0xffffffff;
  for(const byte of data) n=crcTable[(n^byte)&255]^(n>>>8);
  return (n^0xffffffff)>>>0;
}
function makeZip(entries) {
  const parts=[],directory=[];
  let offset=0,dirSize=0;
  const header=size=>{const bytes=new Uint8Array(size);return [bytes,new DataView(bytes.buffer)];};
  for(const [name,raw] of Object.entries(entries)){
    const data=typeof raw==='string'?enc.encode(raw):raw,key=enc.encode(name),crc=crc32(data);
    const [local,a]=header(30+key.length);
    a.setUint32(0,0x04034b50,true);a.setUint16(4,20,true);a.setUint16(6,0x800,true);
    a.setUint16(12,33,true);a.setUint32(14,crc,true);a.setUint32(18,data.length,true);a.setUint32(22,data.length,true);
    a.setUint16(26,key.length,true);local.set(key,30);
    const [central,b]=header(46+key.length);
    b.setUint32(0,0x02014b50,true);b.setUint16(4,20,true);b.setUint16(6,20,true);b.setUint16(8,0x800,true);
    b.setUint16(14,33,true);b.setUint32(16,crc,true);b.setUint32(20,data.length,true);b.setUint32(24,data.length,true);
    b.setUint16(28,key.length,true);b.setUint32(42,offset,true);central.set(key,46);
    parts.push(local,data);directory.push(central);offset+=local.length+data.length;dirSize+=central.length;
  }
  const [tail,d]=header(22);
  d.setUint32(0,0x06054b50,true);d.setUint16(8,directory.length,true);d.setUint16(10,directory.length,true);
  d.setUint32(12,dirSize,true);d.setUint32(16,offset,true);
  return new Blob([...parts,...directory,tail],{type:'application/zip'});
}

function animationSheet(project, template) {
  const count=project.frames.length, size=512;
  const cols=Math.ceil(Math.sqrt(count)),rows=Math.ceil(count/cols);
  const sheet=canvas(cols*size,rows*size),ctx=context(sheet);
  project.frames.forEach((frame,i)=>ctx.drawImage(inventoryFrame(frame,template,size),(i%cols)*size,Math.floor(i/cols)*size));
  ctx.fillStyle='rgb(71,210,139)';ctx.fillRect(sheet.width-1,sheet.height-1,1,1);
  return {sheet,count,cols,rows,interval:project.interval};
}

function menuTexture(photo) {
  // Extra row identifies this texture without changing any pixel in the photo.
  const texture=canvas(photo.width,photo.height+1),ctx=context(texture);
  ctx.drawImage(photo,0,0);
  ctx.fillStyle='rgb(37,153,224)';
  ctx.fillRect(texture.width-1,texture.height-1,1,1);
  return {texture,width:photo.width,height:photo.height};
}

async function addMenuTextures(entries,photo,project) {
  const count=project.frames.length;
  const first=count>1?menuAnimationFrame(project,0):photo;
  const menu=menuTexture(first);
  const image=await pngBytes(menu.texture);
  const animPath='assets/minecraft/optifine/anim';
  if(count>1){
    const strip=canvas(menu.width,menu.height*count),ctx=context(strip);
    ctx.drawImage(first,0,0);
    for(let i=1;i<count;i++) ctx.drawImage(menuAnimationFrame(project,i),0,i*menu.height);
    entries[animPath+'/packtext_menu.png']=await pngBytes(strip);
  }
  for(let i=0;i<6;i++){
    const path=`${panoramaPath}/panorama_${i}.png`;
    entries[path]=image;
    entries[path+'.mcmeta']='{"texture":{"blur":true}}';
    if(count>1){
      const ticks=Math.max(1,Math.round(project.interval/50));
      let properties=`from=./packtext_menu.png\nto=textures/gui/title/background/panorama_${i}.png\nx=0\ny=0\nw=${menu.width}\nh=${menu.height}\nduration=${ticks}\n`;
      for(let frame=0;frame<count;frame++){
        const duration=project.frameTicks?.[frame] ??
          Math.max(1,Math.round((frame+1)*project.interval/50)-Math.round(frame*project.interval/50));
        if(duration!==ticks) properties+=`duration.${frame}=${duration}\n`;
      }
      entries[`${animPath}/packtext_menu_${i}.properties`]=properties;
    }
  }
  entries[panoramaPath+'/panorama_overlay.png']=await pngBytes(canvas(16,128));
  return {...menu,coverScreen:project.layout==='cover'};
}

function addTextureShader(entries,animation,menu) {
  if(!animation && !menu) return;
  const scene=menu?`
    if (all(equal(dimensions, ivec2(${menu.texture.width}, ${menu.texture.height}))) &&
        distance(marker, vec3(37.0, 153.0, 224.0)) < 0.5) {
        vec2 coords = vec2(gl_FragCoord.x, ScreenSize.y - gl_FragCoord.y) / ScreenSize;
        float aspect = ScreenSize.x / ScreenSize.y;
        vec2 fit = vec2(${menu.coverScreen?'max':'min'}(1.0, (16.0 / 9.0) / aspect), ${menu.coverScreen?'max':'min'}(1.0, aspect / (16.0 / 9.0)));
        vec2 fitted = (coords - 0.5) / fit + 0.5;
        vec2 safeUV = clamp(fitted, 0.0, 1.0);
        float padding = any(notEqual(fitted, safeUV)) ? 0.5 : 1.0;
        // Sample pixel centers and keep filtering clear of the marker row.
        vec2 cell = vec2(${menu.width}.0, ${menu.height}.0);
        uv = (safeUV * (cell - 1.0) + 0.5) / vec2(dimensions);
        fragColor = vec4(texture(Sampler0, uv).rgb * padding, vertexColor.a) * ColorModulator;
        return;
    }`:'';
  const animated=animation?`
    if (all(equal(dimensions, ivec2(${animation.sheet.width}, ${animation.sheet.height}))) &&
        distance(marker, vec3(71.0, 210.0, 139.0)) < 0.5) {
        int frame = int(mod(floor(GameTime * ${(1200000/animation.interval).toFixed(6)}), ${animation.count}.0));
        uv = (uv + vec2(frame % ${animation.cols}, frame / ${animation.cols})) / vec2(${animation.cols}.0, ${animation.rows}.0);
    }`:'';
  const base='assets/minecraft/shaders/core/position_tex_color';
  entries[base+'.fsh']=`#version 150
uniform sampler2D Sampler0;
uniform vec4 ColorModulator;
${animation?'uniform float GameTime;':''}
${menu?'uniform vec2 ScreenSize;':''}
in vec2 texCoord0;
in vec4 vertexColor;
out vec4 fragColor;
void main() {
    vec2 uv = texCoord0;
    ivec2 dimensions = textureSize(Sampler0, 0);
    vec3 marker = texelFetch(Sampler0, max(dimensions - ivec2(1), ivec2(0)), 0).rgb * 255.0;
${scene}
${animated}
    vec4 color = texture(Sampler0, uv) * vertexColor;
    if (color.a == 0.0) discard;
    fragColor = color * ColorModulator;
}`;
  const matrix=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
  entries[base+'.json']=JSON.stringify({
    vertex:'minecraft:core/position_tex_color',fragment:'minecraft:core/position_tex_color',samplers:[{name:'Sampler0'}],
    uniforms:[
      ...['ModelViewMat','ProjMat'].map(name=>({name,type:'matrix4x4',count:16,values:matrix})),
      {name:'ColorModulator',type:'float',count:4,values:[1,1,1,1]},
      ...(animation?[{name:'GameTime',type:'float',count:1,values:[0]}]:[]),
      ...(menu?[{name:'ScreenSize',type:'float',count:2,values:[1,1]}]:[])
    ]
  });
}

async function exportProject(asPack,combined=false){
  if(busy) return;
  const target=mode, project=projects[target], template=overlay;
  const hideRecipeBook=$('hideRecipeBook').checked, hideArmorSlots=$('hideArmorSlots').checked;
  const name=$('packName').value.trim() || 'Packtext';
  const filename=name.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'-').replace(/[. ]+$/,'') || 'Packtext';
  busy=true;syncButtons();
  status.textContent='Готовлю файлы…';
  try{
    await new Promise(resolve=>setTimeout(resolve,25));
    const frame=project.frames[0];
    const result=target==='inventory'?inventoryFrame(frame,template,1024):menuImages(project).enhanced;
    if(!asPack){
      const current=target==='menu' && project.frames.length>1
        ? menuAnimationFrame(project,activeFrame(project,performance.now()))
        : result;
      download(await pngBytes(current),filename+'.png','image/png');
    }
    else{
      const entries={'pack.mcmeta':JSON.stringify({pack:{pack_format:46,description:name}},null,2)};
      let animation,menu;
      if(target==='inventory' || combined){
        const inventory=projects.inventory;
        if(inventory.frames.length>1) animation=animationSheet(inventory,template);
        const texture=animation?.sheet || inventoryFrame(inventory.frames[0],template,1024);
        entries[containerPath]=await pngBytes(texture);
        await addHiddenInventorySprites(entries,hideRecipeBook,hideArmorSlots);
      }
      if(target==='menu' || combined){
        menu=await addMenuTextures(entries,target==='menu' ? result : menuImages(projects.menu).enhanced,projects.menu);
      }
      addTextureShader(entries,animation,menu);
      download(makeZip(entries),filename+'.zip','application/zip');
      $('installHelp').open=true;
    }
    status.textContent=asPack?'ZIP готов. Ниже подсказка по установке.':'PNG готов.';
  }catch(error){status.textContent=error.message;}
  finally{busy=false;syncButtons();}
}

$('inventoryTab').onclick=()=>showMode('inventory');
$('menuTab').onclick=()=>showMode('menu');
$('installJump').onclick=()=>$('installHelp').open=true;
$('menuFit').onchange=event=>{
  projects.menu.layout=event.target.value;
  projects.menu.images=null;
  redraw();
};
$('file').onchange=event=>upload(event.target.files[0]);
$('drop').ondragover=event=>{event.preventDefault();$('drop').classList.add('drag');};
$('drop').ondragleave=()=>$('drop').classList.remove('drag');
$('drop').ondrop=event=>{event.preventDefault();$('drop').classList.remove('drag');upload(event.dataTransfer.files[0]);};
$('split').oninput=event=>$('comparison').style.setProperty('--split',event.target.value+'%');
$('compareToggle').onclick=()=>showComparison(!$('comparison').classList.contains('show-split'));
$('png').onclick=()=>exportProject(false);
$('zip').onclick=()=>exportProject(true);
$('combined').onclick=()=>exportProject(true,true);
buildTemplateList();
showMode('inventory');
chooseTemplate(0);
let previousFrame=-1,previousProject;
function playback(time){
  const project=projects[mode];
  if(project.frames.length>1){
    const frame=activeFrame(project,time);
    if(frame!==previousFrame || project!==previousProject){
      previousFrame=frame;
      previousProject=project;
      redraw(time);
    }
  }
  requestAnimationFrame(playback);
}
requestAnimationFrame(playback);
