'use client';

import { useReactTable, getCoreRowModel, getPaginationRowModel, flexRender, type ColumnDef } from '@tanstack/react-table';

type Order = { id: string; status: string; totalCents: number; customer: { name: string | null; phone: string | null } };

const columns: ColumnDef<Order>[] = [
  { accessorKey: 'id', header: 'Order' },
  { accessorKey: 'status', header: 'Status' },
  { accessorFn: (o) => (o.totalCents / 100).toFixed(2), header: 'Total (EGP)' },
  { accessorFn: (o) => o.customer.name ?? '', header: 'Customer' },
];

export default function OrdersTable({ data }: { data: Order[] }) {
  const table = useReactTable({ data, columns, getCoreRowModel: getCoreRowModel(), getPaginationRowModel: getPaginationRowModel() });
  return (
    <div>
      <table>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr key={row.id}>
              {row.getVisibleCells().map((cell) => (
                <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <button onClick={() => table.previousPage()}>Prev</button>
      <button onClick={() => table.nextPage()}>Next</button>
    </div>
  );
}
