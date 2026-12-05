import { official, careerOf, languageOf, selectionOf, skdThreshold, allowanceOf } from './analysis.js';

const $ = (selector) => document.querySelector(selector);
const form = $('#filters');
const dialog = $('#detail');
const content = $('#detail-content');
const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const rupiah = new Intl.NumberFormat('id-ID', { style:'currency', currency:'IDR', maximumFractionDigits:0 });
const date = new Intl.DateTimeFormat('id-ID', {dateStyle:'medium',timeZone:'Asia/Jakarta'});
const officialLink = (url, name) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(name)}</a>`;
const views = ['formasi', 'pelamar', 'dokumen', 'jadwal'];
const pageSize = 24;
let catalog, references, snapshots, records, byId, selected;
let visible = pageSize;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
  })[character]);
}
const quantity = (value) => number.format(value);
const money = (value) => rupiah.format(value);
const normal = (value) => String(value ?? '').toLocaleLowerCase('id-ID');
const list = (items) => `<ul>${items.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;
const finance = (record) => {
  const {penghasilan_min:min,penghasilan_max:max} = record;
  if (min > 0 && max > 0) return min === max ? money(min) : `${money(min)} – ${money(max)}`;
  if (min > 0) return `Mulai ${money(min)}`;
  if (max > 0) return `Hingga ${money(max)}`;
  return 'Tidak tercantum';
};
const section = (title, body) => `<section class="detail-section"><h3>${title}</h3>${body}</section>`;
const saved = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private storage can be disabled */ }
}

async function load(name) {
  const response = await fetch(`data/${name}.json`);
  if (!response.ok) throw new Error(`HTTP ${response.status} · ${name}`);
  return response.json();
}

function options(element, values, any, preferred = '') {
  element.replaceChildren(new Option(any,''));
  for (const name of [...new Set(values.filter(Boolean))].sort((a,b) => a.localeCompare(b,'id'))) {
    element.add(new Option(name, name));
  }
  element.value = [...element.options].some(option => option.value === preferred) ? preferred : '';
}

function cityOptions(preferred = '') {
  const province = $('#provinsi').value;
  options($('#kota'), records.filter(r => !province || r.region?.provinsi === province)
    .map(r => r.region?.kab_kota), 'Semua kabupaten / kota', preferred);
}

function matches(record, filters, query) {
  if (!query.every(word => record.search.includes(word))) return false;
  if (filters.jalur && record.jenis_formasi !== filters.jalur) return false;
  if (filters.instansi && record.instansi !== filters.instansi) return false;
  if (filters.provinsi && record.region?.provinsi !== filters.provinsi) return false;
  if (filters.kota && record.region?.kab_kota !== filters.kota) return false;
  if (filters.kuota === 'one' && record.jumlah !== 1) return false;
  if (+filters.kuota && record.jumlah < +filters.kuota) return false;
  if (+filters.gaji && !(record.penghasilan_min >= +filters.gaji)) return false;
  if (+filters.usia && !(record.usia_min <= +filters.usia && record.usia_max >= +filters.usia)) return false;
  if (filters.underTenDegrees && record.pendidikan_list.length >= 10) return false;
  if (+filters.jurusan && record.pendidikan_list.length > +filters.jurusan) return false;
  if ((filters.bahasa && filters.bahasa !== record.language.type) || (filters.nonLang && record.language.type !== 'none')) return false;
  if ((filters.skb && filters.skb !== record.selection.type) || (filters.catOnly && record.selection.type !== 'cat')) return false;
  if (filters.long && !['principal','middle'].includes(record.career.type)) return false;
  if (filters.karier === 'functional') return record.career.type !== 'implementer';
  return !filters.karier || record.career.type === filters.karier;
}

const sorts = {
  quota:(a,b) => b.jumlah - a.jumlah,
  salary:(a,b) => (b.penghasilan_min || 0) - (a.penghasilan_min || 0),
  degrees:(a,b) => a.pendidikan_list.length - b.pendidikan_list.length,
  title:(a,b) => a.nama_jabatan.localeCompare(b.nama_jabatan,'id'),
};

function card(record) {
  const id = escapeHtml(record.id);
  const title = escapeHtml(record.nama_jabatan);
  const picked = selected.has(record.id);
  const tags = [record.jenis_formasi, record.language.label, record.selection.label, record.career.label];
  return `<article class="record"><div class="record-top"><div><p class="agency">${escapeHtml(record.instansi)}</p><h3>${title}</h3></div><span class="spots">${quantity(record.jumlah)} kursi</span></div>
    <p class="placement">${escapeHtml(record.lokasi_raw)}</p><div class="tags">${tags.map(tag => `<span class="tag">${escapeHtml(tag)}</span>`).join('')}</div>
    <div class="record-actions"><span class="pay">${escapeHtml(finance(record))}</span><div>
    <button class="outline" data-pick="${id}" aria-label="Bandingkan ${title}" aria-pressed="${picked}">${picked ? 'Dipilih' : 'Bandingkan'}</button>
    <button class="primary" data-id="${id}" aria-label="Detail ${title}">Lihat detail</button></div></div></article>`;
}

function renderResults(reset = true) {
  if (reset) visible = pageSize;
  const filters = Object.fromEntries(new FormData(form));
  const query = normal($('#search').value).trim().split(/\s+/).filter(Boolean);
  const result = records.filter(record => matches(record, filters, query)).sort(sorts[$('#sort').value]);
  const seats = result.reduce((total, record) => total + record.jumlah, 0);
  $('#count').textContent = `${quantity(result.length)} formasi · ${quantity(seats)} kursi`;
  $('#results').innerHTML = result.length ? result.slice(0,visible).map(card).join('')
    : '<p class="empty">Belum ada formasi untuk kombinasi ini. Longgarkan filter atau ubah kata kunci.</p>';
  $('#more').hidden = result.length <= visible;
  $('#compare-toggle').textContent = `Bandingkan (${selected.size})`;
  $('#compare-toggle').disabled = !selected.size;
  save('ilkom-filters', {...filters, search:$('#search').value, sort:$('#sort').value});
}

function editSelection(id, button) {
  if (selected.has(id)) selected.delete(id);
  else if (selected.size < 4) selected.add(id);
  else {
    $('#count').textContent = 'Maksimal 4 formasi. Hapus satu pilihan untuk menambah.';
    return;
  }
  save('ilkom-compare', [...selected]);
  if (button?.matches('[data-pick]')) {
    button.setAttribute('aria-pressed', selected.has(id));
    button.textContent = selected.has(id) ? 'Dipilih' : 'Bandingkan';
  }
  $('#compare-toggle').textContent = `Bandingkan (${selected.size})`;
  $('#compare-toggle').disabled = !selected.size;
}

function showDetail(record) {
  const docs = references.docs.filter(item => item.instansi === record.instansi);
  const ls = record.language, sk = record.selection, c = record.career;
  const allowance = allowanceOf(record);
  const eligibility = [
    ['Jalur', record.jenis_formasi], ['Kuota', `${quantity(record.jumlah)} kursi`],
    ['Usia', record.usia_min && record.usia_max ? `${record.usia_min}–${record.usia_max} tahun` : 'Tidak tercantum'],
    ['STR', record.is_butuh_str ? 'Tercantum pada formasi' : 'Tidak ditandai pada data'],
  ];
  const requirements = (record.persyaratan || []).filter(item => item.nama)
    .map(item => `${item.mandatory === false ? 'Opsional · ' : ''}${item.nama}`);
  content.innerHTML = `<p class="agency">${escapeHtml(record.instansi)}</p><h2 id="detail-title">${escapeHtml(record.nama_jabatan)}</h2>
    <p>${escapeHtml(record.lokasi_raw)}</p>
    <dl class="facts">${eligibility.map(([name,value]) => `<div><dt>${name}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>
    ${section('Tugas dan penempatan', `<p>${escapeHtml(record.jobdesc || 'Uraian tugas belum tercantum.')}</p><p class="muted">${escapeHtml([record.region?.provinsi,record.region?.kab_kota].filter(Boolean).join(' · '))}</p>`)}
    ${section('Penghasilan yang ditampilkan SSCASN', `<p class="pay">${escapeHtml(finance(record))}</p><p>Sebagai acuan, gaji pokok PNS III/a masa kerja golongan 0 tahun adalah ${money(2785700)}. Untuk CPNS dengan golongan dan masa kerja yang sama, 80% dari angka itu adalah ${money(2228560)}. ${officialLink(official.payTable,"Tabel gaji PNS")} · ${officialLink(official.probationPay,"Aturan gaji pokok CPNS")}</p>${allowance ? `<p>Tunjangan jabatan fungsional tercantum sebesar <strong>${money(allowance.amount)} per bulan</strong> bagi PNS yang telah diangkat dan ditugaskan penuh pada jenjang ini. ${officialLink(allowance.url,"Dasar tunjangan jabatan")}</p>` : ''}<p>Tukin dan tunjangan jabatan mengikuti kelas jabatan serta aturan instansi. Potongan dan rincian komponen penghasilan perlu dikonfirmasi pada instansi tujuan.</p>`)}
    ${section('Jenjang karier dan batas pangkat', `<p><strong>${escapeHtml(c.label)}</strong></p>${c.ladder.length ? list(c.ladder) : ''}<p>${escapeHtml(c.text)} ${officialLink(c.url,'Dasar aturan')}</p>`)}
    ${section('Sertifikat dan kemampuan bahasa', `<p><strong>${escapeHtml(ls.label)}</strong></p><p>${escapeHtml(ls.text)} ${officialLink(ls.url,'Sumber syarat')}</p>`)}
    ${section('Tahapan seleksi', `<ol><li><strong>Administrasi.</strong> Kelengkapan dokumen diperiksa sesuai jalur dan pengumuman instansi.</li><li><strong>SKD CAT.</strong> ${skdThreshold(record.jenis_formasi) ? `Ambang jalur ini adalah ${skdThreshold(record.jenis_formasi)}. ` : ""}Peserta yang memenuhi ketentuan ambang batas dan peringkat dapat lanjut ke SKB, pada umumnya sampai tiga kali kuota (ada ketentuan nilai seri). ${officialLink(official.selection,'Aturan seleksi 2026')}</li><li><strong>${escapeHtml(sk.label)}.</strong> ${escapeHtml(sk.text)} ${officialLink(sk.url,'Pengumuman atau sumber')}</li><li><strong>Hasil akhir.</strong> Pembobotan dasar adalah SKD 40% dan SKB 60%. Periksa aturan 2026 untuk ketentuan khusus pada formasi yang dilamar. Peserta yang lolos mengikuti proses DRH dan penetapan NIP.</li></ol>`)}
    ${section('Kualifikasi pendidikan', list(record.pendidikan_list))}
    ${section('Daftar dokumen SSCASN', requirements.length ? list(requirements) : '<p>Belum tercantum pada salinan ini.</p>')}
    ${section('Statistik dan pengumuman', `<p>Jumlah pesaing per formasi belum tersedia. <a href="#pelamar" data-close>Periksa statistik instansi</a>.</p>
      ${docs.map(doc => `<p>${officialLink(doc.url,doc.name)}</p>`).join('')}
      <p>${officialLink(official.sscasn,'Daftar formasi resmi SSCASN')} · Kode ${escapeHtml(record.jabatan_kode || '—')}</p>`)}`;
  if (!dialog.open) dialog.showModal();
}

function openCompare() {
  const items = [...selected].map(id => byId.get(id));
  content.innerHTML = `<h2 id="detail-title">Bandingkan formasi</h2>${items.length ? `<div class="table-wrap"><table><thead><tr><th scope="col">Aspek</th>${items.map(item => `<th scope="col">${escapeHtml(item.nama_jabatan)}</th>`).join('')}</tr></thead><tbody>
    ${[['Instansi',r=>r.instansi],['Penempatan',r=>r.lokasi_raw],['Jalur',r=>r.jenis_formasi],['Kuota',r=>quantity(r.jumlah)],['Penghasilan SSCASN',finance],['Bahasa',r=>r.language.label],['SKB',r=>r.selection.label],['Jenjang',r=>r.career.label]]
      .map(([name,value]) => `<tr><th scope="row">${name}</th>${items.map(item => `<td>${escapeHtml(value(item))}</td>`).join('')}</tr>`).join('')}
    <tr><th scope="row">Tindakan</th>${items.map(item => `<td><button class="outline" data-id="${escapeHtml(item.id)}">Detail</button> <button class="text-button" data-remove="${escapeHtml(item.id)}">Hapus</button></td>`).join('')}</tr>
    </tbody></table></div>` : '<p>Belum ada formasi dipilih.</p>'}`;
  if (!dialog.open) dialog.showModal();
}

function renderStats() {
  const view = $('#pelamar');
  if (!view.querySelector('select')) {
    view.innerHTML = `<div class="intro"><h1>Statistik <em>pelamar</em></h1><p>Perbandingan instansi yang membuka formasi S-1 Ilmu Komputer.</p></div>
      <div class="toolbar"><label class="field">Snapshot<select id="snapshot"></select></label>
      <label class="field">Urutkan<select id="stats-sort"><option value="proxy">Submit per kursi Ilkom umum</option><option value="macro">Submit per seluruh kursi</option><option value="submit">Jumlah submit</option><option value="pelamar">Jumlah pelamar</option></select></label></div>
      <div id="stats-table"></div>`;
    snapshots.forEach((snapshot,index) => $('#snapshot').add(new Option(snapshot.as_of_label, index)));
    $('#snapshot').addEventListener('change',renderStats);
    $('#stats-sort').addEventListener('change',renderStats);
  }
  const snapshot = snapshots[Number($('#snapshot').value)];
  const seats = new Map();
  for (const record of records) {
    if (record.jenis_formasi === 'UMUM') seats.set(record.instansi,(seats.get(record.instansi) || 0) + record.jumlah);
  }
  const sort = $('#stats-sort').value;
  const rows = snapshot.agencies.filter(agency => seats.has(agency.instansi)).map(agency => {
    const ilkom = seats.get(agency.instansi);
    const all = catalog.agency_capacity?.[agency.instansi];
    return {...agency, ilkom, all, proxy:agency.submit / ilkom, macro:all ? agency.submit / all : Infinity};
  }).sort((a,b) => sort === 'submit' || sort === 'pelamar' ? b[sort] - a[sort] : a[sort] - b[sort]);
  $('#stats-table').innerHTML = `<p class="muted">Jumlah pelamar dan submit mencakup seluruh jabatan di instansi. Rasio Ilkom memakai penyebut kursi jalur umum yang menerima S-1 Ilmu Komputer, sehingga jumlah pesaing pada satu formasi dan peluang lolos SKD belum bisa disimpulkan.</p>
    <div class="table-wrap" tabindex="0" aria-label="Tabel pelamar per instansi"><table><thead><tr>
      <th>Instansi</th><th class="num">Pelamar</th><th class="num">Submit</th><th class="num">Kursi Ilkom umum</th><th class="num">Submit/kursi Ilkom umum</th><th class="num">Semua kursi</th><th class="num">Submit/semua kursi</th>
    </tr></thead><tbody>${rows.map(r => `<tr><td>${escapeHtml(r.instansi)}</td>${[r.pelamar,r.submit,r.ilkom,r.proxy,r.all,r.macro].map(value => `<td class="num">${Number.isFinite(value) ? quantity(value) : '—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="source">${officialLink(snapshot.source_url,snapshot.source)} · ${escapeHtml(snapshot.as_of_label)}</p>`;
}

function renderDocuments() {
  const view = $('#dokumen');
  view.innerHTML = `<div class="intro"><h1>Dokumen <em>seleksi</em></h1><p>Pengumuman instansi, jadwal, dan dasar hukum CPNS 2026.</p></div>
    <label class="field">Cari instansi atau dokumen<input type="search" id="doc-search" placeholder="Contoh Kejaksaan"></label><ul class="doclist" id="doc-list"></ul>`;
  const names = new Set(records.map(record => normal(record.instansi)));
  const docs = [
    {name:'KepmenPANRB No. 674 Tahun 2026 · mekanisme dan ambang batas SKD',url:official.selection},
    {name:'Surat Kepala BKN No. 7758/B-KS.04.01/SD/K/2026 · jadwal seleksi',url:references.schedule_url},
    {name:'Pengumuman resmi Kejaksaan RI · CPNS 2026',url:official.prosecutor},
    {name:'Portal rekrutmen Mahkamah Agung · CPNS 2026',url:official.court},
    ...references.docs.filter(item => names.has(normal(item.instansi))),
  ];
  function refresh() {
    const query = normal($('#doc-search').value);
    const items = docs.filter(item => normal(`${item.name} ${item.instansi || ''}`).includes(query));
    $('#doc-list').innerHTML = items.length ? items.map(item => `<li>${officialLink(item.url,item.name)}</li>`).join('') : '<li>Dokumen tidak ditemukan.</li>';
  }
  $('#doc-search').addEventListener('input',refresh);
  refresh();
}

function renderSchedule() {
  $('#jadwal').innerHTML = `<div class="intro"><h1>Jadwal <em>seleksi</em></h1><p>Rencana nasional dari pengumuman sampai usul penetapan NIP. Cek pengumuman instansi untuk penyesuaian.</p></div>
    <p>${officialLink(references.schedule_url,'Surat Kepala BKN No. 7758/B-KS.04.01/SD/K/2026')}</p>
    <div class="table-wrap"><table><thead><tr><th scope="col">Tahap</th><th scope="col">Jadwal</th></tr></thead><tbody>
    ${references.schedule.map(entry => `<tr><td>${escapeHtml(entry.name)}</td><td>${escapeHtml(entry.dates)}</td></tr>`).join('')}
    </tbody></table></div>`;
}

function route() {
  const hash = location.hash.slice(1);
  const current = views.includes(hash) ? hash : 'formasi';
  document.querySelectorAll('[data-view]').forEach(view => {view.hidden = view.id !== current;});
  document.querySelectorAll('.header nav a').forEach(link => {
    if (link.hash === `#${current}`) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  });
  if (current !== 'formasi') window.scrollTo(0,0);
}

async function initialize() {
  const result = await Promise.all([load('formasi'),load('referensi'),load('pelamar-2026-12-04'),load('pelamar-langitcasn')]);
  [catalog,references,...snapshots] = result;
  records = catalog.records.map(record => ({
    ...record, career:careerOf(record), language:languageOf(record), selection:selectionOf(record,references.docs),
    search:normal([record.nama_jabatan,record.instansi,record.lokasi_raw,record.jabatan_kode,
      record.region?.provinsi,record.region?.kab_kota, ...record.pendidikan_list].join(' ')),
  }));
  byId = new Map(records.map(record => [record.id,record]));
  selected = new Set(saved('ilkom-compare',[]).filter(id => byId.has(id)).slice(0,4));
  const profile = saved('ilkom-filters',{jalur:'UMUM'});
  options($('#jalur'), records.map(r => r.jenis_formasi),'Semua jalur', profile.jalur ?? '');
  $('#jalur').querySelector('[value="UMUM"]').defaultSelected = true;
  $('#jalur').value = profile.jalur ?? 'UMUM';
  options($('#instansi'), records.map(r => r.instansi),'Semua instansi',profile.instansi);
  options($('#provinsi'), records.map(r => r.region?.provinsi),'Semua provinsi',profile.provinsi);
  cityOptions(profile.kota);
  for (const field of form.elements) {
    if (!field.name || !(field.name in profile) || ['jalur','instansi','provinsi','kota'].includes(field.name)) continue;
    if (field.type === 'checkbox') field.checked = Boolean(profile[field.name]);
    else field.value = profile[field.name];
  }
  $('#search').value = profile.search || '';
  if (Object.hasOwn(sorts, profile.sort)) $('#sort').value = profile.sort;
  const sourceDate = catalog.source_date ? date.format(new Date(catalog.source_date)) : 'tanggal tidak tercantum';
  $('#source').innerHTML = `${quantity(records.length)} formasi dari ${quantity(catalog.records_scanned)} entri sumber · Snapshot SSCASN ${sourceDate} via ${officialLink('https://casn.reqolbi.my.id/','LangitCASN')}`;
  form.addEventListener('input',event => {
    if (event.target.id === 'provinsi') cityOptions();
    renderResults();
  });
  form.addEventListener('reset',() => requestAnimationFrame(() => {
    $('#search').value = '';
    $('#sort').value = 'quota';
    cityOptions();
    renderResults();
  }));
  $('#search').addEventListener('input',() => renderResults());
  $('#sort').addEventListener('change',() => renderResults());
  $('#more').addEventListener('click',() => {
    visible += pageSize;
    renderResults(false);
  });
  $('#results').addEventListener('click',event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.id) showDetail(byId.get(button.dataset.id));
    if (button.dataset.pick) editSelection(button.dataset.pick,button);
  });
  $('#filter-toggle').addEventListener('click',event => {
    const button = event.currentTarget;
    const expanded = button.getAttribute('aria-expanded') === 'true';
    button.setAttribute('aria-expanded', !expanded);
    button.textContent = expanded ? 'Tampilkan filter' : 'Sembunyikan filter';
  });
  $('#compare-toggle').addEventListener('click',openCompare);
  dialog.querySelector('.close').addEventListener('click',() => dialog.close());
  content.addEventListener('click',event => {
    if (event.target.closest('[data-close]')) dialog.close();
    const button = event.target.closest('button');
    if (button?.dataset.id) showDetail(byId.get(button.dataset.id));
    if (button?.dataset.remove) {
      editSelection(button.dataset.remove);
      renderResults(false);
      openCompare();
    }
  });
  renderResults();
  renderStats();
  renderDocuments();
  renderSchedule();
  window.addEventListener('hashchange',route);
  route();
}

initialize().catch(error => {
  $('#source').textContent = 'Katalog gagal dimuat. Buka situs melalui server lokal dan muat ulang halaman.';
  $('#count').textContent = 'Data belum tersedia';
  $('#results').textContent = error.message;
  console.error(error);
});
