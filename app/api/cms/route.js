import {NextResponse} from 'next/server';
import fs from 'node:fs';import path from 'node:path';
import {auth,configured,passwordOK,token,cookieOptions,COOKIE,sameOrigin,rateLimit} from '../../../lib/auth.mjs';
import {load,summary,saveDraft,publish,restore,resetPage,listMedia,saveMedia,deleteMedia,uploadMaxImageBytes,uploadMaxVideoBytes,leads,removeLead} from '../../../lib/store.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';
const response=(body,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'}});
function bundled(){return fs.readdirSync(path.join(process.cwd(),'public/images')).filter(n=>/^visual-[a-f0-9]+\.(png|webp|svg|jpg)$/.test(n)).map(n=>({id:n,url:'/images/'+n,name:n,bundled:true}));}
export async function GET(req){if(!auth(req))return response({error:'Sign in required',configured:configured()},401);try{const state=await load();return response({...await summary(state),media:[...await listMedia(),...bundled(),{id:'og',name:'Social preview',url:'/og.jpg'},{id:'favicon',name:'Favicon',url:'/favicon.svg'}],leads:await leads(),uploadMaxImageBytes:uploadMaxImageBytes(),uploadMaxVideoBytes:uploadMaxVideoBytes()});}catch(error){console.error('[CMS API] read failed',{name:error?.name||'UnknownError',status:error?.status});return response({error:error?.status===503?error.message:'Unable to read CMS data'},error?.status===503?503:500);}}
async function body(req,max){const chunks=[];let total=0;const reader=req.body?.getReader();if(!reader)throw Error('Missing request body');try{while(true){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>max){await reader.cancel();const e=Error('Request too large');e.status=413;throw e;}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}return Buffer.concat(chunks);}
export async function POST(req){if(!sameOrigin(req))return response({error:'Invalid request origin. Check APP_ORIGIN configuration.'},403);
 try{if(req.headers.get('content-type')?.startsWith('application/octet-stream')){if(!auth(req))return response({error:'Sign in required'},401);const item=await saveMedia(req.body,decodeURIComponent(req.headers.get('x-filename')||'image'));return response({item});}
 const data=JSON.parse((await body(req,4*1024*1024)).toString('utf8'));
 if(data.action==='login'){if(!configured())return response({error:'Configure CMS_PASSWORD and CMS_SECRET on the server first.'},503);if(!rateLimit('login-global',30,15*60*1000))return response({error:'Too many attempts. Try again in 15 minutes.'},429);if(!passwordOK(data.password))return response({error:'Incorrect password'},401);const r=response({ok:true});r.cookies.set(COOKIE,token(),cookieOptions());return r;}
 if(!auth(req))return response({error:'Sign in required'},401);
 if(data.action==='logout'){const r=response({ok:true});r.cookies.set(COOKIE,'',{...cookieOptions(),maxAge:0});return r;}
 if(data.action==='save')return response(await summary(await saveDraft(data.draft,data.revision)));
 if(data.action==='publish')return response(await summary(await publish(data.revision)));
 if(data.action==='restore')return response(await summary(await restore(data.id,data.revision)));
 if(data.action==='resetPage')return response(await summary(await resetPage(data.path,data.revision)));
 if(data.action==='deleteLead'){await removeLead(String(data.id));return response({leads:await leads()});}
 if(data.action==='deleteMedia'){await deleteMedia(String(data.id));return response({media:[...await listMedia(),...bundled(),{id:'og',name:'Social preview',url:'/og.jpg'},{id:'favicon',name:'Favicon',url:'/favicon.svg'}]});}
 return response({error:'Unknown action'},400);
 }catch(error){if(error.status===409||error.status===413||error.status===415||error.status===503)return response({error:error.message},error.status);if(error.code){console.error('[CMS API] storage operation failed',{name:error?.name||'UnknownError',code:error.code});return response({error:'Storage operation failed. Check server permissions and configuration.'},500);}return response({error:error.message||'Invalid request'},error.status||400);}}
