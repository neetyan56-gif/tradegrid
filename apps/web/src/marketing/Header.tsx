import { useEffect, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { ChevronDown, Menu } from 'lucide-react';
import { Dialog } from '../ui';
import { LEGAL, NAV, type NavGroup } from './nav';
import { LoginLink, Logo, Photo, wrap } from './parts';

const Panel = ({ group }: { group: NavGroup }) => <div id={`menu-${group.id}`} className="drop absolute inset-x-0 top-full border-t-4 border-emerald-brand bg-white text-midnight shadow-2xl"><div className={`${wrap} grid grid-cols-[1fr_20rem] gap-10 py-8`}>
  <ul className={`grid content-start gap-x-8 gap-y-1 ${group.links.length > 4 ? 'grid-cols-2' : ''}`}>{group.links.map(l => <li key={l.label}><Link to={l.to} className="block border-l-2 border-transparent px-4 py-3 hover:border-emerald-brand hover:bg-slate-100"><span className="block font-bold">{l.label}</span><span className="block text-sm text-slate-600">{l.about}</span></Link></li>)}</ul>
  <div><Photo id={group.photo} sizes="320px" className="aspect-[16/10] w-full rounded-sm" alt="" /><p className="mt-3 font-semibold">{group.intro}</p></div></div></div>;

export function Header() {
  const [open, setOpen] = useState('');
  const [phone, setPhone] = useState(false);
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => { if (!root.current!.contains(e.target as Node)) setOpen(''); };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { root.current!.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus(); setOpen(''); } };
    document.addEventListener('pointerdown', outside); document.addEventListener('focusin', outside); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  return <header ref={root} className="on-dark sticky top-0 z-40 border-b border-white/15 bg-midnight text-white" onClick={e => { if ((e.target as HTMLElement).closest('a')) setOpen(''); }}>
    <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:bg-white focus:px-4 focus:py-2 focus:text-midnight">Skip to content</a>
    <div className={`${wrap} flex h-[4.5rem] items-center gap-4 xl:gap-6`}><Logo />
      <nav aria-label="Main" className="hidden h-full xl:ml-4 items-center lg:flex">{NAV.map(g => (g.links.length === 1 ? <NavLink key={g.id} to={g.links[0]!.to} className="px-2 py-2 font-semibold xl:px-4 underline-offset-8 hover:underline aria-[current=page]:underline">{g.label}</NavLink>
        : <div key={g.id} className="contents"><button type="button" aria-expanded={open === g.id} aria-controls={`menu-${g.id}`} onClick={() => setOpen(open === g.id ? '' : g.id)} className="flex h-full cursor-pointer items-center gap-1.5 border-b-4 border-transparent px-2 pt-1 xl:px-4 font-semibold hover:border-slate-500 aria-expanded:border-emerald-brand">{g.label}<ChevronDown size={16} aria-hidden className={`transition-transform ${open === g.id ? 'rotate-180' : ''}`} /></button>{open === g.id && <Panel group={g} />}</div>))}</nav>
      <div className="ml-auto hidden items-center gap-4 whitespace-nowrap lg:flex xl:gap-6"><LoginLink className="font-semibold underline-offset-8 hover:underline" /><Link to="/demo" className="btn">Explore Demo</Link></div>
      <button type="button" className="ml-auto grid size-12 cursor-pointer place-items-center rounded-sm border border-slate-500 lg:hidden" aria-label="Open menu" onClick={() => setPhone(true)}><Menu aria-hidden /></button></div>
    {phone && <Dialog title="Menu" side="left" onClose={() => setPhone(false)}><nav aria-label="Phone menu" className="on-dark mt-4 flex flex-1 flex-col" onClick={e => { if ((e.target as HTMLElement).closest('a')) setPhone(false); }}>
      {NAV.map(g => (g.links.length === 1 ? <Link key={g.id} to={g.links[0]!.to} className="border-b border-white/15 py-4 text-xl font-bold">{g.label}</Link>
        : <details key={g.id} name="phone-menu" className="group border-b border-white/15"><summary className="flex cursor-pointer items-center justify-between py-4 text-xl font-bold [&::-webkit-details-marker]:hidden">{g.label}<ChevronDown size={20} aria-hidden className="transition-transform group-open:rotate-180" /></summary><ul className="pb-4">{g.links.map(l => <li key={l.label}><Link to={l.to} className="block border-l-2 border-emerald-brand py-2.5 pl-4 text-slate-100">{l.label}</Link></li>)}</ul></details>))}
      <div className="mt-auto flex flex-col gap-3 pt-8"><Link to="/demo" className="btn">Explore Demo</Link><LoginLink className="btn-secondary" /></div></nav></Dialog>}
  </header>;
}

export function Footer() {
  const column = (title: string, links: { label: string; to: string }[]) => <nav aria-label={`Footer: ${title}`}><h2 className="font-bold">{title}</h2><ul className="mt-4 space-y-1">{links.map(l => <li key={l.label}><Link to={l.to} className="inline-block py-1 text-slate-300 underline-offset-4 hover:text-white hover:underline">{l.label}</Link></li>)}</ul></nav>;
  const [product, industries, connect, pricing, resources] = NAV;
  return <footer className="on-dark bg-midnight text-white"><div aria-hidden className="hatch h-3" />
    <div className={`${wrap} grid grid-cols-2 gap-x-8 gap-y-12 py-16 lg:grid-cols-[1.5fr_1fr_1fr_1fr_1fr]`}>
      <div className="col-span-2 max-w-xs space-y-4 lg:col-span-1"><Logo /><p className="text-slate-300">Software for the skilled trades. TradeGrid is at an early stage: accounts are by invitation, and nothing is for sale yet.</p></div>
      {column('Product', product!.links)}{column('Industries', industries!.links)}{column('Connect', [...connect!.links, ...pricing!.links])}{column('Resources', [...resources!.links, ...LEGAL])}</div>
    <div className={wrap}><p className="border-t border-white/15 py-6 text-sm text-slate-300">The businesses, people and job figures in our product pictures are fictional.</p></div></footer>;
}
