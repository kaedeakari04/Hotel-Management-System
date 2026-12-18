const $ = (id) => document.getElementById(id);

function toast(message) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.textContent = message;
  document.body.append(t);
  setTimeout(() => t.remove(), 3500);
}

/* ===== Dashboard ===== */
document.querySelectorAll('[data-soon]').forEach((b) =>
  b.addEventListener('click', () => toast(b.dataset.soon + ': coming soon')));

/* ===== New Guest Registration ===== */
if ($('guestForm')) {
  const form = $('guestForm');
  let imageData = null;
  let stream = null;

  // Pansamantalang storage sa browser. Palitan ng database kapag may backend na.
  const loadGuests = () => {
    try { return JSON.parse(localStorage.getItem('guests')) || []; }
    catch { return []; }
  };

  const nextId = () => {
    const year = new Date().getFullYear();
    return `GST-${year}-${String(loadGuests().length + 1).padStart(4, '0')}`;
  };
  $('guestId').textContent = nextId();

  // Province required lang kapag Philippines
  $('country').addEventListener('change', () => {
    $('province').required = $('country').value === 'Philippines';
  });

  // ----- Field validations -----
  const val = (id) => $(id).value.trim();
  const isPH = () => $('country').value === 'Philippines';
  const same = (a, b) => String(a || '').toLowerCase().replace(/[\s-]/g, '') === b.toLowerCase().replace(/[\s-]/g, '');
  const taken = (key, id) => loadGuests().some((g) => val(id) && same(g[key], val(id)));
  const nameRule = (label, optional) => (v) => (!v && optional) || /^\p{L}[\p{L}\p{M} .'’-]{0,49}$/u.test(v) ? '' : `${label}: use letters only (up to 50).`;
  const age = (s) => {
    const [m, d, y] = s.split('/').map(Number);
    const now = new Date();
    return now.getFullYear() - y - (now < new Date(now.getFullYear(), m - 1, d) ? 1 : 0);
  };

  const rules = {
    firstName: nameRule('First name'),
    middleName: nameRule('Middle name', true),
    lastName: nameRule('Last name'),
    nationality: nameRule('Nationality'),
    birthDate: (v) => !v ? 'Choose the date of birth.' : age(v) < 18 ? 'The booking guest must be at least 18 years old.' : '',
    guestEmail: (v) => !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v) ? 'Enter a valid email, e.g. name@gmail.com.' : taken('guestEmail', 'guestEmail') ? 'This email is already registered.' : '',
    phone: (v) => !/^\+?[\d\s-]+$/.test(v) || !/^\d{7,15}$/.test(v.replace(/\D/g, '')) ? 'Enter 7 to 15 digits.' : taken('phone', 'phone') ? 'This contact number is already registered.' : '',
    street: (v) => v.length < 3 || v.length > 100 ? 'Enter the street or house number (3 to 100 characters).' : '',
    city: (v) => v.length < 2 || v.length > 60 ? 'Enter the city or municipality.' : '',
    zip: (v) => (isPH() ? /^\d{4}$/ : /^[A-Za-z0-9 -]{3,10}$/).test(v) ? '' : isPH() ? 'A Philippine ZIP code has 4 digits.' : 'Enter a valid ZIP or postal code.',
    idNumber: (v) => !/^[A-Za-z0-9 -]{5,25}$/.test(v) ? 'Use 5 to 25 letters, numbers, spaces or dashes.' : taken('idNumber', 'idNumber') ? 'This ID number is already registered.' : '',
    idExpiry: (v) => !v && ['Passport', 'Driver’s License'].includes($('idType').value) ? 'This ID type needs an expiration date.' : '',
    notes: (v) => v.length > 500 ? 'Keep remarks within 500 characters.' : '',
  };
  const check = (id) => $(id).setCustomValidity(rules[id](val(id)));
  const checkAll = () => Object.keys(rules).forEach(check);
  Object.keys(rules).forEach((id) => $(id).addEventListener('input', () => check(id)));
  // Runs before the browser checks the form, so calendar values are included
  form.querySelector('[type=submit]').addEventListener('click', checkAll);
  ['country', 'idType'].forEach((id) => $(id).addEventListener('change', checkAll));
  form.addEventListener('reset', () => Object.keys(rules).forEach((id) => $(id).setCustomValidity('')));

  // ----- ID image -----
  const showError = (msg) => { $('idError').textContent = msg; $('idError').hidden = !msg; };

  function stopCamera() {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    $('video').hidden = true;
    $('cameraBtn').textContent = 'Take Photo of ID';
  }

  function render() {
    $('photo').hidden = !imageData || !!stream;
    if (imageData) $('photo').src = imageData; else $('photo').removeAttribute('src');
    $('video').hidden = !stream;
    $('placeholder').hidden = !!(imageData || stream);
    $('retakeBtn').disabled = $('replaceBtn').disabled = $('removeBtn').disabled = !imageData;
  }

  async function startCamera() {
    showError('');
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      $('video').srcObject = stream;
      $('cameraBtn').textContent = 'Capture Photo';
      render();
    } catch {
      showError('Unable to open the camera. Please allow camera permission or upload an image instead.');
    }
  }

  function capture() {
    const v = $('video');
    if (!v.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d').drawImage(v, 0, 0);
    imageData = c.toDataURL('image/jpeg', 0.85);
    stopCamera();
    render();
  }

  const pickFile = () => $('fileInput').click();
  $('uploadBtn').addEventListener('click', pickFile);
  $('replaceBtn').addEventListener('click', pickFile);
  $('cameraBtn').addEventListener('click', () => (stream ? capture() : startCamera()));
  $('retakeBtn').addEventListener('click', startCamera);
  $('removeBtn').addEventListener('click', () => { stopCamera(); imageData = null; render(); });

  $('fileInput').addEventListener('change', (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) return showError('Only JPG or PNG files are accepted.');
    if (file.size > 5 * 1024 * 1024) return showError('The image exceeds the 5 MB limit.');
    const reader = new FileReader();
    reader.onload = () => { stopCamera(); imageData = reader.result; showError(''); render(); };
    reader.readAsDataURL(file);
  });

  // ----- Save / Clear -----
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!imageData) {
      showError('An ID image is required before saving.');
      $('idError').scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    $('overlay').hidden = false;
    $('yesBtn').focus();
  });

  function saveGuest() {
    const guest = { id: $('guestId').textContent, ...Object.fromEntries(new FormData(form)) };
    // Hindi sine-save ang ID image sa browser (sensitive at malaki). Sa server ito dapat.
    try {
      localStorage.setItem('guests', JSON.stringify([...loadGuests(), guest]));
      return guest;
    } catch {
      toast('The guest could not be saved. Please check your browser storage.');
      return null;
    }
  }

  function finish(message) {
    $('overlay').hidden = true;
    if (!saveGuest()) return;
    form.reset();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast(message);
  }

  $('noBtn').addEventListener('click', () => finish('Guest saved.'));
  $('yesBtn').addEventListener('click', () => {
    const guest = saveGuest();
    if (guest) location.href = 'reservation.html?guest=' + encodeURIComponent(guest.id);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('overlay').hidden = true; });

  form.addEventListener('reset', () => {
    stopCamera();
    imageData = null;
    showError('');
    render();
    setTimeout(() => { $('province').required = true; $('guestId').textContent = nextId(); });
  });
}
