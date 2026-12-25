/** Small helpers shared by every screen: bilingual text, icons and element creation. */
export const el = (tag, cls, parent, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; if (parent) parent.append(e); return e; };
export const bi = (jp, en) => `<span class="jp">${jp}</span> <span class="en">${en}</span>`;
const S = (d, o = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${o}>${d}</svg>`;
export const ICON = {
  cafePourOver: S('<path d="M5 10h11v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z"/><path d="M16 11h1.6a2.2 2.2 0 0 1 0 4.4H16"/><path d="M8.5 7.4c-1-1.2 1-2 0-3.4M12 7.4c-1-1.2 1-2 0-3.4"/>'),
  lightLanterns: S('<path d="M5 8.5 12 4l7 4.5z"/><path d="M7.5 8.5v5h9v-5M10 21h4M12 13.5V21"/><path d="M12 9.6c1.3 1.2 1.2 2.6 0 2.9-1.2-.3-1.3-1.7 0-2.9z" fill="currentColor" stroke="none"/>'),
  ringBell: S('<circle cx="12" cy="10.5" r="6"/><path d="M12 2.5v2M8 13.5h8M12 13.5v3M12 18.5v3"/>'),
  sweepLeaves: S('<path d="M18.5 3 11 12.5"/><path d="M12.5 11.2 9.3 9.9C6 12 4.3 15.6 4 20c4.3.200 7.9-1.3 10.2-4.4z"/><path d="M7.5 14.5 6.5 19M10.5 15 9 18.7"/>'),
  deliverParcel: S('<path d="M4 8.2 12 4.5l8 3.7v8L12 20l-8-3.8z"/><path d="M4 8.2 12 12l8-3.8M12 12v8M8 6.3l8 3.8"/>'),
  blocked: S('<path d="M6 20V5.5L15 4v17zM15 6h3v14h-3"/><path d="M3 3l18 18" stroke="#ff8a70" stroke-width="2.2"/>'), saved: S('<path d="M12 21c-5-3-8-6.4-8-10a4.6 4.6 0 0 1 8-3 4.6 4.6 0 0 1 8 3c0 3.6-3 7-8 10z"/>'), menu: S('<path d="M5 7h14M5 12h14M5 17h14"/>'), map: S('<path d="M4 6.5 9 4.5l6 2 5-2v13l-5 2-6-2-5 2zM9 4.5v13M15 6.5v13"/>'), camera: S('<path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13" r="3.4"/>'), plus: S('<path d="M12 5v14M5 12h14"/>'), minus: S('<path d="M5 12h14"/>'), centre: S('<circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/>'), fit: S('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'), close: S('<path d="M6 6l12 12M18 6 6 18"/>'), trash: S('<path d="M5 7h14M9 7V4.5h6V7M7 7l1 13h8l1-13"/>'), shutter: S('<path d="M3.5 11 12 4.5l8.5 6.5v9h-17z"/><path d="M7.5 20v-7.5h9V20M7.5 15h9M7.5 17.5h9"/>'), wheel: S('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2"/><path d="M3.7 11h6.4M13.9 11h6.4M12 14v6.3"/>'),
};
