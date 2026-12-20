import { decrypt } from './crypto';

type Line = { code: string; name: string; ibanEnc: string | null; netPiasters: bigint };

// CSV in the format the bank's portal accepts: code, name, IBAN, amount, value date
export function buildBankCsv(lines: Line[], valueDate: string): string {
  const rows = lines
    .filter((l) => l.ibanEnc)
    .map((l) => [l.code, l.name, decrypt(l.ibanEnc!), (Number(l.netPiasters) / 100).toFixed(2), valueDate].join(','));
  return ['code,name,iban,amount,value_date', ...rows].join('\n');
}
