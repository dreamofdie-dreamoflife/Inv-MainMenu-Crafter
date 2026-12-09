'use strict';
const $ = id => document.getElementById(id);
const preview = $('preview');
const stage = $('stage');
const status = $('status');
const enc = new TextEncoder();
const containerPath = 'assets/minecraft/textures/gui/container/inventory.png';
const panoramaPath = 'assets/minecraft/textures/gui/title/background';
const templates = ['default','1','2','3','4','5','6','7','8','extra-default','extra-1','extra-2','extra-3','extra-4','extra-11','extra-22','extra-33','extra-44'];
const projects = { inventory: {name:'Packtext',frames:[]}, menu: {name:'Packtext Main Menu',frames:[],x:50,y:50} };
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
  const units=Math.max(1,Math.min(128,Math.floor(Math.min(imageWidth(frame)/16,imageHeight(frame)/9))));
  return [units*16,units*9];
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
  const key=project.x+':'+project.y;
  if(project.images?.key===key) return project.images;
  const [width,height]=photoDimensions(frame);
  const original=canvas(width,height), enhanced=canvas(width*2,height*2);
  cover(context(original),frame,width,height,project.x/100,project.y/100);
  const ctx=context(enhanced);
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(original,0,0,enhanced.width,enhanced.height);
  sharpen(enhanced);
  return project.images={key,original,enhanced};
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
    const active=frames.length ? frames[Math.max(0,Math.floor((time-project.start)/project.interval))%frames.length] : null;
    const result=inventoryFrame(active,overlay,512);
    if(preview.width!==352 || preview.height!==332) {preview.width=352;preview.height=332;}
    context(preview).drawImage(result,0,0,352,332,0,0,352,332);
    $('size').textContent=frames.length>1 ? `GIF · ${frames.length} кадров` : '176 × 166 · GUI';
    return;
  }
  $('comparison').hidden=!frames.length;
  $('menuEmpty').hidden=Boolean(frames.length);
  if(frames.length) {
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
  $('framing').hidden=inventory;
  stage.classList.toggle('inventory',inventory);
  $('comparison').hidden=true;
  $('menuEmpty').hidden=true;
  $('title').textContent=inventory?'Инвентарь':'Main Menu';
  $('intro').textContent=inventory?'Выбери шаблон слотов и загрузи фото или GIF. Редактор сразу соберёт текстуру.':'Загрузи фото, сравни результат при 200% и скачай панораму для Minecraft.';
  $('format').innerHTML=inventory?'176 × 166 <span>область GUI</span>':'16:9 · 200% <span>формат фото</span>';
  $('previewTitle').textContent=inventory?'Готовая текстура':'До и после';
  $('uploadTitle').textContent=inventory?'Загрузить фото или GIF':'Загрузить фотографию';
  $('filename').textContent=project.file || 'или перетащи файл сюда';
  $('png').textContent=inventory?'Скачать PNG':'Скачать фото 200%';
  $('packName').value=project.name;
  $('file').value='';
  status.textContent='';
  syncButtons();
  redraw();
  reveal($('heading'));
  reveal(stage);
}

async function decodeFrames(file, allowAnimation) {
  const isGif=file.type==='image/gif' || /\.gif$/i.test(file.name);
  if(!isGif || !allowAnimation) return {frames:[await createImageBitmap(file)],interval:100};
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
        const scaled=canvas(352,332);
        cover(context(scaled),image,352,332);
        decoded.push({image:scaled,start:duration});
        duration+=Math.max(20,(image.duration || 100000)/1000);
      }finally{image.close();}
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
    const project=projects[target];
    const decoded=await decodeFrames(file,target==='inventory');
    project.frames.forEach(frame=>frame.close?.());
    Object.assign(project,decoded,{file:file.name,start:performance.now(),images:null});
    if(mode===target){
      $('filename').textContent=file.name;
      status.textContent=target==='menu'?'Фото готово. Потяни разделитель, чтобы сравнить.':'Текстура собрана из фона и выбранного шаблона.';
      redraw();
      reveal(target==='menu'?$('comparison'):preview);
    }
  }catch(error){status.textContent=error.message;}
  finally{busy=false;syncButtons();}
}

function pngBytes(image) {
  return new Promise((resolve,reject)=>image.toBlob(async blob=>{
    if(blob) resolve(new Uint8Array(await blob.arrayBuffer()));
    else reject(Error('Не удалось создать PNG.'));
  },'image/png'));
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

function animationFiles(entries, project, template) {
  const count=project.frames.length, size=512;
  const cols=Math.ceil(Math.sqrt(count)),rows=Math.ceil(count/cols);
  const sheet=canvas(cols*size,rows*size),ctx=context(sheet);
  project.frames.forEach((frame,i)=>ctx.drawImage(inventoryFrame(frame,template,size),(i%cols)*size,Math.floor(i/cols)*size));
  ctx.fillStyle='rgb(71,210,139)';ctx.fillRect(sheet.width-1,sheet.height-1,1,1);
  const base='assets/minecraft/shaders/core/position_tex_color';
  entries[base+'.fsh']=`#version 150
uniform sampler2D Sampler0;
uniform vec4 ColorModulator;
uniform float GameTime;
in vec2 texCoord0;
in vec4 vertexColor;
out vec4 fragColor;
void main() {
    vec2 uv = texCoord0;
    ivec2 dimensions = textureSize(Sampler0, 0);
    if (all(equal(dimensions, ivec2(${sheet.width}, ${sheet.height})))) {
        vec3 marker = texelFetch(Sampler0, dimensions - ivec2(1), 0).rgb;
        if (distance(marker * 255.0, vec3(71.0, 210.0, 139.0)) < 0.5) {
            int frame = int(mod(floor(GameTime * ${(1200000/project.interval).toFixed(6)}), ${count}.0));
            uv = (uv + vec2(frame % ${cols}, frame / ${cols})) / vec2(${cols}.0, ${rows}.0);
        }
    }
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
      {name:'GameTime',type:'float',count:1,values:[0]}
    ]
  });
  return sheet;
}

function cubeFaces(photo){
  const size=Math.min(1024,Math.max(128,Math.floor(photo.width/2)));
  const pixels=context(photo).getImageData(0,0,photo.width,photo.height).data;
  const directions=[(u,v)=>[u,-v,1],(u,v)=>[1,-v,-u],(u,v)=>[-u,-v,-1],(u,v)=>[-1,-v,u],(u,v)=>[u,1,v],(u,v)=>[u,-1,-v]];
  return directions.map(direction=>{
    const face=canvas(size,size),ctx=context(face),data=ctx.createImageData(size,size);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const d=direction(2*(x+.5)/size-1,2*(y+.5)/size-1);
      const longitude=Math.atan2(d[0],d[2]),latitude=Math.atan2(d[1],Math.hypot(d[0],d[2]));
      const repeat=(longitude/Math.PI+.5+2)%2;
      const u=1-Math.abs(1-repeat),v=.5-latitude/Math.PI;
      const sx=Math.min(photo.width-1,Math.floor(u*photo.width));
      const sy=Math.min(photo.height-1,Math.floor(v*photo.height));
      const src=(sy*photo.width+sx)*4,dst=(y*size+x)*4;
      data.data[dst]=pixels[src];data.data[dst+1]=pixels[src+1];data.data[dst+2]=pixels[src+2];data.data[dst+3]=255;
    }
    ctx.putImageData(data,0,0);
    return face;
  });
}

async function exportProject(asPack,combined=false){
  if(busy) return;
  const target=mode, project=projects[target], template=overlay;
  const name=$('packName').value.trim() || 'Packtext';
  const filename=name.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'-').replace(/[. ]+$/,'') || 'Packtext';
  busy=true;syncButtons();
  status.textContent='Готовлю файлы…';
  try{
    await new Promise(resolve=>setTimeout(resolve,25));
    const frame=project.frames[0];
    const result=target==='inventory'?inventoryFrame(frame,template,1024):menuImages(project).enhanced;
    if(!asPack){download(await pngBytes(result),filename+'.png','image/png');}
    else{
      const entries={'pack.mcmeta':JSON.stringify({pack:{pack_format:46,description:name}},null,2)};
      if(target==='inventory' || combined){
        const inventory=projects.inventory;
        const texture=inventory.frames.length>1 ? animationFiles(entries,inventory,template)
          : inventoryFrame(inventory.frames[0],template,1024);
        entries[containerPath]=await pngBytes(texture);
      }
      if(target==='menu' || combined){
        const menu=projects.menu;
        const faces=cubeFaces(target==='menu' ? result : menuImages(menu).enhanced);
        await Promise.all(faces.map(async(face,i)=>{entries[`${panoramaPath}/panorama_${i}.png`]=await pngBytes(face);}));
      }
      download(makeZip(entries),filename+'.zip','application/zip');
    }
    status.textContent='Файл готов.';
  }catch(error){status.textContent=error.message;}
  finally{busy=false;syncButtons();}
}

$('inventoryTab').onclick=()=>showMode('inventory');
$('menuTab').onclick=()=>showMode('menu');
$('file').onchange=event=>upload(event.target.files[0]);
$('drop').ondragover=event=>{event.preventDefault();$('drop').classList.add('drag');};
$('drop').ondragleave=()=>$('drop').classList.remove('drag');
$('drop').ondrop=event=>{event.preventDefault();$('drop').classList.remove('drag');upload(event.dataTransfer.files[0]);};
let framingFrame;
function changeCrop(axis,value) {
  projects.menu[axis]=Number(value);
  cancelAnimationFrame(framingFrame);
  framingFrame=requestAnimationFrame(()=>{if(mode==='menu') redraw();});
}
$('offsetX').oninput=event=>changeCrop('x',event.target.value);
$('offsetY').oninput=event=>changeCrop('y',event.target.value);
$('split').oninput=event=>$('comparison').style.setProperty('--split',event.target.value+'%');
$('png').onclick=()=>exportProject(false);
$('zip').onclick=()=>exportProject(true);
$('combined').onclick=()=>exportProject(true,true);
buildTemplateList();
showMode('inventory');
chooseTemplate(0);
let previousFrame=-1;
function playback(time){
  const project=projects.inventory;
  if(mode==='inventory' && project.frames.length>1){
    const frame=Math.floor((time-project.start)/project.interval);
    if(frame!==previousFrame){previousFrame=frame;redraw(time);}
  }
  requestAnimationFrame(playback);
}
requestAnimationFrame(playback);
