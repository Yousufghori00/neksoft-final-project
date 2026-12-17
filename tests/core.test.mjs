import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Readable,Writable} from 'node:stream';
import {GridFSBucket,MongoClient} from 'mongodb';
import {S3Client} from '@aws-sdk/client-s3';
import {DEFAULT,validateSnapshot,renderPage,metadataFor,schemaFor,safeImage,safeVideo} from '../lib/model.mjs';
import {load,saveDraft,publish,restore,listMedia,saveMedia,openMedia,deleteMedia,addLead,leads,removeLead,validatePublication,uploadMaxImageBytes,uploadMaxVideoBytes} from '../lib/store.mjs';
import {token,validToken,passwordOK,sameOrigin,configured} from '../lib/auth.mjs';

const root=fs.mkdtempSync(path.join(os.tmpdir(),'neksoft-cms-test-'));
process.env.CMS_DATA_DIR=root;
process.env.CMS_PASSWORD='test-only-long-password';
process.env.CMS_SECRET='a'.repeat(64);
process.env.APP_ORIGIN='https://staging.example.com';
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));

test('approved site retains routes, assets, links, H1s and metadata',async()=>{
 const snapshot=validateSnapshot(DEFAULT);
 assert.equal(Object.keys(snapshot.pages).length,43);
 assert.equal(await validatePublication(snapshot),true);
 for(const [pagePath,page] of Object.entries(snapshot.pages)){
  const html=renderPage(snapshot,pagePath);
  assert.ok(html.includes('data-layout="approved"'));
  assert.equal((html.match(/<h1[ >]/g)||[]).length,1);
  assert.ok(html.includes('<main id="main"'));
  assert.equal(metadataFor(snapshot,pagePath).alternates.canonical,'https://neksoft.com'+pagePath);
  assert.ok(page.title&&page.description);
  assert.equal(schemaFor(snapshot,pagePath)[1].url,'https://neksoft.com'+pagePath);
 }
});

test('safe tree rejects scripts, event handlers, unsafe links, images and inline CSS',()=>{
 for(const node of [
  ['script',{},['alert(1)']],
  ['div',{onclick:'alert(1)'},[]],
  ['a',{href:'javascript:alert(1)'},['bad']],
  ['img',{src:'https://example.com/a.svg'},[]],
  ['div',{style:'background:url(https://example.com)'},[]]
 ]){
  const snapshot=structuredClone(DEFAULT);
  snapshot.pages['/'].sections[0].node=['section',{},[node]];
  assert.throws(()=>validateSnapshot(snapshot));
 }
});

test('CloudFront image URLs are limited to the configured CDN media path',()=>{
 const previous=process.env.AWS_CLOUDFRONT_DOMAIN;
 const previousR2=process.env.R2_PUBLIC_BASE;
 process.env.AWS_CLOUDFRONT_DOMAIN='media.example.com';
 process.env.R2_PUBLIC_BASE='https://pub-r2.example.com';
 try{
  const url='https://media.example.com/media/123e4567-e89b-12d3-a456-426614174000.png';
  assert.ok(safeImage(url));
  assert.ok(safeImage('https://pub-r2.example.com/media/123e4567-e89b-12d3-a456-426614174000.png'));
  assert.ok(!safeImage('https://pub-r2.example.com.evil.example/media/123e4567-e89b-12d3-a456-426614174000.png'));
  assert.ok(!safeImage('https://media.example.com.evil.example/media/123e4567-e89b-12d3-a456-426614174000.png'));
  assert.ok(!safeImage('https://media.example.com/other/123e4567-e89b-12d3-a456-426614174000.png'));
  assert.ok(!safeImage(url+'?download=1'));
  const snapshot=structuredClone(DEFAULT);
  snapshot.pages['/'].image=url;
  snapshot.settings.logo=url;
  assert.equal(validateSnapshot(snapshot).pages['/'].image,url);
  assert.equal(metadataFor(snapshot,'/').openGraph.images[0],url);
  assert.equal(schemaFor(snapshot,'/')[0].logo,url);
 }finally{
  if(previous===undefined)delete process.env.AWS_CLOUDFRONT_DOMAIN;
  else process.env.AWS_CLOUDFRONT_DOMAIN=previous;
  if(previousR2===undefined)delete process.env.R2_PUBLIC_BASE;
  else process.env.R2_PUBLIC_BASE=previousR2;
 }
});

test('image upload limit defaults to 10 MB and honors the server setting',()=>{
 const previous=process.env.UPLOAD_MAX_IMAGE_BYTES;
 try{
  delete process.env.UPLOAD_MAX_IMAGE_BYTES;
  assert.equal(uploadMaxImageBytes(),10*1024*1024);
  process.env.UPLOAD_MAX_IMAGE_BYTES='5242880';
  assert.equal(uploadMaxImageBytes(),5*1024*1024);
  process.env.UPLOAD_MAX_IMAGE_BYTES='invalid';
  assert.throws(()=>uploadMaxImageBytes(),/UPLOAD_MAX_IMAGE_BYTES/);
 }finally{
  if(previous===undefined)delete process.env.UPLOAD_MAX_IMAGE_BYTES;
  else process.env.UPLOAD_MAX_IMAGE_BYTES=previous;
 }
});

test('video URLs allow only CMS media paths on approved origins',()=>{
 const previousR2=process.env.R2_PUBLIC_BASE;
 process.env.R2_PUBLIC_BASE='https://pub-r2.example.com';
 try{
  const url='https://pub-r2.example.com/media/123e4567-e89b-12d3-a456-426614174000.mp4';
  assert.ok(safeVideo(url));
  assert.ok(safeVideo('/media/123e4567-e89b-12d3-a456-426614174000.webm'));
  assert.ok(!safeVideo('https://example.com/media/123e4567-e89b-12d3-a456-426614174000.mp4'));
  assert.ok(!safeVideo('https://pub-r2.example.com.evil.example/media/123e4567-e89b-12d3-a456-426614174000.mp4'));
  assert.ok(!safeVideo(url+'?download=1'));
  assert.ok(!safeVideo('https://pub-r2.example.com/media/123e4567-e89b-12d3-a456-426614174000.png'));
  const snapshot=structuredClone(DEFAULT);
  snapshot.pages['/'].sections[0].node=['section',{},[['video',{src:url},[]]]];
  const validated=validateSnapshot(snapshot);
  assert.equal(validated.pages['/'].sections[0].node[2][0][1].controls,'');
  assert.match(renderPage(validated,'/'),/<video [^>]*src="[^"]+\.mp4"[^>]*>/);
  const unsafe=structuredClone(snapshot);
  unsafe.pages['/'].sections[0].node[2][0][1].src='https://example.com/a.mp4';
  assert.throws(()=>validateSnapshot(unsafe));
 }finally{
  if(previousR2===undefined)delete process.env.R2_PUBLIC_BASE;
  else process.env.R2_PUBLIC_BASE=previousR2;
 }
});

test('video upload limit defaults to 100 MB and honors the server setting',()=>{
 const previous=process.env.UPLOAD_MAX_VIDEO_BYTES;
 try{
  delete process.env.UPLOAD_MAX_VIDEO_BYTES;
  assert.equal(uploadMaxVideoBytes(),100*1024*1024);
  process.env.UPLOAD_MAX_VIDEO_BYTES='5242880';
  assert.equal(uploadMaxVideoBytes(),5*1024*1024);
  process.env.UPLOAD_MAX_VIDEO_BYTES='invalid';
  assert.throws(()=>uploadMaxVideoBytes(),/UPLOAD_MAX_VIDEO_BYTES/);
 }finally{
  if(previous===undefined)delete process.env.UPLOAD_MAX_VIDEO_BYTES;
  else process.env.UPLOAD_MAX_VIDEO_BYTES=previous;
 }
});

test('local media streams to disk and remains publicly retrievable',async()=>{
 const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGioAAAAASUVORK5CYII=','base64');
 const item=await saveMedia(Readable.from([image.subarray(0,5),image.subarray(5)]),'local.png');
 assert.equal((await listMedia())[0].url,item.url);
 const response=await openMedia(item.id);
 assert.equal(response.type,'image/png');
 const chunks=[];
 for await(const chunk of response.stream)chunks.push(chunk);
 assert.deepEqual(Buffer.concat(chunks),image);
 const previousLimit=process.env.UPLOAD_MAX_IMAGE_BYTES;
 process.env.UPLOAD_MAX_IMAGE_BYTES='1';
 try{await assert.rejects(saveMedia(Readable.from([image]),'too-large.png'),error=>error.status===413);}
 finally{if(previousLimit===undefined)delete process.env.UPLOAD_MAX_IMAGE_BYTES;else process.env.UPLOAD_MAX_IMAGE_BYTES=previousLimit;}
});

test('video uploads stream to disk and use the separate size limit',async()=>{
 const video=Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypisom'),Buffer.from('video-bytes')]);
 const item=await saveMedia(Readable.from([video.subarray(0,9),video.subarray(9)]),'clip.mp4');
 assert.equal(item.type,'video/mp4');
 assert.match(item.url,/\.mp4$/);
 const response=await openMedia(item.id);
 assert.equal(response.type,'video/mp4');
 const chunks=[];
 for await(const chunk of response.stream)chunks.push(chunk);
 assert.deepEqual(Buffer.concat(chunks),video);
 const previousVideoLimit=process.env.UPLOAD_MAX_VIDEO_BYTES;
 process.env.UPLOAD_MAX_VIDEO_BYTES='1';
 try{
  await assert.rejects(saveMedia(Readable.from([video]),'too-large.mp4'),error=>error.status===413);
 }finally{
  if(previousVideoLimit===undefined)delete process.env.UPLOAD_MAX_VIDEO_BYTES;else process.env.UPLOAD_MAX_VIDEO_BYTES=previousVideoLimit;
 }
});

test('Vercel storage fails clearly when MongoDB is not configured and creates no local directory',async()=>{
 const names=['VERCEL','VERCEL_ENV','MONGODB_URI','CMS_STORAGE_PROVIDER','CMS_DATA_DIR'];
 const previous=Object.fromEntries(names.map(name=>[name,process.env[name]]));
 const target=path.join(root,'unwritable-without-mongo');
 process.env.VERCEL='1';
 process.env.VERCEL_ENV='production';
 process.env.CMS_STORAGE_PROVIDER='local';
 process.env.CMS_DATA_DIR=target;
 delete process.env.MONGODB_URI;
 try{
  await assert.rejects(load(),error=>error.status===503&&/MONGODB_URI/.test(error.message));
  assert.ok(!fs.existsSync(target));
 }finally{
  for(const name of names){if(previous[name]===undefined)delete process.env[name];else process.env[name]=previous[name];}
 }
});

test('Vercel uses reusable MongoDB, GridFS and R2 while preserving streamed media behavior',async()=>{
 const envNames=['VERCEL','VERCEL_ENV','NODE_ENV','CMS_STORAGE_PROVIDER','CMS_MEDIA_STORAGE_PROVIDER','CMS_DATA_DIR','MONGODB_URI','MONGODB_DB','CF_ACCOUNT_ID','R2_ACCESS_KEY_ID','R2_SECRET_ACCESS_KEY','R2_BUCKET','R2_PUBLIC_BASE'];
 const previous=Object.fromEntries(envNames.map(name=>[name,process.env[name]]));
 const originals={
  connect:MongoClient.prototype.connect,
  db:MongoClient.prototype.db,
  s3Send:S3Client.prototype.send,
  openUpload:GridFSBucket.prototype.openUploadStream,
  find:GridFSBucket.prototype.find,
  download:GridFSBucket.prototype.openDownloadStream,
  delete:GridFSBucket.prototype.delete
 };
 const records=new Map();
 const files=new Map();
 const r2Files=new Map();
 let connections=0;
 let fileNumber=0;
 const recordCollection={
   findOne:async filter=>records.has(filter._id)?structuredClone(records.get(filter._id)):null,
   updateOne:async(filter,update,options={})=>{
    const current=records.get(filter._id);
    if(!current&&options.upsert){
     records.set(filter._id,structuredClone(update.$setOnInsert));
     return {matchedCount:0,upsertedCount:1};
    }
    if(!current||current.version!==filter.version)return {matchedCount:0,upsertedCount:0};
    records.set(filter._id,{...current,...structuredClone(update.$set)});
    return {matchedCount:1,upsertedCount:0};
   }
  };
 const db={collection:name=>name==='neksoft_cms_records'?recordCollection:({createIndex:async()=>{},find:()=>({})})};
 MongoClient.prototype.connect=async function(){connections++;return this;};
 MongoClient.prototype.db=function(){return db;};
 S3Client.prototype.send=async function(command){
  const {Bucket,Key,Body,ContentType}=command.input;
  if(command.constructor.name==='PutObjectCommand'){
   const chunks=[];
   if(Buffer.isBuffer(Body)||Body instanceof Uint8Array)chunks.push(Buffer.from(Body));
   else for await(const chunk of Body)chunks.push(Buffer.from(chunk));
   r2Files.set(Key,{body:Buffer.concat(chunks),type:ContentType});
   return {ETag:'"mock-etag"'};
  }
  if(command.constructor.name==='GetObjectCommand'){
   const object=r2Files.get(Key);
   if(!object){const error=Error('Missing R2 object');error.name='NoSuchKey';throw error;}
   return {Body:Readable.from([object.body]),ContentType:object.type};
  }
  if(command.constructor.name==='DeleteObjectCommand'){r2Files.delete(Key);return {};}
  throw Error('Unexpected mocked R2 command: '+command.constructor.name+' for '+Bucket);
 };
 GridFSBucket.prototype.openUploadStream=function(filename,options={}){
  const file={_id:'grid-'+(++fileNumber),filename,metadata:options.metadata,contentType:options.contentType};
  const chunks=[];
  const upload=new Writable({
   write(chunk,_encoding,callback){chunks.push(Buffer.from(chunk));callback();},
   final(callback){files.set(filename,{...file,body:Buffer.concat(chunks)});callback();}
  });
  upload.id=file._id;
  return upload;
 };
 GridFSBucket.prototype.find=function(filter){
  const cursor={
   sort(){return cursor;},
   limit(){return cursor;},
   async next(){return files.get(filter.filename)||null;}
  };
  return cursor;
 };
 GridFSBucket.prototype.openDownloadStream=function(id){
  const file=[...files.values()].find(item=>item._id===id);
  if(!file)throw Error('Missing GridFS file');
  return Readable.from([file.body]);
 };
 GridFSBucket.prototype.delete=async function(id){
  for(const [filename,file] of files)if(file._id===id)files.delete(filename);
 };
 process.env.VERCEL='1';
 process.env.VERCEL_ENV='production';
 process.env.NODE_ENV='production';
 process.env.CMS_STORAGE_PROVIDER='local';
 process.env.CMS_MEDIA_STORAGE_PROVIDER='mongodb';
 process.env.CMS_DATA_DIR=path.join(root,'unwritable-on-vercel');
 process.env.MONGODB_URI='mongodb://test:test@localhost:27017/neksoft';
 delete process.env.MONGODB_DB;
 try{
  const initial=await load();
  const draft=structuredClone(initial.draft);
  draft.pages['/'].title='Saved in Atlas';
  const saved=await saveDraft(draft,initial.revision);
  assert.equal((await load()).draft.pages['/'].title,'Saved in Atlas');

  const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jGioAAAAASUVORK5CYII=','base64');
  const media=await saveMedia(Readable.from([image.subarray(0,9),image.subarray(9)]),'gridfs.png');
  assert.equal(media.url,'/media/'+media.id);
  assert.ok(files.has('media/'+media.id));
  const downloaded=await openMedia(media.id);
  const chunks=[];
  for await(const chunk of downloaded.stream)chunks.push(chunk);
  assert.deepEqual(Buffer.concat(chunks),image);

  const current=await load();
  const withMedia=structuredClone(current.draft);
  withMedia.settings.logo=media.url;
  const next=await saveDraft(withMedia,current.revision);
  const live=await publish(next.revision);
  assert.equal(live.live.settings.logo,media.url);
  await assert.rejects(deleteMedia(media.id),error=>error.status===409);

  const unused=await saveMedia(image,'unused.png');
  assert.equal(await deleteMedia(unused.id),true);
  assert.equal(await openMedia(unused.id),null);

  process.env.CMS_MEDIA_STORAGE_PROVIDER='r2';
  process.env.CF_ACCOUNT_ID='0123456789abcdef0123456789abcdef';
  process.env.R2_ACCESS_KEY_ID='test-access-key';
  process.env.R2_SECRET_ACCESS_KEY='test-secret-key';
  process.env.R2_BUCKET='test-bucket';
  process.env.R2_PUBLIC_BASE='https://cdn.example.test';
  const r2Media=await saveMedia(Readable.from([image.subarray(0,7),image.subarray(7)]),'r2.png');
  assert.equal(r2Media.url,'https://cdn.example.test/media/'+r2Media.id);
  assert.ok(!Object.hasOwn(r2Media,'storageProvider'));
  assert.ok(r2Files.has('media/'+r2Media.id));
  assert.equal((await listMedia()).find(item=>item.id===r2Media.id).url,r2Media.url);
  const r2Download=await openMedia(r2Media.id);
  const r2Chunks=[];
  for await(const chunk of r2Download.stream)r2Chunks.push(chunk);
  assert.deepEqual(Buffer.concat(r2Chunks),image);
  assert.equal(await deleteMedia(r2Media.id),true);
  assert.ok(!r2Files.has('media/'+r2Media.id));

  const video=Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypmp42'),Buffer.from('r2-video')]);
  const r2Video=await saveMedia(Readable.from([video.subarray(0,8),video.subarray(8)]),'r2.mp4');
  assert.equal(r2Video.url,'https://cdn.example.test/media/'+r2Video.id);
  assert.match(r2Video.id,/\.mp4$/);
  assert.ok(r2Files.has('media/'+r2Video.id));
  const r2VideoDownload=await openMedia(r2Video.id);
  assert.equal(r2VideoDownload.type,'video/mp4');
  assert.equal(await deleteMedia(r2Video.id),true);
  assert.ok(!r2Files.has('media/'+r2Video.id));

  const leadId=await addLead({name:'Atlas test',email:'atlas@example.test'});
  assert.equal((await leads())[0].id,leadId);
  await removeLead(leadId);
  assert.equal((await leads()).length,0);
  assert.ok(records.has('content.json'));
  assert.ok(records.has('media.json'));
  assert.ok(!fs.existsSync(process.env.CMS_DATA_DIR));
  assert.equal(connections,1);
 }finally{
  MongoClient.prototype.connect=originals.connect;
  MongoClient.prototype.db=originals.db;
  S3Client.prototype.send=originals.s3Send;
  GridFSBucket.prototype.openUploadStream=originals.openUpload;
  GridFSBucket.prototype.find=originals.find;
  GridFSBucket.prototype.openDownloadStream=originals.download;
  GridFSBucket.prototype.delete=originals.delete;
  for(const name of envNames){
   if(previous[name]===undefined)delete process.env[name];
   else process.env[name]=previous[name];
  }
 }
});

test('draft and live versions stay isolated and reject stale revisions',async()=>{
 let state=await load();
 const draft=structuredClone(state.draft);
 draft.pages['/'].title='Test title';
 draft.settings.defaultLayout='editorial';
 draft.pages['/'].sections[0].variant='reversed';
 draft.pages['/'].sections[0].name='Test section';
 state=await saveDraft(draft,state.revision);
 assert.notEqual((await load()).live.pages['/'].title,'Test title');
 assert.equal((await load()).draft.pages['/'].title,'Test title');
 await assert.rejects(saveDraft(draft,0),/Another edit/);
 state=await publish(state.revision);
 assert.equal((await load()).live.pages['/'].title,'Test title');
 assert.match(renderPage(state.live,'/'),/data-layout="editorial"/);
 assert.match(renderPage(state.live,'/'),/cms-section-reversed/);
 assert.equal(state.history.length,1);
 state=await restore(state.history[0].id,state.revision);
 assert.notEqual((await load()).draft.pages['/'].title,'Test title');
 assert.equal((await load()).live.pages['/'].title,'Test title');
 state=await publish(state.revision);
 assert.equal((await load()).live.pages['/'].title,DEFAULT.pages['/'].title);
});

test('new routes and redirects preserve page metadata',async()=>{
 const state=await load();
 const draft=structuredClone(state.draft);
 draft.pages['/services/example/']={...structuredClone(draft.pages['/services/cto-architecture/']),title:'Example | Neksoft',description:'Example service',heading:'Example'};
 draft.redirects['/example/']='/services/example/';
 const result=await saveDraft(draft,state.revision);
 const published=await publish(result.revision);
 assert.equal(published.live.redirects['/example/'],'/services/example/');
 assert.match(renderPage(published.live,'/services/example/'),/<h1/);
 assert.equal(metadataFor(published.live,'/services/example/').alternates.canonical,'https://neksoft.com/services/example/');
});

test('publishing repairs unresolved internal links and blocks missing assets',async()=>{
 const state=await load();
 const draft=structuredClone(state.draft);
 draft.pages['/'].sections[0].node[2].push(['a',{href:'/missing/'},['Broken']]);
 const saved=await saveDraft(draft,state.revision);
 const published=await publish(saved.revision);
 const links=[];
 const walk=node=>{if(typeof node==='string')return;if(node[0]==='a'&&node[1].href)links.push(node[1].href);for(const child of node[2])walk(child);};
 for(const section of published.live.pages['/'].sections)walk(section.node);
 assert.equal(links.includes('/missing/'),false);

 const broken=structuredClone((await load()).draft);
 broken.pages['/'].sections[0].node[2].push(['img',{src:'/media/11111111-1111-1111-1111-111111111111.png',alt:'Missing'},[]]);
 const savedBroken=await saveDraft(broken,(await load()).revision);
 await assert.rejects(publish(savedBroken.revision),/Missing image/);
 await restore('approved',savedBroken.revision);
});

test('publication accepts a video source from the media library',async()=>{
 const video=Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypisom'),Buffer.from('published-video')]);
 const item=await saveMedia(video,'published.mp4');
 const state=await load();
 const draft=structuredClone(state.draft);
 draft.pages['/'].sections[0].node[2].push(['video',{src:item.url,controls:''},[]]);
 const saved=await saveDraft(draft,state.revision);
 assert.equal(await validatePublication(saved.draft),true);
});

test('invalid images reject while enquiries persist locally',async()=>{
 await assert.rejects(saveMedia(Buffer.from('<svg/>'),'bad.svg'));
 const id=await addLead({name:'Test only',email:'test@example.com'});
 assert.equal((await leads())[0].id,id);
 await removeLead(id);
 assert.equal((await leads()).length,0);
});

test('login secret and expiry/tamper checks, same-origin CSRF',()=>{
 assert.ok(configured());
 assert.ok(passwordOK('test-only-long-password'));
 assert.ok(!passwordOK('incorrect'));
 const value=token();
 assert.ok(validToken(value));
 assert.ok(!validToken(value+'x'));
 assert.ok(!validToken('0.bad.bad'));
 const request=origin=>({headers:new Headers({origin,host:'staging.example.com'})});
 assert.ok(sameOrigin(request('https://staging.example.com')));
 assert.ok(!sameOrigin(request('https://attacker.example.com')));
});
