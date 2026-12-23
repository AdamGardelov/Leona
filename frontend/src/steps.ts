import type { IconName } from './icons';
import type { StepStatus } from './api';

function text(value: unknown) {
  return typeof value === 'string' ? value : '';
}

function shortUrl(raw: string) {
  try {
    const url = new URL(raw);
    const path = url.pathname === '/' ? '' : url.pathname;
    return url.host.replace(/^www\./, '') + (path.length > 32 ? path.slice(0, 31) + '…' : path);
  } catch {
    return raw;
  }
}

// Human labels for a tool step, shared by the reply and the activity timeline.
export function describeStep(
  name: string,
  args: Record<string, unknown>,
  status: StepStatus,
): { icon: IconName; title: string; detail: string } {
  const running = status === 'running' || status === 'awaiting_approval';
  switch (name) {
    case 'search_web':
      return {
        icon: 'search',
        title: running ? 'Söker på webben' : 'Sökte på webben',
        detail: text(args.query) ? `”${text(args.query)}”` : '',
      };
    case 'read_page': {
      const find = text(args.find);
      return {
        icon: 'globe',
        title: running ? 'Läser sidan' : 'Läste sidan',
        detail: shortUrl(text(args.url)) + (find ? ` · ”${find}”` : ''),
      };
    }
    case 'list_files':
      return {
        icon: 'folder',
        title: running ? 'Listar filer' : 'Listade filer',
        detail: text(args.path) || 'arbetsmappen',
      };
    case 'read_file':
      return {
        icon: 'file',
        title: running ? 'Läser filen' : 'Läste filen',
        detail: text(args.path),
      };
    case 'create_file':
      return {
        icon: 'filePlus',
        title: status === 'completed' ? 'Skapade filen' : 'Skapa fil',
        detail: text(args.path),
      };
    case 'search_files':
      return {
        icon: 'fileSearch',
        title: running ? 'Söker i filer' : 'Sökte i filer',
        detail: text(args.query)
          ? `”${text(args.query)}”` + (text(args.glob) ? ` i ${text(args.glob)}` : '')
          : '',
      };
    case 'read_document':
      return {
        icon: 'document',
        title: running ? 'Läser dokumentet' : 'Läste dokumentet',
        detail: text(args.path) + (text(args.find) ? ` · ”${text(args.find)}”` : ''),
      };
    case 'edit_file':
      return {
        icon: 'pencil',
        title: status === 'completed' ? 'Ändrade filen' : 'Ändra fil',
        detail: text(args.path),
      };
    case 'run_command':
      return {
        icon: 'terminal',
        title: status === 'completed' ? 'Körde kommandot' : 'Kör kommando',
        detail: text(args.command),
      };
    case 'mail_search':
      return {
        icon: 'mail',
        title: running ? 'Söker i mejlen' : 'Sökte i mejlen',
        detail: text(args.query) ? `”${text(args.query)}”` : text(args.account),
      };
    case 'mail_read':
      return { icon: 'mail', title: running ? 'Läser mejlet' : 'Läste mejlet', detail: '' };
    case 'mail_draft':
      return { icon: 'mail', title: 'Sparade utkast', detail: text(args.subject) };
    case 'mail_send':
      return {
        icon: 'mail',
        title: status === 'completed' ? 'Skickade mejlet' : 'Skicka mejl',
        detail: text(args.to),
      };
    case 'calendar_events':
      return {
        icon: 'calendar',
        title: running ? 'Kollar kalendern' : 'Kollade kalendern',
        detail: [text(args.from), text(args.to)].filter(Boolean).join(' – '),
      };
    case 'calendar_create':
      return {
        icon: 'calendarPlus',
        title: status === 'completed' ? 'Lade till händelsen' : 'Lägg till händelse',
        detail: text(args.title),
      };
    case 'home_states':
      return {
        icon: 'home',
        title: running ? 'Kollar hemmet' : 'Kollade hemmet',
        detail: text(args.query),
      };
    case 'home_action':
      return {
        icon: 'home',
        title: status === 'completed' ? 'Styrde enheten' : 'Styr enhet',
        detail: `${text(args.service)} ${text(args.entity_id)}`.trim(),
      };
    case 'record_expense':
      return {
        icon: 'receipt',
        title: status === 'completed' ? 'Sparade utgiften' : 'Spara utgift',
        detail: text(args.merchant),
      };
    case 'list_expenses':
      return { icon: 'receipt', title: 'Utgifter', detail: text(args.month) };
    case 'schedule_task':
      return {
        icon: 'clock',
        title: status === 'completed' ? 'Schemalade' : 'Schemalägg',
        detail: text(args.name),
      };
    case 'calendar_update':
      return {
        icon: 'calendar',
        title: status === 'completed' ? 'Ändrade händelsen' : 'Ändra händelse',
        detail: [text(args.title), text(args.date)].filter(Boolean).join(' · '),
      };
    case 'mail_attachment':
      return {
        icon: 'paperclip',
        title: running ? 'Läser bilagan' : 'Läste bilagan',
        detail: text(args.attachment),
      };
    case 'mail_manage': {
      const verbs: Record<string, string> = {
        archive: 'Arkiverade',
        delete: 'Lade i papperskorgen',
        flag: 'Flaggade',
        unflag: 'Tog bort flaggan',
        mark_read: 'Markerade som läst',
        mark_unread: 'Markerade som oläst',
      };
      const count = text(args.ids).split(',').filter(Boolean).length;
      return {
        icon: 'mail',
        title: status === 'completed' ? (verbs[text(args.action)] ?? 'Ändrade mejl') : 'Ändra mejl',
        detail: `${count} mejl`,
      };
    }
    case 'calendar_delete':
      return {
        icon: 'trash',
        title: status === 'completed' ? 'Tog bort händelsen' : 'Ta bort händelse',
        detail: [text(args.title), text(args.date)].filter(Boolean).join(' · '),
      };
    case 'music_taste':
      return {
        icon: 'music',
        title: running ? 'Läser Spotify' : 'Läste din musiksmak',
        detail: '',
      };
    case 'find_concerts':
      return {
        icon: 'music',
        title: running ? 'Letar konserter' : 'Letade konserter',
        detail: text(args.artist) || 'Göteborg',
      };
    case 'find_jobs':
      return {
        icon: 'search',
        title: running ? 'Letar jobb' : 'Letade jobb',
        detail: text(args.queries),
      };
    case 'find_activities':
      return {
        icon: 'calendar',
        title: running ? 'Letar saker att göra' : 'Letade saker att göra',
        detail: text(args.date) || 'i dag',
      };
    case 'weather':
      return {
        icon: 'sun',
        title: running ? 'Kollar vädret' : 'Kollade vädret',
        detail: text(args.date) || 'i dag',
      };
    case 'use_skill':
      return {
        icon: 'bolt',
        title: running ? 'Följer färdigheten' : 'Följde färdigheten',
        detail: text(args.name),
      };
    case 'search_documents':
      return {
        icon: 'fileSearch',
        title: running ? 'Söker i dina dokument' : 'Sökte i dina dokument',
        detail: text(args.query) ? `”${text(args.query)}”` : '',
      };
    case 'remove_from_photo':
      return {
        icon: 'image',
        title: running ? 'Redigerar bilden' : 'Redigerade bilden',
        detail: text(args.remove) ? `Tar bort ${text(args.remove)}` : '',
      };
    case 'watch_page':
      return {
        icon: 'eye',
        title: status === 'completed' ? 'Bevakar sidan' : 'Bevaka sida',
        detail: shortUrl(text(args.url)),
      };
    case 'save_memory':
      return { icon: 'bookmark', title: 'Sparade i minnet', detail: text(args.text) };
    case 'save_skill':
      return {
        icon: 'bolt',
        title: status === 'completed' ? 'Sparade färdigheten' : 'Spara färdighet',
        detail: text(args.name),
      };
    case 'search_memory':
      return {
        icon: 'bookmark',
        title: running ? 'Söker i minnet' : 'Sökte i minnet',
        detail: text(args.query) ? `”${text(args.query)}”` : '',
      };
    default:
      return { icon: 'text', title: name, detail: '' };
  }
}

export const statusLabels: Record<StepStatus, string> = {
  running: 'Pågår',
  awaiting_approval: 'Väntar på dig',
  completed: 'Klart',
  failed: 'Misslyckades',
  rejected: 'Nekades',
  expired: 'Gick ut',
  unavailable: 'Inte tillgängligt',
};
