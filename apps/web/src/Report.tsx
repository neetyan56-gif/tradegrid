import { useState } from 'react';
import { Copy, Printer, Share2 } from 'lucide-react';
import { jobNumber, REPORT_SECTIONS, type JobDetail, type JobReport, type ReportText } from '@tradegrid/shared';
import { useBusiness } from './business';
import { fullDate, plural } from './format';
import { usePhotoUrl } from './Photos';
import { useApi } from './session';
import { Loaded, toast } from './ui';

const DISCLAIMER = 'Written from the observations of the person who approved it. This is not a certified or professional inspection.';
const asText = (job: JobDetail['job'], business: string, by: string, date: string, text: ReportText) =>
  [`Walkthrough report: ${job.title} (${jobNumber(job.number)})`, `${business}, ${date}. Approved by ${by}.`, ...REPORT_SECTIONS.map(([id, title]) => `${title}\n${text[id] || 'Nothing recorded.'}`), DISCLAIMER].join('\n\n');

/** An approved report, with ways to pass it on. Printing also saves it as a PDF, photos included. */
export function ReportDocument({ jobId, report }: { jobId: string; report: JobReport }) {
  const { path, info, timezone } = useBusiness();
  const url = usePhotoUrl();
  const state = useApi<JobDetail>(path(`/jobs/${jobId}`));
  const [note, setNote] = useState('');
  const date = fullDate(report.created_at, timezone);
  return <Loaded state={state} what="the report">{({ job }) => {
    const text = asText(job, info.workspace.name, report.approved_by, date, report.text);
    const copy = () => navigator.clipboard.writeText(text).then(() => { toast('Report text copied'); setNote('Report text copied.'); }, () => setNote('This browser did not allow copying. Use Print instead.'));
    // A closed share sheet is not an error.
    const share = () => navigator.share({ title: `Walkthrough report: ${job.title}`, text }).catch((e: Error) => { if (e.name !== 'AbortError') setNote('Sharing did not work here. Copy the text or print the report instead.'); });
    return <>
      <div className="mb-4 flex flex-wrap gap-2 print:hidden"><button type="button" className="button" onClick={() => window.print()}><Printer size={16} aria-hidden />Print or save as PDF</button>{'share' in navigator && <button type="button" className="button-quiet" onClick={() => void share()}><Share2 size={16} aria-hidden />Share text</button>}<button type="button" className="button-quiet" onClick={() => void copy()}><Copy size={16} aria-hidden />Copy text</button></div>
      <p role="status" className="text-sm text-slate-600 print:hidden">{note}</p>
      <article className="report text-sm"><header className="border-b-4 border-emerald-brand pb-3"><p className="font-semibold">{info.workspace.name}</p><h2 className="mt-1 text-xl font-bold">Walkthrough report</h2><p className="mt-1">{jobNumber(job.number)}, {job.title}</p><p>{job.customer_name}{job.address && `, ${job.address}`}</p><p className="mt-1 text-slate-600">Approved by {report.approved_by}, {date}</p></header>
        {REPORT_SECTIONS.map(([id, title]) => <section key={id} className="mt-4 break-inside-avoid"><h3 className="font-semibold">{title}</h3><p className="mt-1 whitespace-pre-wrap">{report.text[id] || <span className="text-slate-600">Nothing recorded.</span>}</p></section>)}
        <section className="mt-4"><h3 className="font-semibold">Attached photographs</h3>{report.photoIds.length ? <ul className="mt-2 grid grid-cols-2 gap-2">{report.photoIds.map((id, i) => <li key={id} className="break-inside-avoid"><img src={url(id)} alt={`Attached photograph ${i + 1}`} className="aspect-[4/3] w-full rounded-md bg-slate-100 object-contain" /></li>)}</ul> : <p className="mt-1 text-slate-600">None.</p>}
          {report.missingPhotos > 0 && <p className="mt-2">{plural(report.missingPhotos, 'photo')} not shown: still on the device that took {report.missingPhotos === 1 ? 'it' : 'them'}, or deleted since.</p>}</section>
        <p className="mt-5 border-t border-slate-200 pt-3 text-xs text-slate-600">{DISCLAIMER}</p></article></>;
  }}</Loaded>;
}
