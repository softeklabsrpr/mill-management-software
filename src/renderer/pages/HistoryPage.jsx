// History: pick a month, see its summary cards and its entries.
// Edit on a row opens the entry in its form on the Entries page (D-038).
import React, { useCallback, useState } from 'react';
import { Group, Select, Stack, Text, Title } from '@mantine/core';
import Calc from '../../shared/calc.js';
import SummaryCards from '../components/SummaryCards.jsx';
import EntriesGrid from '../components/EntriesGrid.jsx';
import confirmDelete from '../components/confirmDelete.jsx';

export default function HistoryPage({ rows, months, refresh, onEdit }) {
  const [picked, setPicked] = useState(null);
  const onDelete = useCallback((r) => confirmDelete(r, refresh), [refresh]);
  if (!months.length) return <Text c="dimmed" size="lg">Nothing saved yet. Add your first entry on the Entries page; each month then shows here.</Text>;
  const ym = months.includes(picked) ? picked : months[0];
  const monthRows = rows.filter((r) => r.date.startsWith(ym));
  return (
    <Stack gap="lg">
      <Group align="flex-end">
        <Select label="Month" size="md" data={months} value={ym} onChange={setPicked} allowDeselect={false} w={200} />
        <Text c="dimmed" pb={8}>{monthRows.length} entries. Stock and bags in hand are as at the end of the month.</Text>
      </Group>
      <div>
        <Title order={3} mb="sm">Month summary</Title>
        <SummaryCards rows={monthRows} allRows={rows} upto={Calc.lastDayOfMonth(ym)} />
      </div>
      {/* key: another month starts with its filters cleared; the calendar opens on that month */}
      <EntriesGrid key={ym} rows={monthRows} onDelete={onDelete} onEdit={onEdit} defaultDate={ym + '-01'} />
    </Stack>
  );
}
