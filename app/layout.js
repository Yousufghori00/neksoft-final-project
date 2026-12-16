import './style.css';import './cms-layouts.css';
export const metadata={metadataBase:new URL('https://neksoft.com'),applicationName:'Neksoft',robots:{index:false,follow:false},icons:{icon:'/favicon.svg'}};
export default function Layout({children}){return <html lang="en"><body>{children}</body></html>}
