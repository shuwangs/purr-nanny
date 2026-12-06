import type { Card } from '../types/care';
import { cardViews } from '../config/cards';

export async function downloadReportPdf(card: Card) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF();
  const data = card.result;
  const time = (value?: string) => value ? new Date(value).toLocaleString(
    undefined, { timeZone: data.display_timezone ?? data.window?.timezone },
  ) : '';
  let y = 18;

  function paragraph(value: string, size = 11) {
    if (!value) return;
    pdf.setFontSize(size);
    for (const line of pdf.splitTextToSize(value, 174) as string[]) {
      if (y > 278) {
        pdf.addPage();
        y = 18;
      }
      pdf.text(line, 18, y);
      y += size * 0.45;
    }
    y += 2;
  }

  paragraph(cardViews[card.tool].title, 18);
  paragraph(data.cat?.name ?? '', 14);
  if (data.window) paragraph(`${time(data.window.start)} – ${time(data.window.end)}`);
  if (data.includes_sample_data) paragraph('Includes sample data for demo');
  if (data.cat?.age !== undefined) paragraph(`Profile age: ${data.cat.age} years`);
  if (data.cat?.special_care) paragraph(`Special care: ${data.cat.special_care}`);
  for (const flag of data.red_flags ?? []) paragraph(flag.recommended_wording);
  for (const note of data.limitations ?? []) paragraph(note);
  for (const pattern of data.patterns ?? []) {
    const { evidence, window, ...fields } = pattern;
    paragraph(Object.entries(fields).map(([key, value]) =>
      `${key.replaceAll('_', ' ')}: ${typeof value === 'object' ? JSON.stringify(value) : value}`,
    ).join(' · '));
  }
  const events = data.timeline ?? data.events ?? [];
  if (!events.length) paragraph('No events recorded in this window.');
  for (const event of events) {
    const labels: Record<string, string> = { litter: 'Urination', stool: 'Bowel movement' };
    const label = labels[event.event_type]
      ?? event.event_type.replaceAll('_', ' ');
    paragraph(`${label} · ${time(event.occurred_at)}`, 13);
    paragraph(`Care performed by: ${event.performed_by || 'Unknown'} · Recorded by: ${event.recorded_by || 'Unknown'}`);
    paragraph(Object.entries(event.details ?? {}).map(([key, value]) =>
      `${key.replaceAll('_', ' ')}: ${value ?? 'Unknown'}`,
    ).join(' · '));
    let image: Uint8Array | undefined;
    try {
      const response = await fetch(`/api/observations/${encodeURIComponent(event.event_id)}/photo`, {
        credentials: 'same-origin',
      });
      if (response.ok && response.headers.get('content-type') === 'image/jpeg') {
        image = new Uint8Array(await response.arrayBuffer());
      }
    } catch {
      // The care record is still available if an image request fails.
    }
    if (image) {
      const { width, height } = pdf.getImageProperties(image);
      const scale = Math.min(100 / width, 68 / height);
      if (y + height * scale > 278) {
        pdf.addPage();
        y = 18;
      }
      pdf.addImage(image, 'JPEG', 18, y, width * scale, height * scale);
      y += height * scale + 5;
    }
  }
  paragraph('Care observations for veterinary review.');
  const url = URL.createObjectURL(pdf.output('blob'));
  const link = document.createElement('a');
  link.href = url;
  link.download = card.tool === 'get_today' ? 'todays-care.pdf' : 'vet-summary.pdf';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
