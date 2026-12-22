import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {Readable,Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {DEFAULT,validateSnapshot} from './model.mjs';
import {getGridFSBucket,getMongo} from './mongodb.mjs';
import {deleteR2Object,getR2Object,putR2Object,r2PublicUrl} from './r2.mjs';

const stateVersions=new WeakMap();
const mediaIdPattern=/^[a-f0-9-]{36}\.(png|jpg|webp|gif|avif|mp4|webm|mov)$/;

function useMongoStorage(){
 const override=process.env.CMS_STORAGE_PROVIDER;
 if(override&&override!=='local'&&override!=='mongodb')throw Error('CMS_STORAGE_PROVIDER must be "local" or "mongodb".');
 if(process.env.VERCEL==='1'&&process.env.VERCEL_ENV!=='development')return true;
 return override==='mongodb';
}

function mediaStorageProvider(){
 const configured=process.env.CMS_MEDIA_STORAGE_PROVIDER;
 if(configured&&!['local','mongodb','r2'].includes(configured))throw Error('CMS_MEDIA_STORAGE_PROVIDER must be "local", "mongodb" or "r2".');
 return configured||(useMongoStorage()?'mongodb':'local');
}

function storedMediaProvider(item){
 return item.storageProvider||(useMongoStorage()?'mongodb':'local');
}

function localRoot(){
 if(useMongoStorage())throw Error('Local persistent storage is disabled for this deployment.');
 return path.resolve(process.env.CMS_DATA_DIR||'.cms-data');
}

function localPath(name){return path.join(localRoot(),name);}

function atomic(filename,data){
 fs.mkdirSync(path.dirname(filename),{recursive:true,mode:0o700});
 const tmp=filename+'.'+randomUUID()+'.tmp';
 try{fs.writeFileSync(tmp,data,{mode:0o600});fs.renameSync(tmp,filename);}
 finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
}

function readLocalJson(name,fallback){
 try{return JSON.parse(fs.readFileSync(localPath(name),'utf8'));}
 catch(error){if(error.code==='ENOENT')return fallback;throw error;}
}

function writeLocalJson(name,value){
 atomic(localPath(name),JSON.stringify(value));
}

function conflict(){
 const error=Error('Another edit was saved. Reload the CMS and try again.');
 error.status=409;
 return error;
}

function reportMongoError(operation,error){
 console.error(`[CMS storage] MongoDB ${operation} failed`,{
  name:error?.name||'UnknownError',
  code:error?.code
 });
 if(error?.status)return error;
 if(/MONGODB_URI/.test(String(error?.message||''))){const configError=Error(error.message);configError.status=503;return configError;}
 const wrapped=Error('MongoDB storage operation failed. Check Atlas connection and permissions.');
 wrapped.status=503;
 return wrapped;
}

async function getRecord(name,fallback){
 if(!useMongoStorage())return {value:readLocalJson(name,fallback),version:0};
 try{
  const collection=(await getMongo()).collection('neksoft_cms_records');
  let record=await collection.findOne({_id:name});
  if(!record){
   try{
    await collection.updateOne(
     {_id:name},
     {$setOnInsert:{value:fallback,version:0}},
     {upsert:true}
    );
   }catch(error){if(error?.code!==11000)throw error;}
   record=await collection.findOne({_id:name});
  }
  if(!record)throw Error('CMS record was not initialized.');
  return {value:record.value,version:record.version||0};
 }catch(error){throw reportMongoError(`read ${name}`,error);}
}

async function setRecord(name,value,version){
 if(!useMongoStorage()){
  writeLocalJson(name,value);
  return version+1;
 }
 try{
  const collection=(await getMongo()).collection('neksoft_cms_records');
  const result=await collection.updateOne(
   {_id:name,version},
   {$set:{value,version:version+1}}
  );
  if(result.matchedCount!==1)throw conflict();
  return version+1;
 }catch(error){throw reportMongoError(`write ${name}`,error);}
}

async function updateRecord(name,fallback,update){
 for(let attempt=0;attempt<5;attempt++){
  const current=await getRecord(name,fallback);
  const next=update(current.value);
  try{
   await setRecord(name,next,current.version);
   return next;
  }catch(error){
   if(error.status!==409||attempt===4)throw error;
  }
 }
 throw conflict();
}

function initialState(){
 const content=validateSnapshot(DEFAULT);
 return {revision:0,draft:content,live:content,history:[],publishedAt:null};
}

function replaceMockWithImage(node, href, src, alt){
 if(!Array.isArray(node)) return false;
 let changed=false;
 const walk=(n)=>{
  if(!Array.isArray(n)||n.length!==3) return;
  const [tag,attrs,children]=n;
  if(tag==='a' && attrs && attrs.href===href && Array.isArray(children)){
   for(const child of children){
    if(Array.isArray(child) && child[0]==='div' && child[1] && String(child[1].class||'').includes('projectvisual')){
     const grand = child[2];
     if(Array.isArray(grand)){
      const mockIdx = grand.findIndex(g=>Array.isArray(g) && g[0]==='div' && g[1] && String(g[1].class||'').includes('mock'));
      if(mockIdx>=0){
       grand[mockIdx]=['img',{alt,class:'actualscreen',decoding:'async',height:'966',loading:'lazy',src,width:'1712'},[]];
       changed=true;
      }
     }
    }
    walk(child);
   }
   return;
  }
  if(Array.isArray(children)) for(const c of children) walk(c);
 };
 walk(node);
 return changed;
}

function migrateProductCards(state){
 const targets=[
  {href:'/portfolio/van-waala/', src:'/images/visual-b3651098710e.webp', alt:'Van Waala product showcase'},
  {href:'/portfolio/chattrik/', src:'/images/visual-a8aa37f6ed2c.webp', alt:'Chattrik product showcase'}
 ];
 let changed=false;
 for(const snap of [state?.draft, state?.live]){
  const page=snap?.pages?.['/products/'];
  if(!page?.sections) continue;
  for(const section of page.sections){
   for(const t of targets){
    if(replaceMockWithImage(section.node, t.href, t.src, t.alt)) changed=true;
   }
  }
 }
 return changed;
}

function ensureFounderNav(node){
 if(!Array.isArray(node)||node.length!==3) return false;
 const [tag,attrs,children]=node;
 if(tag==='nav' && Array.isArray(children)){
  const hasFounder=children.some(c=>Array.isArray(c)&&c[0]==='a'&&c[1]?.href==='/about-us/founder/');
  const aboutIdx=children.findIndex(c=>Array.isArray(c)&&c[0]==='a'&&c[1]?.href==='/about-us/');
  if(!hasFounder && aboutIdx>=0){ children.splice(aboutIdx+1,0,['a',{href:'/about-us/founder/'},['Founder']]); return true; }
 }
 let changed=false;
 if(Array.isArray(children)) for(const c of children) changed=ensureFounderNav(c)||changed;
 return changed;
}

function ensureBlogNavigation(node){
 if(!Array.isArray(node)||node.length!==3) return false;
 const [tag,attrs,children]=node;
 if(tag==='a'&&attrs?.href==='/insights/'&&Array.isArray(children)){
  attrs.href='/blog/';
  for(let i=0;i<children.length;i++)if(children[i]==='Insights')children[i]='Blog';
  return true;
 }
 let changed=false;
 if(Array.isArray(children))for(const child of children)changed=ensureBlogNavigation(child)||changed;
 return changed;
}

function ensureWhatsAppNavCta(node){
 if(!Array.isArray(node)||node.length!==3)return false;
 const [tag,attrs,children]=node;
 if(tag==='a'&&String(attrs?.class||'').split(/\s+/).includes('navcta')){
  const href=String(attrs.href||'');
  if(/^\/contact-us\/?$/i.test(href)||/^https:\/\/neksoft\.com\/contact-us\/?$/i.test(href)){
   attrs.href='https://wa.me/923452396338';
   attrs.target='_blank';
   attrs.rel='noopener noreferrer';
   return true;
  }
  return false;
 }
 let changed=false;
 if(Array.isArray(children))for(const child of children)changed=ensureWhatsAppNavCta(child)||changed;
 return changed;
}

function hasClass(node,name){
 return Array.isArray(node)&&String(node[1]?.class||'').split(/\s+/).includes(name);
}

function findClassNode(node,name){
 if(hasClass(node,name))return node;
 if(!Array.isArray(node)||!Array.isArray(node[2]))return null;
 for(const child of node[2]){const found=findClassNode(child,name);if(found)return found;}
 return null;
}

function ensureFounderHeroGroups(node){
 if(!Array.isArray(node)||node.length!==3)return false;
 const [tag,,children]=node;
 if(tag==='section'&&hasClass(node,'founder-hero')&&Array.isArray(children)){
  const copy=findClassNode(node,'hero-copy');
  const artIndex=children.findIndex(child=>hasClass(child,'hero-art'));
  if(!copy||!Array.isArray(copy[2]))return false;
  let changed=false;
  let art=null;
  if(artIndex>=0){[art]=children.splice(artIndex,1);changed=true;}
  const copyChildren=copy[2];
  let imageGroup=copyChildren.find(child=>hasClass(child,'hero-image'))||null;
  let contentGroup=copyChildren.find(child=>hasClass(child,'hero-content'))||null;
  let portrait=imageGroup?findClassNode(imageGroup,'hero-portrait'):null;
  if(!portrait)portrait=copyChildren.find(child=>hasClass(child,'hero-portrait'))||findClassNode(art,'hero-portrait');
  if(imageGroup&&portrait&&!findClassNode(imageGroup,'hero-portrait')){
   imageGroup[2].push(portrait);
   changed=true;
  }
  if(!imageGroup&&portrait){
   const portraitIndex=copyChildren.indexOf(portrait);
   if(portraitIndex>=0)copyChildren.splice(portraitIndex,1);
   imageGroup=['div',{class:'hero-image'},[portrait]];
   changed=true;
  }
  const textNodes=copyChildren.filter(child=>child!==imageGroup&&child!==contentGroup&&!hasClass(child,'hero-portrait'));
  if(!contentGroup){contentGroup=['div',{class:'hero-content'},textNodes];changed=true;}
  else if(textNodes.length){contentGroup[2].push(...textNodes);changed=true;}
  const nextChildren=[...(imageGroup?[imageGroup]:[]),contentGroup];
  if(copyChildren.length!==nextChildren.length||nextChildren.some((child,index)=>copyChildren[index]!==child))changed=true;
  copy[2]=nextChildren;
  return changed;
 }
 let changed=false;
 if(Array.isArray(children))for(const child of children)changed=ensureFounderHeroGroups(child)||changed;
 return changed;
}

function ensureFounderHeroContainer(node){
 if(!Array.isArray(node)||node.length!==3) return false;
 const [tag,attrs,children]=node;
 let changed=false;
 if(tag==='div'&&hasClass(node,'founder-hero-wrap')&&Array.isArray(children)){
  if(hasClass(node,'wrap')){
   attrs.class=String(attrs.class).split(/\s+/).filter(name=>name&&name!=='wrap').join(' ');
   changed=true;
  }
  const copyIndex=children.findIndex(child=>Array.isArray(child)&&child[0]==='div'&&String(child[1]?.class||'').split(/\s+/).includes('hero-copy'));
  if(copyIndex>=0){
   const [copy]=children.splice(copyIndex,1);
   children.splice(copyIndex,0,['div',{class:'container'},[copy]]);
   return true;
  }
  const wrapper=children.find(child=>hasClass(child,'wrap')||hasClass(child,'container'));
  if(wrapper&&Array.isArray(wrapper[2])&&wrapper[2].some(child=>Array.isArray(child)&&child[0]==='div'&&String(child[1]?.class||'').split(/\s+/).includes('hero-copy'))){
   const classNames=String(wrapper[1]?.class||'').split(/\s+/).filter(name=>name&&name!=='wrap');
   if(!classNames.includes('container'))classNames.push('container');
   const nextClass=classNames.join(' ');
   if(wrapper[1].class!==nextClass){wrapper[1].class=nextClass;changed=true;}
   return changed;
  }
 }
 if(Array.isArray(children))for(const child of children)changed=ensureFounderHeroContainer(child)||changed;
 return changed;
}

function migrateSeedPages(state){
 let changed=false;
 for(const snap of [state?.draft, state?.live]){
  if(!snap?.pages) continue;
  for(const [path,page] of Object.entries(DEFAULT.pages)){
   if(!Object.hasOwn(snap.pages,path)){ snap.pages[path]=page; changed=true; }
  }
  for(const [from,to] of Object.entries(DEFAULT.redirects||{})){
   if(!snap.redirects) snap.redirects={};
   if(!Object.hasOwn(snap.redirects,from) && !Object.hasOwn(snap.pages,from)){ snap.redirects[from]=to; changed=true; }
  }
  if(snap.settings?.header && ensureFounderNav(snap.settings.header)) changed=true;
  if(snap.settings?.header && ensureBlogNavigation(snap.settings.header)) changed=true;
  if(snap.settings?.footer && ensureBlogNavigation(snap.settings.footer)) changed=true;
  if(snap.settings?.header && ensureWhatsAppNavCta(snap.settings.header)) changed=true;
  const founder=snap.pages['/about-us/founder/'];
  if(founder?.sections)for(const section of founder.sections){
   changed=ensureFounderHeroGroups(section.node)||changed;
   changed=ensureFounderHeroContainer(section.node)||changed;
  }
 }
 return changed;
}

export async function load(){
 const record=await getRecord('content.json',initialState());
 const state=record.value;
 if(!state||!state.draft||!state.live)throw Error('CMS content record is invalid.');
 stateVersions.set(state,record.version);
 const productCardsChanged=migrateProductCards(state);
 const seedPagesChanged=migrateSeedPages(state);
 const changed=productCardsChanged||seedPagesChanged;
 if(changed){
  try{ await saveState(state); }catch(e){ if(e?.status!==409) console.error('[CMS migration] could not persist seed migration', e?.message||e); }
 }
 return state;
}

async function saveState(state){
 const version=stateVersions.get(state);
 if(version===undefined)throw Error('CMS state version is missing; reload before saving.');
 const nextVersion=await setRecord('content.json',state,version);
 stateVersions.set(state,nextVersion);
}

function check(state,revision){
 if(state.revision!==revision){
  const error=Error('Another edit was saved. Reload before saving again.');
  error.status=409;
  throw error;
 }
}

export async function saveDraft(snapshot,revision){
 const state=await load();
 check(state,revision);
 state.draft=validateSnapshot(snapshot);
 state.revision++;
 await saveState(state);
 return state;
}

export async function publish(revision){
 const state=await load();
 check(state,revision);
 await validatePublication(state.draft,{repair:true});
 state.history=[{id:randomUUID(),at:state.publishedAt||'Original approved design',snapshot:state.live},...state.history].slice(0,10);
 state.live=validateSnapshot(state.draft);
 state.publishedAt=new Date().toISOString();
 state.revision++;
 await saveState(state);
 return state;
}

export async function restore(id,revision){
 const state=await load();
 check(state,revision);
 const version=id==='approved'?DEFAULT:state.history.find(item=>item.id===id)?.snapshot;
 if(!version)throw Error('Revision not found');
 state.draft=validateSnapshot(version);
 state.revision++;
 await saveState(state);
 return state;
}

export async function resetPage(pagePath,revision){
 const state=await load();
 check(state,revision);
 if(!Object.hasOwn(DEFAULT.pages,pagePath)||!Object.hasOwn(state.draft.pages,pagePath))throw Error('No original approved page at this URL');
 state.draft.pages[pagePath]=validateSnapshot(DEFAULT).pages[pagePath];
 state.revision++;
 await saveState(state);
 return state;
}

export async function summary(state){
 state=state||await load();
 return {
  originalPaths:Object.keys(DEFAULT.pages),
  draft:state.draft,
  revision:state.revision,
  publishedAt:state.publishedAt,
  history:state.history.map(({id,at})=>({id,at})),
  hasUnpublished:JSON.stringify(state.live)!==JSON.stringify(state.draft)
 };
}

async function mediaItems(){
 const items=(await getRecord('media.json',[])).value;
 if(!Array.isArray(items))throw Error('CMS media index is invalid.');
 return items;
}

function publicMediaItem(item){
 const {storageProvider,...publicItem}=item;
 return publicItem;
}

export async function listMedia(){return (await mediaItems()).map(publicMediaItem);}

export function uploadMaxImageBytes(){
 const configured=process.env.UPLOAD_MAX_IMAGE_BYTES;
 if(!configured)return 10*1024*1024;
 const value=Number(configured);
 if(!Number.isSafeInteger(value)||value<1||value>100*1024*1024)throw Error('UPLOAD_MAX_IMAGE_BYTES must be between 1 and 104857600');
 return value;
}

export function uploadMaxVideoBytes(){
 const configured=process.env.UPLOAD_MAX_VIDEO_BYTES;
 if(!configured)return 100*1024*1024;
 const value=Number(configured);
 if(!Number.isSafeInteger(value)||value<1||value>500*1024*1024)throw Error('UPLOAD_MAX_VIDEO_BYTES must be between 1 and 524288000');
 return value;
}

function mediaType(header){
 if(header.length>=8&&header.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return {ext:'png',type:'image/png',kind:'image'};
 if(header.length>=3&&header[0]===255&&header[1]===216&&header[2]===255)return {ext:'jpg',type:'image/jpeg',kind:'image'};
 if(header.length>=12&&header.subarray(0,4).toString()==='RIFF'&&header.subarray(8,12).toString()==='WEBP')return {ext:'webp',type:'image/webp',kind:'image'};
 if(header.length>=6&&/^GIF8[79]a$/.test(header.subarray(0,6).toString()))return {ext:'gif',type:'image/gif',kind:'image'};
 const ftyp=header.length>=12&&header.subarray(4,8).toString()==='ftyp';
 const brand=ftyp?header.subarray(8,12).toString():'';
 if(ftyp&&['avif','avis'].includes(brand))return {ext:'avif',type:'image/avif',kind:'image'};
 if(ftyp&&brand==='qt  ')return {ext:'mov',type:'video/quicktime',kind:'video'};
 if(header.length>=8&&header.subarray(4,8).toString()==='moov')return {ext:'mov',type:'video/quicktime',kind:'video'};
 if(ftyp)return {ext:'mp4',type:'video/mp4',kind:'video'};
 if(header.length>=4&&header.readUInt32BE(0)===0x1A45DFA3&&header.includes(Buffer.from('webm')))return {ext:'webm',type:'video/webm',kind:'video'};
 const error=Error('Unsupported file format. Use PNG, JPEG, WebP, GIF, AVIF, MP4, WebM or MOV.');
 error.status=415;
 throw error;
}

async function prepareMediaStream(source,maxBytes){
 if(!source)throw Error('Missing upload body.');
 const input=Buffer.isBuffer(source)?Readable.from([source]):source instanceof Readable?source:Readable.fromWeb(source);
 const iterator=input[Symbol.asyncIterator]();
 const firstChunks=[];
 const headerParts=[];
 let headerLength=0;
 let firstChunk;
 while(headerLength<32){
  const next=await iterator.next();
  if(next.done)break;
  firstChunk=next.value;
  const chunk=Buffer.isBuffer(firstChunk)?firstChunk:Buffer.from(firstChunk);
  firstChunks.push(chunk);
  const take=chunk.subarray(0,32-headerLength);
  headerParts.push(take);
  headerLength+=take.length;
 }
 if(!firstChunk)throw Object.assign(Error('Upload is empty.'),{status:400});
 const header=Buffer.concat(headerParts,headerLength);
 const details=mediaType(header);
 const limit=maxBytes??(details.kind==='video'?uploadMaxVideoBytes():uploadMaxImageBytes());
 let size=0;
 const meter=new Transform({
  transform(chunk,_encoding,callback){
   size+=chunk.length;
   if(size>limit){const error=Error(`${details.kind==='video'?'Video':'Image'} exceeds the ${Math.ceil(limit/1024/1024)} MB upload limit.`);error.status=413;callback(error);return;}
   meter.size=size;
   callback(null,chunk);
  }
 });
 meter.size=0;
 async function* replay(){
  for(const chunk of firstChunks)yield chunk;
  while(true){
   const next=await iterator.next();
   if(next.done)break;
   yield next.value;
  }
 }
 return {source:Readable.from(replay()),meter,details};
}

function checkMediaLimit(items,size){
 if(items.length>=1000||items.reduce((sum,item)=>sum+(item.size||0),0)+size>1024*1024*1024)throw Error('Media library limit reached.');
}

function mediaName(name){return String(name||'Image').replace(/[\\/]/g,'').slice(0,150);}
const mediaFilename=id=>'media/'+id;

async function saveLocalMedia(source,name,maxBytes){
 const {source:input,meter,details}=await prepareMediaStream(source,maxBytes);
 const id=randomUUID()+'.'+details.ext;
 const filename=path.join(localRoot(),'media',id);
 await fs.promises.mkdir(path.dirname(filename),{recursive:true,mode:0o700});
 try{
  await pipeline(input,meter,fs.createWriteStream(filename,{flags:'wx',mode:0o600}));
  const size=meter.size;
  const item={id,name:mediaName(name),url:'/media/'+id,type:details.type,size,at:new Date().toISOString()};
  await updateRecord('media.json',[],items=>{checkMediaLimit(items,size);return [item,...items];});
  return item;
 }catch(error){
  await fs.promises.rm(filename,{force:true});
  throw error;
 }
}

async function saveGridFSFile(source,name,maxBytes){
 const {source:input,meter,details}=await prepareMediaStream(source,maxBytes);
 const id=randomUUID()+'.'+details.ext;
 const bucket=await getGridFSBucket();
 let upload;
 try{
  upload=bucket.openUploadStream(mediaFilename(id),{
   contentType:details.type,
   metadata:{originalName:mediaName(name),contentType:details.type}
  });
  await pipeline(input,meter,upload);
  const size=meter.size;
  const item={id,name:mediaName(name),url:'/media/'+id,type:details.type,size,at:new Date().toISOString()};
  await updateRecord('media.json',[],items=>{checkMediaLimit(items,size);return [item,...items];});
  return item;
 }catch(error){
  if(upload){
   try{
    if(typeof upload.abort==='function')await upload.abort();
    else if(upload.id)await bucket.delete(upload.id);
   }catch(cleanupError){console.error('[CMS storage] Unable to clean up failed GridFS upload',{name:cleanupError?.name||'UnknownError'});}
  }
  throw error;
 }
}

async function saveR2Media(source,name,maxBytes){
 const {source:input,meter,details}=await prepareMediaStream(source,maxBytes);
 const id=randomUUID()+'.'+details.ext;
 const key=mediaFilename(id);
 const url=r2PublicUrl(key)||'/media/'+id;
 try{
  await putR2Object(key,input,details.type,meter);
 }catch(error){throw reportR2Error('upload',error);}
 const size=meter.size;
 const item={id,name:mediaName(name),url,type:details.type,size,at:new Date().toISOString(),storageProvider:'r2'};
 try{
  await updateRecord('media.json',[],items=>{checkMediaLimit(items,size);return [item,...items];});
 }catch(error){
  try{await deleteR2Object(key);}
  catch(cleanupError){console.error('[CMS storage] Unable to clean up failed R2 upload',{name:cleanupError?.name||'UnknownError',code:cleanupError?.Code||cleanupError?.code});}
  throw error;
 }
 return publicMediaItem(item);
}

function reportR2Error(operation,error){
 console.error(`[CMS storage] Cloudflare R2 ${operation} failed`,{
  name:error?.name||'UnknownError',
  code:error?.Code||error?.code,
  statusCode:error?.$metadata?.httpStatusCode
 });
 if(error?.status)return error;
 const wrapped=Error('Cloudflare R2 storage operation failed. Check R2 credentials, bucket and account configuration.');
 wrapped.status=503;
 return wrapped;
}

export async function saveMedia(source,name,maxBytes){
 const provider=mediaStorageProvider();
 if(provider==='r2')return saveR2Media(source,name,maxBytes);
 if(provider==='mongodb')return saveGridFSFile(source,name,maxBytes);
 return saveLocalMedia(source,name,maxBytes);
}

async function findGridFSFile(bucket,id){
 return bucket.find({filename:mediaFilename(id)}).sort({uploadDate:-1}).limit(1).next();
}

export async function openMedia(id){
 if(!mediaIdPattern.test(id))return null;
 const item=(await mediaItems()).find(media=>media.id===id);
 if(!item)return null;
 const provider=storedMediaProvider(item);
 if(provider==='r2'){
  try{
   const object=await getR2Object(mediaFilename(id));
   return object?{stream:object.stream,type:object.type||item.type}:null;
  }catch(error){throw reportR2Error('download',error);}
 }
 if(provider==='mongodb'){
  const bucket=await getGridFSBucket();
  try{
   const file=await findGridFSFile(bucket,id);
   if(!file)return null;
   return {stream:bucket.openDownloadStream(file._id),type:file.metadata?.contentType||item.type};
  }catch(error){throw reportMongoError('GridFS download',error);}
 }
 const filename=path.join(localRoot(),'media',id);
 try{await fs.promises.access(filename);return {stream:fs.createReadStream(filename),type:item.type};}
 catch(error){if(error.code==='ENOENT')return null;throw error;}
}

function nodeStreamToWeb(stream){
 return Readable.toWeb(stream);
}

function mediaReferences(snapshot,label,url){
 if(!snapshot)return [];
 const references=[];
 const settings=snapshot.settings||{};
 for(const [key,name] of [['logo','logo'],['favicon','favicon'],['ogImage','social preview image']]){
  if(settings[key]===url)references.push(`${label} site ${name}`);
 }
 const inspect=node=>{
  if(typeof node==='string'||!Array.isArray(node))return false;
  const [,attrs,children]=node;
  if(attrs&&Object.values(attrs).includes(url))return true;
  return Array.isArray(children)&&children.some(inspect);
 };
 for(const [pagePath,page] of Object.entries(snapshot.pages||{})){
  if(page.image===url||page.sections?.some(section=>inspect(section.node)))references.push(`${label} page ${pagePath}`);
 }
 if(inspect(settings.header)||inspect(settings.footer))references.push(`${label} global header or footer`);
 return references;
}

export async function deleteMedia(id){
 if(!mediaIdPattern.test(id))return false;
 const items=await mediaItems();
 const item=items.find(media=>media.id===id);
 if(!item)return false;
 if(!item.storageProvider&&/^https:\/\//i.test(item.url||'')){
   const error=Error('This media item is hosted outside CMS storage and cannot be deleted here.');
  error.status=409;
  throw error;
 }
 const state=await load();
 const snapshots=[
  {label:'approved design',snapshot:DEFAULT},
  {label:'saved draft',snapshot:state.draft},
  {label:'published site',snapshot:state.live},
  ...state.history.map(entry=>({label:`previous version ${entry.at}`,snapshot:entry.snapshot}))
 ];
 const references=snapshots.flatMap(({label,snapshot})=>mediaReferences(snapshot,label,item.url));
 if(references.length){
   const details=references.slice(0,5).join('; ')+(references.length>5?`; and ${references.length-5} more reference(s)`:'' );
   const error=Error(`This media item is still referenced by ${details}. Saved, published, and restorable content must not point to deleted media.`);
  error.status=409;
  throw error;
 }
 await updateRecord('media.json',[],current=>{
  if(!current.some(media=>media.id===id)){
   const error=Error('Media item not found.');
   error.status=404;
   throw error;
  }
  return current.filter(media=>media.id!==id);
 });
 const provider=storedMediaProvider(item);
 if(provider==='r2'){
  try{await deleteR2Object(mediaFilename(id));}
  catch(error){
   try{await updateRecord('media.json',[],current=>current.some(media=>media.id===id)?current:[item,...current]);}
   catch(restoreError){console.error('[CMS storage] Unable to restore media index after failed R2 deletion',{name:restoreError?.name||'UnknownError'});}
   throw reportR2Error('delete',error);
  }
 }else if(provider==='mongodb'){
  const bucket=await getGridFSBucket();
  try{
   const file=await findGridFSFile(bucket,id);
   if(!file){
    const error=Error('GridFS image was not found; its media record was preserved.');
    error.status=404;
    throw error;
   }
   await bucket.delete(file._id);
  }catch(error){
   try{await updateRecord('media.json',[],current=>current.some(media=>media.id===id)?current:[item,...current]);}
   catch(restoreError){console.error('[CMS storage] Unable to restore media index after failed GridFS deletion',{name:restoreError?.name||'UnknownError'});}
   throw reportMongoError('GridFS delete',error);
  }
 }else{
  try{await fs.promises.unlink(path.join(localRoot(),'media',id));}
  catch(error){if(error.code!=='ENOENT')throw error;}
 }
 return true;
}

export async function leads(){
 const value=(await getRecord('leads.json',[])).value;
 if(!Array.isArray(value))throw Error('CMS enquiry store is invalid.');
 return value;
}

export async function addLead(input){
 const lead={id:randomUUID(),at:new Date().toISOString(),...input};
 await updateRecord('leads.json',[],items=>{
  if(items.length>=10000)throw Error('Enquiry inbox is full');
  return [lead,...items];
 });
 return lead.id;
}

export async function removeLead(id){
 return updateRecord('leads.json',[],items=>items.filter(lead=>lead.id!==id));
}

function resolveInternalHref(snapshot,assets,href){
 let target=href.split(/[?#]/)[0];
 if(target&&target!=='/'&&!target.endsWith('/')&&!assets.has(target))target+='/';
 if(target&&Object.hasOwn(snapshot.pages,target)||Object.hasOwn(snapshot.redirects,target)||assets.has(target))return href;
 const parts=target.split('/').filter(Boolean);
 while(parts.length>1){
  parts.pop();
  const parent='/'+parts.join('/')+'/';
  if(Object.hasOwn(snapshot.pages,parent))return parent+href.slice(target.length);
 }
 return Object.hasOwn(snapshot.pages,'/about-us/')?'/about-us/'+href.slice(target.length):'/';
}

function repairInternalLinks(snapshot,assets){
 function walk(node){
  if(typeof node==='string')return;
  const [tag,attrs,children]=node;
  if(tag==='a'&&typeof attrs.href==='string'&&attrs.href.startsWith('/')){
   let target=attrs.href.split(/[?#]/)[0];
   if(target&&target!=='/'&&!target.endsWith('/')&&!assets.has(target))target+='/';
   if(target&&!Object.hasOwn(snapshot.pages,target)&&!Object.hasOwn(snapshot.redirects,target)&&!assets.has(target)){
    attrs.href=resolveInternalHref(snapshot,assets,attrs.href);
   }
  }
  for(const child of children)walk(child);
 }
 walk(snapshot.settings.header);
 walk(snapshot.settings.footer);
 for(const page of Object.values(snapshot.pages))for(const section of page.sections)walk(section.node);
}

export async function validatePublication(snapshot,{repair=false}={}){
 const media=new Set((await listMedia()).map(item=>item.url));
 const assets=new Set(['/favicon.svg','/og.jpg',...fs.readdirSync(path.join(process.cwd(),'public/images')).map(name=>'/images/'+name),...media]);
 if(repair)repairInternalLinks(snapshot,assets);
 const errors=[];
 const image=(url,where)=>{if(url&&!assets.has(url))errors.push('Missing image '+url+' ('+where+')');};
 function inspect(node,where,counts){
  if(typeof node==='string')return;
  const [tag,attrs,children]=node;
  if(tag==='h1')counts.h1++;
   if(tag==='img'||tag==='video'){image(attrs.src,where);if(!attrs.src)errors.push(tag+' has no source ('+where+')');}
  if(tag==='a'&&attrs.href?.startsWith('/')){
   let target=attrs.href.split(/[?#]/)[0];
   if(target&&target!=='/'&&!target.endsWith('/')&&!assets.has(target))target+='/';
   if(target&&!Object.hasOwn(snapshot.pages,target)&&!Object.hasOwn(snapshot.redirects,target)&&!assets.has(target))errors.push('Unresolved internal link '+attrs.href+' ('+where+')');
  }
  for(const child of children)inspect(child,where,counts);
 }
 const settings=snapshot.settings;
 for(const url of [settings.logo,settings.favicon,settings.ogImage])image(url,'global settings');
 inspect(settings.header,'header',{h1:0});
 inspect(settings.footer,'footer',{h1:0});
 for(const [pagePath,page] of Object.entries(snapshot.pages)){
  image(page.image,pagePath);
  const counts={h1:0};
  for(const section of page.sections)if(!section.hidden)inspect(section.node,pagePath,counts);
  if(page.indexable&&(!page.title.trim()||!page.description.trim()||!page.heading.trim()||counts.h1!==1)){
   errors.push('Indexable page '+pagePath+' needs a title, description, breadcrumb label and exactly one visible H1.');
  }
 }
 if(errors.length)throw Error('Publication blocked: '+[...new Set(errors)].slice(0,8).join(' | '));
 return true;
}

export {nodeStreamToWeb};
