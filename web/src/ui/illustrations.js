// The JPEG bytes are bundled into the HTML and decoded once per illustration.
// WebViewClient can intercept/block `data:` URLs, whereas blob: resources are
// handled internally by WebView and require neither network nor extra permissions.
import ghibliForest from '../assets/ghibli-forest.jpg';
import web3SavingsSticker from '../assets/web3-sticker.jpg';

let ghibliUrl, web3Url;
function offlineImageUrl(dataUrl) {
  const binary=atob(dataUrl.slice(dataUrl.indexOf(',')+1));
  const bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes],{type:'image/jpeg'}));
}
export function ghibliScenery() {
  if (!ghibliUrl) ghibliUrl=offlineImageUrl(ghibliForest);
  return `<img class="theme-scene-art ghibli-art" src="${ghibliUrl}" alt="Totoro dan bola jelaga di bawah pohon">`;
}
export function web3Sticker() {
  if(!web3Url) web3Url=offlineImageUrl(web3SavingsSticker);
  return `<img class="theme-scene-art web3-art" src="${web3Url}" alt="" aria-hidden="true">`;
}
