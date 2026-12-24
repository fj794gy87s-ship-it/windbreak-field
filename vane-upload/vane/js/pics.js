// One line drawing per price book category. .c strokes are cool, .h strokes are warm.
import { raw } from './view.js';
const D = {
  'Capacitors': '<ellipse cx="24" cy="13" rx="11" ry="4"/><path d="M13 13v22c0 2.200 5 4 11 4s11-1.800 11-4V13"/><path class="c" d="M19 9V5M24 8.500V4M29 9V5"/><path d="M19 26h10"/>',
  'Electrical & controls': '<rect x="9" y="12" width="30" height="24" rx="3"/><path d="M16 12V7M24 12V7M32 12V7M16 41v-5M24 41v-5M32 41v-5"/><path class="h" d="M25 17l-5 7.500h7l-4 6.500"/>',
  'Motors & blowers': '<circle cx="24" cy="24" r="4"/><path class="c" d="M24 20c-3-8 1-13 7-12 3 5-1 10-7 12zM27.500 26c8-1.500 12.500 2.500 10.500 8.500-5.500 2-9.500-2.500-10.500-8.500zM20.500 26c-5 6.500-11 6-13 .5 2.500-5.500 8.500-5 13-.5z"/>',
  'Refrigerant & sealed system': '<path d="M16 16h16l2 5v19a2 2 0 01-2 2H16a2 2 0 01-2-2V21z"/><path d="M20 16v-4h8v4M18 9h12"/><path class="c" d="M24 24v12M19 27l10 6M29 27l-10 6"/>',
  'Heating repairs': '<path class="h" d="M24 6c1 7 10 11 10 21a10 10 0 01-20 0c0-5 3-7 4-12 3 1.500 4.500 3.500 5 6 2-4 2.500-9 1-15z"/><path d="M8 42h32"/>',
  'Drains & condensate': '<path d="M8 12h22a6 6 0 016 6v6"/><path d="M8 20h18a2 2 0 012 2v2"/><path d="M26 24h12"/><path class="c" d="M32 30c3 4 4.500 6 4.500 8a4.500 4.500 0 01-9 0c0-2 1.500-4 4.500-8z"/>',
  'Mini split service & parts': '<path d="M6 13h36v11a5 5 0 01-5 5H11a5 5 0 01-5-5z"/><path d="M11 24h26"/><path class="c" d="M14 34c1.500 2.500-1.500 4 0 7M24 34c1.500 2.500-1.500 4 0 7M34 34c1.500 2.500-1.500 4 0 7"/>',
  'Service, diagnostics & plans': '<path d="M9 36a16 16 0 1130 0"/><path class="h" d="M24 34l8-11"/><path d="M12 25l2.500 1.500M24 16v3M36 25l-2.500 1.500"/><circle cx="24" cy="34" r="2"/>',
  'Coil & equipment cleaning': '<path d="M9 8v24a4 4 0 008 0V12a4 4 0 018 0v20a4 4 0 008 0V12a4 4 0 017-2.500"/><path class="c" d="M10 42h4M20 42h4M30 42h4"/>',
  'Indoor air quality': '<rect x="10" y="8" width="28" height="32" rx="3"/><path d="M16 8v32M22 8v32M28 8v32M34 8v32" opacity=".45"/><path class="c" d="M4 20h9M4 28h9M35 24h9"/>',
  'Thermostats & controls': '<rect x="8" y="8" width="32" height="32" rx="9"/><path class="h" d="M16 28a9 9 0 1116 0"/><path d="M24 27v-6"/><path d="M19 34h10"/>',
  'Ductwork': '<path d="M6 14h20l8 8v18"/><path d="M6 28h12l4 4v8"/><path d="M12 14v14M20 14v14.500"/><path class="c" d="M28 44c0-2 0-2 0-3M25 41l3 3.500 3-3.500"/>',
  'Insulation': '<path d="M5 24L24 9l19 15"/><path d="M10 21v19h28V21"/><path class="h" d="M14 33c2-5 4-5 5 0s3 5 5 0 3-5 5 0 3 5 5 0"/>',
  'Mini split installs': '<rect x="6" y="14" width="36" height="24" rx="3"/><circle cx="19" cy="26" r="8"/><path class="c" d="M19 21v10M14.700 23.500l8.600 5M23.300 23.500l-8.600 5"/><path d="M33 20h4M33 25h4M33 30h4M12 38v4M36 38v4"/>',
  'System replacement': '<rect x="6" y="6" width="16" height="36" rx="2.500"/><path d="M10 13h8M10 18h8"/><path class="h" d="M14 25c1 3 4 4 4 7.500a4 4 0 01-8 0c0-2.500 2-3 4-7.500z"/><rect x="27" y="20" width="16" height="22" rx="2.500"/><path class="c" d="M31 26h8M31 31h8M31 36h8"/>',
  'Permits, fees & surcharges': '<path d="M12 6h17l8 8v28H12z"/><path d="M29 6v8h8"/><path class="c" d="M18 28l4.500 4.500L31 24"/>',
};
export const pic = (cat) => raw(`<svg class="pic" viewBox="0 0 48 48" aria-hidden="true">${(D[cat] || D['Permits, fees & surcharges']).replace(/(\.\d)00/g, '$1')}</svg>`);
