// 18 yaş altı koruması: tek yerde tanımlanır, arayüz ve çizim katmanı buradan okur.
export const ADULT_YEARS = 18;
export const isMinorYears = y => y < ADULT_YEARS - 0.001;
const MINOR_BLOCK = /tube|halter|strapless|straplez|camisole|keyhole|cut_?out|tank|bodice|bikini|swim|lingerie|corset|bra|micro|mini|slip|sheer|lace|backless|plunge|crop/i;
export const minorAllows = v => !v.adult && !MINOR_BLOCK.test(v.name);
// Zorunlu örtünün bağlandığı kemikler: omuzdan uyluk ortasına kadar
export const COVER_BONES = /^(root|spine0[1-5]|breast|clavicle|shoulder01|pelvis|upperleg01)(\.[LR])?$/;
// 18 yaş altında cilt dokusu kullanılmaz; seçili görünüm tipine göre düz ten rengi
export const minorTone = key => /african/.test(key || '') ? '#8d5a3c' : /asian/.test(key || '') ? '#d6a57e' : '#d9a891';
