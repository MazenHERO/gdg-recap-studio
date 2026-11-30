import { scorePixels, selectPhotos, slots, captions, cropWindow } from './selection.mjs';
const $ = id => document.getElementById(id);
const canvas = $('art');
let photos = [];
let chosen = [];
let activePhoto = 0;
let draft;
let savedImage;
let busy = false;
let shared = false;
let ai = false;
let teamCode = sessionStorage.getItem('gdg-code') || '';
const tell = message => $('status').textContent = message;
const option = (value, label) => new Option(label, value);
const dateLabel = date => new Intl.DateTimeFormat(undefined, {dateStyle:'medium', timeZone:'UTC'}).format(new Date(date + 'T00:00:00Z'));
const auth = () => ({'X-Team-Code':teamCode, 'Content-Type':'application/json'});
const api = path => new URL('./api/' + path, location.href);
const readImage = src => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = reject;
  img.src = src;
});
function resized(img, side) {
  const output = document.createElement('canvas');
  const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
  output.width = Math.max(1, Math.round(img.naturalWidth * scale));
  output.height = Math.max(1, Math.round(img.naturalHeight * scale));
  output.getContext('2d').drawImage(img, 0, 0, output.width, output.height);
  return output.toDataURL('image/jpeg', .83);
}
function renderPhotos() {
  $('photos').replaceChildren(...photos.map(photo => {
    const item = document.createElement('div');
    item.className = 'thumb';
    const img = document.createElement('img');
    img.src = photo.thumb;
    img.alt = photo.name;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.ariaLabel = 'Remove ' + photo.name;
    remove.disabled = busy;
    remove.onclick = () => {
      photos = photos.filter(current => current !== photo);
      URL.revokeObjectURL(photo.url);
      renderPhotos();
      if (draft && !savedImage) controls();
    };
    item.append(img, remove);
    return item;
  }));
  $('photo-count').textContent = photos.length ? `${photos.length} photos added` : 'Add at least 4 photos for a full collage.';
}
function setBusy(value) {
  busy = value;
  $('files').disabled = value;
  $('generate').disabled = value;
  $('generate').textContent = value ? 'Working…' : 'Generate recap';
  renderPhotos();
}
async function addPhotos(files) {
  if (busy) return;
  setBusy(true);
  let skipped = 0;
  try {
    for (const file of files) {
      if (photos.length >= 60 || file.size > 30 * 1024 * 1024) { skipped++; continue; }
      const url = URL.createObjectURL(file);
      try {
        const img = await readImage(url);
        const sample = document.createElement('canvas');
        sample.width = sample.height = 24;
        const context = sample.getContext('2d', {willReadFrequently:true});
        context.drawImage(img, 0, 0, 24, 24);
        const score = scorePixels(context.getImageData(0, 0, 24, 24).data, 24, 24);
        photos.push({id:crypto.randomUUID(), name:file.name, img, url, thumb:resized(img, 360), ...score});
      } catch {
        URL.revokeObjectURL(url);
        skipped++;
      }
    }
    tell(skipped ? `Skipped ${skipped} files. Add up to 60 browser-supported photos, 30 MB each.` : '');
  } finally { setBusy(false); }
}
$('files').onchange = event => {
  addPhotos(Array.from(event.target.files));
  event.target.value = '';
};
$('drop').ondragover = event => { event.preventDefault(); $('drop').classList.add('drag'); };
$('drop').ondragleave = () => $('drop').classList.remove('drag');
$('drop').ondrop = event => {
  event.preventDefault();
  $('drop').classList.remove('drag');
  addPhotos(Array.from(event.dataTransfer.files));
};
function draw() {
  const frame = canvas.closest('.canvas-frame');
  const thumbnail = !savedImage && chosen[0]?.photo.thumb;
  const backdrop = thumbnail ? `url("${thumbnail}")` : 'none';
  if (frame.style.getPropertyValue('--stage-image') !== backdrop) {
    frame.style.setProperty('--stage-image', backdrop);
  }
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 1080, 1350);
  if (savedImage) { ctx.drawImage(savedImage, 0, 0, 1080, 1350); return; }
  slots(chosen.length).forEach(([x,y,w,h], index) => {
    const {photo, cropX, cropY, zoom} = chosen[index];
    const img = photo.img;
    const crop = cropWindow(img.naturalWidth, img.naturalHeight, w, h, zoom, cropX, cropY);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x,y,w,h,16);
    ctx.clip();
    ctx.drawImage(img, crop.x, crop.y, crop.width, crop.height, x, y, w, h);
    ctx.restore();
  });
  ['#4285f4','#ea4335','#fbbc04','#34a853'].forEach((color,index) => {
    ctx.fillStyle = color;
    ctx.fillRect(36 + 255 * index, 1114, 243, 7);
  });
  ctx.fillStyle = '#202124';
  ctx.font = 'bold 52px Arial';
  const words = draft.title.split(/\s+/);
  const lines = words.reduce((rows, word) => {
    const last = rows.at(-1);
    if (last && ctx.measureText(last + ' ' + word).width <= 1008) rows[rows.length-1] += ' ' + word;
    else rows.push(word);
    return rows;
  }, []);
  if (lines.length > 2) {
    ctx.font = 'bold 40px Arial';
    ctx.fillText(draft.title, 36, 1198, 1008);
  } else lines.forEach((line, index) => ctx.fillText(line, 36, 1186 + index*57, 1008));
  ctx.fillStyle = '#3c4043';
  ctx.font = '26px Arial';
  const logo = $('export-logo');
  const hasLogo = logo.complete && logo.naturalWidth > 0;
  if (hasLogo) ctx.drawImage(logo,36,1261,66,66);
  ctx.fillText('GDG  /  SESSION RECAP',hasLogo ? 113 : 36,1306);
  ctx.textAlign = 'right';
  ctx.fillText(dateLabel(draft.date),1044,1306);
  ctx.textAlign = 'left';
}
$('export-logo').addEventListener('load', () => { if (draft && !savedImage) draw(); });
function selectPhoto(index) {
  if (!chosen[index] || savedImage || index === activePhoto) return;
  activePhoto = index;
  controls();
}

function renderPhotoTargets() {
  const targets = $('photo-targets');
  targets.hidden = Boolean(savedImage);
  targets.replaceChildren();
  if (savedImage) return;
  slots(chosen.length).forEach(([x, y, width, height], index) => {
    const target = document.createElement('button');
    target.type = 'button';
    target.className = 'photo-target';
    target.dataset.photoIndex = index;
    target.setAttribute('aria-label', index ? 'Edit photo ' + (index + 1) : 'Edit featured photo');
    Object.assign(target.style, {
      left: (x / canvas.width * 100) + '%',
      top: (y / canvas.height * 100) + '%',
      width: (width / canvas.width * 100) + '%',
      height: (height / canvas.height * 100) + '%'
    });
    target.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse' || event.pointerType === 'pen') selectPhoto(index);
    });
    target.addEventListener('focus', () => selectPhoto(index));
    target.addEventListener('click', () => selectPhoto(index));
    targets.append(target);
  });
}

function controls() {
  const tile = chosen[activePhoto];
  if (!tile || savedImage) return;
  $('current-photo').textContent = activePhoto ? 'Editing photo ' + (activePhoto + 1) : 'Editing featured photo';
  for (const target of $('photo-targets').children) {
    target.setAttribute('aria-pressed', String(Number(target.dataset.photoIndex) === activePhoto));
  }
  $('swap').replaceChildren(option('', 'Choose replacement'), ...photos.filter(photo => !chosen.some(slot => slot.photo === photo)).map(photo => option(photo.id,photo.name)));
  $('swap').disabled = $('swap').options.length === 1 || busy;
  $('featured').disabled = activePhoto === 0;
  $('crop-x').value = tile.cropX;
  $('crop-y').value = tile.cropY;
  $('crop-zoom').value = tile.zoom;
  $('crop-zoom-value').value = tile.zoom + '%';
}
function show(result) {
  $('empty').hidden = true;
  canvas.hidden = false;
  document.getElementById("preview-art").hidden = false;
  $('result').hidden = false;
  const editing = !savedImage;
  $('photo-editor').hidden = !editing;
  $('editor-layout').classList.toggle('is-editing', editing);
  document.querySelector('.workspace').classList.toggle('has-editor', editing);
  $('badge').textContent = savedImage ? 'Saved recap' : `${chosen.length}-photo collage`;
  $('social').value = result.social;
  $('whatsapp').value = result.whatsapp;
  activePhoto = 0;
  renderPhotoTargets();
  controls();
  draw();
}
const makeSlot = photo => ({photo,cropX:50,cropY:50,zoom:100});
$('swap').onchange = event => {
  const photo = photos.find(entry => entry.id === event.target.value);
  if (!photo) return;
  chosen[activePhoto] = makeSlot(photo);
  controls();
  draw();
};
$('featured').onclick = () => {
  const index = activePhoto;
  [chosen[0], chosen[index]] = [chosen[index], chosen[0]];
  activePhoto = 0;
  controls();
  draw();
};
for (const [id, key, dimension] of [['crop-x','cropX','width'], ['crop-y','cropY','height']]) {
  $(id).oninput = event => {
    const index = activePhoto;
    const tile = chosen[index];
    const {naturalWidth, naturalHeight} = tile.photo.img;
    const image = {width:naturalWidth, height:naturalHeight};
    const [, , width, height] = slots(chosen.length)[index];
    const crop = cropWindow(naturalWidth, naturalHeight, width, height, tile.zoom);
    tile[key] = Number(event.target.value);
    if (tile[key] !== 50 && image[dimension] - crop[dimension] < 1) {
      tile.zoom = 115;
      $('crop-zoom').value = tile.zoom;
      $('crop-zoom-value').value = tile.zoom + '%';
    }
    draw();
  };
}
$('crop-zoom').oninput = event => {
  const tile = chosen[activePhoto];
  tile.zoom = Number(event.target.value);
  $('crop-zoom-value').value = tile.zoom + '%';
  draw();
};
$('session').onsubmit = async event => {
  event.preventDefault();
  if (busy) return;
  const details = Object.fromEntries(['title','date','author','highlight','resource'].map(id => [id,$(id).value.trim()]));
  if (!details.title || !photos.length) { tell('Enter a session name and add at least one photo.'); return; }
  if (details.resource && !/^https?:\/\//i.test(details.resource)) { tell('Use an HTTPS or HTTP resources link.'); return; }
  setBusy(true);
  let selection = selectPhotos(photos,$('count').value);
  let copy = captions(details);
  let note = '';
  if (ai && teamCode && $('use-ai').checked) {
    try {
      const candidates = selectPhotos(photos, Math.min(24, photos.length));
      const response = await fetch(api('generate'), {method:'POST',headers:auth(),body:JSON.stringify({
        details, count:selection.length, photos:candidates.map(photo => ({id:photo.id,image:photo.thumb}))
      })});
      if (!response.ok) throw Error();
      const result = await response.json();
      const picked = result.ids.map(id => candidates.find(photo => photo.id === id));
      if (picked.length !== selection.length || picked.includes(undefined) || new Set(picked).size !== picked.length) throw Error();
      selection = picked;
      copy = {social:result.social, whatsapp:result.whatsapp};
    } catch { note = 'GPT was unavailable. The recap uses the built-in photo selector and captions.'; }
  }
  draft = details;
  chosen = selection.map(makeSlot);
  savedImage = undefined;
  setBusy(false);
  show(copy);
  const preview = $('preview-heading');
  const top = preview.getBoundingClientRect().top;
  if (top < 0 || top > window.innerHeight / 3) preview.scrollIntoView({block:'start'});
  tell(note || (chosen.length < 4 ? 'Add more photos and regenerate for a four- or five-photo collage.' : ''));
};
const filename = () => draft.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'') || 'gdg-recap';
const sharePNG = $('share-png');
if (!window.GDGAndroid && navigator.share && navigator.canShare) {
  sharePNG.hidden = false;
  sharePNG.onclick = async () => {
    try {
      const encoded = canvas.toDataURL('image/png').split(',')[1];
      const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
      const file = new File([bytes], filename() + '.png', {type:'image/png'});
      if (!navigator.canShare({files:[file]})) {
        tell('Use Download PNG to save this image.');
        return;
      }
      await navigator.share({files:[file]});
    } catch (error) {
      if (error.name !== 'AbortError') tell('Use Download PNG to save this image.');
    }
  };
}

if (location.protocol === 'https:' && !window.GDGAndroid && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
$('download').onclick = () => {
  if (window.GDGAndroid) {
    const encoded = canvas.toDataURL('image/png').split(',')[1];
    window.GDGAndroid.savePng(filename() + '.png', encoded);
    return;
  }
  canvas.toBlob(blob => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename() + '.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }, 'image/png');
};
document.querySelectorAll('[data-copy]').forEach(button => button.onclick = async () => {
  const field = $(button.dataset.copy);
  try {
    if (window.GDGAndroid) window.GDGAndroid.copyText(field.value);
    else await navigator.clipboard.writeText(field.value);
    tell('Copied.');
  }
  catch { field.focus(); field.select(); tell('Text selected. Use your device’s copy command.'); }
});
const db = new Promise((resolve,reject) => {
  const request = indexedDB.open('gdg-recap-studio',1);
  request.onupgradeneeded = () => request.result.createObjectStore('recaps',{keyPath:'id'});
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
db.catch(() => {});
async function local(method, value) {
  const connection = await db;
  return new Promise((resolve,reject) => {
    const tx = connection.transaction('recaps', method === 'put' ? 'readwrite' : 'readonly');
    const request = tx.objectStore('recaps')[method](...(value === undefined ? [] : [value]));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}
$('save').onclick = async () => {
  const button = $('save');
  button.disabled = true;
  const record = {...draft,id:crypto.randomUUID(),savedAt:new Date().toISOString(),
    image:canvas.toDataURL('image/jpeg',.91), social:$('social').value, whatsapp:$('whatsapp').value,
    selected:savedImage ? draft.selected : chosen.map(({photo}) => photo.name) };
  try {
    if (shared && teamCode) {
      const response = await fetch(api('recaps'),{method:'POST',headers:auth(),body:JSON.stringify(record)});
      if (!response.ok) throw Error();
      tell('Saved to team history.');
    } else { await local('put',record); tell('Saved to history on this device.'); }
  } catch { tell('Could not save this recap. Your preview is still available to download.'); }
  finally { button.disabled = false; }
};
async function loadHistory() {
  const note = $('history-note');
  $('history-items').replaceChildren();
  $('connect').hidden = !shared;
  note.textContent = 'Loading recaps…';
  try {
    let records;
    if (teamCode && shared) {
      const response = await fetch(api('recaps'),{headers:auth()});
      if (response.status === 401) { note.textContent = 'Enter a valid team access code.'; return; }
      if (!response.ok) throw Error();
      records = await response.json();
      note.textContent = 'Showing team recaps.';
    } else {
      records = await local('getAll');
      note.textContent = shared ? 'Showing this device’s recaps. Connect to see the team history.' : 'Showing recaps saved on this device.';
    }
    if (!records.length) note.textContent += ' No recaps saved yet.';
    records.sort((a,b) => b.savedAt.localeCompare(a.savedAt)).forEach(record => {
      const button = document.createElement('button');
      button.className = 'quiet history-entry';
      const img = document.createElement('img');
      img.alt = '';
      if (record.image) img.src = record.image;
      const label = document.createElement('strong');
      label.textContent = record.title;
      const detail = document.createElement('span');
      detail.textContent = [dateLabel(record.date), record.author, record.selected?.join(', ')].filter(Boolean).join(' · ');
      label.append(detail);
      if (record.image) button.append(img); else button.classList.add('text-only');
      button.append(label);
      button.onclick = async () => {
        try {
          let entry = record;
          if (record.key) {
            const response = await fetch(api(record.key), {headers:auth()});
            if (!response.ok) throw Error();
            entry = await response.json();
          }
          savedImage = await readImage(entry.image);
          draft = entry;
          chosen = [];
          show(entry);
          $('history-dialog').close();
          tell('');
        } catch { note.textContent = 'This saved image could not be opened.'; }
      };
      $('history-items').append(button);
    });
  } catch { note.textContent = 'Recap history could not be loaded.'; }
}
$('history').onclick = () => { $('history-dialog').showModal(); loadHistory(); };
$('connect').onsubmit = event => {
  event.preventDefault();
  teamCode = $('code').value.trim();
  sessionStorage.setItem('gdg-code',teamCode);
  $('code').value = '';
  $('ai-label').hidden = !(ai && teamCode);
  loadHistory();
};
fetch(api('status')).then(response => response.ok ? response.json() : {}).then(settings => {
  shared = settings.shared === true;
  ai = settings.ai === true;
  $('ai-label').hidden = !(ai && teamCode);
}).catch(() => {});

