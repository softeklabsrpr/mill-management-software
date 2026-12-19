// The entries table (AG Grid Community), on Entries (this + last month) and History (one month).
// D-043: an "Entry type" switch picks the view: By day (one row per date, grouped columns, a
// total row; a day opens in a drawer with its entries and Edit/Delete) or one view per type with
// only that type's columns. D-044: no column filters; click a column name to sort. The only
// filters are the date picker and the Entry type switch above the table.
// Old SOLD/PROCESSED/PRODUCED rows are in no view and no sum; a note above the table opens them.
import React, { useId, useMemo, useState } from 'react';
import { ActionIcon, Badge, Button, Drawer, Group, SegmentedControl, Stack, Table, Text, Title, Tooltip } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { IconCalendar, IconCalendarX, IconEye, IconPencil, IconTrash } from '@tabler/icons-react';
import { AgGridReact } from 'ag-grid-react';
import { AllCommunityModule, ModuleRegistry } from 'ag-grid-community';
import dayjs from 'dayjs';
import Calc from '../../shared/calc.js';
import { fmt, rs } from '../format.js';
import { gridTheme } from '../theme.js';

ModuleRegistry.registerModules([AllCommunityModule]);

const VIEWS = [
  { value: 'day', label: 'By day' },
  { value: 'WHEAT_IN', label: 'Wheat bought' },
  { value: 'PRODUCTION', label: 'Production' },
  { value: 'BAGS', label: 'Empty bags' },
];
const BAG_TYPES = ['EMPTY_BAGS_SOLD', 'EMPTY_BAGS_DISCARDED'];
const inView = (view, r) => (view === 'BAGS' ? BAG_TYPES.includes(r.type) : r.type === view);

// Every number cell, in every view and the drawer: 0 or nothing shows as a light dash.
const DASH = '–';
const isZero = (v) => v == null || v === '' || Number(v) === 0 || !Number.isFinite(Number(v));
function show(kind, v) {
  if (isZero(v)) return DASH;
  if (kind === 'rs') return rs(v);
  if (kind === 'pct') return fmt(v) + '%';
  return fmt(v);
}
const n = (v) => (v === '' || v == null ? null : Number(v));
const dayLabel = (d) => (Calc.isValidDate(d) ? dayjs(d).format('DD MMM YYYY, ddd') : d);

// Date filter: one day ([d, null] or [d, d]) or a range [from, to]; dates are YYYY-MM-DD strings.
function inRange(date, [from, to]) {
  if (!from) return true;
  return to ? date >= from && date <= to : date === from;
}

function ActionBadge({ row }) {
  if (row.isTotal) return <Text size="sm" fw={700}>Sold {fmt(row.sold)} · Discarded {fmt(row.discarded)}</Text>;
  const sold = row.type === 'EMPTY_BAGS_SOLD';
  return <Badge variant="light" color={sold ? 'indigo' : 'gray'} tt="none" size="md">{sold ? 'Sold' : 'Discarded'}</Badge>;
}

// Columns of one entry type: used by its grid view and by its section in the day drawer.
// kind: 'n' (count), 'kg', 'rs' (₹), 'pct' -> right-aligned numbers; 'text'; 'action' (badge).
const PRODUCT_FIELDS = Calc.PRODUCTS.map((p, i) => ({ label: p + ' kg', kind: 'kg', get: (r) => n(r[Calc.PRODUCT_COLS[i]]) }));
const ENTRY_COLS = {
  WHEAT_IN: [
    { label: 'Bags', kind: 'n', get: (r) => n(r.bags) },
    { label: 'Kg', kind: 'kg', get: (r) => n(r.weight_kg) },
    { label: 'Rate ₹/kg', kind: 'rs', get: (r) => n(r.rate_per_kg) },
    { label: 'Amount ₹', kind: 'rs', get: (r) => n(r.amount) },
    { label: 'Supplier', kind: 'text', get: (r) => r.party },
    { label: 'Note', kind: 'text', get: (r) => r.note, flex: true },
  ],
  PRODUCTION: [
    { label: 'Wheat bags', kind: 'n', get: (r) => n(r.bags) },
    { label: 'Wheat kg', kind: 'kg', get: (r) => n(r.weight_kg) },
    ...PRODUCT_FIELDS,
    { label: 'Total products kg', kind: 'kg', get: (r) => Calc.productionTotals(r).productsKg },
    { label: 'Wastage kg', kind: 'kg', get: (r) => Calc.productionTotals(r).wastageKg },
    { label: 'Yield %', kind: 'pct', get: (r) => Calc.productionTotals(r).yieldPct },
    { label: 'Note', kind: 'text', get: (r) => r.note, flex: true },
  ],
  BAGS: [
    { label: 'Action', kind: 'action', get: (r) => (r.isTotal ? 'Total' : r.type === 'EMPTY_BAGS_SOLD' ? 'Sold' : 'Discarded') },
    { label: 'Bags', kind: 'n', get: (r) => n(r.bags) },
    { label: 'Rate ₹/bag', kind: 'rs', get: (r) => (r.type === 'EMPTY_BAGS_SOLD' && n(r.bags) ? Calc.round2(Number(r.amount) / Number(r.bags)) : null) },
    { label: 'Amount ₹', kind: 'rs', get: (r) => n(r.amount) },
    { label: 'Buyer', kind: 'text', get: (r) => r.party },
    { label: 'Reason / note', kind: 'text', get: (r) => r.note, flex: true },
  ],
};
// Old rows (drawer only): what they hold, so they can be checked before deleting.
const OLD_COLS = [
  { label: 'Type', kind: 'text', get: (r) => Calc.typeLabel(r.type) + (r.product ? ': ' + r.product : '') },
  { label: 'Bags', kind: 'n', get: (r) => n(r.bags) },
  { label: 'Kg', kind: 'kg', get: (r) => n(r.weight_kg) },
  { label: 'Amount ₹', kind: 'rs', get: (r) => n(r.amount) },
  { label: 'Note', kind: 'text', get: (r) => r.note },
];

// Total line of a type view, shaped like an entry so the same columns read it.
function totalOf(view, rows) {
  const s = Calc.summarize(rows);
  if (view === 'WHEAT_IN') {
    return { isTotal: true, date: 'Total', type: view, bags: s.wheatIn.bags, weight_kg: s.wheatIn.kg, amount: s.wheatIn.amount,
      rate_per_kg: s.wheatIn.kg ? Calc.round2(s.wheatIn.amount / s.wheatIn.kg) : null };
  }
  if (view === 'PRODUCTION') {
    const t = { isTotal: true, date: 'Total', type: view, bags: s.processed.bags, weight_kg: s.processed.kg };
    Calc.PRODUCTS.forEach((p, i) => { t[Calc.PRODUCT_COLS[i]] = s.produced.byProduct[p]; });
    return t;
  }
  return { isTotal: true, date: 'Total', type: 'TOTAL', sold: s.emptyBagsSold.bags, discarded: s.emptyBagsDiscarded.bags,
    bags: s.emptyBagsSold.bags + s.emptyBagsDiscarded.bags, amount: s.emptyBagsSold.amount };
}

// AG Grid column from a column spec. Same widths in every view.
const NUM_W = 112;
function gridCol(c) {
  if (c.kind === 'text') return { headerName: c.label, valueGetter: (p) => c.get(p.data) || '', minWidth: 140, ...(c.flex ? { flex: 1, tooltipValueGetter: (p) => p.value } : {}) };
  if (c.kind === 'action') return { headerName: c.label, valueGetter: (p) => c.get(p.data), cellRenderer: (p) => <ActionBadge row={p.data} />, minWidth: 130, width: 130 };
  return numCol(c.label, (p) => c.get(p.data), c.kind);
}
function numCol(headerName, valueGetter, kind, extra) {
  return {
    headerName, valueGetter, type: 'rightAligned', width: NUM_W, minWidth: 90,
    valueFormatter: (p) => show(kind, p.value),
    cellClassRules: { 'cell-zero': (p) => isZero(p.value) },
    ...extra,
  };
}
const dateCol = { headerName: 'Date', field: 'date', width: 170, minWidth: 150, pinned: 'left', valueFormatter: (p) => dayLabel(p.value) };

function ActionsCell({ data, context }) {
  if (!data || data.isTotal) return null;
  return (
    <Group gap={4} wrap="nowrap" h="100%">
      {context.onEdit && Calc.canEdit(data) && (
        <Tooltip label="Edit this entry">
          <ActionIcon variant="subtle" aria-label="Edit entry" onClick={() => context.onEdit(data)}><IconPencil size={18} /></ActionIcon>
        </Tooltip>
      )}
      {context.onDelete && (
        <Tooltip label="Delete this entry">
          <ActionIcon variant="subtle" color="red" aria-label="Delete entry" onClick={() => context.onDelete(data)}><IconTrash size={18} /></ActionIcon>
        </Tooltip>
      )}
    </Group>
  );
}

function ViewCell({ data, context }) {
  if (!data || data.isTotal) return null;
  return (
    <Button size="compact-sm" variant="light" leftSection={<IconEye size={16} />} aria-label={`View ${data.date}`}
      onClick={(e) => { e.stopPropagation(); context.openDay(data.date); }}>
      View
    </Button>
  );
}

function dayColumns() {
  const sum = (headerName, field, kind) => numCol(headerName, (p) => p.data[field], kind, { colId: field });
  return [
    dateCol,
    { headerName: 'Wheat bought', children: [sum('Bags', 'wheat_bags', 'n'), sum('Kg', 'wheat_kg', 'kg'), sum('Amount ₹', 'wheat_amount', 'rs')] },
    {
      headerName: 'Production',
      children: [
        sum('Wheat bags', 'prod_bags', 'n'), sum('Wheat kg', 'prod_kg', 'kg'),
        ...Calc.PRODUCTS.map((p, i) => sum(p + ' kg', Calc.PRODUCT_COLS[i], 'kg')),
        sum('Total products kg', 'products_kg', 'kg'), sum('Wastage kg', 'wastage_kg', 'kg'),
      ],
    },
    { headerName: 'Empty bags', children: [sum('Sold', 'bags_sold', 'n'), sum('₹ from sales', 'bags_sold_amount', 'rs'), sum('Discarded', 'bags_discarded', 'n')] },
    { headerName: '', colId: 'view', cellRenderer: ViewCell, width: 100, pinned: 'right', sortable: false, resizable: false },
  ];
}

function typeColumns(view, withActions) {
  const cols = [dateCol, ...ENTRY_COLS[view].map(gridCol)];
  if (withActions) cols.push({ headerName: '', colId: 'actions', cellRenderer: ActionsCell, width: 96, pinned: 'right', sortable: false, resizable: false });
  return cols;
}

// One small table in the day drawer.
function EntryTable({ title, cols, rows, onEdit, onDelete, testId }) {
  return (
    <div data-testid={testId}>
      <Title order={5} mb={6}>{title}</Title>
      {rows.length === 0 ? <Text size="sm" c="dimmed">Nothing entered.</Text> : (
        <Table.ScrollContainer minWidth={560}>
          <Table className="day-table" withTableBorder striped verticalSpacing={6}>
            <Table.Thead>
              <Table.Tr>
                {cols.map((c) => <Table.Th key={c.label} className={c.kind === 'text' || c.kind === 'action' ? undefined : 'num'}>{c.label}</Table.Th>)}
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((r) => (
                <Table.Tr key={r.id || r.created_at}>
                  {cols.map((c) => {
                    const v = c.get(r);
                    if (c.kind === 'action') return <Table.Td key={c.label}><ActionBadge row={r} /></Table.Td>;
                    if (c.kind === 'text') return <Table.Td key={c.label}>{v}</Table.Td>;
                    return <Table.Td key={c.label} className="num" c={isZero(v) ? 'gray.5' : undefined}>{show(c.kind, v)}</Table.Td>;
                  })}
                  <Table.Td><ActionsCell data={r} context={{ onEdit, onDelete }} /></Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
    </div>
  );
}

// open: a date (that day's entries) or 'old' (the old hidden entries).
function DayDrawer({ open, rows, oldRows, onClose, onEdit, onDelete }) {
  const dayRows = open && open !== 'old' ? Calc.sortNewestFirst(rows.filter((r) => r.date === open)) : [];
  const edit = onEdit && ((r) => { onClose(); onEdit(r); });
  const oldShown = open === 'old' ? oldRows : dayRows.filter((r) => !Calc.TYPES[r.type]);
  return (
    <Drawer opened={!!open} onClose={onClose} position="right" size="min(1000px, 96vw)" padding="lg"
      title={<Text fw={700} size="lg">{open === 'old' ? 'Old entries (not in the table or totals)' : open ? dayLabel(open) : ''}</Text>}>
      <Stack gap="lg" data-testid="day-drawer">
        {open !== 'old' && (
          <>
            <EntryTable title="Wheat bought" testId="day-wheat" cols={ENTRY_COLS.WHEAT_IN} rows={dayRows.filter((r) => r.type === 'WHEAT_IN')} onEdit={edit} onDelete={onDelete} />
            <EntryTable title="Production" testId="day-production" cols={ENTRY_COLS.PRODUCTION} rows={dayRows.filter((r) => r.type === 'PRODUCTION')} onEdit={edit} onDelete={onDelete} />
            <EntryTable title="Empty bags" testId="day-bags" cols={ENTRY_COLS.BAGS} rows={dayRows.filter((r) => BAG_TYPES.includes(r.type))} onEdit={edit} onDelete={onDelete} />
          </>
        )}
        {(open === 'old' || oldShown.length > 0) && (
          <EntryTable title="Old entries" testId="day-old" cols={[{ label: 'Date', kind: 'text', get: (r) => r.date }, ...OLD_COLS]} rows={oldShown} onDelete={onDelete} />
        )}
      </Stack>
    </Drawer>
  );
}

export default function EntriesGrid({ rows, onDelete, onEdit, height, defaultDate }) {
  const [view, setView] = useState('day');
  const [dates, setDates] = useState([null, null]);
  const [open, setOpen] = useState(null);
  const labelId = useId();
  const inDates = useMemo(() => rows.filter((r) => inRange(r.date, dates)), [rows, dates]);
  const oldRows = useMemo(() => Calc.sortNewestFirst(rows.filter((r) => !Calc.TYPES[r.type])), [rows]);

  const { rowData, pinned, total, unit } = useMemo(() => {
    if (view === 'day') {
      const d = Calc.dailySummary(inDates);
      return { rowData: d.days, pinned: [{ isTotal: true, date: 'Total', ...d.total }], total: Calc.dailySummary(rows).days.length, unit: 'days' };
    }
    const mine = Calc.sortNewestFirst(inDates.filter((r) => inView(view, r)));
    return { rowData: mine, pinned: [totalOf(view, mine)], total: rows.filter((r) => inView(view, r)).length, unit: 'entries' };
  }, [view, inDates, rows]);

  const columnDefs = useMemo(() => (view === 'day' ? dayColumns() : typeColumns(view, !!(onEdit || onDelete))), [view, onEdit, onDelete]);
  const context = useMemo(() => ({ onEdit, onDelete, openDay: setOpen }), [onEdit, onDelete]);

  return (
    <div>
      <Group className="grid-filters" align="flex-end" gap="md" mb="sm" wrap="wrap">
        <div>
          <Text component="div" size="sm" fw={500} mb={4} id={labelId}>Entry type</Text>
          <SegmentedControl size="md" value={view} onChange={setView} data={VIEWS} aria-labelledby={labelId} data-testid="view-switch" />
        </div>
        <DatePickerInput
          type="range"
          allowSingleDateInRange
          label="Date (one day or a range)"
          description="For one day, click it twice"
          placeholder="Any date"
          size="md"
          w={290}
          clearable
          value={dates}
          onChange={(v) => setDates(v || [null, null])}
          defaultDate={defaultDate}
          valueFormat="DD MMM YYYY"
          leftSection={<IconCalendar size={18} />}
          popoverProps={{ withinPortal: true }}
          data-testid="date-filter"
        />
        <Button size="md" variant="default" leftSection={<IconCalendarX size={18} />} onClick={() => setDates([null, null])} disabled={!dates[0]}>
          Clear filters
        </Button>
        <Stack gap={0} pb={6}>
          <Text c="dimmed" size="sm" data-testid="grid-count">Showing {fmt(rowData.length)} of {fmt(total)} {unit}</Text>
          {oldRows.length > 0 && (
            <Button variant="subtle" color="gray" size="compact-sm" px={0} onClick={() => setOpen('old')} data-testid="old-note">
              {fmt(oldRows.length)} old {oldRows.length === 1 ? 'entry' : 'entries'} hidden · Show
            </Button>
          )}
        </Stack>
      </Group>
      {view === 'day' && <Text size="sm" c="dimmed" mb={6}>Click a day to see its entries, and to edit or delete one.</Text>}
      <div className="grid-box" style={height ? { height } : undefined} data-testid="entries-grid" data-view={view} data-row-count={rowData.length}>
        <AgGridReact
          key={view}
          theme={gridTheme}
          rowData={rowData}
          pinnedBottomRowData={pinned}
          columnDefs={columnDefs}
          defaultColDef={{ sortable: true, filter: false, resizable: true, suppressHeaderMenuButton: true, suppressHeaderFilterButton: true }}
          getRowId={(p) => (p.data.isTotal ? 'total' : view === 'day' ? 'd' + p.data.date : p.data.id || p.data.created_at + p.data.date)}
          rowClass={view === 'day' ? 'day-row' : undefined}
          onRowClicked={view === 'day' ? (e) => { if (!e.node.rowPinned) setOpen(e.data.date); } : undefined}
          context={context}
          overlayNoRowsTemplate="<span>No entries to show.</span>"
          rowHeight={42}
          suppressColumnVirtualisation
          animateRows={false}
        />
      </div>
      <DayDrawer open={open} rows={rows} oldRows={oldRows} onClose={() => setOpen(null)} onEdit={onEdit} onDelete={onDelete} />
    </div>
  );
}
