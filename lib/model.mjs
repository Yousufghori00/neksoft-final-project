import seed from './seed.mjs';
export const DEFAULT=seed;
export const LAYOUTS=['approved','editorial','enterprise','showcase','compact'];
export const VARIANTS=['approved','centered','stacked','reversed','wide','dark','light'];
export const FONTS=['approved','system','modern','editorial'];
const TAGS=new Set('header footer nav main section div span p h1 h2 h3 h4 h5 h6 a img video button article small strong em b i br hr svg path details summary form label input select option textarea aside ul ol li figure figcaption blockquote table thead tbody tr th td'.split(' '));
const VOID=new Set(['img','input','br','hr']);
const ATTRS=new Set('class id tabindex aria-label aria-labelledby aria-hidden aria-current aria-pressed aria-live aria-expanded role data-project data-filter data-detail target rel href src alt width height decoding loading type name required autocomplete rows placeholder value checked selected disabled viewBox stroke-linejoin stroke-linecap stroke-width stroke fill d style controls autoplay muted loop playsinline preload poster'.split(' '));
export function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
const str=(v,n=5000)=>{if(typeof v!=='string'||v.length>n)throw Error('Invalid or oversized text field');return v;};
const pick=(v,values)=>{if(!values.includes(v))throw Error('Invalid option');return v;};
const bool=v=>{if(typeof v!=='boolean')throw Error('Invalid boolean');return v;};
export function validPath(p){return typeof p==='string'&&p.length<=180&&(p==='/'||/^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*\/){1,6}$/.test(p))&&!/^\/(?:api|cms|media|_next|images|robots|sitemap|favicon)(?:\/|$)/.test(p);}
export function safeLink(s){return typeof s==='string'&&s.length<=2048&&!/[\u0000-\u0020\\]/.test(s)&&(/^(\/(?!\/)|#|https:\/\/|mailto:|tel:)/i.test(s));}
function safeMedia(s,extensions,bundled){
 if(typeof s!=='string')return false;
 const path=new RegExp(`^/media/[a-f0-9-]{36}\\.(?:${extensions})$`);
 const local=bundled?new RegExp(`^/(?:images/visual-[a-f0-9]+\\.(?:png|svg|webp|jpg)|media/[a-f0-9-]{36}\\.(?:${extensions})|og\\.jpg|favicon\\.svg)$`):path;
 if(local.test(s))return true;
 let url;try{url=new URL(s);}catch{return false;}
 if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||!path.test(url.pathname))return false;
 return [process.env.AWS_CLOUDFRONT_DOMAIN,process.env.R2_PUBLIC_BASE].some(domain=>{if(!domain)return false;try{const expected=new URL(/^https:\/\//i.test(domain)?domain:`https://${domain}`);return expected.protocol==='https:'&&!expected.username&&!expected.password&&!expected.port&&expected.pathname==='/'&&!expected.search&&!expected.hash&&url.origin===expected.origin;}catch{return false;}});
}
export const safeImage=s=>safeMedia(s,'png|jpg|webp|gif|avif',true);
export const safeVideo=s=>safeMedia(s,'mp4|webm|mov',false);
const color=s=>{if(s===''||/^#[0-9a-f]{6}$/i.test(s))return s;throw Error('Use a six-digit hex color');};
function safeStyle(s){return s.split(';').filter(Boolean).every(t=>/^\s*(?:--accent\s*:\s*#[a-f\d]{3,8}|height\s*:\s*\d{1,3}%|--[a-z-]+\s*:\s*(?:#[a-f\d]{3,8}|\d{1,3}%)|background-image\s*:\s*url\('(?:\/(?:images\/visual-[a-f0-9]+\.(?:png|svg|webp|jpg)|media\/[a-f0-9-]{36}\.(?:png|jpg|webp|gif|avif)))'\))\s*$/i.test(t));}
export function validateTree(n,depth=0,ctx={count:0}){
 if(++ctx.count>20000||depth>40)throw Error('Section too complex');
 if(typeof n==='string')return str(n,20000);
 if(!Array.isArray(n)||n.length!==3||!TAGS.has(n[0])||!n[1]||Array.isArray(n[1])||typeof n[1]!=='object'||!Array.isArray(n[2]))throw Error('Invalid content block');
 const [tag,attrs,children]=n,a={};
 for(const [k,v] of Object.entries(attrs)){
  if(!ATTRS.has(k))throw Error('Unsupported attribute: '+k);
  str(v,20000);if(k==='href'&&!safeLink(v))throw Error('Link must be a relative path, HTTPS, mailto or tel');
   if(k==='src'&&tag==='img'&&!safeImage(v))throw Error('Choose an image from the media library');
   if(k==='src'&&tag==='video'&&!safeVideo(v))throw Error('Choose a video from the media library');
   if(k==='poster'&&tag==='video'&&v&&!safeImage(v))throw Error('Choose a poster from the media library');
  if(k==='style'&&!safeStyle(v))throw Error('Unsupported inline style');
  if(k==='target'&&!['_blank','_self'].includes(v))throw Error('Invalid link target');
  if(k==='id'&&!/^[A-Za-z][\w:-]{0,100}$/.test(v))throw Error('Invalid element ID');
  a[k]=v;
 }
  if(a.target==='_blank')a.rel='noopener noreferrer';
  if(tag==='video'){
   if(!a.src||children.length)throw Error('Video must have a media library source and no child elements');
   if(!Object.hasOwn(a,'controls'))a.controls='';
  }
  return [tag,a,VOID.has(tag)?[]:children.map(c=>validateTree(c,depth+1,ctx))];
}
export function validateSnapshot(input){
 if(!input||!input.pages||!input.settings||!input.redirects||typeof input.pages!=='object'||Array.isArray(input.pages))throw Error('Invalid website data');
 const s=input.settings;let base;try{base=new URL(s.baseUrl)}catch{throw Error('Invalid site URL')};if(base.protocol!=='https:'||base.username||base.password||base.pathname!=='/'||base.search||base.hash)throw Error('Canonical site URL must be an HTTPS origin');
 const settings={siteName:str(s.siteName,100),baseUrl:base.origin,defaultLayout:pick(s.defaultLayout,LAYOUTS),primary:color(s.primary),navy:color(s.navy),background:color(s.background),text:color(s.text),muted:color(s.muted),font:pick(s.font,FONTS),radius:pick(s.radius,['approved','square','soft','round']),motion:bool(s.motion),logo:str(s.logo,300),favicon:str(s.favicon,300),ogImage:str(s.ogImage,300),telephone:str(s.telephone,100),contactEnabled:bool(s.contactEnabled),header:validateTree(s.header),footer:validateTree(s.footer)};
 if(settings.header[0]!=='header'||settings.footer[0]!=='footer')throw Error('Invalid header/footer');
 for(const v of [settings.logo,settings.favicon,settings.ogImage])if(v&&!safeImage(v))throw Error('Choose an image from the media library for brand settings');
 const entries=Object.entries(input.pages);if(entries.length>250||!Object.hasOwn(input.pages,'/'))throw Error('Homepage required; maximum 250 pages');const pages={};
 for(const [path,p] of entries){if(!validPath(path)||!p||!Array.isArray(p.sections)||p.sections.length>100)throw Error('Invalid page: '+path);const ids=new Set();
  pages[path]={title:str(p.title,200),description:str(p.description,1000),heading:str(p.heading,200),image:str(p.image,300),layout:pick(p.layout,['inherit',...LAYOUTS]),indexable:bool(p.indexable),sections:p.sections.map(x=>{const id=str(x.id,100);if(ids.has(id))throw Error('Duplicate section ID');ids.add(id);const node=validateTree(x.node);if(!Array.isArray(node)||!['section','div','article','aside'].includes(node[0]))throw Error('Invalid section root');return {id,name:str(x.name,150),variant:pick(x.variant,VARIANTS),hidden:bool(x.hidden),node};})};
  if(pages[path].image&&!safeImage(pages[path].image))throw Error('Invalid sharing image');
 }
 const redirects={};for(const [from,to] of Object.entries(input.redirects)){if(!validPath(from)||!validPath(to)||from===to||Object.hasOwn(pages,from)||!Object.hasOwn(pages,to))throw Error('Redirect must point from an unused path to an existing page: '+from);redirects[from]=to;}
 return {settings,pages,redirects};
}
export function renderTree(node,ctx={}){
 if(typeof node==='string')return esc(node);let [tag,attrs,children]=node;const a={...attrs};
 if(ctx.header&&tag==='a'){if(a.href===ctx.path)a['aria-current']='page';else delete a['aria-current'];}
 const brand=ctx.brand||((tag==='a')&&String(a.class||'').split(' ').includes('brand'));
 if(brand&&tag==='img'&&ctx.settings?.logo){a.src=ctx.settings.logo;a.alt=ctx.settings.siteName+' logo';}
 if(ctx.settings?.contactEnabled&&tag==='form'&&String(a.class||'').includes('contactform'))a['aria-label']='Send project enquiry';
 let html='<'+tag+Object.entries(a).map(([k,v])=>' '+k+'="'+esc(v)+'"').join('')+'>';
 if(VOID.has(tag))return html;
 if(ctx.settings?.contactEnabled&&tag==='label'&&String(a.class||'').includes('consent'))return html+'<input type="checkbox" name="consent" required> I agree that Neksoft may store and use my details to respond to this enquiry. <a href="/privacy/">Privacy notice</a></label>';
 if(ctx.settings?.contactEnabled&&tag==='button'&&a.type==='submit'&&children.some(x=>typeof x==='string'&&x.includes('Download project brief')))return html+'Send enquiry</button>';
 if(ctx.settings?.contactEnabled&&tag==='p'&&String(a.class||'').includes('formnote'))return html+'Your enquiry will be securely stored for Neksoft to respond.</p>';
 return html+children.map(x=>renderTree(x,{...ctx,brand})).join('')+'</'+tag+'>';
}
export function renderPage(snapshot,path){const p=snapshot.pages[path];if(!p)return null;const s=snapshot.settings;
 const shell=renderTree(s.header,{header:true,path,settings:s})+'<main id="main" tabindex="-1">'+p.sections.filter(x=>!x.hidden).map(x=>{const n=x.node;if(x.variant==='approved')return renderTree(n,{settings:s});return renderTree([n[0],{...n[1],class:(n[1].class||'')+' cms-section-'+x.variant},n[2]],{settings:s});}).join('')+'</main>'+renderTree(s.footer,{settings:s});
 const props={'data-layout':p.layout==='inherit'?s.defaultLayout:p.layout,'data-font':s.font,'data-radius':s.radius,'data-motion':s.motion?'on':'off','data-contact':s.contactEnabled?'live':'demo','data-theme':s.primary||s.navy||s.background||s.text||s.muted?'custom':'approved'};
 const css=[['--blue',s.primary],['--navy',s.navy],['--paper',s.background],['--ink',s.text],['--muted',s.muted]].filter(([,v])=>v).map(([k,v])=>k+':'+v).join(';');
 return '<div id="site"'+Object.entries(props).map(([k,v])=>' '+k+'="'+esc(v)+'"').join('')+(css?' style="'+esc(css)+'"':'')+'><div aria-hidden="true" class="progressline"></div><a class="skip" href="#main">Skip to content</a>'+shell+'</div>';
}
export function metadataFor(snapshot,path){const p=snapshot.pages[path],s=snapshot.settings;if(!p)return {title:'Page not found',robots:{index:false,follow:false}};const canonical=s.baseUrl+path, index=process.env.SITE_INDEXABLE==='true'&&p.indexable, image=p.image&&!p.image.endsWith('.svg')?p.image:s.ogImage||'/og.jpg',socialImage=/^https:\/\//i.test(image)?image:s.baseUrl+image;return {title:p.title,description:p.description,robots:{index,follow:index},alternates:{canonical},openGraph:{title:p.title,description:p.description,url:canonical,siteName:s.siteName,type:path.startsWith('/insights/')?'article':'website',images:[socialImage]},twitter:{card:'summary_large_image',title:p.title,description:p.description,images:[socialImage]},icons:{icon:s.favicon||'/favicon.svg'}};}
export function schemaFor(snapshot,path){const s=snapshot.settings,p=snapshot.pages[path],bits=path.split('/').filter(Boolean);const crumbs=[{'@type':'ListItem',position:1,name:'Home',item:s.baseUrl+'/'}];if(bits.length>1){const parent='/'+bits[0]+'/';if(snapshot.pages[parent])crumbs.push({'@type':'ListItem',position:2,name:snapshot.pages[parent].heading,item:s.baseUrl+parent});}if(bits.length)crumbs.push({'@type':'ListItem',position:crumbs.length+1,name:p.heading,item:s.baseUrl+path});const schema=[{'@context':'https://schema.org','@type':'Organization',name:s.siteName,url:s.baseUrl+'/',telephone:s.telephone,...(s.logo?{logo:/^https:\/\//i.test(s.logo)?s.logo:s.baseUrl+s.logo}:{})},{'@context':'https://schema.org','@type':'WebPage',name:p.title,description:p.description,url:s.baseUrl+path}];if(bits.length)schema.push({'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:crumbs});return schema;}
