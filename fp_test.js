require('./core.js'); const JD=globalThis.JD; const prev=[]; let falseReject=0, caught=0;
for(let s=1;s<=300;s++){const {img}=JD.makeSample(s*7919); const fp=JD.fingerprint(img); if(JD.isReused(fp,prev))falseReject++; prev.push(fp);}
// same cards submitted again -> must be caught
for(let s=1;s<=300;s+=10){const {img}=JD.makeSample(s*7919); if(JD.isReused(JD.fingerprint(img),prev))caught++;}
// same water, same card, re-photographed (new lighting) -> must NOT be rejected
let rephotoRejected=0; for(let s=1;s<=100;s++){const lv=[2,1,1,1,1,1]; const {img}=JD.makeSample(900000+s,{levelIdx:lv}); const fp=JD.fingerprint(img); if(JD.isReused(fp,prev))rephotoRejected++; prev.push(fp);}
console.log({genuineNewPhotosWronglyRejected:falseReject+'/300', reusedPhotosCaught:caught+'/30', sameWaterNewPhotoRejected:rephotoRejected+'/100'});
