import {DeleteObjectCommand,GetObjectCommand,S3Client} from '@aws-sdk/client-s3';
import {Upload} from '@aws-sdk/lib-storage';
import {PassThrough,Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';

const globalForR2=globalThis;

function configuration(){
 const accountId=process.env.CF_ACCOUNT_ID;
 const accessKeyId=process.env.R2_ACCESS_KEY_ID;
 const secretAccessKey=process.env.R2_SECRET_ACCESS_KEY;
 const bucket=process.env.R2_BUCKET;
 if(!accountId||!accessKeyId||!secretAccessKey||!bucket){
  const error=Error('Cloudflare R2 is not configured. Set CF_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET.');
  error.status=503;
  throw error;
 }
 if(!/^[a-f0-9]{32}$/i.test(accountId)){
  const error=Error('CF_ACCOUNT_ID must be a 32-character Cloudflare account ID.');
  error.status=503;
  throw error;
 }
 let publicBase='';
 if(process.env.R2_PUBLIC_BASE){
  try{
   const url=new URL(process.env.R2_PUBLIC_BASE);
   if(url.protocol!=='https:'||url.username||url.password||url.port||url.pathname!=='/'||url.search||url.hash)throw Error();
   publicBase=url.origin;
  }catch{
   const error=Error('R2_PUBLIC_BASE must be an HTTPS origin without a path, query or fragment.');
   error.status=503;
   throw error;
  }
 }
 return {accountId,accessKeyId,secretAccessKey,bucket,publicBase};
}

function clientFor(config){
 const current=globalForR2.__neksoftR2Client;
 if(current&&current.accountId===config.accountId&&current.accessKeyId===config.accessKeyId&&current.secretAccessKey===config.secretAccessKey){
  return current.client;
 }
 current?.client.destroy();
 const client=new S3Client({
  region:'auto',
  endpoint:`https://${config.accountId}.r2.cloudflarestorage.com`,
  credentials:{accessKeyId:config.accessKeyId,secretAccessKey:config.secretAccessKey},
  forcePathStyle:true
 });
 globalForR2.__neksoftR2Client={accountId:config.accountId,accessKeyId:config.accessKeyId,secretAccessKey:config.secretAccessKey,client};
 return client;
}

export function r2PublicUrl(key){
 const {publicBase}=configuration();
 return publicBase?`${publicBase}/${key}`:null;
}

export async function putR2Object(key,source,contentType,transform){
 const config=configuration();
 const client=clientFor(config);
 const passThrough=new PassThrough();
 const upload=new Upload({
  client,
  params:{
   Bucket:config.bucket,
   Key:key,
   Body:passThrough,
   ContentType:contentType,
   CacheControl:'public, max-age=31536000, immutable'
  },
  queueSize:1,
  partSize:5*1024*1024,
  leavePartsOnError:false
 });
 await Promise.all([pipeline(source,...(transform?[transform]:[]),passThrough),upload.done()]);
}

export async function getR2Object(key){
 const config=configuration();
 const client=clientFor(config);
 try{
  const result=await client.send(new GetObjectCommand({Bucket:config.bucket,Key:key}));
  const body=result.Body;
  if(!body)return null;
  const stream=body instanceof Readable?body:
   typeof body.transformToWebStream==='function'?Readable.fromWeb(body.transformToWebStream()):null;
  if(!stream)throw Error('Cloudflare R2 returned an unsupported response stream.');
  return {stream,type:result.ContentType};
 }catch(error){
  if(error?.name==='NoSuchKey'||error?.$metadata?.httpStatusCode===404)return null;
  throw error;
 }
}

export async function deleteR2Object(key){
 const config=configuration();
 await clientFor(config).send(new DeleteObjectCommand({Bucket:config.bucket,Key:key}));
}
