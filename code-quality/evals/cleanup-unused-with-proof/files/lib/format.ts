import dayjs from 'dayjs';

export function formatDate(iso: string) {
  return dayjs(iso).format('DD/MM/YYYY');
}

export function formatDateTime(iso: string) {
  return dayjs(iso).format('DD/MM/YYYY HH:mm');
}
