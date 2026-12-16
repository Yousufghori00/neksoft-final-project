import {createHash,createHmac,timingSafeEqual,randomBytes} from 'node:crypto';
export const COOKIE='neksoft_cms_session';
const maxAge=8*60*60;
export function configured(){return typeof process.env.CMS_PASSWORD==='string'&&process.env.CMS_PASSWORD.length>=12&&!process.env.CMS_PASSWORD.startsWith('replace-with-')&&typeof process.env.CMS_SECRET==='string'&&process.env.CMS_SECRET.length>=32&&!process.env.CMS_SECRET.startsWith('replace-with-');}
const hash=v=>createHash('sha256').update(String(v)).digest();
const equal=(a,b)=>timingSafeEqual(hash(a),hash(b));
const sign=v=>createHmac('sha256',process.env.CMS_SECRET).update(v).digest('base64url');
export function passwordOK(v){return configured()&&typeof v==='string'&&equal(v,process.env.CMS_PASSWORD);}
export function token(){if(!configured())throw Error('CMS credentials not configured');const value=String(Date.now()+maxAge*1000)+'.'+randomBytes(24).toString('hex');return value+'.'+sign(value);}
export function validToken(t){if(!configured()||typeof t!=='string'||t.length>200)return false;const [expires,nonce,signature,...rest]=t.split('.');return !rest.length&&!!signature&&/^\d+$/.test(expires)&&Number(expires)>Date.now()&&Number(expires)<=Date.now()+maxAge*1000+1000&&/^[a-f0-9]{48}$/.test(nonce||'')&&equal(signature,sign(expires+'.'+nonce));}
export function auth(req){return validToken(req.cookies.get(COOKIE)?.value);}
export function cookieOptions(){return {httpOnly:true,sameSite:'strict',secure:process.env.CMS_COOKIE_SECURE!=='false',path:'/',maxAge};}


export function sameOrigin(req) {
  const origin = req.headers.get('origin');
  const expected = process.env.APP_ORIGIN;

  console.log('CMS ORIGIN DEBUG:', {
    origin,
    expected,
    host: req.headers.get('host'),
    forwardedHost: req.headers.get('x-forwarded-host'),
    forwardedProto: req.headers.get('x-forwarded-proto')
  });

  if (!origin || !expected) return false;

  try {
    return new URL(origin).origin === new URL(expected).origin;
  } catch {
    return false;
  }
}


const attempts=new Map();export function rateLimit(key,limit,windowMs){const now=Date.now();if(attempts.size>5000)for(const [k,v] of attempts)if(v.until<now)attempts.delete(k);if(attempts.size>10000&&!attempts.has(key))return false;let v=attempts.get(key);if(!v||v.until<now)v={n:0,until:now+windowMs};v.n++;attempts.set(key,v);return v.n<=limit;}
