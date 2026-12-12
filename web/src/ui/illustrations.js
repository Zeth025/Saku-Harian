// The JPEG bytes are bundled into the HTML and decoded once per illustration.
// WebViewClient can intercept/block `data:` URLs, whereas blob: resources are
// handled internally by WebView and require neither network nor extra permissions.
import hifiLandscape from '../assets/hifi-landscape.jpg';
import hifiLandscapeSky from '../assets/hifi-landscape-sky.jpg';
import hifiLandscapeMint from '../assets/hifi-landscape-mint.jpg';
import web3SavingsSticker from '../assets/web3-sticker.jpg';

const hifiImages = {sun:hifiLandscape, sky:hifiLandscapeSky, mint:hifiLandscapeMint};
const hifiUrls = Object.create(null);
let web3Url;
function offlineImageUrl(dataUrl) {
  const binary=atob(dataUrl.slice(dataUrl.indexOf(',')+1));
  const bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes],{type:'image/jpeg'}));
}
function hifiImageUrl(palette) {
  const key = Object.prototype.hasOwnProperty.call(hifiImages,palette) ? palette : 'sun';
  if (!hifiUrls[key]) hifiUrls[key]=offlineImageUrl(hifiImages[key]);
  return hifiUrls[key];
}
export function hifiScenery(palette) {
  return `<img class="theme-scene-art hifi-art" src="${hifiImageUrl(palette)}" alt="" aria-hidden="true">`;
}
// Swap the actual bundled landscape without rerendering the page or touching
// an in-progress form when the accent changes in Settings.
export function updateHifiScenery(palette, container) {
  const image=container.querySelector('.hifi-art');
  if (image) image.src=hifiImageUrl(palette);
}
export function web3Sticker() {
  if(!web3Url) web3Url=offlineImageUrl(web3SavingsSticker);
  return `<img class="theme-scene-art web3-art" src="${web3Url}" alt="" aria-hidden="true">`;
}
