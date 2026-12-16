import fs from 'node:fs';
import path from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {loadEnvConfig} from '@next/env';
import {GridFSBucket,MongoClient} from 'mongodb';

loadEnvConfig(process.cwd());

function readJson(filename,fallback){
 try{return JSON.parse(fs.readFileSync(filename,'utf8'));}
 catch(error){if(error.code==='ENOENT')return fallback;throw error;}
}

function rewriteSnapshot(snapshot,urls){
 if(!snapshot)return;
 const rewrite=value=>urls.get(value)||value;
 for(const key of ['logo','favicon','ogImage'])snapshot.settings[key]=rewrite(snapshot.settings[key]);
 const visit=node=>{
  if(typeof node==='string'||!Array.isArray(node))return;
  const [,attrs,children]=node;
  if(attrs&&typeof attrs.src==='string')attrs.src=rewrite(attrs.src);
  if(Array.isArray(children))children.forEach(visit);
 };
 visit(snapshot.settings.header);
 visit(snapshot.settings.footer);
 for(const page of Object.values(snapshot.pages||{})){
  page.image=rewrite(page.image);
  for(const section of page.sections||[])visit(section.node);
 }
}

async function main(){
 const uri=process.env.MONGODB_URI;
 if(!uri)throw Error('Set MONGODB_URI before migrating local CMS data.');
 const client=new MongoClient(uri,{maxPoolSize:5,serverSelectionTimeoutMS:10000});
 await client.connect();
 const db=client.db(process.env.MONGODB_DB||undefined);
 const records=db.collection('neksoft_cms_records');
 const bucket=new GridFSBucket(db,{bucketName:'neksoft_cms_files',chunkSizeBytes:256*1024});
 const directory=path.resolve(process.env.CMS_DATA_DIR||'.cms-data');
 const existingContent=await records.findOne({_id:'content.json'});
 let content=readJson(path.join(directory,'content.json'),null);
 if(!content){
  if(existingContent){console.log('CMS content already exists in MongoDB; leaving it unchanged.');}
  else throw Error('No local content.json or existing MongoDB content record was found.');
 }
 const localMedia=readJson(path.join(directory,'media.json'),[]);
 if(!Array.isArray(localMedia))throw Error('Local media.json is not a valid array.');
 const existingMediaRecord=await records.findOne({_id:'media.json'});
 const existingMedia=Array.isArray(existingMediaRecord?.value)?existingMediaRecord.value:[];
 const mergedMedia=[...existingMedia];
 const rewritten=new Map();
 let migratedFiles=0;

 for(const item of localMedia){
  if(!item||typeof item.id!=='string')throw Error('Local media index contains an invalid entry.');
  const current=mergedMedia.find(entry=>entry.id===item.id);
  const media=current||item;
  if(/^https:\/\//i.test(media.url||'')){
   if(!current)mergedMedia.push(media);
   rewritten.set('/media/'+item.id,media.url);
   continue;
  }
  if(media.url!=='/media/'+item.id)throw Error(`Unexpected media URL for ${item.id}.`);
  const matching=await bucket.find({filename:'media/'+item.id}).limit(1).next();
  if(!matching){
   const source=path.join(directory,'media',item.id);
   try{await fs.promises.access(source);}
   catch(error){if(error.code==='ENOENT')throw Error(`Local media file and GridFS object are both missing: ${item.id}`);throw error;}
   const upload=bucket.openUploadStream('media/'+item.id,{
    contentType:media.type||'application/octet-stream',
    metadata:{mediaId:item.id,contentType:media.type||'application/octet-stream',originalName:media.name||'Image'}
   });
   try{await pipeline(fs.createReadStream(source),upload);}
   catch(error){
    console.error('[CMS migration] GridFS upload failed',{id:item.id,name:error?.name||'UnknownError'});
    throw Error(`Unable to migrate image ${item.id}. Check MongoDB permissions and retry.`);
   }
   migratedFiles++;
  }
  if(!current)mergedMedia.push(media);
  rewritten.set('/media/'+item.id,media.url);
 }

 if(content){
  rewriteSnapshot(content.draft,rewritten);
  rewriteSnapshot(content.live,rewritten);
  for(const entry of content.history||[])rewriteSnapshot(entry.snapshot,rewritten);
  if(!existingContent){
   await records.insertOne({_id:'content.json',value:content,version:0});
  }else{
   console.log('CMS content already exists in MongoDB; leaving it unchanged.');
  }
 }

 if(!existingMediaRecord){
  await records.insertOne({_id:'media.json',value:mergedMedia,version:0});
 }else if(mergedMedia.length!==existingMedia.length){
  const result=await records.updateOne(
   {_id:'media.json',version:existingMediaRecord.version||0},
   {$set:{value:mergedMedia,version:(existingMediaRecord.version||0)+1}}
  );
  if(result.matchedCount!==1)throw Error('Media records changed during migration. Re-run after pausing CMS writes.');
 }

 const localLeads=readJson(path.join(directory,'leads.json'),[]);
 const existingLeads=await records.findOne({_id:'leads.json'});
 if(!existingLeads)await records.insertOne({_id:'leads.json',value:localLeads,version:0});
 else console.log('Existing MongoDB enquiry records were preserved.');
 console.log(`CMS migration complete. Migrated ${migratedFiles} image file(s); local files were not deleted.`);
 await client.close();
}

main().catch(error=>{
 console.error('[CMS migration] Aborted:',error?.message||'Unknown error');
 process.exitCode=1;
});
