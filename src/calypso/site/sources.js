import { effect } from '@preact/signals-core';
import { selectedFloatId } from '../state/store.js';
import { getDatasetMeta } from '../data/index.js';

// Where the data comes from:
// 1. "All sources" on the data line lists the official servers behind
//    each part of the page.
// 2. A line under the selected float names its server and data centre
//    and links to its raw readings.

export const SERVERS = [
  { source: 'live GDAC (https direct)', name: 'Argo GDAC (Ifremer)', what: 'Every temperature, salinity and pressure reading on the map comes from here', url: 'https://data-argo.ifremer.fr/' },
  { source: 'live GDAC (S3)', name: 'Argo GDAC mirror on Amazon S3', what: 'The official copy, used for any file the GDAC doesn’t send', url: 'https://argo-gdac-sandbox.s3.amazonaws.com/pub/index.html' },
  { source: 'live ERDDAP', name: 'Ifremer ERDDAP', what: 'The surface positions in the drift replay, and newer readings for questions', url: 'https://erddap.ifremer.fr/erddap/tabledap/ArgoFloats.html' },
];

// The eleven national Data Assembly Centres that process Argo data.
export const DACS = {
  aoml: 'AOML, NOAA (USA)',
  bodc: 'BODC (UK)',
  coriolis: 'Coriolis, Ifremer (France)',
  csio: 'CSIO (China)',
  csiro: 'CSIRO (Australia)',
  incois: 'INCOIS (India)',
  jma: 'JMA (Japan)',
  kma: 'KMA (Korea)',
  kordi: 'KIOST (Korea)',
  meds: 'MEDS (Canada)',
  nmdis: 'NMDIS (China)',
};

// Their own websites (checked 2026-12-14). Korea's KMA site is down for now.
export const DAC_SITES = {
  aoml: 'https://www.aoml.noaa.gov/argo/',
  bodc: 'https://www.bodc.ac.uk/data/hosted_data_systems/argo_floats/',
  coriolis: 'https://www.coriolis.eu.org/',
  csio: 'https://www.argo.org.cn/',
  csiro: 'https://www.csiro.au/en/',
  incois: 'https://incois.gov.in/argo/',
  jma: 'https://www.data.jma.go.jp/argo/data/index.html',
  kordi: 'https://www.kiost.ac.kr/eng.do',
  meds: 'https://www.meds-sdmm.dfo-mpo.gc.ca/isdm-gdsi/argo/index-eng.html',
  nmdis: 'https://www.nmdis.org.cn/',
};

// One float's latest-profile rows on Ifremer ERDDAP, for that UTC day.
export function rawReadingsUrl(f) {
  const day = f.time.slice(0, 10);
  const next = new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10);
  return `https://erddap.ifremer.fr/erddap/tabledap/ArgoFloats.htmlTable?platform_number,cycle_number,time,latitude,longitude,pres,temp,psal&platform_number=%22${f.wmo}%22&time%3E=${day}T00:00:00Z&time%3C${next}T00:00:00Z`;
}

const ext = (href, text) => {
  const a = document.createElement('a');
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  a.textContent = `${text} ↗`;
  return a;
};

// The list of servers, shown in the page flow under its button.
function serverList() {
  const box = document.createElement('div');
  box.className = 'oa-src-list';
  box.id = 'oa-src-list';
  box.hidden = true;
  const ol = document.createElement('ol');
  for (const s of SERVERS) {
    const li = document.createElement('li');
    const what = document.createElement('span');
    what.textContent = `${s.what}.`;
    li.append(ext(s.url, s.name), what);
    ol.appendChild(li);
  }
  const foot = document.createElement('p');
  foot.className = 'oa-src-list-foot';
  foot.append('The floats themselves belong to the ', ext('https://argo.ucsd.edu', 'Argo Program'), '.');
  box.append(ol, foot);
  return box;
}

export function wireSources(floats, host) {
  const disposers = [];
  const meta = getDatasetMeta();
  const used = SERVERS.find((s) => s.source === meta.source);

  // 1. "All sources" at the end of the Methods: opens the server list
  //    right underneath, and closes it again. Nothing floats over the page.
  const status = document.getElementById('oa-data-status');
  if (status) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'oa-src-toggle';
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'oa-src-list');
    btn.innerHTML = 'All sources <span aria-hidden="true">▾</span>';
    const list = serverList();
    status.append(' ', btn);
    status.after(list);
    btn.addEventListener('click', () => {
      const open = list.hidden;
      list.hidden = !open;
      btn.setAttribute('aria-expanded', String(open));
    });
    disposers.push(() => { btn.remove(); list.remove(); });
  }

  // 2. The line under the selected float.
  if (host) {
    const row = document.createElement('div');
    row.className = 'oa-src-row';
    host.append(row);

    disposers.push(effect(() => {
      const f = floats.find((x) => x.wmo === selectedFloatId.value);
      row.replaceChildren();
      if (!f) return;

      const line = document.createElement('p');
      line.className = 'oa-src-line';
      line.append(`Source: ${used ? used.name : meta.source}`);
      if (f.dac) line.append(`, processed by ${DACS[f.dac] || f.dac.toUpperCase()}`);
      line.append('. ');
      const links = [ext(rawReadingsUrl(f), 'Raw measurements')];
      if (f.dac) links.push(ext(`https://data-argo.ifremer.fr/dac/${f.dac}/${f.wmo}/`, 'Data files'));
      links.push(ext(`https://fleetmonitoring.euro-argo.eu/float/${f.wmo}`, 'Fleet page'));
      links.forEach((a, i) => { if (i) line.append(' · '); line.append(a); });
      row.append(line);
    }));
  }

  return () => disposers.forEach((d) => d());
}
