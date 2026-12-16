import Script from 'next/script';import './admin.css';
export const metadata={title:'Neksoft Studio | CMS',robots:{index:false,follow:false}};
export default function CMS(){return <div className="cms" id="cms-root"><div className="cms-loading">Loading Neksoft Studio…</div><Script src="/cms.js" strategy="afterInteractive"/></div>}
