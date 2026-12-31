import type { PhotoCategory } from '@tradegrid/shared';

/** Stands in for a photo in sample data: a drawing, labelled as one, so nobody mistakes it for real work. */
export function samplePhoto(category: PhotoCategory, seed: number) {
  const done = category === 'after' || category === 'inspection';
  const wall = ['#D9CBB6', '#C9D3DA', '#D8C6C0', '#CBD5C3', '#DAD3BF'][seed % 5];
  const roof = done ? '<path d="M250 330 600 130l350 200z" fill="#4A5A6A"/>' : '<path d="M250 330 600 130l350 200z" fill="#6B5B52"/><path d="M430 270l60-34 40 40-44 34zM700 205l58 33-30 40-52-30z" fill="#2E2722"/>';
  const wallDetail = done ? '' : '<path d="M400 370l26 46-20 34 34 60-14 44" fill="none" stroke="#5B4A3F" stroke-width="7"/>';
  const extra: Partial<Record<PhotoCategory, string>> = {
    progress: '<g stroke="#B45309" stroke-width="12" stroke-linecap="round"><path d="M790 690 850 260M870 690 922 270M806 600h74M818 520h70M828 440h68M838 360h66"/></g>',
    issue: '<circle cx="424" cy="450" r="112" fill="none" stroke="#DC2626" stroke-width="12"/>',
    materials: '<g fill="#B08354" stroke="#7A5634" stroke-width="5"><path d="M130 590h180v100H130zM170 500h130v90H170z"/></g>',
    inspection: '<circle cx="860" cy="560" r="62" fill="#059669"/><path d="m832 562 22 22 38-46" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>',
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900" width="1200" height="900"><path fill="${done ? '#CFE6F3' : '#D5D9DE'}" d="M0 0h1200v900H0z"/><path fill="${done ? '#A7C59A' : '#B5B09F'}" d="M0 690h1200v210H0z"/><path fill="${wall}" d="M300 330h600v360H300z"/>${roof}${wallDetail}<path fill="#101E2D" d="M560 500h100v190H560z"/><path fill="#EAF4FA" stroke="#fff" stroke-width="10" d="M700 420h110v100H700zM460 420h70v100h-70z"/>${extra[category] ?? ''}<path fill="#101E2D" d="M0 810h1200v90H0z"/><text x="40" y="867" fill="#fff" font-family="sans-serif" font-size="34" font-weight="bold">Sample illustration, not a real photo</text></svg>`;
}
