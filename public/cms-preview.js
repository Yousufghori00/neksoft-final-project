// Draft review must never navigate to live links or send enquiry data.
document.addEventListener('click',e=>{if(e.target.closest('a'))e.preventDefault()},true);
document.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation()},true);
