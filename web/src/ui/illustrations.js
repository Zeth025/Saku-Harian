// The JPEG bytes are bundled into the HTML and decoded once per illustration.
// WebViewClient can intercept/block `data:` URLs, whereas blob: resources are
// handled internally by WebView and require neither network nor extra permissions.
import web3SavingsSticker from '../assets/web3-sticker.jpg';

let web3Url;
function offlineImageUrl(dataUrl) {
  const binary=atob(dataUrl.slice(dataUrl.indexOf(',')+1));
  const bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes],{type:'image/jpeg'}));
}
export function mossScenery() {
  return `<svg class="theme-scene-art moss-art" viewBox="0 0 640 280" preserveAspectRatio="xMidYMid slice" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="moss-dawn" x2="0" y2="1"><stop stop-color="#f7eac7"/><stop offset="1" stop-color="#b1c29b"/></linearGradient></defs>
    <path fill="url(#moss-dawn)" d="M0 0h640v280H0z"/><circle fill="#f6cc80" cx="508" cy="70" r="48"/>
    <path fill="#a9b898" d="M0 118Q71 72 134 116t136 3q85-74 178-13 86-37 192-7v181H0Z"/>
    <path fill="#839a71" d="M0 181q108-55 193-8 90 33 166-12 111-54 281 6v113H0Z"/>
    <path fill="#69825c" d="M0 223q87-55 195-23 107 39 189 1 122-54 256-16v95H0Z"/>
    <path fill="#b5ad7b" d="M300 280q122-95 340-74v74Z"/>
    <path fill="#476b50" d="M625 201q-4-75-50-113l34 8-10-56 24 30 17-25v153Z"/>
    <g class="moss-bear">
      <ellipse cx="466" cy="237" rx="76" ry="12" fill="#394534" opacity=".24"/>
      <path fill="#332b29" d="M432 158q-39-8-45 31-2 20 15 32l-8 8q-3 10 16 10h25l9-20 35-3 9 22h27q12-1 10-10l-13-16q16-23-7-47-34-29-73-7Z"/>
      <path fill="#493833" d="M447 161q-44-14-58 20-8 20 6 25 10 1 18-19l20-10Z"/>
      <circle cx="436" cy="106" r="17" fill="#322927"/><circle cx="493" cy="107" r="17" fill="#322927"/>
      <circle cx="436" cy="106" r="9" fill="#906454"/><circle cx="493" cy="107" r="9" fill="#906454"/>
      <path fill="#45352f" d="M419 131q7-29 46-30 41 1 49 37 4 30-43 36-49-3-52-29Z"/>
      <ellipse cx="475" cy="146" rx="28" ry="18" fill="#c69a67"/><ellipse cx="482" cy="140" rx="10" ry="6" fill="#2b2421"/>
      <path d="M482 146q-1 8-9 6" stroke="#392d29" stroke-width="2" fill="none" stroke-linecap="round"/>
      <circle cx="446" cy="131" r="4" fill="#211e1b"/><circle cx="493" cy="129" r="4" fill="#211e1b"/>
      <path fill="#73915c" d="M430 158q35 17 70-1l5 12-26 11-15 18-14-18-23-9Z"/>
      <path fill="#d98748" d="M495 183h39l-3 9q8 8 5 21-4 13-22 13-20 0-24-13-2-11 8-21Z"/>
      <path fill="#e9b75d" d="M490 183q18-9 48-3l-2 8h-44Z"/><path fill="#78945a" d="M516 182q-1-13 15-13-2 11-15 13Z"/>
      <path fill="#4a3932" d="M481 188q8-6 14 1l9 13q1 12-9 12-12-5-15-18Z"/>
    </g>
    <path d="M590 247q-9-21-30-27m29 25q4-21 24-34m-25 38q20-13 46-11m-262 17q-8-19-28-24m30 25q9-18 25-24" fill="none" stroke="#50734c" stroke-width="5" stroke-linecap="round"/>
  </svg>`;
}
export function web3Sticker() {
  if(!web3Url) web3Url=offlineImageUrl(web3SavingsSticker);
  return `<img class="theme-scene-art web3-art" src="${web3Url}" alt="" aria-hidden="true">`;
}
